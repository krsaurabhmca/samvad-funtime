import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { Conversation, Message, SocketStatus, User } from '@funtime/shared';
import {
  apiClient,
  DEFAULT_SERVER_URL,
  loadSessionConfig,
  saveAuthToken,
  saveThemeMode,
  wsSocket,
} from './src/lib/funtime';
import { getPalette, type ThemeMode } from './src/lib/theme';
import { AuthScreen } from './src/screens/AuthScreen';
import { ConversationsScreen } from './src/screens/ConversationsScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { ProfileModal } from './src/components/ProfileModal';
import { ForwardModal } from './src/components/ForwardModal';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [themeMode, setThemeMode] = useState<ThemeMode>('dark');
  const [profileOpen, setProfileOpen] = useState(false);
  const [forwardMsgIds, setForwardMsgIds] = useState<number[] | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('disconnected');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<number, Message[]>>({});
  const [typingByConv, setTypingByConv] = useState<Record<number, number[]>>({});

  const palette = getPalette(themeMode);

  const loadConversations = useCallback(async () => {
    setConversations(await apiClient.listConversations());
  }, []);

  const handleMessageUpdated = useCallback((updated: Message) => {
    setMessagesByConv((prev) => ({
      ...prev,
      [updated.conversation_id]: (prev[updated.conversation_id] ?? []).map((m) =>
        m.id === updated.id ? updated : m,
      ),
    }));
    setConversations((prev) =>
      prev.map((c) =>
        c.id === updated.conversation_id && c.last_message?.id === updated.id
          ? { ...c, last_message: updated }
          : c,
      ),
    );
  }, []);

  const handleMessagesDeleted = useCallback((convId: number, deletedIds: number[]) => {
    const delSet = new Set(deletedIds);
    setMessagesByConv((prev) => ({
      ...prev,
      [convId]: (prev[convId] ?? []).filter((m) => !delSet.has(m.id)),
    }));
  }, []);

  function handleToggleTheme(next: ThemeMode) {
    setThemeMode(next);
    void saveThemeMode(next);
  }

  useEffect(() => {
    loadSessionConfig()
      .then(({ token, serverUrl: url, theme }) => {
        setServerUrl(url);
        setThemeMode(theme);
        if (!token) return;
        return apiClient.me().then((me) => {
          setUser(me);
          wsSocket.connect(token);
          return loadConversations();
        });
      })
      .catch(() => saveAuthToken(null))
      .finally(() => setBooting(false));
  }, [loadConversations]);

  useEffect(() => {
    const unsubs = [
      wsSocket.on('status', setSocketStatus),
      wsSocket.on('message.created', (msg) => {
        setMessagesByConv((prev) => {
          const cur = prev[msg.conversation_id] ?? [];
          if (cur.some((m) => m.id === msg.id)) return prev;
          return { ...prev, [msg.conversation_id]: [...cur, msg] };
        });
        setConversations((prev) => {
          const idx = prev.findIndex((c) => c.id === msg.conversation_id);
          if (idx === -1) {
            void loadConversations();
            return prev;
          }
          const updated = { ...prev[idx], last_message: msg, last_message_at: msg.created_at };
          if (msg.conversation_id !== activeConvId && user && msg.sender_id !== user.id) {
            updated.unread_count += 1;
          }
          return [updated, ...prev.filter((c) => c.id !== msg.conversation_id)];
        });
        if (msg.conversation_id === activeConvId && user && msg.sender_id !== user.id) {
          wsSocket.sendMarkRead(msg.conversation_id, msg.id);
        }
      }),
      wsSocket.on('message.updated', handleMessageUpdated),
      wsSocket.on('message.deleted', (ev) => {
        handleMessagesDeleted(ev.conversation_id, ev.message_ids);
      }),
      wsSocket.on('typing.start', (ev) => {
        setTypingByConv((prev) => {
          const cur = prev[ev.conversation_id] ?? [];
          if (cur.includes(ev.user_id)) return prev;
          return { ...prev, [ev.conversation_id]: [...cur, ev.user_id] };
        });
      }),
      wsSocket.on('typing.stop', (ev) => {
        setTypingByConv((prev) => ({
          ...prev,
          [ev.conversation_id]: (prev[ev.conversation_id] ?? []).filter((id) => id !== ev.user_id),
        }));
      }),
      wsSocket.on('user.online', (ev) => {
        setConversations((prev) =>
          prev.map((c) => ({
            ...c,
            members: c.members.map((m) => (m.user_id === ev.user_id ? { ...m, online: true } : m)),
          })),
        );
      }),
      wsSocket.on('user.offline', (ev) => {
        setConversations((prev) =>
          prev.map((c) => ({
            ...c,
            members: c.members.map((m) => (m.user_id === ev.user_id ? { ...m, online: false } : m)),
          })),
        );
      }),
    ];
    return () => {
      for (const u of unsubs) u();
    };
  }, [activeConvId, user, loadConversations, handleMessageUpdated, handleMessagesDeleted]);

  async function openConversation(conv: Conversation) {
    setActiveConvId(conv.id);
    const msgs = await apiClient.listMessages(conv.id, { limit: 60 });
    setMessagesByConv((prev) => ({ ...prev, [conv.id]: msgs }));
    if (msgs.length > 0) {
      void apiClient.markRead(conv.id, msgs[msgs.length - 1].id);
    }
    setConversations((prev) =>
      prev.map((c) => (c.id === conv.id ? { ...c, unread_count: 0 } : c)),
    );
  }

  function handleMessageSent(msg: Message) {
    setMessagesByConv((prev) => {
      const cur = prev[msg.conversation_id] ?? [];
      if (cur.some((m) => m.id === msg.id)) return prev;
      return { ...prev, [msg.conversation_id]: [...cur, msg] };
    });
  }

  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
        <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
        {booting ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#10b981" />
          </View>
        ) : !user ? (
          <AuthScreen
            initialServerUrl={serverUrl}
            palette={palette}
            onToggleTheme={handleToggleTheme}
            onAuthenticated={(token, me) => {
              setUser(me);
              wsSocket.connect(token);
              void loadConversations();
            }}
          />
        ) : activeConv ? (
          <ChatScreen
            currentUser={user}
            conversation={activeConv}
            messages={messagesByConv[activeConv.id] ?? []}
            typingUserIds={typingByConv[activeConv.id] ?? []}
            palette={palette}
            onBack={() => setActiveConvId(null)}
            onMessageSent={handleMessageSent}
            onMessageUpdated={handleMessageUpdated}
            onMessagesDeleted={handleMessagesDeleted}
            onRequestForward={(ids) => setForwardMsgIds(ids)}
          />
        ) : (
          <ConversationsScreen
            currentUser={user}
            conversations={conversations}
            socketStatus={socketStatus}
            palette={palette}
            onToggleTheme={handleToggleTheme}
            onOpenProfile={() => setProfileOpen(true)}
            onSelect={(c) => void openConversation(c)}
            onConversationCreated={(c) => {
              setConversations((prev) => [c, ...prev.filter((x) => x.id !== c.id)]);
              void openConversation(c);
            }}
            onLogout={() => {
              wsSocket.disconnect();
              void saveAuthToken(null);
              setUser(null);
              setConversations([]);
              setActiveConvId(null);
            }}
          />
        )}

        {user && (
          <ProfileModal
            visible={profileOpen}
            user={user}
            palette={palette}
            onToggleTheme={handleToggleTheme}
            onUserUpdated={setUser}
            onClose={() => setProfileOpen(false)}
          />
        )}

        {user && (
          <ForwardModal
            visible={forwardMsgIds !== null}
            currentUser={user}
            conversations={conversations}
            messageIds={forwardMsgIds ?? []}
            palette={palette}
            onClose={() => setForwardMsgIds(null)}
            onForwarded={(targetIds) => {
              setForwardMsgIds(null);
              const first = conversations.find((c) => c.id === targetIds[0]);
              if (targetIds.length === 1 && first) {
                void openConversation(first);
              }
            }}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

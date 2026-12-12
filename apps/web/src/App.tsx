import { useCallback, useEffect, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import type { Conversation, Message, SocketStatus, User } from '@funtime/shared';
import { apiClient, saveAuthToken, wsSocket } from './lib/funtime';
import { applyTheme, getInitialTheme, type ThemeMode } from './lib/theme';
import { AuthScreen } from './components/AuthScreen';
import { ChatSidebar } from './components/ChatSidebar';
import { ChatWindow } from './components/ChatWindow';
import { RightDrawer } from './components/RightDrawer';
import { DeveloperAPIModal, NewDirectModal, NewGroupModal } from './components/Modals';
import { ProfileModal } from './components/ProfileModal';
import { ForwardModal } from './components/ForwardModal';

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('disconnected');

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<Record<number, Message[]>>({});
  const [typingByConv, setTypingByConv] = useState<Record<number, number[]>>({});

  const [drawerTab, setDrawerTab] = useState<'vault' | 'members' | 'search' | null>(null);
  const [modal, setModal] = useState<'direct' | 'group' | 'api' | 'profile' | null>(null);
  const [forwardMsgIds, setForwardMsgIds] = useState<number[] | null>(null);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const loadConversations = useCallback(async () => {
    const list = await apiClient.listConversations();
    setConversations(list);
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

  const handleMessagesDeleted = useCallback(
    (convId: number, deletedIds: number[]) => {
      const delSet = new Set(deletedIds);
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: (prev[convId] ?? []).filter((m) => !delSet.has(m.id)),
      }));
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId || !c.last_message || !delSet.has(c.last_message.id)) return c;
          const remaining = (messagesByConv[convId] ?? []).filter((m) => !delSet.has(m.id));
          return {
            ...c,
            last_message: remaining.length > 0 ? remaining[remaining.length - 1] : null,
          };
        }),
      );
    },
    [messagesByConv],
  );

  useEffect(() => {
    const tok = apiClient.getToken();
    if (!tok) {
      setBooting(false);
      return;
    }
    apiClient
      .me()
      .then((me) => {
        setUser(me);
        wsSocket.connect(tok);
        return loadConversations();
      })
      .catch(() => {
        saveAuthToken(null);
      })
      .finally(() => setBooting(false));
  }, [loadConversations]);

  useEffect(() => {
    const unsubs = [
      wsSocket.on('status', setSocketStatus),
      wsSocket.on('message.created', (msg) => {
        setMessagesByConv((prev) => {
          const existing = prev[msg.conversation_id] ?? [];
          if (existing.some((m) => m.id === msg.id)) return prev;
          return { ...prev, [msg.conversation_id]: [...existing, msg] };
        });

        setConversations((prev) => {
          const idx = prev.findIndex((c) => c.id === msg.conversation_id);
          if (idx === -1) {
            void loadConversations();
            return prev;
          }
          const updated = { ...prev[idx] };
          updated.last_message = msg;
          updated.last_message_at = msg.created_at;
          if (msg.conversation_id !== activeId && user && msg.sender_id !== user.id) {
            updated.unread_count += 1;
          }
          const next = prev.filter((c) => c.id !== msg.conversation_id);
          return [updated, ...next];
        });

        if (msg.conversation_id === activeId && user && msg.sender_id !== user.id) {
          wsSocket.sendMarkRead(msg.conversation_id, msg.id);
        }
      }),
      wsSocket.on('message.updated', handleMessageUpdated),
      wsSocket.on('message.deleted', (ev) => {
        handleMessagesDeleted(ev.conversation_id, ev.message_ids);
      }),
      wsSocket.on('message.read', (ev) => {
        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== ev.conversation_id) return c;
            return {
              ...c,
              members: c.members.map((m) =>
                m.user_id === ev.user_id
                  ? { ...m, last_read_message_id: Math.max(m.last_read_message_id, ev.message_id) }
                  : m,
              ),
            };
          }),
        );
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
  }, [activeId, user, loadConversations, handleMessageUpdated, handleMessagesDeleted]);

  async function selectConversation(convId: number) {
    setActiveId(convId);
    setDrawerTab(null);
    const msgs = await apiClient.listMessages(convId, { limit: 60 });
    setMessagesByConv((prev) => ({ ...prev, [convId]: msgs }));
    if (msgs.length > 0) {
      const lastId = msgs[msgs.length - 1].id;
      void apiClient.markRead(convId, lastId);
    }
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c)),
    );
  }

  function handleAuthenticated(token: string, authedUser: User) {
    setUser(authedUser);
    wsSocket.connect(token);
    void loadConversations();
  }

  function handleLogout() {
    wsSocket.disconnect();
    saveAuthToken(null);
    setUser(null);
    setConversations([]);
    setActiveId(null);
    setMessagesByConv({});
  }

  function upsertAndSelect(conv: Conversation) {
    setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
    setModal(null);
    void selectConversation(conv.id);
  }

  function handleMessageSent(msg: Message) {
    setMessagesByConv((prev) => {
      const existing = prev[msg.conversation_id] ?? [];
      if (existing.some((m) => m.id === msg.id)) return prev;
      return { ...prev, [msg.conversation_id]: [...existing, msg] };
    });
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === msg.conversation_id);
      if (idx === -1) return prev;
      const updated = { ...prev[idx], last_message: msg, last_message_at: msg.created_at };
      return [updated, ...prev.filter((c) => c.id !== msg.conversation_id)];
    });
  }

  if (booting) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950 text-slate-500 dark:text-slate-400 text-sm">
        Connecting to Funtime...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={setTheme}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const activeConv = conversations.find((c) => c.id === activeId) ?? null;

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className={`${activeConv ? 'hidden md:flex' : 'flex'} w-full md:w-auto h-full`}>
        <ChatSidebar
          currentUser={user}
          conversations={conversations}
          activeId={activeId}
          socketStatus={socketStatus}
          theme={theme}
          onToggleTheme={setTheme}
          onSelect={(id) => void selectConversation(id)}
          onOpenNewDirect={() => setModal('direct')}
          onOpenNewGroup={() => setModal('group')}
          onOpenDevAPI={() => setModal('api')}
          onOpenProfile={() => setModal('profile')}
          onLogout={handleLogout}
        />
      </div>

      {activeConv ? (
        <ChatWindow
          currentUser={user}
          conversation={activeConv}
          messages={messagesByConv[activeConv.id] ?? []}
          typingUserIds={typingByConv[activeConv.id] ?? []}
          onBackMobile={() => setActiveId(null)}
          onMessageSent={handleMessageSent}
          onMessageUpdated={handleMessageUpdated}
          onMessagesDeleted={handleMessagesDeleted}
          onRequestForward={(ids) => setForwardMsgIds(ids)}
          onOpenDrawer={(tab) => setDrawerTab((prev) => (prev === tab ? null : tab))}
        />
      ) : (
        <div className="hidden md:flex flex-1 flex-col items-center justify-center text-center p-8 text-slate-500 dark:text-slate-400">
          <div className="h-16 w-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-4">
            <MessageSquare className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Welcome to Funtime</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mt-1">
            Select a chat on the left or start a new 1-to-1 or group conversation to share messages and documents in real time.
          </p>
        </div>
      )}

      {activeConv && drawerTab && (
        <RightDrawer
          tab={drawerTab}
          conversation={activeConv}
          currentUser={user}
          onClose={() => setDrawerTab(null)}
          onConversationUpdated={(updated) =>
            setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
          }
        />
      )}

      {modal === 'direct' && (
        <NewDirectModal onClose={() => setModal(null)} onCreated={upsertAndSelect} />
      )}
      {modal === 'group' && (
        <NewGroupModal onClose={() => setModal(null)} onCreated={upsertAndSelect} />
      )}
      {modal === 'api' && <DeveloperAPIModal onClose={() => setModal(null)} />}
      {modal === 'profile' && (
        <ProfileModal
          user={user}
          theme={theme}
          onToggleTheme={setTheme}
          onUserUpdated={setUser}
          onClose={() => setModal(null)}
        />
      )}
      {forwardMsgIds && (
        <ForwardModal
          currentUser={user}
          conversations={conversations}
          messageIds={forwardMsgIds}
          onClose={() => setForwardMsgIds(null)}
          onForwarded={(targetIds) => {
            setForwardMsgIds(null);
            if (targetIds.length === 1) {
              void selectConversation(targetIds[0]);
            }
          }}
        />
      )}
    </div>
  );
}
export default App;

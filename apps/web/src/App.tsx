import { useCallback, useEffect, useState } from 'react';
import { BookOpen, CircleDot, KeyRound, Megaphone, MessageSquare, Moon, ShieldCheck, Sun, Users } from 'lucide-react';
import type { Conversation, Message, SocketStatus, User } from '@funtime/shared';
import { apiClient, saveAuthToken, wsSocket } from './lib/funtime';
import { applyTheme, getInitialTheme, type ThemeMode } from './lib/theme';
import { AdminApiDocsPage } from './components/AdminApiDocsPage';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { ChatSidebar } from './components/ChatSidebar';
import { ChatWindow } from './components/ChatWindow';
import { RightDrawer } from './components/RightDrawer';
import { AdminMembersModal, DeveloperAPIModal, NewBroadcastModal, NewDirectModal, NewGroupModal } from './components/Modals';
import { ProfileModal } from './components/ProfileModal';
import { ForwardModal } from './components/ForwardModal';
import { StatusModal } from './components/StatusModal';

function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    const aPin = a.is_pinned ? 1 : 0;
    const bPin = b.is_pinned ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;
    if (aPin && bPin) {
      const pDiff = Date.parse(b.pinned_at ?? '') - Date.parse(a.pinned_at ?? '');
      if (!Number.isNaN(pDiff) && pDiff !== 0) return pDiff;
    }
    const aMs = Date.parse(a.last_message_at ?? a.created_at) || 0;
    const bMs = Date.parse(b.last_message_at ?? b.created_at) || 0;
    return bMs - aMs || b.id - a.id;
  });
}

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
  const [modal, setModal] = useState<
    'direct' | 'group' | 'broadcast' | 'status' | 'api' | 'api_docs' | 'profile' | 'admin_members' | null
  >(null);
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
          const isViewingActive =
            msg.conversation_id === activeId && !document.hidden;
          if (!isViewingActive && user && msg.sender_id !== user.id) {
            updated.unread_count += 1;
          }
          const next = prev.filter((c) => c.id !== msg.conversation_id);
          return sortConversations([updated, ...next]);
        });

        if (
          msg.conversation_id === activeId &&
          !document.hidden &&
          user &&
          msg.sender_id !== user.id
        ) {
          wsSocket.sendMarkRead(msg.conversation_id, msg.id);
        } else if (user && msg.sender_id !== user.id) {
          // Play soft WebAudio notification ping + show Desktop/Browser Notification
          try {
            const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (Ctx) {
              const ctx = new Ctx();
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = 'sine';
              osc.frequency.setValueAtTime(880, ctx.currentTime);
              gain.gain.setValueAtTime(0.06, ctx.currentTime);
              gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
              osc.connect(gain);
              gain.connect(ctx.destination);
              osc.start();
              osc.stop(ctx.currentTime + 0.18);
            }
          } catch {
            // Audio context may be blocked prior to user gesture
          }
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            const body =
              msg.body ||
              (msg.type === 'audio' ? 'Sent a voice note' : msg.attachment?.file_name || 'Sent an attachment');
            const notif = new Notification(msg.sender_name, {
              body,
              tag: `funtime-${msg.conversation_id}`,
            });
            notif.onclick = () => {
              window.focus();
              void selectConversation(msg.conversation_id);
              notif.close();
            };
          }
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
          prev.map((c) => {
            const lastMs = c.last_message_at ? Date.parse(c.last_message_at) : 0;
            const offlineAt = new Date(
              Math.max(Date.now(), Number.isNaN(lastMs) ? 0 : lastMs),
            ).toISOString();
            return {
              ...c,
              members: c.members.map((m) =>
                m.user_id === ev.user_id ? { ...m, online: false, last_seen_at: offlineAt } : m,
              ),
            };
          }),
        );
      }),
      wsSocket.on('conversation.updated', (updated) => {
        if (!updated?.id) return;
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === updated.id);
          if (!exists) return sortConversations([updated, ...prev]);
          return sortConversations(prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
        });
      }),
      wsSocket.on('conversation.removed', (ev) => {
        if (!ev?.conversation_id) return;
        setConversations((prev) => prev.filter((c) => c.id !== ev.conversation_id));
        setActiveId((cur) => (cur === ev.conversation_id ? null : cur));
      }),
    ];

    return () => {
      for (const u of unsubs) u();
    };
  }, [activeId, user, loadConversations, handleMessageUpdated, handleMessagesDeleted]);

  useEffect(() => {
    if (!activeId || !user) return;
    const convId = activeId;

    const markActiveReadIfVisible = () => {
      if (document.hidden) return;
      const msgs = messagesByConv[convId] ?? [];
      if (msgs.length === 0) return;
      const lastMsg = msgs[msgs.length - 1];
      const active = conversations.find((c) => c.id === convId);
      const myLastRead =
        active?.members.find((m) => m.user_id === user.id)?.last_read_message_id ?? 0;
      if (lastMsg.sender_id !== user.id && lastMsg.id > myLastRead) {
        wsSocket.sendMarkRead(convId, lastMsg.id);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c)),
        );
      }
    };

    document.addEventListener('visibilitychange', markActiveReadIfVisible);
    window.addEventListener('focus', markActiveReadIfVisible);
    return () => {
      document.removeEventListener('visibilitychange', markActiveReadIfVisible);
      window.removeEventListener('focus', markActiveReadIfVisible);
    };
  }, [activeId, user, messagesByConv, conversations]);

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
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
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
    setConversations((prev) => sortConversations([conv, ...prev.filter((c) => c.id !== conv.id)]));
    setModal(null);
    void selectConversation(conv.id);
  }

  async function handlePinConversation(convId: number, pinned: boolean) {
    await apiClient.pinConversation(convId, pinned);
    const nowIso = new Date().toISOString();
    setConversations((prev) =>
      sortConversations(
        prev.map((c) =>
          c.id === convId ? { ...c, is_pinned: pinned, pinned_at: pinned ? nowIso : null } : c,
        ),
      ),
    );
  }

  async function handleDeleteConversation(convId: number) {
    await apiClient.deleteConversation(convId);
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    setMessagesByConv((prev) => {
      const next = { ...prev };
      delete next[convId];
      return next;
    });
    if (activeId === convId) {
      setActiveId(null);
      setDrawerTab(null);
    }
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
      <div className="h-screen flex items-center justify-center bg-[#efeae2] dark:bg-[#0b141a] text-[#667781] dark:text-[#8696a0] text-sm">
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
  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);
  const railStatusDot =
    socketStatus === 'connected'
      ? 'bg-emerald-500'
      : socketStatus === 'connecting'
        ? 'bg-amber-400'
        : 'bg-rose-400';

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#efeae2] dark:bg-[#0b141a] text-[#111b21] dark:text-[#e9edef]">
      {/* WhatsApp Web Left Activity Rail (Desktop md+) */}
      <nav className="hidden md:flex flex-col items-center justify-between w-[62px] shrink-0 py-3 bg-[#f0f2f5] dark:bg-[#202c33] border-r border-slate-200 dark:border-slate-800">
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            title="Chats"
            onClick={() => setModal(null)}
            className={`relative w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
              modal === null
                ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]'
                : 'text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            {totalUnread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 px-1 min-w-[17px] h-[17px] rounded-full bg-[#25d366] text-white text-[10px] font-bold flex items-center justify-center">
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </button>

          {user.role !== 'member' && (
            <>
              <button
                type="button"
                title="Status Updates"
                onClick={() => setModal('status')}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                  modal === 'status'
                    ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]'
                    : 'text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <CircleDot className="w-5 h-5" />
              </button>

              <button
                type="button"
                title="New Group"
                onClick={() => setModal('group')}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                  modal === 'group'
                    ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]'
                    : 'text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <Users className="w-5 h-5" />
              </button>

              <button
                type="button"
                title="Broadcast Lists (1-to-1)"
                onClick={() => setModal('broadcast')}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                  modal === 'broadcast'
                    ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]'
                    : 'text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <Megaphone className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        <div className="flex flex-col items-center gap-2">
          {user.role === 'admin' && (
            <button
              type="button"
              title="Add & Manage Members"
              onClick={() => setModal('admin_members')}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                modal === 'admin_members'
                  ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]'
                  : 'text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 hover:text-amber-500 transition cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>

          {user.role !== 'member' && (
            <>
              <button
                type="button"
                title="API Docs & Examples"
                onClick={() => setModal(modal === 'api_docs' ? null : 'api_docs')}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                  modal === 'api_docs'
                    ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]'
                    : 'text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <BookOpen className="w-5 h-5" />
              </button>

              <button
                type="button"
                title="Developer API & Webhooks"
                onClick={() => setModal('api')}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                  modal === 'api'
                    ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]'
                    : 'text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <KeyRound className="w-5 h-5" />
              </button>

              <button
                type="button"
                title={`${user.display_name} (@${user.username}) · Profile`}
                onClick={() => setModal('profile')}
                className="relative p-0.5 rounded-full hover:ring-2 hover:ring-[#00a884] transition cursor-pointer"
              >
                <Avatar label={user.display_name} avatarUrl={user.avatar_url} size="sm" />
                <span
                  title={`Connection: ${socketStatus}`}
                  className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-[#f0f2f5] dark:ring-[#202c33] ${railStatusDot}`}
                />
              </button>
            </>
          )}
        </div>
      </nav>

      <div className={`${activeConv || modal === 'api_docs' ? 'hidden md:flex' : 'flex'} w-full md:w-auto h-full`}>
        <ChatSidebar
          currentUser={user}
          conversations={conversations}
          activeId={activeId}
          socketStatus={socketStatus}
          theme={theme}
          onToggleTheme={setTheme}
          onSelect={(id) => {
            if (modal === 'api_docs') setModal(null);
            void selectConversation(id);
          }}
          onOpenNewDirect={() => setModal('direct')}
          onOpenNewGroup={() => setModal('group')}
          onOpenNewBroadcast={() => setModal('broadcast')}
          onOpenStatuses={() => setModal('status')}
          onPinConversation={(id, pinned) => void handlePinConversation(id, pinned)}
          onDeleteConversation={(id) => void handleDeleteConversation(id)}
          onOpenDevAPI={() => setModal('api')}
          onOpenApiDocs={() => setModal('api_docs')}
          onOpenProfile={() => setModal('profile')}
          onOpenAdminMembers={() => setModal('admin_members')}
          onLogout={handleLogout}
        />
      </div>

      {modal === 'api_docs' && user.role !== 'member' ? (
        <AdminApiDocsPage
          currentUser={user}
          onBack={() => setModal(null)}
          onOpenKeysModal={() => setModal('api')}
        />
      ) : activeConv ? (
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
          onOpenDrawer={(tab) => {
            if (user.role === 'member' && (tab === 'members' || tab === 'vault')) return;
            setDrawerTab((prev) => (prev === tab ? null : tab));
          }}
          onPinConversation={(id, pinned) => void handlePinConversation(id, pinned)}
          onDeleteConversation={(id) => void handleDeleteConversation(id)}
        />
      ) : (
        <div className="hidden md:flex flex-1 flex-col items-center justify-center text-center p-8 bg-[#f0f2f5] dark:bg-[#222e35] text-[#667781] dark:text-[#8696a0] border-b-[6px] border-[#00a884]">
          <div className="h-16 w-16 rounded-2xl bg-[#00a884]/15 border border-[#00a884]/25 flex items-center justify-center text-[#008069] dark:text-[#00a884] mb-4">
            <MessageSquare className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-semibold text-[#111b21] dark:text-[#e9edef]">Welcome to Funtime</h2>
          <p className="text-sm text-[#667781] dark:text-[#8696a0] max-w-sm mt-1">
            Select a chat on the left or start a new 1-to-1 or group conversation to share messages and documents in real time.
          </p>
        </div>
      )}

      {modal !== 'api_docs' &&
        activeConv &&
        drawerTab &&
        !(user.role === 'member' && (drawerTab === 'members' || drawerTab === 'vault')) && (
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
      {modal === 'broadcast' && (
        <NewBroadcastModal onClose={() => setModal(null)} onCreated={upsertAndSelect} />
      )}
      {modal === 'status' && (
        <StatusModal currentUser={user} onClose={() => setModal(null)} />
      )}
      {modal === 'api' && (
        <DeveloperAPIModal onClose={() => setModal(null)} onOpenApiDocs={() => setModal('api_docs')} />
      )}
      {modal === 'profile' && user.role !== 'member' && (
        <ProfileModal
          user={user}
          theme={theme}
          onToggleTheme={setTheme}
          onUserUpdated={setUser}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'admin_members' && user.role === 'admin' && (
        <AdminMembersModal onClose={() => setModal(null)} onOpenApiDocs={() => setModal('api_docs')} />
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

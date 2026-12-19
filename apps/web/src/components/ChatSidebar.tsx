import { useEffect, useRef, useState, type TouchEvent } from 'react';
import {
  BookOpen,
  ChevronDown,
  CircleDot,
  FileText,
  KeyRound,
  LogOut,
  Megaphone,
  MessageSquarePlus,
  Moon,
  MoreVertical,
  Pin,
  PinOff,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import {
  formatTime,
  getConversationTitle,
  getPeerMember,
  type Conversation,
  type SocketStatus,
  type User,
} from '@funtime/shared';
import type { ThemeMode } from '../lib/theme';
import { Avatar } from './Avatar';
import { MessageReceipt } from './MessageReceipt';

interface ChatSidebarProps {
  currentUser: User;
  conversations: Conversation[];
  activeId: number | null;
  socketStatus: SocketStatus;
  theme: ThemeMode;
  onToggleTheme: (next: ThemeMode) => void;
  onSelect: (convId: number) => void;
  onOpenNewDirect: () => void;
  onOpenNewGroup: () => void;
  onOpenNewBroadcast: () => void;
  onOpenStatuses: () => void;
  onPinConversation: (convId: number, pinned: boolean) => void;
  onDeleteConversation: (convId: number) => void;
  onOpenDevAPI: () => void;
  onOpenApiDocs: () => void;
  onOpenProfile: () => void;
  onOpenAdminMembers: () => void;
  onLogout: () => void;
}

export function ChatSidebar({
  currentUser,
  conversations,
  activeId,
  socketStatus,
  theme,
  onToggleTheme,
  onSelect,
  onOpenNewDirect,
  onOpenNewGroup,
  onOpenNewBroadcast,
  onOpenStatuses,
  onPinConversation,
  onDeleteConversation,
  onOpenDevAPI,
  onOpenApiDocs,
  onOpenProfile,
  onOpenAdminMembers,
  onLogout,
}: ChatSidebarProps) {
  const isMember = currentUser.role === 'member';
  const isAdmin = currentUser.role === 'admin';
  const [filter, setFilter] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'unread' | 'direct' | 'group' | 'broadcast'>('all');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [rowMenuConvId, setRowMenuConvId] = useState<number | null>(null);
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<Conversation | null>(null);

  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ convId: number; x: number; y: number } | null>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
      setRowMenuConvId(null);
    }
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  const filtered = conversations.filter((c) => {
    if (kindFilter === 'unread' && c.unread_count === 0) return false;
    if (kindFilter !== 'all' && kindFilter !== 'unread' && c.type !== kindFilter) return false;
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return getConversationTitle(c, currentUser.id).toLowerCase().includes(q);
  });

  const statusDot =
    socketStatus === 'connected'
      ? 'bg-emerald-500'
      : socketStatus === 'connecting'
        ? 'bg-amber-400'
        : 'bg-rose-400';

  return (
    <aside className="w-full md:w-[340px] lg:w-[390px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111b21] flex flex-col h-full">
      {/* WhatsApp Web Clean Sidebar Header */}
      <div className="h-[60px] px-4 border-b border-slate-200/80 dark:border-slate-800 bg-[#f0f2f5] dark:bg-[#202c33] md:bg-white md:dark:bg-[#111b21] flex items-center justify-between gap-2 shrink-0">
        {/* Desktop title / Mobile user identity */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenProfile}
            title="Profile & Settings"
            className="md:hidden relative shrink-0 cursor-pointer"
          >
            <Avatar label={currentUser.display_name} avatarUrl={currentUser.avatar_url} size="sm" />
            <span
              title={`WebSocket: ${socketStatus}`}
              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${statusDot}`}
            />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg md:text-[21px] font-bold tracking-tight text-[#111b21] dark:text-[#e9edef] leading-tight truncate">
              Chats
            </h1>
            <p className="md:hidden text-[11px] text-[#667781] dark:text-[#8696a0] truncate">
              @{currentUser.username}
            </p>
          </div>
        </div>

        {/* Clean Spaced Action Icons (New Chat + Mobile Status + Overflow Menu) */}
        <div className="flex items-center gap-1 shrink-0" ref={headerMenuRef}>
          {!isMember && (
            <button
              type="button"
              title="Status Updates"
              onClick={onOpenStatuses}
              className="md:hidden w-9 h-9 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <CircleDot className="w-[19px] h-[19px]" />
            </button>
          )}

          {!isMember && (
            <button
              type="button"
              title="New Chat"
              onClick={onOpenNewDirect}
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <MessageSquarePlus className="w-[19px] h-[19px]" />
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              title="Menu"
              onClick={(e) => {
                e.stopPropagation();
                setHeaderMenuOpen((o) => !o);
              }}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                headerMenuOpen
                  ? 'bg-black/10 dark:bg-white/15 text-[#111b21] dark:text-white'
                  : 'text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <MoreVertical className="w-[19px] h-[19px]" />
            </button>

            {headerMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-11 z-40 w-56 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#233138] py-1.5 shadow-xl text-[13px] text-[#111b21] dark:text-[#e9edef]"
              >
                {!isMember && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onOpenNewGroup();
                      }}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                    >
                      <Users className="w-4 h-4 text-[#54656f] dark:text-[#aebac1]" />
                      New group
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onOpenNewBroadcast();
                      }}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                    >
                      <Megaphone className="w-4 h-4 text-[#54656f] dark:text-[#aebac1]" />
                      New broadcast list
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onOpenStatuses();
                      }}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                    >
                      <CircleDot className="w-4 h-4 text-[#00a884]" />
                      Status updates
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onOpenProfile();
                      }}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                    >
                      <UserCog className="w-4 h-4 text-[#54656f] dark:text-[#aebac1]" />
                      Profile &amp; settings
                    </button>
                  </>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onOpenAdminMembers();
                    }}
                    className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#00a884]" />
                    Add &amp; Manage Members
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    onToggleTheme(theme === 'dark' ? 'light' : 'dark');
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Moon className="w-4 h-4 text-[#54656f]" />
                  )}
                  {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                </button>
                {!isMember && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onOpenDevAPI();
                      }}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                    >
                      <KeyRound className="w-4 h-4 text-[#54656f] dark:text-[#aebac1]" />
                      Developer API Keys
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onOpenApiDocs();
                      }}
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                    >
                      <BookOpen className="w-4 h-4 text-[#00a884]" />
                      API Docs &amp; Examples
                    </button>
                  </>
                )}
                <div className="my-1 border-t border-slate-200 dark:border-slate-700/70" />
                <button
                  type="button"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full px-4 py-2.5 flex items-center gap-3 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer text-left"
                >
                  <LogOut className="w-4 h-4" />
                  Log out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* WhatsApp Search Input & Filter Pills */}
      <div className="px-3 py-2.5 border-b border-slate-200/70 dark:border-slate-800/70 space-y-2 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-[#54656f] dark:text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search or start new chat"
            className="w-full rounded-lg bg-[#f0f2f5] dark:bg-[#202c33] pl-10 pr-3 py-1.5 text-[13px] text-[#111b21] dark:text-[#e9edef] placeholder-[#667781] dark:placeholder-[#8696a0] focus:outline-none focus:ring-1 focus:ring-[#00a884]"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {([
            ['all', 'All'],
            ['unread', 'Unread'],
            ['direct', '1-to-1'],
            ['group', 'Groups'],
            ['broadcast', 'Broadcasts'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setKindFilter(key)}
              className={`px-3 py-1 rounded-full text-[12px] font-medium whitespace-nowrap transition cursor-pointer ${
                kindFilter === key
                  ? 'bg-[#d9fdd3] text-[#008069] dark:bg-[#0a332c] dark:text-[#00a884]'
                  : 'bg-[#f0f2f5] dark:bg-[#202c33] text-[#54656f] dark:text-[#8696a0] hover:bg-[#e9edef] dark:hover:bg-[#2a3942]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100/80 dark:divide-slate-800/50">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-xs text-[#667781] dark:text-[#8696a0]">
              No conversations found.
            </p>
            {!isMember && (
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={onOpenNewDirect}
                  className="px-3.5 py-1.5 rounded-full bg-[#00a884] hover:bg-[#008f72] text-xs font-semibold text-white cursor-pointer"
                >
                  New Chat
                </button>
                <button
                  type="button"
                  onClick={onOpenNewGroup}
                  className="px-3.5 py-1.5 rounded-full bg-[#f0f2f5] dark:bg-[#202c33] hover:bg-[#e9edef] dark:hover:bg-[#2a3942] text-xs font-semibold text-[#111b21] dark:text-[#e9edef] cursor-pointer"
                >
                  New Group
                </button>
              </div>
            )}
          </div>
        ) : (
          filtered.map((conv) => {
            const title = getConversationTitle(conv, currentUser.id);
            const peer = getPeerMember(conv, currentUser.id);
            const isOnline = conv.type === 'direct' ? Boolean(peer?.online) : false;
            const isActive = conv.id === activeId;
            const lastMsg = conv.last_message;
            const avatarUrl = conv.type === 'direct' ? peer?.avatar_url : conv.avatar_url;
            const rowMenuOpen = rowMenuConvId === conv.id;

            function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
              if (e.touches.length !== 1) return;
              swipeStartRef.current = {
                convId: conv.id,
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            }

            function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
              if (isMember) return;
              const start = swipeStartRef.current;
              swipeStartRef.current = null;
              if (!start || start.convId !== conv.id || e.changedTouches.length !== 1) return;
              const dx = e.changedTouches[0].clientX - start.x;
              const dy = Math.abs(e.changedTouches[0].clientY - start.y);
              if (dy > 32) return;
              if (dx > 64) {
                onPinConversation(conv.id, !conv.is_pinned);
              } else if (dx < -64) {
                setConfirmDeleteConv(conv);
              }
            }

            return (
              <div
                key={conv.id}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                className={`group w-full px-3.5 py-3 flex items-center gap-3 transition relative ${
                  isActive
                    ? 'bg-[#f0f2f5] dark:bg-[#2a3942]'
                    : 'hover:bg-[#f5f6f6] dark:hover:bg-[#202c33]/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Avatar
                    label={title}
                    avatarUrl={avatarUrl}
                    isGroup={conv.type === 'group' || conv.type === 'broadcast'}
                    online={isOnline}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15px] font-medium text-[#111b21] dark:text-[#e9edef] truncate flex items-center gap-1.5">
                        {conv.type === 'broadcast' && (
                          <Megaphone className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
                        )}
                        <span className="truncate">{title}</span>
                      </span>
                      <span
                        className={`text-[11px] shrink-0 ${
                          conv.unread_count > 0
                            ? 'text-[#00a884] font-semibold'
                            : 'text-[#667781] dark:text-[#8696a0]'
                        }`}
                      >
                        {formatTime(lastMsg?.created_at ?? conv.last_message_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-[13px] text-[#667781] dark:text-[#8696a0] truncate flex items-center gap-1">
                        {lastMsg ? (
                          <>
                            {lastMsg.sender_id === currentUser.id && (
                              <MessageReceipt
                                message={lastMsg}
                                conversation={conv}
                                currentUserId={currentUser.id}
                                variant="sidebar"
                              />
                            )}
                            {lastMsg.attachment && (
                              <FileText className="w-3 h-3 text-[#00a884] shrink-0" />
                            )}
                            <span className="truncate">
                              {conv.type === 'group' ? `${lastMsg.sender_name}: ` : ''}
                              {lastMsg.body ||
                                (lastMsg.type === 'audio' ? 'Voice note' : lastMsg.attachment?.file_name) ||
                                'Attachment'}
                            </span>
                          </>
                        ) : (
                          <span className="italic opacity-75">
                            {conv.type === 'broadcast' ? 'Broadcast list (1-to-1)' : 'No messages yet'}
                          </span>
                        )}
                      </p>

                      <div className="flex items-center gap-1 shrink-0">
                        {conv.is_pinned && (
                          <Pin className="w-3.5 h-3.5 text-[#667781] dark:text-[#8696a0]" />
                        )}
                        {conv.unread_count > 0 && (
                          <span className="px-1.5 min-w-[20px] h-5 flex items-center justify-center rounded-full bg-[#25d366] dark:bg-[#00a884] text-white dark:text-[#111b21] text-[11px] font-bold">
                            {conv.unread_count}
                          </span>
                        )}
                        {/* WhatsApp Row Chevron Dropdown */}
                        {!isMember && (
                        <div className="relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRowMenuConvId(rowMenuOpen ? null : conv.id);
                            }}
                            title="Chat options"
                            className={`p-0.5 rounded-full text-[#667781] dark:text-[#8696a0] hover:text-[#111b21] dark:hover:text-white transition cursor-pointer ${
                              rowMenuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                            }`}
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>

                          {rowMenuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 bottom-6 z-40 w-44 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#233138] py-1 shadow-xl text-xs text-[#111b21] dark:text-[#e9edef]"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setRowMenuConvId(null);
                                  onPinConversation(conv.id, !conv.is_pinned);
                                }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                              >
                                {conv.is_pinned ? (
                                  <PinOff className="w-3.5 h-3.5 text-[#54656f] dark:text-[#aebac1]" />
                                ) : (
                                  <Pin className="w-3.5 h-3.5 text-[#00a884]" />
                                )}
                                {conv.is_pinned ? 'Unpin chat' : 'Pin chat'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRowMenuConvId(null);
                                  setConfirmDeleteConv(conv);
                                }}
                                className="w-full px-3.5 py-2 flex items-center gap-2.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer text-left"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete chat
                              </button>
                            </div>
                          )}
                        </div>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              </div>
            );
          })
        )}
      </div>

      {confirmDeleteConv && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Delete &ldquo;{getConversationTitle(confirmDeleteConv, currentUser.id)}&rdquo;?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {confirmDeleteConv.type === 'broadcast'
                ? 'This broadcast list will be deleted. Previously sent 1-to-1 messages stay in chats.'
                : 'This clears and removes this chat from your list.'}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteConv(null)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = confirmDeleteConv.id;
                  setConfirmDeleteConv(null);
                  onDeleteConversation(id);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

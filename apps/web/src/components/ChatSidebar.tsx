import { useState } from 'react';
import {
  FileText,
  KeyRound,
  LogOut,
  MessageSquarePlus,
  Moon,
  Search,
  Sun,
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
  onOpenDevAPI: () => void;
  onOpenProfile: () => void;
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
  onOpenDevAPI,
  onOpenProfile,
  onLogout,
}: ChatSidebarProps) {
  const [filter, setFilter] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'direct' | 'group'>('all');

  const filtered = conversations.filter((c) => {
    if (kindFilter !== 'all' && c.type !== kindFilter) return false;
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
    <aside className="w-full md:w-80 lg:w-96 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full">
      {/* Top User Bar */}
      <div className="px-3.5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenProfile}
          title="Open Profile & Settings"
          className="flex items-center gap-2.5 min-w-0 text-left rounded-xl p-1 -ml-1 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition cursor-pointer"
        >
          <div className="relative shrink-0">
            <Avatar label={currentUser.display_name} avatarUrl={currentUser.avatar_url} size="sm" />
            <span
              title={`WebSocket: ${socketStatus}`}
              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${statusDot}`}
            />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {currentUser.display_name}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              @{currentUser.username}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Profile & Settings"
            onClick={onOpenProfile}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            <UserCog className="w-4 h-4" />
          </button>
          <button
            type="button"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            onClick={() => onToggleTheme(theme === 'dark' ? 'light' : 'dark')}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-amber-500 transition cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            title="New 1-to-1 Chat"
            onClick={onOpenNewDirect}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="New Group Chat"
            onClick={onOpenNewGroup}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            <Users className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Developer API & Webhooks"
            onClick={onOpenDevAPI}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-600 dark:hover:text-emerald-400 transition cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Sign Out"
            onClick={onLogout}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-rose-500 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter & Tabs */}
      <div className="p-3 border-b border-slate-200/80 dark:border-slate-800/70 space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search chats or groups..."
            className="w-full rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <div className="flex gap-1.5">
          {([
            ['all', 'All'],
            ['direct', '1-to-1'],
            ['group', 'Groups'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setKindFilter(key)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                kindFilter === key
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/50">
        {filtered.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <p className="text-xs text-slate-500">
              No conversations found. Start a 1-to-1 or group chat:
            </p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={onOpenNewDirect}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
              >
                New 1-to-1
              </button>
              <button
                type="button"
                onClick={onOpenNewGroup}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                New Group
              </button>
            </div>
          </div>
        ) : (
          filtered.map((conv) => {
            const title = getConversationTitle(conv, currentUser.id);
            const peer = getPeerMember(conv, currentUser.id);
            const isOnline = conv.type === 'direct' ? Boolean(peer?.online) : false;
            const isActive = conv.id === activeId;
            const lastMsg = conv.last_message;

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelect(conv.id)}
                className={`w-full text-left px-4 py-3 flex items-center gap-3 transition relative cursor-pointer ${
                  isActive
                    ? 'bg-emerald-50/90 dark:bg-slate-800/90'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-emerald-500" />
                )}
                <Avatar
                  label={title}
                  avatarUrl={peer?.avatar_url}
                  isGroup={conv.type === 'group'}
                  online={isOnline}
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {title}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {formatTime(lastMsg?.created_at ?? conv.last_message_at)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                      {lastMsg ? (
                        <>
                          {lastMsg.attachment && (
                            <FileText className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                          <span className="truncate">
                            {conv.type === 'group' ? `${lastMsg.sender_name}: ` : ''}
                            {lastMsg.body || lastMsg.attachment?.file_name || 'Attachment'}
                          </span>
                        </>
                      ) : (
                        <span className="italic text-slate-400 dark:text-slate-500">
                          No messages yet
                        </span>
                      )}
                    </p>
                    {conv.unread_count > 0 && (
                      <span className="px-1.5 py-0.5 min-w-[20px] text-center rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                        {conv.unread_count}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}

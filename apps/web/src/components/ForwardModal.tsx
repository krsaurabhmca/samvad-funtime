import { useState } from 'react';
import { Check, Forward, Search, X } from 'lucide-react';
import {
  getConversationTitle,
  getPeerMember,
  type Conversation,
  type User,
} from '@funtime/shared';
import { apiClient } from '../lib/funtime';
import { Avatar } from './Avatar';

interface ForwardModalProps {
  currentUser: User;
  conversations: Conversation[];
  messageIds: number[];
  onClose: () => void;
  onForwarded: (targetConvIds: number[]) => void;
}

export function ForwardModal({
  currentUser,
  conversations,
  messageIds,
  onClose,
  onForwarded,
}: ForwardModalProps) {
  const [query, setQuery] = useState('');
  const [selectedConvIds, setSelectedConvIds] = useState<number[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = conversations.filter((c) =>
    getConversationTitle(c, currentUser.id).toLowerCase().includes(query.trim().toLowerCase()),
  );

  function toggleConv(id: number) {
    setSelectedConvIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function handleForward() {
    if (selectedConvIds.length === 0 || messageIds.length === 0 || sending) return;
    setSending(true);
    setError(null);
    try {
      await apiClient.forwardMessages(messageIds, selectedConvIds);
      onForwarded(selectedConvIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to forward');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Forward {messageIds.length > 1 ? `${messageIds.length} Messages` : 'Message'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Choose one or more chats or groups
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative mb-3">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search destination chats..."
            className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5">
          {filtered.map((conv) => {
            const title = getConversationTitle(conv, currentUser.id);
            const peer = getPeerMember(conv, currentUser.id);
            const selected = selectedConvIds.includes(conv.id);

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => toggleConv(conv.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition cursor-pointer ${
                  selected
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500/50'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    label={title}
                    avatarUrl={peer?.avatar_url}
                    isGroup={conv.type === 'group'}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {conv.type === 'group' ? `Group · ${conv.members.length} members` : 'Direct chat'}
                    </p>
                  </div>
                </div>

                <div
                  className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 ${
                    selected
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5" />}
                </div>
              </button>
            );
          })}
        </div>

        {error && (
          <p className="mt-2.5 text-xs text-rose-600 dark:text-rose-400">{error}</p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedConvIds.length === 0 || sending}
            onClick={() => void handleForward()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Forward className="w-3.5 h-3.5" />
            {sending
              ? 'Forwarding...'
              : `Forward (${selectedConvIds.length})`}
          </button>
        </div>
      </div>
    </div>
  );
}

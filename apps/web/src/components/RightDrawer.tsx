import { useEffect, useState } from 'react';
import { Download, FileText, Image as ImageIcon, Search, Trash2, UserPlus, X } from 'lucide-react';
import {
  formatFileSize,
  formatTime,
  type Conversation,
  type Message,
  type User,
  type VaultDocument,
} from '@funtime/shared';
import { apiClient } from '../lib/funtime';
import { Avatar } from './Avatar';

interface RightDrawerProps {
  tab: 'vault' | 'members' | 'search';
  conversation: Conversation;
  currentUser: User;
  onClose: () => void;
  onConversationUpdated: (conv: Conversation) => void;
}

export function RightDrawer({
  tab,
  conversation,
  currentUser,
  onClose,
  onConversationUpdated,
}: RightDrawerProps) {
  const [vaultKind, setVaultKind] = useState<'all' | 'document' | 'image'>('all');
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Message[]>([]);

  const [memberSearch, setMemberSearch] = useState('');
  const [userCandidates, setUserCandidates] = useState<User[]>([]);

  const isAdmin =
    conversation.members.find((m) => m.user_id === currentUser.id)?.role === 'admin';

  useEffect(() => {
    if (tab !== 'vault') return;
    setLoadingDocs(true);
    apiClient
      .listConversationDocuments(conversation.id, vaultKind === 'all' ? undefined : vaultKind)
      .then(setDocs)
      .finally(() => setLoadingDocs(false));
  }, [tab, conversation.id, vaultKind]);

  useEffect(() => {
    if (tab !== 'search') return;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void apiClient.searchMessages(conversation.id, q).then(setSearchResults);
    }, 250);
    return () => clearTimeout(timer);
  }, [tab, conversation.id, searchQuery]);

  useEffect(() => {
    if (tab !== 'members' || !isAdmin) return;
    const q = memberSearch.trim();
    if (!q) {
      setUserCandidates([]);
      return;
    }
    const timer = setTimeout(() => {
      void apiClient.searchUsers(q).then((list) => {
        const existing = new Set(conversation.members.map((m) => m.user_id));
        setUserCandidates(list.filter((u) => !existing.has(u.id)));
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [tab, isAdmin, memberSearch, conversation.members]);

  async function handleAddMember(userId: number) {
    const updated = await apiClient.addGroupMember(conversation.id, userId);
    onConversationUpdated(updated);
    setMemberSearch('');
    setUserCandidates([]);
  }

  async function handleRemoveMember(userId: number) {
    await apiClient.removeGroupMember(conversation.id, userId);
    const updated = await apiClient.getConversation(conversation.id);
    onConversationUpdated(updated);
  }

  return (
    <aside className="w-full md:w-80 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full shrink-0">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          {tab === 'vault' ? 'Files Vault' : tab === 'members' ? 'Group Members' : 'Search Chat'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {tab === 'vault' && (
        <>
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-1 bg-slate-50 dark:bg-slate-950/60">
            {(['all', 'document', 'image'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setVaultKind(k)}
                className={`py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                  vaultKind === k
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {k === 'all' ? 'All' : k === 'document' ? 'Docs' : 'Images'}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {loadingDocs ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">Loading shared files...</p>
            ) : docs.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">No files shared in this chat yet.</p>
            ) : (
              docs.map((doc) => (
                <a
                  key={doc.id}
                  href={apiClient.getDocumentUrl(doc.id, true)}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 transition"
                >
                  {doc.mime_type.startsWith('image/') ? (
                    <ImageIcon className="w-5 h-5 text-sky-500 dark:text-sky-400 shrink-0" />
                  ) : (
                    <FileText className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-900 dark:text-white truncate">{doc.file_name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {formatFileSize(doc.size_bytes)} · {doc.sender_name}
                    </p>
                  </div>
                  <Download className="w-4 h-4 text-slate-400 shrink-0" />
                </a>
              ))
            )}
          </div>
        </>
      )}

      {tab === 'search' && (
        <>
          <div className="p-3 border-b border-slate-200 dark:border-slate-800">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search text or filename..."
                className="w-full rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {searchResults.map((m) => (
              <div
                key={m.id}
                className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 text-xs"
              >
                <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">{m.sender_name}</span>
                  <span>{formatTime(m.created_at)}</span>
                </div>
                <p className="text-slate-800 dark:text-slate-200">{m.body || m.attachment?.file_name}</p>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'members' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {isAdmin && (
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Add Member
              </label>
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search username or email..."
                className="w-full rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
              />
              {userCandidates.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => void handleAddMember(u.id)}
                  className="w-full text-left px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex justify-between items-center cursor-pointer"
                >
                  <span className="text-slate-900 dark:text-slate-100">
                    {u.display_name} <span className="text-slate-500 dark:text-slate-400">@{u.username}</span>
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Add</span>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Participants ({conversation.members.length})
            </p>
            {conversation.members.map((m) => (
              <div
                key={m.user_id}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar label={m.display_name} avatarUrl={m.avatar_url} online={m.online} size="sm" />
                  <div className="min-w-0">
                    <p className="text-slate-900 dark:text-white font-medium truncate">{m.display_name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      @{m.username} · {m.role}
                    </p>
                  </div>
                </div>
                {isAdmin && m.user_id !== currentUser.id && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveMember(m.user_id)}
                    className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                    title="Remove member"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}

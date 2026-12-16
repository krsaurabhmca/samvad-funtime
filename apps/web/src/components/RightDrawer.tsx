import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  FileText,
  Image as ImageIcon,
  Lock,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  formatTime,
  isImageAttachment,
  isPdfAttachment,
  type Conversation,
  type Message,
  type User,
  type VaultDocument,
} from '@funtime/shared';
import { apiClient } from '../lib/funtime';
import { Avatar } from './Avatar';
import { MediaPreviewModal, type PreviewMediaItem } from './MediaPreviewModal';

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
  const [contacts, setContacts] = useState<User[]>([]);
  const [userCandidates, setUserCandidates] = useState<User[]>([]);
  const [groupTitle, setGroupTitle] = useState(conversation.title ?? '');
  const [groupDesc, setGroupDesc] = useState(conversation.description ?? '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);
  const iconInputRef = useRef<HTMLInputElement | null>(null);
  const [previewMedia, setPreviewMedia] = useState<PreviewMediaItem | null>(null);

  const isAdmin =
    conversation.members.find((m) => m.user_id === currentUser.id)?.role === 'admin';
  const isBroadcast = conversation.type === 'broadcast';

  useEffect(() => {
    setGroupTitle(conversation.title ?? '');
    setGroupDesc(conversation.description ?? '');
  }, [conversation.id, conversation.title, conversation.description]);

  useEffect(() => {
    if (tab !== 'members' || !isAdmin) return;
    void apiClient.listContacts().then(setContacts);
  }, [tab, isAdmin]);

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
      void apiClient.searchUsers(q, { exact: true }).then((list) => {
        const existing = new Set(conversation.members.map((m) => m.user_id));
        setUserCandidates(list.filter((u) => !existing.has(u.id)));
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [tab, isAdmin, memberSearch, conversation.members]);

  async function handleSaveSettings() {
    if (!groupTitle.trim() || savingSettings) return;
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      const updated = await apiClient.updateConversation(conversation.id, {
        title: groupTitle.trim(),
        description: groupDesc.trim(),
      });
      onConversationUpdated(updated);
      setSettingsMsg('Saved');
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleToggleOnlyAdminsPost() {
    const updated = await apiClient.updateConversation(conversation.id, {
      only_admins_post: !conversation.only_admins_post,
    });
    onConversationUpdated(updated);
  }

  async function handleUploadGroupIcon(file: File) {
    const updated = await apiClient.uploadConversationAvatar(conversation.id, file);
    onConversationUpdated(updated);
    setSettingsMsg('Group icon updated');
  }

  async function handleToggleRole(userId: number, currentRole: 'admin' | 'member') {
    const nextRole = currentRole === 'admin' ? 'member' : 'admin';
    const updated = await apiClient.updateGroupMemberRole(conversation.id, userId, nextRole);
    onConversationUpdated(updated);
  }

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
          {tab === 'vault'
            ? 'Files Vault'
            : tab === 'members'
              ? isBroadcast
                ? 'Broadcast Settings'
                : 'Group Settings'
              : 'Search Chat'}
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
              docs.map((doc) => {
                const isImg = isImageAttachment(doc.mime_type, doc.file_name);
                const isPdf = isPdfAttachment(doc.mime_type, doc.file_name);
                const canPreview = isImg || isPdf;
                return (
                  <div
                    key={doc.id}
                    onClick={() => {
                      if (canPreview) setPreviewMedia(doc);
                    }}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 transition ${
                      canPreview ? 'cursor-pointer' : ''
                    }`}
                  >
                    {isImg ? (
                      <ImageIcon className="w-5 h-5 text-sky-500 dark:text-sky-400 shrink-0" />
                    ) : (
                      <FileText
                        className={`w-5 h-5 shrink-0 ${
                          isPdf ? 'text-rose-500 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                        {doc.file_name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {formatFileSize(doc.size_bytes)} · {doc.sender_name}
                      </p>
                    </div>
                    <a
                      href={apiClient.getDocumentUrl(doc.id, true)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      title="Download"
                      className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-400 shrink-0"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  </div>
                );
              })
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
          {/* Group / Broadcast Icon & Details */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-3">
              <Avatar
                label={conversation.title || 'Group'}
                avatarUrl={conversation.avatar_url}
                isGroup={!isBroadcast}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {conversation.title}
                </p>
                <p className="text-[11px] text-slate-500">
                  {isBroadcast
                    ? `${conversation.members.filter((m) => m.user_id !== currentUser.id).length} recipients`
                    : `${conversation.members.length} participants`}
                </p>
                {isAdmin && (
                  <>
                    <input
                      ref={iconInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadGroupIcon(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => iconInputRef.current?.click()}
                      className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00a884]/15 text-[#008069] dark:text-[#00a884] text-[11px] font-semibold cursor-pointer"
                    >
                      <Camera className="w-3 h-3" /> Change Icon
                    </button>
                  </>
                )}
              </div>
            </div>

            {isAdmin && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <input
                  type="text"
                  value={groupTitle}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  placeholder="Group title"
                  className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
                />
                {!isBroadcast && (
                  <input
                    type="text"
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                    placeholder="Group description"
                    className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
                  />
                )}
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => void handleSaveSettings()}
                    disabled={!groupTitle.trim() || savingSettings}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    {savingSettings ? 'Saving...' : 'Save Info'}
                  </button>
                  {settingsMsg && <span className="text-[11px] text-emerald-600">{settingsMsg}</span>}
                </div>

                {!isBroadcast && (
                  <label className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 cursor-pointer">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                      <Lock className="w-3.5 h-3.5 text-amber-500" />
                      Only Admins Can Post
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(conversation.only_admins_post)}
                      onChange={() => void handleToggleOnlyAdminsPost()}
                      className="accent-emerald-500"
                    />
                  </label>
                )}
              </div>
            )}
          </div>

          {isAdmin && (
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {isBroadcast ? 'Add Recipient' : 'Add Member'}
              </label>
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Exact username or mobile..."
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
              {(() => {
                const existing = new Set(conversation.members.map((m) => m.user_id));
                const quickContacts = contacts.filter((u) => !existing.has(u.id));
                if (quickContacts.length === 0) return null;
                return (
                  <div className="space-y-1 max-h-36 overflow-y-auto pt-1">
                    <p className="text-[11px] text-slate-400">Quick add from chat list:</p>
                    {quickContacts.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => void handleAddMember(u.id)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs flex justify-between items-center cursor-pointer"
                      >
                        <span className="truncate">
                          {u.display_name} <span className="text-slate-400">@{u.username}</span>
                        </span>
                        <span className="text-emerald-600 font-semibold shrink-0">+ Add</span>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isBroadcast
                ? `Recipients (${conversation.members.filter((m) => m.user_id !== currentUser.id).length})`
                : `Participants (${conversation.members.length})`}
            </p>
            {conversation.members
              .filter((m) => !(isBroadcast && m.user_id === currentUser.id))
              .map((m) => (
                <div
                  key={m.user_id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar label={m.display_name} avatarUrl={m.avatar_url} online={m.online} size="sm" />
                    <div className="min-w-0">
                      <p className="text-slate-900 dark:text-white font-medium truncate">{m.display_name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        @{m.username}{!isBroadcast ? ` · ${m.role}` : ''}
                      </p>
                    </div>
                  </div>
                  {isAdmin && m.user_id !== currentUser.id && (
                    <div className="flex items-center gap-1 shrink-0">
                      {!isBroadcast && (
                        <button
                          type="button"
                          onClick={() => void handleToggleRole(m.user_id, m.role)}
                          title={m.role === 'admin' ? 'Remove Admin' : 'Make Admin'}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            m.role === 'admin'
                              ? 'text-emerald-600 hover:bg-emerald-500/10'
                              : 'text-slate-400 hover:text-emerald-600'
                          }`}
                        >
                          {m.role === 'admin' ? (
                            <ShieldOff className="w-3.5 h-3.5" />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(m.user_id)}
                        className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}
      <MediaPreviewModal item={previewMedia} onClose={() => setPreviewMedia(null)} />
    </aside>
  );
}

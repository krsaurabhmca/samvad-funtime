import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CheckSquare,
  CornerUpRight,
  Download,
  FileText,
  FolderOpen,
  Forward,
  Paperclip,
  Pencil,
  Search,
  Send,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import {
  extractFirstUrl,
  formatFileSize,
  formatTime,
  getConversationTitle,
  getPeerMember,
  makeClientMsgId,
  type Conversation,
  type Message,
  type User,
} from '@funtime/shared';
import { apiClient, wsSocket } from '../lib/funtime';
import { Avatar } from './Avatar';
import { LinkifiedText, LinkPreviewCard } from './LinkPreviewCard';

interface ChatWindowProps {
  currentUser: User;
  conversation: Conversation;
  messages: Message[];
  typingUserIds: number[];
  onBackMobile: () => void;
  onMessageSent: (msg: Message) => void;
  onMessageUpdated: (msg: Message) => void;
  onMessagesDeleted: (convId: number, messageIds: number[]) => void;
  onRequestForward: (messageIds: number[]) => void;
  onOpenDrawer: (tab: 'vault' | 'members' | 'search') => void;
}

export function ChatWindow({
  currentUser,
  conversation,
  messages,
  typingUserIds,
  onBackMobile,
  onMessageSent,
  onMessageUpdated,
  onMessagesDeleted,
  onRequestForward,
  onOpenDrawer,
}: ChatWindowProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [uploadName, setUploadName] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<{
    file: File;
    previewUrl: string | null;
    caption: string;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ ids: number[]; bulk: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dismissedDraftUrl, setDismissedDraftUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const draftUrl = extractFirstUrl(text);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const title = getConversationTitle(conversation, currentUser.id);
  const peer = getPeerMember(conversation, currentUser.id);
  const isGroupAdmin =
    conversation.members.find((m) => m.user_id === currentUser.id)?.role === 'admin';

  useEffect(() => {
    setSelectMode(false);
    setSelectedIds([]);
    setEditingMsg(null);
    setConfirmDelete(null);
    setDismissedDraftUrl(null);
    setPendingFile((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setText('');
  }, [conversation.id]);

  useEffect(() => {
    if (!editingMsg) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, conversation.id, editingMsg]);

  const maxPeerReadId = conversation.members
    .filter((m) => m.user_id !== currentUser.id)
    .reduce((max, m) => Math.max(max, m.last_read_message_id), 0);

  const typingNames = typingUserIds
    .filter((id) => id !== currentUser.id)
    .map((id) => conversation.members.find((m) => m.user_id === id)?.display_name || 'Someone');

  function toggleSelected(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds([]);
  }

  function startEditing(m: Message) {
    setEditingMsg(m);
    setText(m.body ?? '');
    setError(null);
    setTimeout(() => inputRef.current?.focus(), 40);
  }

  function cancelEditing() {
    setEditingMsg(null);
    setText('');
  }

  function handleTextChange(val: string) {
    setText(val);
    if (editingMsg) return;
    wsSocket.sendTypingStart(conversation.id);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      wsSocket.sendTypingStop(conversation.id);
    }, 1500);
  }

  async function handleSubmitComposer(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (sending) return;

    if (editingMsg) {
      if (editingMsg.type === 'text' && !trimmed) return;
      setSending(true);
      setError(null);
      try {
        const updated = await apiClient.editMessage(editingMsg.id, trimmed);
        onMessageUpdated(updated);
        cancelEditing();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to edit message');
      } finally {
        setSending(false);
      }
      return;
    }

    if (!trimmed) return;
    setSending(true);
    setError(null);
    wsSocket.sendTypingStop(conversation.id);
    try {
      const msg = await apiClient.sendMessage(conversation.id, {
        body: trimmed,
        type: 'text',
        client_msg_id: makeClientMsgId(),
      });
      setText('');
      onMessageSent(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
    } finally {
      setSending(false);
    }
  }

  function requestDeleteSingle(msgId: number) {
    setConfirmDelete({ ids: [msgId], bulk: false });
  }

  function requestBulkDelete() {
    if (selectedIds.length === 0) return;
    setConfirmDelete({ ids: [...selectedIds], bulk: true });
  }

  async function executeConfirmedDelete() {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      if (confirmDelete.bulk) {
        const res = await apiClient.deleteMessages(conversation.id, confirmDelete.ids);
        onMessagesDeleted(conversation.id, res.deleted_ids);
        exitSelectMode();
      } else {
        const id = confirmDelete.ids[0];
        await apiClient.deleteMessage(id);
        onMessagesDeleted(conversation.id, [id]);
      }
      setConfirmDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete message(s)');
    } finally {
      setDeleting(false);
    }
  }

  function stageFileForConfirmation(file: File) {
    const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    setPendingFile((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { file, previewUrl, caption: text.trim() };
    });
  }

  function cancelPendingFile() {
    setPendingFile((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }

  async function confirmAndSendFile(e: FormEvent) {
    e.preventDefault();
    if (!pendingFile) return;
    const { file, caption, previewUrl } = pendingFile;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPendingFile(null);

    setError(null);
    setUploadName(file.name);
    setUploadPct(0);
    try {
      const res = await apiClient.uploadDocument(
        {
          file,
          conversationId: conversation.id,
          body: caption.trim() || undefined,
          clientMsgId: makeClientMsgId(),
        },
        (pct) => setUploadPct(pct),
      );
      if (text.trim()) setText('');
      if (res.message) onMessageSent(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed');
    } finally {
      setUploadPct(null);
      setUploadName(null);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) stageFileForConfirmation(file);
  }

  const canDeleteSelected = selectedIds.some((id) => {
    const m = messages.find((msg) => msg.id === id);
    return m && (m.sender_id === currentUser.id || isGroupAdmin);
  });

  return (
    <section
      className="flex-1 flex flex-col h-full bg-slate-100 dark:bg-slate-950 relative min-w-0"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      {dragging && (
        <div className="absolute inset-0 z-30 bg-white/90 dark:bg-slate-950/90 border-2 border-dashed border-emerald-500 flex flex-col items-center justify-center gap-2 pointer-events-none">
          <UploadCloud className="w-12 h-12 text-emerald-500" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Drop file to share in {title}
          </p>
        </div>
      )}

      {/* Header or Bulk Selection Bar */}
      {selectMode ? (
        <header className="px-4 py-3 border-b border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={exitSelectMode}
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {selectedIds.length} selected
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => {
                onRequestForward(selectedIds);
                exitSelectMode();
              }}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Forward className="w-3.5 h-3.5" /> Forward
            </button>
            {canDeleteSelected && (
              <button
                type="button"
                onClick={requestBulkDelete}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            )}
          </div>
        </header>
      ) : (
        <header className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <Avatar
              label={title}
              avatarUrl={peer?.avatar_url}
              isGroup={conversation.type === 'group'}
              online={conversation.type === 'direct' ? Boolean(peer?.online) : false}
              size="sm"
            />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">{title}</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {typingNames.length > 0 ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                    {typingNames.join(', ')} typing...
                  </span>
                ) : conversation.type === 'group' ? (
                  `${conversation.members.length} members`
                ) : peer?.online ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">Online</span>
                ) : (
                  `@${peer?.username ?? 'user'}`
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSelectMode(true)}
              title="Select Multiple Messages"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
            >
              <CheckSquare className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onOpenDrawer('search')}
              title="Search Messages"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onOpenDrawer('vault')}
              title="Shared Documents Vault"
              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-slate-800/80 hover:bg-emerald-100 dark:hover:bg-slate-800 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 transition cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              <span className="hidden sm:inline">Files Vault</span>
            </button>
            {conversation.type === 'group' && (
              <button
                type="button"
                onClick={() => onOpenDrawer('members')}
                title="Group Members"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
              >
                <Users className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5 bg-[radial-gradient(rgba(148,163,184,0.16)_1px,transparent_1px)] dark:bg-[radial-gradient(rgba(148,163,184,0.08)_1px,transparent_1px)] [background-size:18px_18px]">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 text-xs gap-2">
            <FileText className="w-9 h-9 text-slate-400 dark:text-slate-700" />
            <p>No messages yet. Say hi or drag &amp; drop any document here to share instantly.</p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender_id === currentUser.id;
            const canDelete = mine || isGroupAdmin;
            const canEdit = mine && m.type !== 'system';
            const isRead = mine && m.id <= maxPeerReadId;
            const isSelected = selectedIds.includes(m.id);
            const att = m.attachment;
            const isImage = att && att.mime_type.startsWith('image/');

            return (
              <div
                key={m.id}
                onClick={() => {
                  if (selectMode) toggleSelected(m.id);
                }}
                className={`group flex items-end gap-2 ${
                  mine ? 'justify-end' : 'justify-start'
                } ${selectMode ? 'cursor-pointer' : ''} ${
                  isSelected ? 'bg-emerald-500/10 -mx-2 px-2 py-1 rounded-2xl' : ''
                }`}
              >
                {selectMode && (
                  <div
                    className={`h-5 w-5 mb-2 rounded-md border flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-slate-400 dark:border-slate-600 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                  </div>
                )}

                {/* Hover Quick Actions (left of own message) */}
                {!selectMode && mine && (
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-0.5 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl px-1 py-0.5 shadow-sm transition">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => startEditing(m)}
                        title="Edit"
                        className="p-1.5 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRequestForward([m.id])}
                      title="Forward"
                      className="p-1.5 text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400 cursor-pointer"
                    >
                      <Forward className="w-3.5 h-3.5" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => requestDeleteSingle(m.id)}
                        title="Delete"
                        className="p-1.5 text-slate-500 hover:text-rose-500 dark:text-slate-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectMode(true);
                        setSelectedIds([m.id]);
                      }}
                      title="Select"
                      className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div
                  className={`max-w-[82%] sm:max-w-md rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                    mine
                      ? 'bg-emerald-600 dark:bg-emerald-700 text-white rounded-br-sm'
                      : 'bg-white dark:bg-slate-800/95 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700/60 rounded-bl-sm'
                  }`}
                >
                  {m.forwarded_from_id && (
                    <div
                      className={`flex items-center gap-1 text-[10px] italic mb-1 ${
                        mine ? 'text-emerald-100/90' : 'text-slate-400'
                      }`}
                    >
                      <CornerUpRight className="w-3 h-3" />
                      <span>Forwarded</span>
                    </div>
                  )}

                  {!mine && conversation.type === 'group' && (
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 mb-0.5">
                      {m.sender_name}
                    </p>
                  )}

                  {att && isImage && (
                    <a
                      href={apiClient.getDocumentUrl(att.id)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => {
                        if (selectMode) e.preventDefault();
                      }}
                      className="block mb-1.5 overflow-hidden rounded-xl border border-black/10 dark:border-white/10"
                    >
                      <img
                        src={apiClient.getDocumentUrl(att.id)}
                        alt={att.file_name}
                        className="max-h-64 w-full object-cover"
                      />
                    </a>
                  )}

                  {att && !isImage && (
                    <a
                      href={apiClient.getDocumentUrl(att.id, true)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => {
                        if (selectMode) e.preventDefault();
                      }}
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 mb-1.5 border transition ${
                        mine
                          ? 'bg-black/15 hover:bg-black/25 border-white/15'
                          : 'bg-slate-50 hover:bg-slate-100 dark:bg-black/25 dark:hover:bg-black/35 border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <FileText
                        className={`w-5 h-5 shrink-0 ${
                          mine ? 'text-emerald-200' : 'text-emerald-600 dark:text-emerald-300'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate">{att.file_name}</p>
                        <p
                          className={`text-[10px] ${
                            mine ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-300'
                          }`}
                        >
                          {formatFileSize(att.size_bytes)}
                        </p>
                      </div>
                      <Download
                        className={`w-4 h-4 shrink-0 ${
                          mine ? 'text-white' : 'text-slate-500 dark:text-slate-200'
                        }`}
                      />
                    </a>
                  )}

                  {m.body && (
                    <>
                      <LinkifiedText text={m.body} mine={mine} />
                      {(() => {
                        const firstUrl = extractFirstUrl(m.body);
                        return firstUrl ? <LinkPreviewCard url={firstUrl} mine={mine} /> : null;
                      })()}
                    </>
                  )}

                  <div
                    className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] ${
                      mine ? 'text-emerald-100/90' : 'text-slate-400 dark:text-slate-400'
                    }`}
                  >
                    {m.edited_at && <span className="italic">edited</span>}
                    <span>{formatTime(m.created_at)}</span>
                    {mine && (
                      <CheckCheck
                        className={`w-3.5 h-3.5 ${isRead ? 'text-sky-200' : 'text-emerald-100/60'}`}
                      />
                    )}
                  </div>
                </div>

                {/* Hover Quick Actions (right of peer message) */}
                {!selectMode && !mine && (
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-0.5 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl px-1 py-0.5 shadow-sm transition">
                    <button
                      type="button"
                      onClick={() => onRequestForward([m.id])}
                      title="Forward"
                      className="p-1.5 text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400 cursor-pointer"
                    >
                      <Forward className="w-3.5 h-3.5" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => requestDeleteSingle(m.id)}
                        title="Delete"
                        className="p-1.5 text-slate-500 hover:text-rose-500 dark:text-slate-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectMode(true);
                        setSelectedIds([m.id]);
                      }}
                      title="Select"
                      className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Upload progress & errors */}
      {uploadPct !== null && (
        <div className="px-4 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
          <div className="flex justify-between mb-1">
            <span className="truncate">Uploading {uploadName}...</span>
            <span>{uploadPct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${uploadPct}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/60 border-t border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Draft Link Preview above composer */}
      {!editingMsg && draftUrl && draftUrl !== dismissedDraftUrl && (
        <div className="px-4 pb-2 pt-1 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-md">
            <LinkPreviewCard
              url={draftUrl}
              onDismiss={() => setDismissedDraftUrl(draftUrl)}
            />
          </div>
        </div>
      )}

      {/* Editing banner */}
      {editingMsg && (
        <div className="px-4 py-2 bg-emerald-50 dark:bg-slate-900 border-t border-emerald-500/30 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold text-emerald-700 dark:text-emerald-300">Editing message</p>
              <p className="text-slate-500 dark:text-slate-400 truncate">
                {editingMsg.body || editingMsg.attachment?.file_name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelEditing}
            className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmitComposer}
        className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 flex items-center gap-2"
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) stageFileForConfirmation(file);
            e.target.value = '';
          }}
        />
        {!editingMsg && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Attach Document or Image"
            className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
          >
            <Paperclip className="w-4 h-4" />
          </button>
        )}

        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(e) => handleTextChange(e.target.value)}
          placeholder={editingMsg ? 'Update message text...' : 'Type a message or drop a document...'}
          className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
        />

        <button
          type="submit"
          disabled={(editingMsg ? editingMsg.type === 'text' && !text.trim() : !text.trim()) || sending}
          className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white transition cursor-pointer"
        >
          {editingMsg ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
        </button>
      </form>

      {/* Confirm File Send Modal */}
      {pendingFile && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <form
            onSubmit={confirmAndSendFile}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Send File to {title}?
              </h3>
              <button
                type="button"
                onClick={cancelPendingFile}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingFile.previewUrl ? (
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <img
                  src={pendingFile.previewUrl}
                  alt={pendingFile.file.name}
                  className="max-h-60 w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <FileText className="w-7 h-7 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {pendingFile.file.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatFileSize(pendingFile.file.size)}
                  </p>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Optional Caption
              </label>
              <input
                type="text"
                autoFocus
                value={pendingFile.caption}
                onChange={(e) =>
                  setPendingFile((prev) => (prev ? { ...prev, caption: e.target.value } : null))
                }
                placeholder="Add a note about this file..."
                className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={cancelPendingFile}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Send File
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {confirmDelete.bulk
                    ? `Delete ${confirmDelete.ids.length} Messages?`
                    : 'Delete Message?'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {confirmDelete.bulk
                    ? 'Selected messages you are permitted to delete will be permanently removed from this chat.'
                    : 'This message will be permanently removed from this chat.'}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void executeConfirmedDelete()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

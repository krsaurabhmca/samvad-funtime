import { useEffect, useRef, useState, type DragEvent, type FormEvent, type TouchEvent } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckSquare,
  CornerUpRight,
  Download,
  FileText,
  FolderOpen,
  Forward,
  Image as ImageIcon,
  Mic,
  MoreVertical,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply,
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
  isAudioAttachment,
  isImageAttachment,
  isPdfAttachment,
  makeClientMsgId,
  type Conversation,
  type Message,
  type User,
} from '@funtime/shared';
import { apiClient, wsSocket } from '../lib/funtime';
import { Avatar } from './Avatar';
import { LinkifiedText, LinkPreviewCard } from './LinkPreviewCard';
import { MediaPreviewModal, type PreviewMediaItem } from './MediaPreviewModal';
import { MessageReceipt } from './MessageReceipt';
import { VoiceNotePlayer } from './VoiceNotePlayer';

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
  onPinConversation: (convId: number, pinned: boolean) => void;
  onDeleteConversation: (convId: number) => void;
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
  onPinConversation,
  onDeleteConversation,
}: ChatWindowProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [uploadName, setUploadName] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<
    Array<{ id: string; file: File; previewUrl: string | null }>
  >([]);
  const [pendingCaption, setPendingCaption] = useState('');

  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelRecordingRef = useRef(false);

  const [previewMedia, setPreviewMedia] = useState<PreviewMediaItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ ids: number[]; bulk: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dismissedDraftUrl, setDismissedDraftUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<number | null>(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [confirmDeleteChat, setConfirmDeleteChat] = useState(false);

  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const attachMenuRef = useRef<HTMLDivElement | null>(null);

  const draftUrl = extractFirstUrl(text);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const msgRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const touchSwipeRef = useRef<{ msgId: number; startX: number; startY: number } | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const title = getConversationTitle(conversation, currentUser.id);
  const peer = getPeerMember(conversation, currentUser.id);
  const isGroupAdmin =
    conversation.members.find((m) => m.user_id === currentUser.id)?.role === 'admin';

  useEffect(() => {
    setSelectMode(false);
    setSelectedIds([]);
    setEditingMsg(null);
    setReplyingTo(null);
    setConfirmDelete(null);
    setConfirmDeleteChat(false);
    setHeaderMenuOpen(false);
    setAttachMenuOpen(false);
    setDismissedDraftUrl(null);
    setPendingFiles((prev) => {
      prev.forEach((p) => {
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
      return [];
    });
    setPendingCaption('');
    setText('');
  }, [conversation.id]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setAttachMenuOpen(false);
      }
    }
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!editingMsg) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, conversation.id, editingMsg]);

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
    setReplyingTo(null);
    setText(m.body ?? '');
    setError(null);
    setTimeout(() => inputRef.current?.focus(), 40);
  }

  function startReplying(m: Message) {
    setEditingMsg(null);
    setReplyingTo(m);
    setError(null);
    setTimeout(() => inputRef.current?.focus(), 40);
  }

  function scrollToMessage(msgId: number) {
    const el = msgRefs.current[msgId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedId(msgId);
    setTimeout(() => setHighlightedId((cur) => (cur === msgId ? null : cur)), 1400);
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
    const replyId = replyingTo?.id;
    try {
      const msg = await apiClient.sendMessage(conversation.id, {
        body: trimmed,
        type: 'text',
        reply_to_id: replyId,
        client_msg_id: makeClientMsgId(),
      });
      setText('');
      setReplyingTo(null);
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

  function stageFilesForConfirmation(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    const mapped = files.map((file, i) => {
      const canPreview =
        isImageAttachment(file.type, file.name) || isPdfAttachment(file.type, file.name);
      return {
        id: `${Date.now()}_${i}_${file.name}`,
        file,
        previewUrl: canPreview ? URL.createObjectURL(file) : null,
      };
    });
    setPendingFiles((prev) => [...prev, ...mapped]);
    if (text.trim() && !pendingCaption) {
      setPendingCaption(text.trim());
    }
  }

  function removePendingFile(id: string) {
    setPendingFiles((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  function cancelPendingFiles() {
    setPendingFiles((prev) => {
      prev.forEach((p) => {
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
      return [];
    });
    setPendingCaption('');
  }

  async function confirmAndSendFiles(e: FormEvent) {
    e.preventDefault();
    if (pendingFiles.length === 0) return;
    const batch = [...pendingFiles];
    const caption = pendingCaption.trim();
    const replyId = replyingTo?.id;

    batch.forEach((p) => {
      if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
    });
    setPendingFiles([]);
    setPendingCaption('');
    setReplyingTo(null);
    setError(null);

    try {
      for (let idx = 0; idx < batch.length; idx++) {
        const item = batch[idx];
        setUploadName(
          batch.length > 1 ? `(${idx + 1}/${batch.length}) ${item.file.name}` : item.file.name,
        );
        setUploadPct(0);
        const res = await apiClient.uploadDocument(
          {
            file: item.file,
            conversationId: conversation.id,
            body: idx === 0 && caption ? caption : undefined,
            replyToId: idx === 0 ? replyId : undefined,
            clientMsgId: makeClientMsgId(),
          },
          (pct) => setUploadPct(pct),
        );
        if (res.message) onMessageSent(res.message);
      }
      if (text.trim()) setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed');
    } finally {
      setUploadPct(null);
      setUploadName(null);
    }
  }

  async function startVoiceRecording() {
    if (recording || !navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not supported in this browser.');
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordChunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const wasCanceled = cancelRecordingRef.current;
        setRecording(false);
        setRecordSecs(0);
        if (wasCanceled || recordChunksRef.current.length === 0) return;

        const actualMime = recorder.mimeType || 'audio/webm';
        const ext = actualMime.includes('mp4') ? 'm4a' : actualMime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(recordChunksRef.current, { type: actualMime });
        const file = new File([blob], `voice_${Date.now()}.${ext}`, { type: actualMime });

        setUploadName('Voice Note');
        setUploadPct(0);
        try {
          const res = await apiClient.uploadDocument(
            {
              file,
              conversationId: conversation.id,
              replyToId: replyingTo?.id,
              clientMsgId: makeClientMsgId(),
            },
            (pct) => setUploadPct(pct),
          );
          setReplyingTo(null);
          if (res.message) onMessageSent(res.message);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to send voice note');
        } finally {
          setUploadPct(null);
          setUploadName(null);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSecs(0);
      recordTimerRef.current = setInterval(() => setRecordSecs((s) => s + 1), 1000);
    } catch {
      setError('Microphone permission denied.');
    }
  }

  function stopVoiceRecording(cancel: boolean) {
    cancelRecordingRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      stageFilesForConfirmation(e.dataTransfer.files);
    }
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
        <header className="h-[60px] px-4 border-b border-slate-200 dark:border-slate-800 bg-[#f0f2f5] dark:bg-[#202c33] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden w-9 h-9 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (currentUser.role !== 'member' && (conversation.type === 'group' || conversation.type === 'broadcast')) {
                  onOpenDrawer('members');
                }
              }}
              className={`flex items-center gap-3 min-w-0 text-left ${
                currentUser.role !== 'member' && (conversation.type === 'group' || conversation.type === 'broadcast')
                  ? 'cursor-pointer'
                  : 'cursor-default'
              }`}
            >
              <Avatar
                label={title}
                avatarUrl={conversation.type === 'direct' ? peer?.avatar_url : conversation.avatar_url}
                isGroup={conversation.type === 'group' || conversation.type === 'broadcast'}
                online={conversation.type === 'direct' ? Boolean(peer?.online) : false}
                size="sm"
              />
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold text-[#111b21] dark:text-[#e9edef] truncate">{title}</h2>
                <p className="text-[12px] text-[#667781] dark:text-[#8696a0] truncate">
                  {typingNames.length > 0 ? (
                    <span className="text-[#00a884] font-medium">
                      {typingNames.join(', ')} typing...
                    </span>
                  ) : currentUser.role === 'member' && (conversation.type === 'group' || conversation.type === 'broadcast') ? (
                    conversation.type === 'broadcast' ? 'Broadcast' : 'Group chat'
                  ) : conversation.type === 'broadcast' ? (
                    `${conversation.members.filter((m) => m.user_id !== currentUser.id).length} recipients · 1-to-1`
                  ) : conversation.type === 'group' ? (
                    `${conversation.members.length} members`
                  ) : peer?.online ? (
                    <span className="text-[#00a884] font-medium">online</span>
                  ) : (
                    `@${peer?.username ?? 'user'}`
                  )}
                </p>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0" ref={headerMenuRef}>
            {currentUser.role !== 'member' && (
              <button
                type="button"
                onClick={() => onOpenDrawer('vault')}
                title="Shared Documents"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
              >
                <FolderOpen className="w-[18px] h-[18px]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenDrawer('search')}
              title="Search Messages"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
            {currentUser.role !== 'member' && (conversation.type === 'group' || conversation.type === 'broadcast') && (
              <button
                type="button"
                onClick={() => onOpenDrawer('members')}
                title={conversation.type === 'broadcast' ? 'Broadcast Info' : 'Group Info'}
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
              >
                <Users className="w-[18px] h-[18px]" />
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                title="Chat Menu"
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
                <MoreVertical className="w-[18px] h-[18px]" />
              </button>

              {headerMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-11 z-40 w-52 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#233138] py-1.5 shadow-xl text-[13px] text-[#111b21] dark:text-[#e9edef]"
                >
                  {currentUser.role !== 'member' && (conversation.type === 'group' || conversation.type === 'broadcast') && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        onOpenDrawer('members');
                      }}
                      className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                    >
                      <Users className="w-4 h-4 text-[#54656f] dark:text-[#aebac1]" />
                      {conversation.type === 'broadcast' ? 'Broadcast info' : 'Group info'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      setSelectMode(true);
                    }}
                    className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                  >
                    <CheckSquare className="w-4 h-4 text-[#54656f] dark:text-[#aebac1]" />
                    Select messages
                  </button>
                  {currentUser.role !== 'member' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          onOpenDrawer('vault');
                        }}
                        className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                      >
                        <FolderOpen className="w-4 h-4 text-[#54656f] dark:text-[#aebac1]" />
                        Documents
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          onPinConversation(conversation.id, !conversation.is_pinned);
                        }}
                        className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                      >
                        {conversation.is_pinned ? (
                          <PinOff className="w-4 h-4 text-[#54656f] dark:text-[#aebac1]" />
                        ) : (
                          <Pin className="w-4 h-4 text-[#00a884]" />
                        )}
                        {conversation.is_pinned ? 'Unpin chat' : 'Pin chat'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onBackMobile();
                    }}
                    className="w-full px-4 py-2 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                  >
                    <X className="w-4 h-4 text-[#54656f] dark:text-[#aebac1]" />
                    Close chat
                  </button>
                  {currentUser.role !== 'member' && (
                    <>
                      <div className="my-1 border-t border-slate-200 dark:border-slate-700/70" />
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          setConfirmDeleteChat(true);
                        }}
                        className="w-full px-4 py-2 flex items-center gap-3 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer text-left"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete chat
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2 bg-[#efeae2] dark:bg-[#0b141a] bg-[radial-gradient(rgba(17,27,33,0.06)_1px,transparent_1px)] dark:bg-[radial-gradient(rgba(233,237,239,0.05)_1px,transparent_1px)] [background-size:20px_20px]">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 text-xs gap-2">
            <FileText className="w-9 h-9 text-slate-400 dark:text-slate-700" />
            <p>No messages yet. Say hi or drag &amp; drop any document here to share instantly.</p>
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.sender_id === currentUser.id;
            const within10Min = Date.now() - new Date(m.created_at).getTime() <= 10 * 60 * 1000;
            const canDelete = (mine || isGroupAdmin) && within10Min;
            const canEdit = mine && m.type !== 'system' && within10Min;
            const isSelected = selectedIds.includes(m.id);
            const att = m.attachment;
            const isImage = att ? isImageAttachment(att.mime_type, att.file_name) : false;
            const isPdf = att ? isPdfAttachment(att.mime_type, att.file_name) : false;
            const isAudio = att ? isAudioAttachment(att.mime_type, att.file_name) : false;

            return (
              <div
                key={m.id}
                ref={(el) => {
                  msgRefs.current[m.id] = el;
                }}
                onClick={() => {
                  if (selectMode) toggleSelected(m.id);
                }}
                onTouchStart={(e: TouchEvent<HTMLDivElement>) => {
                  if (selectMode || e.touches.length !== 1) return;
                  touchSwipeRef.current = {
                    msgId: m.id,
                    startX: e.touches[0].clientX,
                    startY: e.touches[0].clientY,
                  };
                }}
                onTouchEnd={(e: TouchEvent<HTMLDivElement>) => {
                  const s = touchSwipeRef.current;
                  touchSwipeRef.current = null;
                  if (!s || s.msgId !== m.id || e.changedTouches.length !== 1) return;
                  const dx = e.changedTouches[0].clientX - s.startX;
                  const dy = Math.abs(e.changedTouches[0].clientY - s.startY);
                  if (dx > 58 && dy < 40) {
                    startReplying(m);
                  }
                }}
                className={`group flex items-end gap-2 transition-colors duration-300 ${
                  mine ? 'justify-end' : 'justify-start'
                } ${selectMode ? 'cursor-pointer' : ''} ${
                  isSelected
                    ? 'bg-emerald-500/10 -mx-2 px-2 py-1 rounded-2xl'
                    : highlightedId === m.id
                      ? 'bg-[#00a884]/20 -mx-2 px-2 py-1 rounded-2xl'
                      : ''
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
                    <button
                      type="button"
                      onClick={() => startReplying(m)}
                      title="Reply"
                      className="p-1.5 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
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
                  className={`max-w-[82%] sm:max-w-md rounded-xl px-3.5 py-2 text-sm shadow-sm ${
                    mine
                      ? 'bg-[#d9fdd3] dark:bg-[#005c4b] text-[#111b21] dark:text-[#e9edef] rounded-br-sm'
                      : 'bg-white dark:bg-[#202c33] text-[#111b21] dark:text-[#e9edef] border border-black/5 dark:border-white/5 rounded-bl-sm'
                  }`}
                >
                  {m.forwarded_from_id && (
                    <div
                      className={`flex items-center gap-1 text-[10px] italic mb-1 ${
                        mine ? 'text-[#54656f] dark:text-[#aebac1]' : 'text-[#667781] dark:text-[#8696a0]'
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

                  {m.reply_to && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        scrollToMessage(m.reply_to!.id);
                      }}
                      className={`w-full text-left mb-1.5 px-2.5 py-1.5 rounded-lg border-l-4 border-[#00a884] text-xs transition cursor-pointer ${
                        mine
                          ? 'bg-black/5 hover:bg-black/10 dark:bg-black/25'
                          : 'bg-[#f0f2f5] hover:bg-slate-200/70 dark:bg-black/25'
                      }`}
                    >
                      <p className="font-semibold text-[11px] text-[#008069] dark:text-[#00a884] truncate">
                        {m.reply_to.sender_name}
                      </p>
                      <p className="text-[11px] opacity-80 truncate">
                        {m.reply_to.body ||
                          (m.reply_to.type === 'audio'
                            ? 'Voice note'
                            : m.reply_to.attachment_name || 'Attachment')}
                      </p>
                    </button>
                  )}

                  {att && isAudio && (
                    <VoiceNotePlayer src={apiClient.getDocumentUrl(att.id)} mine={mine} />
                  )}

                  {att && isImage && (
                    <button
                      type="button"
                      onClick={(e) => {
                        if (selectMode) return;
                        e.stopPropagation();
                        setPreviewMedia(att);
                      }}
                      className="block w-full mb-1.5 overflow-hidden rounded-xl border border-black/10 dark:border-white/10 cursor-zoom-in"
                      title="Preview image"
                    >
                      <img
                        src={apiClient.getDocumentUrl(att.id)}
                        alt={att.file_name}
                        className="max-h-64 w-full object-cover"
                      />
                    </button>
                  )}

                  {att && !isImage && !isAudio && (
                    <div
                      onClick={(e) => {
                        if (selectMode || !isPdf) return;
                        e.stopPropagation();
                        setPreviewMedia(att);
                      }}
                      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 mb-1.5 border transition ${
                        isPdf ? 'cursor-pointer' : ''
                      } ${
                        mine
                          ? 'bg-black/5 hover:bg-black/10 border-black/10 dark:bg-black/25 dark:hover:bg-black/35 dark:border-white/10'
                          : 'bg-[#f0f2f5] hover:bg-slate-200/70 dark:bg-black/25 dark:hover:bg-black/35 border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <FileText
                        className={`w-5 h-5 shrink-0 ${
                          isPdf ? 'text-rose-600 dark:text-rose-400' : 'text-[#008069] dark:text-[#00a884]'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium truncate">{att.file_name}</p>
                        <p
                          className={`text-[10px] ${
                            mine ? 'text-[#667781] dark:text-[#aebac1]' : 'text-[#667781] dark:text-[#8696a0]'
                          }`}
                        >
                          {formatFileSize(att.size_bytes)}
                          {isPdf ? ' · PDF · Tap to preview' : ''}
                        </p>
                      </div>
                      <a
                        href={apiClient.getDocumentUrl(att.id, true)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => {
                          if (selectMode) e.preventDefault();
                          e.stopPropagation();
                        }}
                        title="Download file"
                        className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
                      >
                        <Download
                          className={`w-4 h-4 shrink-0 ${
                            mine ? 'text-[#54656f] dark:text-[#aebac1]' : 'text-[#54656f] dark:text-[#aebac1]'
                          }`}
                        />
                      </a>
                    </div>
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
                    className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                      mine ? 'text-[#667781] dark:text-[#aebac1]' : 'text-[#667781] dark:text-[#8696a0]'
                    }`}
                  >
                    {m.edited_at && <span className="italic">edited</span>}
                    <span>{formatTime(m.created_at)}</span>
                    {mine && (
                      <MessageReceipt
                        message={m}
                        conversation={conversation}
                        currentUserId={currentUser.id}
                        variant="bubble"
                      />
                    )}
                  </div>
                </div>

                {/* Hover Quick Actions (right of peer message) */}
                {!selectMode && !mine && (
                  <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-0.5 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl px-1 py-0.5 shadow-sm transition">
                    <button
                      type="button"
                      onClick={() => startReplying(m)}
                      title="Reply"
                      className="p-1.5 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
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
              allowEmbed={false}
              onDismiss={() => setDismissedDraftUrl(draftUrl)}
            />
          </div>
        </div>
      )}

      {/* Reply banner */}
      {replyingTo && (
        <div className="px-4 py-2 bg-[#f0f2f5] dark:bg-[#202c33] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0 border-l-4 border-[#00a884] pl-2.5">
            <div className="min-w-0">
              <p className="font-semibold text-[#008069] dark:text-[#00a884]">
                Replying to {replyingTo.sender_name}
              </p>
              <p className="text-[#667781] dark:text-[#8696a0] truncate">
                {replyingTo.body ||
                  (replyingTo.type === 'audio'
                    ? 'Voice note'
                    : replyingTo.attachment?.file_name || 'Attachment')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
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
      {conversation.type === 'group' && Boolean(conversation.only_admins_post) && !isGroupAdmin ? (
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-[#f0f2f5] dark:bg-[#202c33] text-center text-xs font-medium text-[#667781] dark:text-[#8696a0]">
          Only group admins can send messages in this group.
        </div>
      ) : recording ? (
        <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-[#f0f2f5] dark:bg-[#202c33] flex items-center gap-3">
          <button
            type="button"
            onClick={() => stopVoiceRecording(true)}
            title="Cancel Voice Note"
            className="p-2.5 rounded-full bg-white dark:bg-[#2a3942] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <div className="flex-1 flex items-center gap-2.5 rounded-full bg-white dark:bg-[#2a3942] px-4 py-2 text-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
            <span className="font-semibold text-[#111b21] dark:text-[#e9edef]">
              Recording {Math.floor(recordSecs / 60)}:{(recordSecs % 60).toString().padStart(2, '0')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => stopVoiceRecording(false)}
            title="Send Voice Note"
            className="p-2.5 rounded-full bg-[#00a884] hover:bg-[#008f72] text-white shadow-sm cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmitComposer}
          className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-[#f0f2f5] dark:bg-[#202c33] flex items-center gap-2 shrink-0"
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) stageFilesForConfirmation(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) stageFilesForConfirmation(e.target.files);
              e.target.value = '';
            }}
          />

          {!editingMsg && (
            <div className="relative" ref={attachMenuRef}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setAttachMenuOpen((o) => !o);
                }}
                title="Attach"
                className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                  attachMenuOpen
                    ? 'bg-black/10 dark:bg-white/15 text-[#111b21] dark:text-white rotate-45'
                    : 'text-[#54656f] dark:text-[#aebac1] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <Plus className="w-5 h-5" />
              </button>

              {attachMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute left-0 bottom-12 z-40 w-48 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#233138] py-1.5 shadow-xl text-[13px] text-[#111b21] dark:text-[#e9edef]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                  >
                    <ImageIcon className="w-4 h-4 text-sky-500" />
                    Photos &amp; videos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                  >
                    <Paperclip className="w-4 h-4 text-violet-500" />
                    Document / PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      cameraInputRef.current?.click();
                    }}
                    className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-[#f5f6f6] dark:hover:bg-[#182229] cursor-pointer text-left"
                  >
                    <Camera className="w-4 h-4 text-rose-500" />
                    Camera
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex-1 flex items-center gap-1 rounded-full bg-white dark:bg-[#2a3942] border border-black/5 dark:border-white/5 px-3 py-1 shadow-xs focus-within:border-[#00a884]">
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              placeholder={editingMsg ? 'Update message...' : 'Type a message'}
              className="flex-1 bg-transparent px-1 py-1.5 text-sm text-[#111b21] dark:text-[#e9edef] placeholder-[#667781] dark:placeholder-[#8696a0] focus:outline-none"
            />

            {!editingMsg && (
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                title="Direct Camera"
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-[#374248] text-[#54656f] dark:text-[#aebac1] transition cursor-pointer"
              >
                <Camera className="w-[18px] h-[18px]" />
              </button>
            )}
          </div>

          {!editingMsg && !text.trim() ? (
            <button
              type="button"
              onClick={() => void startVoiceRecording()}
              title="Record Voice Note"
              className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#008f72] text-white shadow-sm flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <Mic className="w-[18px] h-[18px]" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={(editingMsg ? editingMsg.type === 'text' && !text.trim() : !text.trim()) || sending}
              className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#008f72] disabled:opacity-40 text-white shadow-sm flex items-center justify-center transition cursor-pointer shrink-0"
            >
              {editingMsg ? <Check className="w-[18px] h-[18px]" /> : <Send className="w-[18px] h-[18px]" />}
            </button>
          )}
        </form>
      )}

      {confirmDeleteChat && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Delete &ldquo;{title}&rdquo;?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {conversation.type === 'broadcast'
                ? 'This broadcast list will be deleted. Sent 1-to-1 messages remain in chats.'
                : 'This clears and removes this chat from your list.'}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteChat(false)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteChat(false);
                  onDeleteConversation(conversation.id);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Multi-File Send Modal */}
      {pendingFiles.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <form
            onSubmit={confirmAndSendFiles}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Send {pendingFiles.length} {pendingFiles.length === 1 ? 'File' : 'Files'} to {title}?
              </h3>
              <button
                type="button"
                onClick={cancelPendingFiles}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-2.5 pr-1">
              {pendingFiles.map((item) => {
                const isImg = isImageAttachment(item.file.type, item.file.name);
                const isPdf = isPdfAttachment(item.file.type, item.file.name);
                return (
                  <div
                    key={item.id}
                    className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => removePendingFile(item.id)}
                      title="Remove"
                      className="absolute top-1.5 right-1.5 z-10 p-1 rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    {item.previewUrl && isImg ? (
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="max-h-40 w-full object-contain bg-black/5"
                      />
                    ) : (
                      <div className="flex items-center gap-3 p-3 pr-9">
                        <FileText
                          className={`w-6 h-6 shrink-0 ${
                            isPdf ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                            {item.file.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {formatFileSize(item.file.size)}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Optional Caption
              </label>
              <input
                type="text"
                autoFocus
                value={pendingCaption}
                onChange={(e) => setPendingCaption(e.target.value)}
                placeholder="Add a note..."
                className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                + Add More
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={cancelPendingFiles}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" /> Send ({pendingFiles.length})
                </button>
              </div>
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
      {/* Image & PDF Lightbox Preview */}
      <MediaPreviewModal item={previewMedia} onClose={() => setPreviewMedia(null)} />
    </section>
  );
}

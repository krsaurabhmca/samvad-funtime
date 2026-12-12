import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as Linking from 'expo-linking';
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
  type VaultDocument,
} from '@funtime/shared';
import { apiClient, wsSocket } from '../lib/funtime';
import type { ThemePalette } from '../lib/theme';
import { LinkifiedText, LinkPreviewCard } from '../components/LinkPreviewCard';

interface ChatScreenProps {
  currentUser: User;
  conversation: Conversation;
  messages: Message[];
  typingUserIds: number[];
  palette: ThemePalette;
  onBack: () => void;
  onMessageSent: (msg: Message) => void;
  onMessageUpdated: (msg: Message) => void;
  onMessagesDeleted: (convId: number, messageIds: number[]) => void;
  onRequestForward: (messageIds: number[]) => void;
}

export function ChatScreen({
  currentUser,
  conversation,
  messages,
  typingUserIds,
  palette,
  onBack,
  onMessageSent,
  onMessageUpdated,
  onMessagesDeleted,
  onRequestForward,
}: ChatScreenProps) {
  const [text, setText] = useState('');
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [actionMsg, setActionMsg] = useState<Message | null>(null);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [pendingFile, setPendingFile] = useState<{
    uri: string;
    name: string;
    type: string;
    size?: number;
    caption: string;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ ids: number[]; bulk: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dismissedDraftUrl, setDismissedDraftUrl] = useState<string | null>(null);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultDocs, setVaultDocs] = useState<VaultDocument[]>([]);

  const draftUrl = extractFirstUrl(text);

  const listRef = useRef<FlatList<Message> | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const title = getConversationTitle(conversation, currentUser.id);
  const peer = getPeerMember(conversation, currentUser.id);
  const isGroupAdmin =
    conversation.members.find((m) => m.user_id === currentUser.id)?.role === 'admin';

  useEffect(() => {
    setSelectMode(false);
    setSelectedIds([]);
    setEditingMsg(null);
    setPendingFile(null);
    setConfirmDelete(null);
    setDismissedDraftUrl(null);
    setText('');
  }, [conversation.id]);

  useEffect(() => {
    if (messages.length > 0 && !editingMsg) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    }
  }, [messages.length, editingMsg]);

  const typingNames = typingUserIds
    .filter((id) => id !== currentUser.id)
    .map((id) => conversation.members.find((m) => m.user_id === id)?.display_name || 'Someone');

  function toggleSelected(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds([]);
  }

  function handleChangeText(val: string) {
    setText(val);
    if (editingMsg) return;
    wsSocket.sendTypingStart(conversation.id);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      wsSocket.sendTypingStop(conversation.id);
    }, 1500);
  }

  async function handleSendOrSave() {
    const trimmed = text.trim();
    if (editingMsg) {
      if (editingMsg.type === 'text' && !trimmed) return;
      const updated = await apiClient.editMessage(editingMsg.id, trimmed);
      onMessageUpdated(updated);
      setEditingMsg(null);
      setText('');
      return;
    }

    if (!trimmed) return;
    wsSocket.sendTypingStop(conversation.id);
    const msg = await apiClient.sendMessage(conversation.id, {
      body: trimmed,
      type: 'text',
      client_msg_id: makeClientMsgId(),
    });
    setText('');
    onMessageSent(msg);
  }

  function requestDeleteSingle(msg: Message) {
    setActionMsg(null);
    setConfirmDelete({ ids: [msg.id], bulk: false });
  }

  function requestBulkDelete() {
    if (selectedIds.length === 0) return;
    setConfirmDelete({ ids: [...selectedIds], bulk: true });
  }

  async function executeConfirmedDelete() {
    if (!confirmDelete || deleting) return;
    setDeleting(true);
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
    } finally {
      setDeleting(false);
    }
  }

  async function handlePickDocument() {
    const picked = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setPendingFile({
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType || 'application/octet-stream',
      size: asset.size,
      caption: text.trim(),
    });
  }

  async function confirmAndSendFile() {
    if (!pendingFile) return;
    const staged = pendingFile;
    setPendingFile(null);
    setUploadPct(0);
    try {
      const res = await apiClient.uploadDocument(
        {
          file: {
            uri: staged.uri,
            name: staged.name,
            type: staged.type,
          },
          conversationId: conversation.id,
          body: staged.caption.trim() || undefined,
          clientMsgId: makeClientMsgId(),
        },
        (pct) => setUploadPct(pct),
      );
      if (text.trim()) setText('');
      if (res.message) onMessageSent(res.message);
    } finally {
      setUploadPct(null);
    }
  }

  async function openVault() {
    setVaultOpen(true);
    setVaultDocs(await apiClient.listConversationDocuments(conversation.id));
  }

  const canDeleteSelected = selectedIds.some((id) => {
    const m = messages.find((msg) => msg.id === id);
    return m && (m.sender_id === currentUser.id || isGroupAdmin);
  });

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: palette.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {selectMode ? (
        <View
          style={[
            styles.header,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          <Pressable onPress={exitSelectMode} style={styles.backBtn}>
            <Ionicons name="close" size={22} color={palette.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: palette.text, flex: 1 }]}>
            {selectedIds.length} selected
          </Text>
          <Pressable
            disabled={selectedIds.length === 0}
            onPress={() => {
              onRequestForward(selectedIds);
              exitSelectMode();
            }}
            style={[styles.vaultBtn, { backgroundColor: palette.accent }]}
          >
            <Ionicons name="arrow-redo-outline" size={16} color="#fff" />
            <Text style={[styles.vaultBtnText, { color: '#fff' }]}>Forward</Text>
          </Pressable>
          {canDeleteSelected && (
            <Pressable
              onPress={requestBulkDelete}
              style={[styles.vaultBtn, { backgroundColor: palette.danger }]}
            >
              <Ionicons name="trash-outline" size={16} color="#fff" />
            </Pressable>
          )}
        </View>
      ) : (
        <View
          style={[
            styles.header,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          <Pressable onPress={onBack} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={palette.text} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: palette.text }]} numberOfLines={1}>
              {title}
            </Text>
            <Text style={[styles.headerSub, { color: palette.textMuted }]}>
              {typingNames.length > 0
                ? `${typingNames.join(', ')} typing...`
                : conversation.type === 'group'
                  ? `${conversation.members.length} members`
                  : peer?.online
                    ? 'Online'
                    : `@${peer?.username ?? 'user'}`}
            </Text>
          </View>
          <Pressable
            onPress={() => setSelectMode(true)}
            style={[styles.vaultBtn, { backgroundColor: palette.surfaceAlt }]}
          >
            <Ionicons name="checkbox-outline" size={17} color={palette.text} />
          </Pressable>
          <Pressable
            onPress={() => void openVault()}
            style={[styles.vaultBtn, { backgroundColor: palette.surfaceAlt }]}
          >
            <Ionicons name="folder-open-outline" size={17} color={palette.accentText} />
            <Text style={[styles.vaultBtnText, { color: palette.accentText }]}>Vault</Text>
          </Pressable>
        </View>
      )}

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={styles.feed}
        renderItem={({ item: m }) => {
          const mine = m.sender_id === currentUser.id;
          const att = m.attachment;
          const isImage = att && att.mime_type.startsWith('image/');
          const isSelected = selectedIds.includes(m.id);
          const msgTextColor = mine ? '#ffffff' : palette.bubbleOtherText;

          return (
            <Pressable
              onLongPress={() => {
                if (!selectMode) setActionMsg(m);
              }}
              onPress={() => {
                if (selectMode) toggleSelected(m.id);
              }}
              style={[
                styles.bubbleWrap,
                mine ? styles.alignRight : styles.alignLeft,
                isSelected && { backgroundColor: 'rgba(16,185,129,0.14)', borderRadius: 14, padding: 4 },
              ]}
            >
              {selectMode && (
                <Ionicons
                  name={isSelected ? 'checkbox' : 'square-outline'}
                  size={20}
                  color={isSelected ? palette.accent : palette.textMuted}
                  style={{ alignSelf: 'center', marginRight: 6 }}
                />
              )}
              <View
                style={[
                  styles.bubble,
                  {
                    backgroundColor: mine ? palette.bubbleMine : palette.bubbleOther,
                    borderWidth: mine ? 0 : 1,
                    borderColor: palette.border,
                  },
                ]}
              >
                {m.forwarded_from_id ? (
                  <Text
                    style={[
                      styles.forwardedText,
                      { color: mine ? 'rgba(255,255,255,0.8)' : palette.textMuted },
                    ]}
                  >
                    Forwarded
                  </Text>
                ) : null}

                {!mine && conversation.type === 'group' && (
                  <Text style={[styles.senderName, { color: palette.accentText }]}>
                    {m.sender_name}
                  </Text>
                )}

                {att && isImage && (
                  <Pressable
                    onPress={() => {
                      if (selectMode) toggleSelected(m.id);
                      else void Linking.openURL(apiClient.getDocumentUrl(att.id));
                    }}
                  >
                    <Image
                      source={{ uri: apiClient.getDocumentUrl(att.id) }}
                      style={styles.imagePreview}
                    />
                  </Pressable>
                )}

                {att && !isImage && (
                  <Pressable
                    onPress={() => {
                      if (selectMode) toggleSelected(m.id);
                      else void Linking.openURL(apiClient.getDocumentUrl(att.id, true));
                    }}
                    style={[
                      styles.docCard,
                      { backgroundColor: mine ? 'rgba(0,0,0,0.2)' : palette.bg },
                    ]}
                  >
                    <Ionicons
                      name="document-text-outline"
                      size={22}
                      color={mine ? '#d1fae5' : palette.accentText}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.docName, { color: msgTextColor }]} numberOfLines={1}>
                        {att.file_name}
                      </Text>
                      <Text
                        style={[styles.docSize, { color: mine ? '#e2e8f0' : palette.textMuted }]}
                      >
                        {formatFileSize(att.size_bytes)}
                      </Text>
                    </View>
                    <Ionicons
                      name="download-outline"
                      size={18}
                      color={mine ? '#fff' : palette.textMuted}
                    />
                  </Pressable>
                )}

                {m.body ? (
                  <>
                    <LinkifiedText
                      text={m.body}
                      mine={mine}
                      textColor={msgTextColor}
                      palette={palette}
                    />
                    {(() => {
                      const firstUrl = extractFirstUrl(m.body);
                      return firstUrl ? (
                        <LinkPreviewCard url={firstUrl} mine={mine} palette={palette} />
                      ) : null;
                    })()}
                  </>
                ) : null}

                <Text
                  style={[
                    styles.timeText,
                    { color: mine ? 'rgba(255,255,255,0.75)' : palette.textMuted },
                  ]}
                >
                  {m.edited_at ? 'edited · ' : ''}
                  {formatTime(m.created_at)}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />

      {uploadPct !== null && (
        <View
          style={[
            styles.progressBarWrap,
            { backgroundColor: palette.surface, borderTopColor: palette.border },
          ]}
        >
          <Text style={[styles.progressText, { color: palette.accentText }]}>
            Uploading document... {uploadPct}%
          </Text>
        </View>
      )}

      {!editingMsg && draftUrl && draftUrl !== dismissedDraftUrl && (
        <View
          style={[
            styles.progressBarWrap,
            { backgroundColor: palette.surface, borderTopColor: palette.border, paddingBottom: 8 },
          ]}
        >
          <LinkPreviewCard
            url={draftUrl}
            palette={palette}
            onDismiss={() => setDismissedDraftUrl(draftUrl)}
          />
        </View>
      )}

      {editingMsg && (
        <View
          style={[
            styles.editBanner,
            { backgroundColor: palette.surface, borderTopColor: palette.border },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ color: palette.accentText, fontSize: 12, fontWeight: '700' }}>
              Editing message
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 11 }} numberOfLines={1}>
              {editingMsg.body || editingMsg.attachment?.file_name}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setEditingMsg(null);
              setText('');
            }}
          >
            <Ionicons name="close" size={20} color={palette.textMuted} />
          </Pressable>
        </View>
      )}

      <View
        style={[
          styles.composer,
          { backgroundColor: palette.surface, borderTopColor: palette.border },
        ]}
      >
        {!editingMsg && (
          <Pressable
            onPress={() => void handlePickDocument()}
            style={[styles.attachBtn, { backgroundColor: palette.surfaceAlt }]}
          >
            <Ionicons name="attach" size={22} color={palette.text} />
          </Pressable>
        )}
        <TextInput
          value={text}
          onChangeText={handleChangeText}
          placeholder={editingMsg ? 'Update message...' : 'Message or share doc...'}
          placeholderTextColor={palette.textMuted}
          style={[
            styles.input,
            { backgroundColor: palette.inputBg, borderColor: palette.border, color: palette.text },
          ]}
        />
        <Pressable
          onPress={() => void handleSendOrSave()}
          style={[styles.sendBtn, { backgroundColor: palette.accent }]}
        >
          <Ionicons name={editingMsg ? 'checkmark' : 'send'} size={18} color="#fff" />
        </Pressable>
      </View>

      {/* Long-Press Message Action Sheet */}
      <Modal visible={actionMsg !== null} animationType="fade" transparent>
        <Pressable style={styles.modalBackdrop} onPress={() => setActionMsg(null)}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface }]}>
            <Text style={[styles.modalTitle, { color: palette.text, marginBottom: 12 }]}>
              Message Actions
            </Text>
            {actionMsg && actionMsg.sender_id === currentUser.id && actionMsg.type !== 'system' && (
              <Pressable
                onPress={() => {
                  const target = actionMsg;
                  setActionMsg(null);
                  setEditingMsg(target);
                  setText(target.body ?? '');
                }}
                style={[styles.actionRow, { borderBottomColor: palette.border }]}
              >
                <Ionicons name="pencil-outline" size={20} color={palette.text} />
                <Text style={[styles.actionText, { color: palette.text }]}>Edit Message</Text>
              </Pressable>
            )}
            {actionMsg && (
              <Pressable
                onPress={() => {
                  const id = actionMsg.id;
                  setActionMsg(null);
                  onRequestForward([id]);
                }}
                style={[styles.actionRow, { borderBottomColor: palette.border }]}
              >
                <Ionicons name="arrow-redo-outline" size={20} color={palette.text} />
                <Text style={[styles.actionText, { color: palette.text }]}>Forward</Text>
              </Pressable>
            )}
            {actionMsg && (
              <Pressable
                onPress={() => {
                  const id = actionMsg.id;
                  setActionMsg(null);
                  setSelectMode(true);
                  setSelectedIds([id]);
                }}
                style={[styles.actionRow, { borderBottomColor: palette.border }]}
              >
                <Ionicons name="checkbox-outline" size={20} color={palette.text} />
                <Text style={[styles.actionText, { color: palette.text }]}>
                  Select Multiple (Bulk)
                </Text>
              </Pressable>
            )}
            {actionMsg &&
              (actionMsg.sender_id === currentUser.id || isGroupAdmin) && (
                <Pressable
                  onPress={() => requestDeleteSingle(actionMsg)}
                  style={styles.actionRow}
                >
                  <Ionicons name="trash-outline" size={20} color={palette.danger} />
                  <Text style={[styles.actionText, { color: palette.danger }]}>Delete Message</Text>
                </Pressable>
              )}
          </View>
        </Pressable>
      </Modal>

      {/* Confirm File Send Sheet */}
      <Modal visible={pendingFile !== null} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: palette.text }]}>
                Send File to {title}?
              </Text>
              <Pressable onPress={() => setPendingFile(null)}>
                <Ionicons name="close" size={22} color={palette.textMuted} />
              </Pressable>
            </View>

            {pendingFile && pendingFile.type.startsWith('image/') ? (
              <Image
                source={{ uri: pendingFile.uri }}
                style={styles.confirmImagePreview}
                resizeMode="contain"
              />
            ) : pendingFile ? (
              <View
                style={[
                  styles.confirmFileCard,
                  { backgroundColor: palette.bg, borderColor: palette.border },
                ]}
              >
                <Ionicons name="document-text-outline" size={26} color={palette.accentText} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.docName, { color: palette.text }]} numberOfLines={1}>
                    {pendingFile.name}
                  </Text>
                  {typeof pendingFile.size === 'number' && (
                    <Text style={[styles.docSize, { color: palette.textMuted }]}>
                      {formatFileSize(pendingFile.size)}
                    </Text>
                  )}
                </View>
              </View>
            ) : null}

            {pendingFile && (
              <TextInput
                value={pendingFile.caption}
                onChangeText={(val) =>
                  setPendingFile((prev) => (prev ? { ...prev, caption: val } : null))
                }
                placeholder="Optional caption..."
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  {
                    flex: 0,
                    backgroundColor: palette.inputBg,
                    borderColor: palette.border,
                    color: palette.text,
                    marginBottom: 14,
                  },
                ]}
              />
            )}

            <View style={styles.confirmBtnRow}>
              <Pressable
                onPress={() => setPendingFile(null)}
                style={[styles.confirmCancelBtn, { borderColor: palette.border }]}
              >
                <Text style={[styles.confirmCancelText, { color: palette.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void confirmAndSendFile()}
                style={[styles.confirmActionBtn, { backgroundColor: palette.accent }]}
              >
                <Ionicons name="send" size={16} color="#fff" />
                <Text style={styles.confirmActionText}>Send File</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Confirm Delete Modal */}
      <Modal visible={confirmDelete !== null} animationType="fade" transparent>
        <View style={styles.centerBackdrop}>
          <View
            style={[
              styles.centerCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: palette.text }]}>
              {confirmDelete?.bulk
                ? `Delete ${confirmDelete.ids.length} Messages?`
                : 'Delete Message?'}
            </Text>
            <Text style={[styles.confirmBodyText, { color: palette.textMuted }]}>
              {confirmDelete?.bulk
                ? 'Selected messages you are permitted to delete will be permanently removed.'
                : 'This message will be permanently removed from this chat.'}
            </Text>
            <View style={styles.confirmBtnRow}>
              <Pressable
                disabled={deleting}
                onPress={() => setConfirmDelete(null)}
                style={[styles.confirmCancelBtn, { borderColor: palette.border }]}
              >
                <Text style={[styles.confirmCancelText, { color: palette.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                disabled={deleting}
                onPress={() => void executeConfirmedDelete()}
                style={[styles.confirmActionBtn, { backgroundColor: palette.danger }]}
              >
                <Text style={styles.confirmActionText}>
                  {deleting ? 'Deleting...' : 'Delete'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Files Vault */}
      <Modal visible={vaultOpen} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: palette.text }]}>Shared Files Vault</Text>
              <Pressable onPress={() => setVaultOpen(false)}>
                <Ionicons name="close" size={22} color={palette.textMuted} />
              </Pressable>
            </View>
            <FlatList
              data={vaultDocs}
              keyExtractor={(d) => String(d.id)}
              style={{ maxHeight: 360 }}
              ListEmptyComponent={
                <Text style={[styles.emptyVault, { color: palette.textMuted }]}>
                  No documents shared in this chat yet.
                </Text>
              }
              renderItem={({ item: doc }) => (
                <Pressable
                  onPress={() => void Linking.openURL(apiClient.getDocumentUrl(doc.id, true))}
                  style={[styles.vaultRow, { borderBottomColor: palette.border }]}
                >
                  <Ionicons name="document-outline" size={20} color={palette.accentText} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.docName, { color: palette.text }]} numberOfLines={1}>
                      {doc.file_name}
                    </Text>
                    <Text style={[styles.docSize, { color: palette.textMuted }]}>
                      {formatFileSize(doc.size_bytes)} · {doc.sender_name}
                    </Text>
                  </View>
                  <Ionicons name="download-outline" size={18} color={palette.textMuted} />
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 8,
  },
  backBtn: { padding: 6 },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  headerSub: { fontSize: 12 },
  vaultBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  vaultBtnText: { fontSize: 12, fontWeight: '600' },
  feed: { padding: 14, gap: 8 },
  bubbleWrap: { flexDirection: 'row' },
  alignRight: { justifyContent: 'flex-end' },
  alignLeft: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '82%', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  forwardedText: { fontSize: 10, fontStyle: 'italic', marginBottom: 2 },
  senderName: { fontSize: 11, fontWeight: '700', marginBottom: 2 },
  imagePreview: { width: 220, height: 160, borderRadius: 10, marginBottom: 6 },
  docCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 10,
    marginBottom: 4,
  },
  docName: { fontSize: 13, fontWeight: '600' },
  docSize: { fontSize: 11 },
  bodyText: { fontSize: 14, lineHeight: 20 },
  timeText: { fontSize: 10, alignSelf: 'flex-end', marginTop: 3 },
  progressBarWrap: { paddingHorizontal: 14, paddingVertical: 6, borderTopWidth: 1 },
  progressText: { fontSize: 12 },
  editBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    gap: 8,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    gap: 8,
    borderTopWidth: 1,
  },
  attachBtn: { padding: 10, borderRadius: 12 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: { padding: 11, borderRadius: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  actionText: { fontSize: 15, fontWeight: '600' },
  emptyVault: { textAlign: 'center', paddingVertical: 24, fontSize: 13 },
  vaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  confirmImagePreview: {
    width: '100%',
    height: 190,
    borderRadius: 12,
    marginBottom: 12,
  },
  confirmFileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  confirmBtnRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  confirmCancelBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  confirmCancelText: { fontSize: 13, fontWeight: '600' },
  confirmActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  confirmActionText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  centerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 24,
  },
  centerCard: {
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    gap: 12,
  },
  confirmBodyText: { fontSize: 13, lineHeight: 19 },
});

import { useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatTime,
  getConversationTitle,
  getInitials,
  getPeerMember,
  type Conversation,
  type SocketStatus,
  type User,
} from '@funtime/shared';
import { apiClient } from '../lib/funtime';
import type { ThemeMode, ThemePalette } from '../lib/theme';

interface ConversationsScreenProps {
  currentUser: User;
  conversations: Conversation[];
  socketStatus: SocketStatus;
  palette: ThemePalette;
  onToggleTheme: (next: ThemeMode) => void;
  onOpenProfile: () => void;
  onSelect: (conv: Conversation) => void;
  onConversationCreated: (conv: Conversation) => void;
  onLogout: () => void;
}

export function ConversationsScreen({
  currentUser,
  conversations,
  socketStatus,
  palette,
  onToggleTheme,
  onOpenProfile,
  onSelect,
  onConversationCreated,
  onLogout,
}: ConversationsScreenProps) {
  const [filter, setFilter] = useState('');
  const [modalMode, setModalMode] = useState<'direct' | 'group' | null>(null);
  const [userQuery, setUserQuery] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const filtered = conversations.filter((c) =>
    getConversationTitle(c, currentUser.id).toLowerCase().includes(filter.trim().toLowerCase()),
  );

  const myAvatar = apiClient.resolveAssetUrl(currentUser.avatar_url);

  async function openModal(mode: 'direct' | 'group') {
    setModalMode(mode);
    setUserQuery('');
    setGroupTitle('');
    setSelectedIds([]);
    const list = await apiClient.searchUsers('');
    setUsers(list);
  }

  async function searchUsers(q: string) {
    setUserQuery(q);
    setUsers(await apiClient.searchUsers(q));
  }

  async function startDirect(peerId: number) {
    const conv = await apiClient.createOrGetDirect({ peer_user_id: peerId });
    setModalMode(null);
    onConversationCreated(conv);
  }

  async function createGroup() {
    if (!groupTitle.trim()) return;
    const conv = await apiClient.createGroup({
      title: groupTitle.trim(),
      member_ids: selectedIds,
    });
    setModalMode(null);
    onConversationCreated(conv);
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: palette.surface, borderBottomColor: palette.border },
        ]}
      >
        <Pressable onPress={onOpenProfile} style={styles.profileRow}>
          <View style={[styles.myAvatar, { backgroundColor: palette.surfaceAlt }]}>
            {myAvatar ? (
              <Image source={{ uri: myAvatar }} style={styles.myAvatarImg} />
            ) : (
              <Text style={[styles.avatarText, { color: palette.text }]}>
                {getInitials(currentUser.display_name)}
              </Text>
            )}
          </View>
          <View>
            <Text style={[styles.headerTitle, { color: palette.text }]}>
              {currentUser.display_name}
            </Text>
            <Text style={[styles.headerSub, { color: palette.textMuted }]}>
              @{currentUser.username} · {socketStatus}
            </Text>
          </View>
        </Pressable>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => onToggleTheme(palette.mode === 'dark' ? 'light' : 'dark')}
            style={[styles.iconBtn, { backgroundColor: palette.surfaceAlt }]}
          >
            <Ionicons
              name={palette.mode === 'dark' ? 'sunny-outline' : 'moon-outline'}
              size={18}
              color={palette.text}
            />
          </Pressable>
          <Pressable
            onPress={() => void openModal('direct')}
            style={[styles.iconBtn, { backgroundColor: palette.surfaceAlt }]}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={18} color={palette.text} />
          </Pressable>
          <Pressable
            onPress={() => void openModal('group')}
            style={[styles.iconBtn, { backgroundColor: palette.surfaceAlt }]}
          >
            <Ionicons name="people-outline" size={18} color={palette.text} />
          </Pressable>
          <Pressable
            onPress={onLogout}
            style={[styles.iconBtn, { backgroundColor: palette.surfaceAlt }]}
          >
            <Ionicons name="log-out-outline" size={18} color={palette.danger} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.searchWrap, { borderBottomColor: palette.border }]}>
        <TextInput
          value={filter}
          onChangeText={setFilter}
          placeholder="Search chats..."
          placeholderTextColor={palette.textMuted}
          style={[
            styles.searchInput,
            { backgroundColor: palette.surface, borderColor: palette.border, color: palette.text },
          ]}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.id)}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: palette.textMuted }]}>
            No conversations yet. Tap + above to start chatting.
          </Text>
        }
        renderItem={({ item }) => {
          const title = getConversationTitle(item, currentUser.id);
          const peer = getPeerMember(item, currentUser.id);
          const peerAvatar =
            item.type === 'direct' ? apiClient.resolveAssetUrl(peer?.avatar_url) : null;
          const online = item.type === 'direct' && Boolean(peer?.online);
          const last = item.last_message;
          const preview = last
            ? last.body || last.attachment?.file_name || 'Attachment'
            : 'No messages yet';

          return (
            <Pressable
              style={[styles.row, { borderBottomColor: palette.border, backgroundColor: palette.bg }]}
              onPress={() => onSelect(item)}
            >
              <View style={[styles.avatar, { backgroundColor: palette.surfaceAlt }]}>
                {peerAvatar ? (
                  <Image source={{ uri: peerAvatar }} style={styles.avatarImg} />
                ) : item.type === 'group' ? (
                  <Ionicons name="people" size={20} color={palette.accentText} />
                ) : (
                  <Text style={[styles.avatarText, { color: palette.text }]}>
                    {getInitials(title)}
                  </Text>
                )}
                {online && (
                  <View style={[styles.onlineDot, { borderColor: palette.bg }]} />
                )}
              </View>

              <View style={styles.rowBody}>
                <View style={styles.rowTop}>
                  <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={[styles.rowTime, { color: palette.textMuted }]}>
                    {formatTime(last?.created_at ?? item.last_message_at)}
                  </Text>
                </View>
                <View style={styles.rowBottom}>
                  <Text style={[styles.rowPreview, { color: palette.textMuted }]} numberOfLines={1}>
                    {preview}
                  </Text>
                  {item.unread_count > 0 && (
                    <View style={[styles.badge, { backgroundColor: palette.accent }]}>
                      <Text style={styles.badgeText}>{item.unread_count}</Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>
          );
        }}
      />

      <Modal visible={modalMode !== null} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: palette.text }]}>
                {modalMode === 'direct' ? 'New 1-to-1 Chat' : 'New Group Chat'}
              </Text>
              <Pressable onPress={() => setModalMode(null)}>
                <Ionicons name="close" size={22} color={palette.textMuted} />
              </Pressable>
            </View>

            {modalMode === 'group' && (
              <TextInput
                value={groupTitle}
                onChangeText={setGroupTitle}
                placeholder="Group name"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.searchInput,
                  {
                    backgroundColor: palette.inputBg,
                    borderColor: palette.border,
                    color: palette.text,
                    marginBottom: 10,
                  },
                ]}
              />
            )}

            <TextInput
              value={userQuery}
              onChangeText={(q) => void searchUsers(q)}
              placeholder="Search users..."
              placeholderTextColor={palette.textMuted}
              style={[
                styles.searchInput,
                {
                  backgroundColor: palette.inputBg,
                  borderColor: palette.border,
                  color: palette.text,
                  marginBottom: 10,
                },
              ]}
            />

            <FlatList
              data={users}
              keyExtractor={(u) => String(u.id)}
              style={{ maxHeight: 260 }}
              renderItem={({ item: u }) => {
                const selected = selectedIds.includes(u.id);
                return (
                  <Pressable
                    style={[styles.userRow, { borderBottomColor: palette.border }]}
                    onPress={() => {
                      if (modalMode === 'direct') {
                        void startDirect(u.id);
                      } else {
                        setSelectedIds((prev) =>
                          prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id],
                        );
                      }
                    }}
                  >
                    <View>
                      <Text style={[styles.userName, { color: palette.text }]}>
                        {u.display_name}
                      </Text>
                      <Text style={[styles.userHandle, { color: palette.textMuted }]}>
                        @{u.username}
                      </Text>
                    </View>
                    {modalMode === 'group' ? (
                      <Ionicons
                        name={selected ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={selected ? palette.accent : palette.textMuted}
                      />
                    ) : (
                      <Text style={[styles.chatAction, { color: palette.accentText }]}>Chat</Text>
                    )}
                  </Pressable>
                );
              }}
            />

            {modalMode === 'group' && (
              <Pressable
                style={[styles.createBtn, { backgroundColor: palette.accent }]}
                onPress={() => void createGroup()}
              >
                <Text style={styles.createBtnText}>
                  Create Group ({selectedIds.length} members)
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  myAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  myAvatarImg: { width: 38, height: 38 },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  headerSub: { fontSize: 11 },
  headerActions: { flexDirection: 'row', gap: 6 },
  iconBtn: { padding: 8, borderRadius: 10 },
  searchWrap: { padding: 12, borderBottomWidth: 1 },
  searchInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: { width: 46, height: 46, borderRadius: 23 },
  avatarText: { fontWeight: '700', fontSize: 15 },
  onlineDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#34d399',
    borderWidth: 2,
  },
  rowBody: { flex: 1 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  rowTitle: { fontSize: 15, fontWeight: '600', flex: 1, marginRight: 8 },
  rowTime: { fontSize: 11 },
  rowBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowPreview: { fontSize: 13, flex: 1, marginRight: 8 },
  badge: {
    borderRadius: 10,
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  modalCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    borderTopWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  userRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  userName: { fontSize: 14, fontWeight: '600' },
  userHandle: { fontSize: 12 },
  chatAction: { fontWeight: '700', fontSize: 13 },
  createBtn: { marginTop: 14, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  createBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});

import { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getConversationTitle,
  type Conversation,
  type User,
} from '@funtime/shared';
import { apiClient } from '../lib/funtime';
import type { ThemePalette } from '../lib/theme';

interface ForwardModalProps {
  visible: boolean;
  currentUser: User;
  conversations: Conversation[];
  messageIds: number[];
  palette: ThemePalette;
  onClose: () => void;
  onForwarded: (targetConvIds: number[]) => void;
}

export function ForwardModal({
  visible,
  currentUser,
  conversations,
  messageIds,
  palette,
  onClose,
  onForwarded,
}: ForwardModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [sending, setSending] = useState(false);

  const filtered = conversations.filter((c) =>
    getConversationTitle(c, currentUser.id).toLowerCase().includes(query.trim().toLowerCase()),
  );

  function toggle(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleForward() {
    if (selectedIds.length === 0 || messageIds.length === 0 || sending) return;
    setSending(true);
    try {
      await apiClient.forwardMessages(messageIds, selectedIds);
      const targets = [...selectedIds];
      setSelectedIds([]);
      setQuery('');
      onForwarded(targets);
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: palette.text }]}>
              Forward {messageIds.length > 1 ? `${messageIds.length} Messages` : 'Message'}
            </Text>
            <Pressable onPress={onClose}>
              <Ionicons name="close" size={22} color={palette.textMuted} />
            </Pressable>
          </View>

          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search destination chats..."
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: palette.inputBg,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />

          <FlatList
            data={filtered}
            keyExtractor={(c) => String(c.id)}
            style={{ maxHeight: 280 }}
            renderItem={({ item: c }) => {
              const title = getConversationTitle(c, currentUser.id);
              const selected = selectedIds.includes(c.id);
              return (
                <Pressable
                  onPress={() => toggle(c.id)}
                  style={[styles.row, { borderBottomColor: palette.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
                      {title}
                    </Text>
                    <Text style={[styles.rowSub, { color: palette.textMuted }]}>
                      {c.type === 'group' ? `Group · ${c.members.length} members` : 'Direct chat'}
                    </Text>
                  </View>
                  <Ionicons
                    name={selected ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={selected ? palette.accent : palette.textMuted}
                  />
                </Pressable>
              );
            }}
          />

          <Pressable
            disabled={selectedIds.length === 0 || sending}
            onPress={() => void handleForward()}
            style={[
              styles.btn,
              { backgroundColor: palette.accent, opacity: selectedIds.length === 0 ? 0.45 : 1 },
            ]}
          >
            <Text style={styles.btnText}>
              {sending ? 'Forwarding...' : `Forward (${selectedIds.length})`}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  card: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, borderTopWidth: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 17, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    gap: 10,
  },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowSub: { fontSize: 12 },
  btn: { marginTop: 14, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
});

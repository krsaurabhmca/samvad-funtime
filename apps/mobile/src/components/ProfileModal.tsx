import { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { getInitials, type User } from '@funtime/shared';
import { apiClient } from '../lib/funtime';
import type { ThemeMode, ThemePalette } from '../lib/theme';

interface ProfileModalProps {
  visible: boolean;
  user: User;
  palette: ThemePalette;
  onToggleTheme: (next: ThemeMode) => void;
  onUserUpdated: (user: User) => void;
  onClose: () => void;
}

export function ProfileModal({
  visible,
  user,
  palette,
  onToggleTheme,
  onUserUpdated,
  onClose,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const avatarUri = apiClient.resolveAssetUrl(user.avatar_url);

  async function handlePickAvatar() {
    const picked = await DocumentPicker.getDocumentAsync({
      type: 'image/*',
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiClient.uploadAvatar({
        uri: asset.uri,
        name: asset.name,
        type: asset.mimeType || 'image/jpeg',
      });
      onUserUpdated(updated);
      setNotice('Profile photo updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload photo');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiClient.updateProfile({ avatar_url: '' });
      onUserUpdated(updated);
      setNotice('Profile photo removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove photo');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveName() {
    if (!displayName.trim() || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiClient.updateProfile({ display_name: displayName.trim() });
      onUserUpdated(updated);
      setNotice('Display name updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword() {
    if (!currentPassword || newPassword.length < 6 || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiClient.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setNotice('Password changed successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change password');
    } finally {
      setBusy(false);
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
            <Text style={[styles.title, { color: palette.text }]}>My Profile</Text>
            <Pressable onPress={onClose}>
              <Ionicons name="close" size={22} color={palette.textMuted} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 500 }} keyboardShouldPersistTaps="handled">
            {/* Avatar & info */}
            <View style={[styles.section, { borderBottomColor: palette.border }]}>
              <View style={styles.avatarRow}>
                <View style={[styles.avatar, { backgroundColor: palette.surfaceAlt }]}>
                  {avatarUri ? (
                    <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
                  ) : (
                    <Text style={[styles.avatarText, { color: palette.text }]}>
                      {getInitials(user.display_name)}
                    </Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: palette.text }]}>{user.display_name}</Text>
                  <Text style={[styles.meta, { color: palette.textMuted }]}>
                    @{user.username} · {user.email}
                  </Text>
                  <View style={styles.photoBtns}>
                    <Pressable
                      onPress={() => void handlePickAvatar()}
                      disabled={busy}
                      style={[styles.smallBtn, { backgroundColor: palette.accent }]}
                    >
                      <Ionicons name="camera-outline" size={14} color="#fff" />
                      <Text style={styles.smallBtnText}>Photo</Text>
                    </Pressable>
                    {user.avatar_url ? (
                      <Pressable
                        onPress={() => void handleRemoveAvatar()}
                        disabled={busy}
                        style={[
                          styles.smallBtn,
                          { backgroundColor: palette.surfaceAlt },
                        ]}
                      >
                        <Text style={[styles.smallBtnText, { color: palette.danger }]}>Remove</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </View>
            </View>

            {/* Theme toggle */}
            <View style={[styles.section, styles.themeRow, { borderBottomColor: palette.border }]}>
              <View>
                <Text style={[styles.label, { color: palette.text, marginTop: 0 }]}>Appearance</Text>
                <Text style={[styles.meta, { color: palette.textMuted }]}>Light or Dark theme</Text>
              </View>
              <View style={[styles.themeSwitch, { backgroundColor: palette.bg }]}>
                <Pressable
                  onPress={() => onToggleTheme('light')}
                  style={[
                    styles.themeOpt,
                    palette.mode === 'light' && { backgroundColor: palette.surface },
                  ]}
                >
                  <Ionicons name="sunny-outline" size={14} color={palette.text} />
                  <Text style={[styles.themeOptText, { color: palette.text }]}>Light</Text>
                </Pressable>
                <Pressable
                  onPress={() => onToggleTheme('dark')}
                  style={[
                    styles.themeOpt,
                    palette.mode === 'dark' && { backgroundColor: palette.surfaceAlt },
                  ]}
                >
                  <Ionicons name="moon-outline" size={14} color={palette.text} />
                  <Text style={[styles.themeOptText, { color: palette.text }]}>Dark</Text>
                </Pressable>
              </View>
            </View>

            {/* Display Name */}
            <View style={[styles.section, { borderBottomColor: palette.border }]}>
              <Text style={[styles.label, { color: palette.text }]}>Display Name</Text>
              <View style={styles.inlineRow}>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  style={[
                    styles.input,
                    {
                      flex: 1,
                      backgroundColor: palette.inputBg,
                      borderColor: palette.border,
                      color: palette.text,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => void handleSaveName()}
                  disabled={busy}
                  style={[styles.saveBtn, { backgroundColor: palette.accent }]}
                >
                  <Text style={styles.saveBtnText}>Save</Text>
                </Pressable>
              </View>
            </View>

            {/* Password */}
            <View style={{ paddingTop: 12 }}>
              <Text style={[styles.label, { color: palette.text }]}>Change Password</Text>
              <TextInput
                value={currentPassword}
                onChangeText={setCurrentPassword}
                secureTextEntry
                placeholder="Current password"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.inputBg,
                    borderColor: palette.border,
                    color: palette.text,
                    marginBottom: 8,
                  },
                ]}
              />
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                placeholder="New password (min 6 chars)"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.inputBg,
                    borderColor: palette.border,
                    color: palette.text,
                    marginBottom: 10,
                  },
                ]}
              />
              <Pressable
                onPress={() => void handleChangePassword()}
                disabled={busy}
                style={[styles.pwBtn, { backgroundColor: palette.surfaceAlt }]}
              >
                <Text style={[styles.pwBtnText, { color: palette.text }]}>Update Password</Text>
              </Pressable>
            </View>

            {notice && <Text style={[styles.msg, { color: palette.accentText }]}>{notice}</Text>}
            {error && <Text style={[styles.msg, { color: palette.danger }]}>{error}</Text>}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  card: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 18,
    borderTopWidth: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 17, fontWeight: '700' },
  section: { paddingVertical: 14, borderBottomWidth: 1 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: 60, height: 60 },
  avatarText: { fontSize: 20, fontWeight: '700' },
  name: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 2 },
  photoBtns: { flexDirection: 'row', gap: 8, marginTop: 8 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  smallBtnText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  themeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  themeSwitch: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 4 },
  themeOpt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  themeOptText: { fontSize: 12, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  inlineRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  saveBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  pwBtn: { borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  pwBtnText: { fontWeight: '700', fontSize: 13 },
  msg: { fontSize: 12, marginTop: 10, fontWeight: '600' },
});

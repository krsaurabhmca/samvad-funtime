import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { User } from '@funtime/shared';
import { apiClient, saveAuthToken, saveServerUrl } from '../lib/funtime';
import type { ThemeMode, ThemePalette } from '../lib/theme';

interface AuthScreenProps {
  initialServerUrl: string;
  palette: ThemePalette;
  onToggleTheme: (next: ThemeMode) => void;
  onAuthenticated: (token: string, user: User) => void;
}

export function AuthScreen({
  initialServerUrl,
  palette,
  onToggleTheme,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [serverUrl, setServerUrl] = useState(initialServerUrl);
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    setError(null);
    setLoading(true);
    try {
      await saveServerUrl(serverUrl);
      const res =
        mode === 'login'
          ? await apiClient.login({ identifier: identifier.trim(), password })
          : await apiClient.register({
              username: username.trim(),
              display_name: displayName.trim() || username.trim(),
              email: email.trim(),
              password,
            });
      await saveAuthToken(res.token);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: palette.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          <View>
            <Text style={[styles.title, { color: palette.text }]}>Funtime</Text>
            <Text style={[styles.subtitle, { color: palette.textMuted }]}>
              Fast Chat &amp; Document Sharing
            </Text>
          </View>
          <Pressable
            onPress={() => onToggleTheme(palette.mode === 'dark' ? 'light' : 'dark')}
            style={[
              styles.themeBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Ionicons
              name={palette.mode === 'dark' ? 'sunny-outline' : 'moon-outline'}
              size={20}
              color={palette.text}
            />
          </Pressable>
        </View>

        <View style={[styles.tabs, { backgroundColor: palette.surface }]}>
          <Pressable
            onPress={() => {
              setMode('login');
              setError(null);
            }}
            style={[styles.tab, mode === 'login' && { backgroundColor: palette.accent }]}
          >
            <Text
              style={[
                styles.tabText,
                { color: mode === 'login' ? '#fff' : palette.textMuted },
              ]}
            >
              Sign In
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMode('register');
              setError(null);
            }}
            style={[styles.tab, mode === 'register' && { backgroundColor: palette.accent }]}
          >
            <Text
              style={[
                styles.tabText,
                { color: mode === 'register' ? '#fff' : palette.textMuted },
              ]}
            >
              Register
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.label, { color: palette.text }]}>Backend Server URL</Text>
        <TextInput
          value={serverUrl}
          onChangeText={setServerUrl}
          autoCapitalize="none"
          keyboardType="url"
          placeholder="http://10.0.2.2:8080"
          placeholderTextColor={palette.textMuted}
          style={[
            styles.input,
            { backgroundColor: palette.surface, borderColor: palette.border, color: palette.text },
          ]}
        />

        {mode === 'login' ? (
          <>
            <Text style={[styles.label, { color: palette.text }]}>Username or Email</Text>
            <TextInput
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              placeholder="alice"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </>
        ) : (
          <>
            <Text style={[styles.label, { color: palette.text }]}>Username</Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              placeholder="alice_dev"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
            <Text style={[styles.label, { color: palette.text }]}>Display Name</Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Alice"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
            <Text style={[styles.label, { color: palette.text }]}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="alice@example.com"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  color: palette.text,
                },
              ]}
            />
          </>
        )}

        <Text style={[styles.label, { color: palette.text }]}>Password</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••"
          placeholderTextColor={palette.textMuted}
          style={[
            styles.input,
            { backgroundColor: palette.surface, borderColor: palette.border, color: palette.text },
          ]}
        />

        {error && <Text style={[styles.error, { color: palette.danger }]}>{error}</Text>}

        <Pressable
          style={[styles.button, { backgroundColor: palette.accent }]}
          onPress={() => void handleSubmit()}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>
              {mode === 'login' ? 'Sign In' : 'Create Account'}
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 24, paddingTop: 48 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  title: { fontSize: 30, fontWeight: '700' },
  subtitle: { fontSize: 13, marginTop: 2 },
  themeBtn: { padding: 10, borderRadius: 12, borderWidth: 1 },
  tabs: { flexDirection: 'row', borderRadius: 12, padding: 4, marginBottom: 18 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: 'center' },
  tabText: { fontWeight: '600', fontSize: 14 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  error: { fontSize: 13, marginTop: 12 },
  button: { marginTop: 22, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});

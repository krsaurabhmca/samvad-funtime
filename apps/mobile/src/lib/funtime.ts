import * as SecureStore from 'expo-secure-store';
import { FuntimeClient, FuntimeSocket } from '@funtime/shared';
import type { ThemeMode } from './theme';

const TOKEN_KEY = 'funtime_jwt';
const SERVER_URL_KEY = 'funtime_server_url';
const THEME_KEY = 'funtime_theme';

// 10.0.2.2 routes to host localhost from Android Emulator; change in-app for physical devices.
export const DEFAULT_SERVER_URL = 'http://10.0.2.2:8080';

export const apiClient = new FuntimeClient({ baseUrl: DEFAULT_SERVER_URL });
export const wsSocket = new FuntimeSocket(DEFAULT_SERVER_URL);

export async function loadSessionConfig(): Promise<{
  token: string | null;
  serverUrl: string;
  theme: ThemeMode;
}> {
  const [token, savedUrl, savedTheme] = await Promise.all([
    SecureStore.getItemAsync(TOKEN_KEY),
    SecureStore.getItemAsync(SERVER_URL_KEY),
    SecureStore.getItemAsync(THEME_KEY),
  ]);
  const serverUrl = savedUrl?.trim() || DEFAULT_SERVER_URL;
  const theme: ThemeMode = savedTheme === 'light' ? 'light' : 'dark';
  apiClient.setBaseUrl(serverUrl);
  wsSocket.setBaseUrl(serverUrl);
  apiClient.setToken(token);
  return { token, serverUrl, theme };
}

export async function saveServerUrl(url: string) {
  const clean = url.trim().replace(/\/+$/, '') || DEFAULT_SERVER_URL;
  await SecureStore.setItemAsync(SERVER_URL_KEY, clean);
  apiClient.setBaseUrl(clean);
  wsSocket.setBaseUrl(clean);
}

export async function saveAuthToken(token: string | null) {
  if (token) {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }
  apiClient.setToken(token);
}

export async function saveThemeMode(theme: ThemeMode) {
  await SecureStore.setItemAsync(THEME_KEY, theme);
}

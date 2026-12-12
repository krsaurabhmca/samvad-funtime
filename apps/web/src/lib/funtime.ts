import { FuntimeClient, FuntimeSocket } from '@funtime/shared';

const STORAGE_TOKEN_KEY = 'funtime_jwt';

export const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.trim() || 'http://localhost:8080';

export const apiClient = new FuntimeClient({
  baseUrl: API_BASE_URL,
  token: localStorage.getItem(STORAGE_TOKEN_KEY),
});

export const wsSocket = new FuntimeSocket(API_BASE_URL);

export function saveAuthToken(token: string | null) {
  if (token) {
    localStorage.setItem(STORAGE_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(STORAGE_TOKEN_KEY);
  }
  apiClient.setToken(token);
}

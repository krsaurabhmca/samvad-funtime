import type { Conversation, Member } from './types';

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let val = bytes / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i += 1;
  }
  return `${val.toFixed(val >= 10 ? 0 : 1)} ${units[i]}`;
}

export function formatTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function getPeerMember(conv: Conversation, currentUserId: number): Member | undefined {
  if (conv.type !== 'direct') return undefined;
  return conv.members.find((m) => m.user_id !== currentUserId) ?? conv.members[0];
}

export function getConversationTitle(conv: Conversation, currentUserId: number): string {
  if (conv.type === 'group') {
    return conv.title?.trim() || `Group #${conv.id}`;
  }
  const peer = getPeerMember(conv, currentUserId);
  return peer?.display_name || peer?.username || `Chat #${conv.id}`;
}

export function getInitials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function makeClientMsgId(): string {
  return `ft_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const URL_RE = /(https?:\/\/[^\s<>"']+)/gi;

function trimTrailingPunctuation(raw: string): { clean: string; trailing: string } {
  const m = raw.match(/^(.*?)([.,!?;:)\]]+)$/);
  if (!m || !m[1]) return { clean: raw, trailing: '' };
  return { clean: m[1], trailing: m[2] };
}

export function extractFirstUrl(text?: string | null): string | null {
  if (!text) return null;
  const match = text.match(URL_RE);
  if (!match || !match[0]) return null;
  return trimTrailingPunctuation(match[0]).clean;
}

export function splitTextWithUrls(text: string): Array<{ text: string; isUrl: boolean }> {
  const out: Array<{ text: string; isUrl: boolean }> = [];
  let lastIdx = 0;
  URL_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = URL_RE.exec(text)) !== null) {
    if (match.index > lastIdx) {
      out.push({ text: text.slice(lastIdx, match.index), isUrl: false });
    }
    const { clean, trailing } = trimTrailingPunctuation(match[0]);
    out.push({ text: clean, isUrl: true });
    if (trailing) {
      out.push({ text: trailing, isUrl: false });
    }
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < text.length) {
    out.push({ text: text.slice(lastIdx), isUrl: false });
  }
  return out;
}

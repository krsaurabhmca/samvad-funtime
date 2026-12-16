import type { Conversation, Member, Message } from './types';

export type ReceiptStatus = 'sent' | 'delivered' | 'read';

function isDeliveredToMember(member: Member, message: Message): boolean {
  if (member.online) return true;
  if (!member.last_seen_at) return false;
  const seenMs = Date.parse(member.last_seen_at);
  const msgMs = Date.parse(message.created_at);
  return !Number.isNaN(seenMs) && !Number.isNaN(msgMs) && seenMs >= msgMs;
}

/** Computes sent / delivered / read status for an outgoing message. */
export function getReceiptInfo(
  message: Message,
  conversation: Conversation,
  currentUserId: number,
): { status: ReceiptStatus; label: string } {
  if (conversation.type === 'broadcast') {
    return { status: 'sent', label: 'Sent to recipients' };
  }
  const peers = conversation.members.filter((m) => m.user_id !== currentUserId);
  if (peers.length === 0) {
    return { status: 'sent', label: 'Sent' };
  }
  const readCount = peers.filter((m) => m.last_read_message_id >= message.id).length;
  if (readCount > 0) {
    const label =
      conversation.type === 'group' ? `Read by ${readCount} of ${peers.length}` : 'Read';
    return { status: 'read', label };
  }
  if (peers.some((m) => isDeliveredToMember(m, message))) {
    return { status: 'delivered', label: 'Delivered' };
  }
  return { status: 'sent', label: 'Sent' };
}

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
  if (conv.type === 'group' || conv.type === 'broadcast') {
    return conv.title?.trim() || (conv.type === 'broadcast' ? `Broadcast #${conv.id}` : `Group #${conv.id}`);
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

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function extractYouTubeId(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    const parts = u.pathname.split('/').filter(Boolean);
    let id = '';
    if (host === 'youtu.be') {
      id = parts[0] ?? '';
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id =
        u.searchParams.get('v') ??
        (['shorts', 'embed', 'live'].includes(parts[0] ?? '') ? (parts[1] ?? '') : '');
    }
    return YT_ID_RE.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function getYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`;
}

export function isImageAttachment(mimeType?: string | null, fileName?: string | null): boolean {
  if (mimeType && mimeType.toLowerCase().startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(fileName ?? '');
}

export function isPdfAttachment(mimeType?: string | null, fileName?: string | null): boolean {
  if (mimeType && mimeType.toLowerCase() === 'application/pdf') return true;
  return /\.pdf$/i.test(fileName ?? '');
}

export function isAudioAttachment(mimeType?: string | null, fileName?: string | null): boolean {
  if (mimeType && mimeType.toLowerCase().startsWith('audio/')) return true;
  return /\.(m4a|mp3|ogg|oga|opus|wav|webm|aac)$/i.test(fileName ?? '');
}

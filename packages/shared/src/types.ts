export interface User {
  id: number;
  username: string;
  display_name: string;
  email?: string | null;
  mobile?: string | null;
  avatar_url?: string | null;
  role?: 'admin' | 'user' | 'member';
  created_by?: number | null;
  last_seen_at?: string | null;
  created_at: string;
}

export interface Member {
  user_id: number;
  username: string;
  display_name: string;
  avatar_url?: string | null;
  role: 'admin' | 'member';
  last_read_message_id: number;
  online: boolean;
  joined_at: string;
  last_seen_at?: string | null;
}

export interface Attachment {
  id: number;
  uploader_id: number;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  download_url: string;
  created_at: string;
}

export interface VaultDocument extends Attachment {
  message_id: number;
  sender_id: number;
  sender_name: string;
}

export type MessageType = 'text' | 'document' | 'image' | 'audio' | 'system';

export interface ReplyPreview {
  id: number;
  sender_id: number;
  sender_name: string;
  type: MessageType;
  body?: string | null;
  attachment_name?: string | null;
}

export interface Message {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender_username: string;
  sender_name: string;
  client_msg_id?: string | null;
  type: MessageType;
  body?: string | null;
  attachment?: Attachment | null;
  reply_to_id?: number | null;
  reply_to?: ReplyPreview | null;
  forwarded_from_id?: number | null;
  created_at: string;
  edited_at?: string | null;
}

export type ConversationType = 'direct' | 'group' | 'broadcast';

export interface Conversation {
  id: number;
  type: ConversationType;
  title?: string | null;
  description?: string | null;
  avatar_url?: string | null;
  only_admins_post?: boolean;
  is_pinned?: boolean;
  pinned_at?: string | null;
  created_by: number;
  last_message_at?: string | null;
  created_at: string;
  unread_count: number;
  last_message?: Message | null;
  members: Member[];
}

export type StatusType = 'text' | 'image';

export interface StatusItem {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  avatar_url?: string | null;
  type: StatusType;
  text_body?: string | null;
  link_url?: string | null;
  bg_color: string;
  attachment_id?: number | null;
  media_url?: string | null;
  view_count: number;
  viewed_by_me: boolean;
  created_at: string;
  expires_at: string;
}

export interface StatusViewer {
  user_id: number;
  username: string;
  display_name: string;
  avatar_url?: string | null;
  viewed_at: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface APIKeyRecord {
  id: number;
  name: string;
  key_prefix: string;
  scopes: string;
  last_used_at?: string | null;
  revoked_at?: string | null;
  created_at: string;
}

export interface CreatedAPIKey {
  id: number;
  name: string;
  key_prefix: string;
  scopes: string;
  api_key: string;
}

export interface WebhookRecord {
  id: number;
  url: string;
  events: string;
  active: boolean;
  created_at: string;
}

export interface CreatedWebhook {
  id: number;
  url: string;
  events: string;
  secret: string;
}

export type WSEventType =
  | 'ws.ready'
  | 'pong'
  | 'message.created'
  | 'message.updated'
  | 'message.deleted'
  | 'message.read'
  | 'typing.start'
  | 'typing.stop'
  | 'user.online'
  | 'user.offline'
  | 'conversation.updated'
  | 'conversation.removed';

export interface MessageDeletedPayload {
  conversation_id: number;
  message_ids: number[];
}

export interface WSEvent<T = unknown> {
  type: WSEventType;
  payload: T;
  sent_at: string;
}

export interface TypingPayload {
  conversation_id: number;
  user_id: number;
}

export interface ReadReceiptPayload {
  conversation_id: number;
  user_id: number;
  message_id: number;
}

export interface PresencePayload {
  user_id: number;
  online: boolean;
}

export type UploadFileInput =
  | File
  | Blob
  | {
      uri: string;
      name: string;
      type: string;
    };

export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  image_url?: string;
  site_name?: string;
  domain: string;
}

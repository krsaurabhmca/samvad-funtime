import type {
  APIKeyRecord,
  Attachment,
  AuthResponse,
  Conversation,
  CreatedAPIKey,
  CreatedWebhook,
  LinkPreview,
  Message,
  MessageType,
  StatusItem,
  StatusType,
  StatusViewer,
  UploadFileInput,
  User,
  VaultDocument,
  WebhookRecord,
} from './types';

export class FuntimeAPIError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'FuntimeAPIError';
    this.status = status;
  }
}

export interface FuntimeClientOptions {
  baseUrl: string;
  token?: string | null;
}

export class FuntimeClient {
  private baseUrl: string;
  private token: string | null;
  private previewCache = new Map<string, Promise<LinkPreview>>();

  constructor(opts: FuntimeClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.token = opts.token ?? null;
  }

  setBaseUrl(url: string) {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  setToken(token: string | null) {
    this.token = token;
  }

  getToken(): string | null {
    return this.token;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    if (this.token) {
      headers.set('Authorization', `Bearer ${this.token}`);
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    const text = await res.text();
    let json: Record<string, unknown> = {};
    if (text) {
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        json = {};
      }
    }

    if (!res.ok) {
      const msg = typeof json.error === 'string' ? json.error : `Request failed (${res.status})`;
      throw new FuntimeAPIError(res.status, msg);
    }

    return json as T;
  }

  // ---- Auth & Users ----

  register(input: {
    display_name: string;
    mobile: string;
    password: string;
    username?: string;
    email?: string;
  }): Promise<AuthResponse> {
    return this.request<AuthResponse>('/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  login(input: { identifier: string; password: string }): Promise<AuthResponse> {
    return this.request<AuthResponse>('/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async me(): Promise<User> {
    const data = await this.request<{ user: User }>('/v1/me');
    return data.user;
  }

  async updateProfile(input: {
    display_name?: string;
    username?: string;
    email?: string;
    mobile?: string;
    avatar_url?: string;
  }): Promise<User> {
    const data = await this.request<{ user: User }>('/v1/me', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return data.user;
  }

  async changePassword(input: { current_password: string; new_password: string }): Promise<void> {
    await this.request('/v1/me/password', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async searchUsers(q = '', opts?: { exact?: boolean }): Promise<User[]> {
    const exactParam = opts?.exact ? '&exact=1' : '';
    const data = await this.request<{ users: User[] }>(
      `/v1/users?q=${encodeURIComponent(q)}${exactParam}`,
    );
    return data.users;
  }

  async listContacts(): Promise<User[]> {
    const data = await this.request<{ contacts: User[] }>('/v1/contacts');
    return data.contacts;
  }

  // ---- Conversations ----

  async listConversations(): Promise<Conversation[]> {
    const data = await this.request<{ conversations: Conversation[] }>('/v1/conversations');
    return data.conversations;
  }

  async createOrGetDirect(input: { peer_user_id?: number; peer_username?: string }): Promise<Conversation> {
    const data = await this.request<{ conversation: Conversation }>('/v1/conversations/direct', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.conversation;
  }

  async createGroup(input: { title: string; description?: string; member_ids: number[] }): Promise<Conversation> {
    const data = await this.request<{ conversation: Conversation }>('/v1/conversations/group', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.conversation;
  }

  async createBroadcast(input: { title: string; recipient_ids: number[] }): Promise<Conversation> {
    const data = await this.request<{ conversation: Conversation }>('/v1/conversations/broadcast', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.conversation;
  }

  async getConversation(id: number): Promise<Conversation> {
    const data = await this.request<{ conversation: Conversation }>(`/v1/conversations/${id}`);
    return data.conversation;
  }

  async updateConversation(
    convId: number,
    input: { title?: string; description?: string; avatar_url?: string; only_admins_post?: boolean },
  ): Promise<Conversation> {
    const data = await this.request<{ conversation: Conversation }>(`/v1/conversations/${convId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return data.conversation;
  }

  async uploadConversationAvatar(convId: number, file: UploadFileInput, fileName?: string): Promise<Conversation> {
    const form = new FormData();
    if ('uri' in file) {
      form.append('file', file as unknown as Blob);
    } else {
      form.append('file', file, fileName ?? (file instanceof File ? file.name : 'group-icon.jpg'));
    }
    const data = await this.request<{ conversation: Conversation }>(`/v1/conversations/${convId}/avatar`, {
      method: 'POST',
      body: form,
    });
    return data.conversation;
  }

  async pinConversation(convId: number, pinned: boolean): Promise<void> {
    await this.request(`/v1/conversations/${convId}/pin`, {
      method: 'POST',
      body: JSON.stringify({ pinned }),
    });
  }

  async deleteConversation(convId: number): Promise<void> {
    await this.request(`/v1/conversations/${convId}`, { method: 'DELETE' });
  }

  async addGroupMember(convId: number, userId: number): Promise<Conversation> {
    const data = await this.request<{ conversation: Conversation }>(`/v1/conversations/${convId}/members`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
    return data.conversation;
  }

  async updateGroupMemberRole(convId: number, userId: number, role: 'admin' | 'member'): Promise<Conversation> {
    const data = await this.request<{ conversation: Conversation }>(
      `/v1/conversations/${convId}/members/${userId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      },
    );
    return data.conversation;
  }

  async removeGroupMember(convId: number, userId: number): Promise<void> {
    await this.request(`/v1/conversations/${convId}/members/${userId}`, { method: 'DELETE' });
  }

  // ---- 24h Statuses ----

  async listStatuses(): Promise<StatusItem[]> {
    const data = await this.request<{ statuses: StatusItem[] }>('/v1/statuses');
    return data.statuses;
  }

  async createStatus(input: {
    type?: StatusType;
    text_body?: string;
    link_url?: string;
    bg_color?: string;
  }): Promise<StatusItem> {
    const data = await this.request<{ status: StatusItem }>('/v1/statuses', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.status;
  }

  async uploadStatusMedia(input: {
    file: UploadFileInput;
    fileName?: string;
    text_body?: string;
    link_url?: string;
    bg_color?: string;
  }): Promise<StatusItem> {
    const form = new FormData();
    if ('uri' in input.file) {
      form.append('file', input.file as unknown as Blob);
    } else {
      form.append('file', input.file, input.fileName ?? (input.file instanceof File ? input.file.name : 'status.jpg'));
    }
    if (input.text_body) form.append('text_body', input.text_body);
    if (input.link_url) form.append('link_url', input.link_url);
    if (input.bg_color) form.append('bg_color', input.bg_color);
    const data = await this.request<{ status: StatusItem }>('/v1/statuses/media', {
      method: 'POST',
      body: form,
    });
    return data.status;
  }

  async viewStatus(statusId: number): Promise<number> {
    const data = await this.request<{ view_count: number }>(`/v1/statuses/${statusId}/view`, {
      method: 'POST',
    });
    return data.view_count;
  }

  async getStatusViewers(statusId: number): Promise<StatusViewer[]> {
    const data = await this.request<{ viewers: StatusViewer[] }>(`/v1/statuses/${statusId}/views`);
    return data.viewers;
  }

  async deleteStatus(statusId: number): Promise<void> {
    await this.request(`/v1/statuses/${statusId}`, { method: 'DELETE' });
  }

  // ---- Messages ----

  async listMessages(convId: number, opts?: { beforeId?: number; limit?: number }): Promise<Message[]> {
    const params = new URLSearchParams();
    if (opts?.beforeId) params.set('before_id', String(opts.beforeId));
    if (opts?.limit) params.set('limit', String(opts.limit));
    const qs = params.toString();
    const data = await this.request<{ messages: Message[] }>(
      `/v1/conversations/${convId}/messages${qs ? `?${qs}` : ''}`,
    );
    return data.messages;
  }

  async sendMessage(
    convId: number,
    input: {
      body?: string;
      type?: MessageType;
      attachment_id?: number;
      reply_to_id?: number;
      client_msg_id?: string;
    },
  ): Promise<Message> {
    const data = await this.request<{ message: Message }>(`/v1/conversations/${convId}/messages`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.message;
  }

  async searchMessages(convId: number, q: string): Promise<Message[]> {
    const data = await this.request<{ messages: Message[] }>(
      `/v1/conversations/${convId}/search?q=${encodeURIComponent(q)}`,
    );
    return data.messages;
  }

  async editMessage(messageId: number, body: string): Promise<Message> {
    const data = await this.request<{ message: Message }>(`/v1/messages/${messageId}`, {
      method: 'PATCH',
      body: JSON.stringify({ body }),
    });
    return data.message;
  }

  async deleteMessage(messageId: number): Promise<void> {
    await this.request(`/v1/messages/${messageId}`, { method: 'DELETE' });
  }

  async deleteMessages(convId: number, messageIds: number[]): Promise<{ deleted_ids: number[] }> {
    return this.request<{ deleted_ids: number[] }>(`/v1/conversations/${convId}/messages/delete`, {
      method: 'POST',
      body: JSON.stringify({ message_ids: messageIds }),
    });
  }

  async forwardMessages(messageIds: number[], targetConversationIds: number[]): Promise<Message[]> {
    const data = await this.request<{ messages: Message[] }>('/v1/messages/forward', {
      method: 'POST',
      body: JSON.stringify({
        message_ids: messageIds,
        target_conversation_ids: targetConversationIds,
      }),
    });
    return data.messages;
  }

  async markRead(convId: number, messageId = 0): Promise<void> {
    await this.request(`/v1/conversations/${convId}/read`, {
      method: 'POST',
      body: JSON.stringify({ message_id: messageId }),
    });
  }

  // ---- Documents & Files Vault ----

  uploadDocument(
    input: {
      file: UploadFileInput;
      fileName?: string;
      conversationId?: number;
      body?: string;
      replyToId?: number;
      clientMsgId?: string;
    },
    onProgress?: (percent: number) => void,
  ): Promise<{ attachment: Attachment; message?: Message }> {
    return new Promise((resolve, reject) => {
      const form = new FormData();
      if ('uri' in input.file) {
        form.append('file', input.file as unknown as Blob);
      } else {
        form.append('file', input.file, input.fileName ?? (input.file instanceof File ? input.file.name : 'document'));
      }
      if (input.conversationId) form.append('conversation_id', String(input.conversationId));
      if (input.body) form.append('body', input.body);
      if (input.replyToId) form.append('reply_to_id', String(input.replyToId));
      if (input.clientMsgId) form.append('client_msg_id', input.clientMsgId);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${this.baseUrl}/v1/documents`);
      if (this.token) {
        xhr.setRequestHeader('Authorization', `Bearer ${this.token}`);
      }

      if (xhr.upload && onProgress) {
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            onProgress(Math.round((ev.loaded / ev.total) * 100));
          }
        };
      }

      xhr.onload = () => {
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
        } catch {
          parsed = {};
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed as { attachment: Attachment; message?: Message });
        } else {
          const msg = typeof parsed.error === 'string' ? parsed.error : `Upload failed (${xhr.status})`;
          reject(new FuntimeAPIError(xhr.status, msg));
        }
      };

      xhr.onerror = () => reject(new FuntimeAPIError(0, 'Network error during upload'));
      xhr.send(form);
    });
  }

  async uploadAvatar(file: UploadFileInput, fileName?: string): Promise<User> {
    const form = new FormData();
    if ('uri' in file) {
      form.append('file', file as unknown as Blob);
    } else {
      form.append('file', file, fileName ?? (file instanceof File ? file.name : 'avatar.jpg'));
    }
    const data = await this.request<{ user: User }>('/v1/me/avatar', {
      method: 'POST',
      body: form,
    });
    return data.user;
  }

  async listConversationDocuments(convId: number, kind?: 'document' | 'image'): Promise<VaultDocument[]> {
    const qs = kind ? `?kind=${kind}` : '';
    const data = await this.request<{ documents: VaultDocument[] }>(`/v1/conversations/${convId}/documents${qs}`);
    return data.documents;
  }

  getDocumentUrl(attachmentId: number, download = false): string {
    const params = new URLSearchParams();
    if (download) params.set('download', '1');
    if (this.token) params.set('token', this.token);
    const qs = params.toString();
    return `${this.baseUrl}/v1/documents/${attachmentId}${qs ? `?${qs}` : ''}`;
  }

  resolveAssetUrl(pathOrUrl?: string | null): string | null {
    if (!pathOrUrl) return null;
    if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
      return pathOrUrl;
    }
    const clean = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
    if (!this.token) return `${this.baseUrl}${clean}`;
    const sep = clean.includes('?') ? '&' : '?';
    return `${this.baseUrl}${clean}${sep}token=${encodeURIComponent(this.token)}`;
  }

  getLinkPreview(url: string): Promise<LinkPreview> {
    const cached = this.previewCache.get(url);
    if (cached) return cached;

    const req = this.request<{ preview: LinkPreview }>(
      `/v1/link-preview?url=${encodeURIComponent(url)}`,
    )
      .then((d) => d.preview)
      .catch((err) => {
        this.previewCache.delete(url);
        throw err;
      });
    this.previewCache.set(url, req);
    return req;
  }

  // ---- Developer API Keys & Webhooks ----

  async listAPIKeys(): Promise<APIKeyRecord[]> {
    const data = await this.request<{ api_keys: APIKeyRecord[] }>('/v1/api-keys');
    return data.api_keys;
  }

  createAPIKey(name: string, scopes?: string): Promise<CreatedAPIKey> {
    return this.request<CreatedAPIKey>('/v1/api-keys', {
      method: 'POST',
      body: JSON.stringify({ name, scopes: scopes ?? '' }),
    });
  }

  async revokeAPIKey(id: number): Promise<void> {
    await this.request(`/v1/api-keys/${id}`, { method: 'DELETE' });
  }

  async listWebhooks(): Promise<WebhookRecord[]> {
    const data = await this.request<{ webhooks: WebhookRecord[] }>('/v1/webhooks');
    return data.webhooks;
  }

  createWebhook(url: string, events?: string): Promise<CreatedWebhook> {
    return this.request<CreatedWebhook>('/v1/webhooks', {
      method: 'POST',
      body: JSON.stringify({ url, events: events ?? '' }),
    });
  }

  async deleteWebhook(id: number): Promise<void> {
    await this.request(`/v1/webhooks/${id}`, { method: 'DELETE' });
  }

  // ---- Admin Managed Members ----

  async listManagedMembers(): Promise<User[]> {
    const data = await this.request<{ members: User[] }>('/v1/admin/members');
    return data.members;
  }

  async createManagedMember(input: {
    display_name: string;
    username: string;
    password: string;
    mobile?: string;
    role?: 'admin' | 'user' | 'member';
  }): Promise<User> {
    const data = await this.request<{ member: User }>('/v1/admin/members', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.member;
  }

  async updateManagedMember(
    id: number,
    input: {
      display_name?: string;
      username?: string;
      mobile?: string;
      password?: string;
      role?: 'admin' | 'user' | 'member';
    },
  ): Promise<User> {
    const data = await this.request<{ member: User }>(`/v1/admin/members/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return data.member;
  }

  async deleteManagedMember(id: number): Promise<void> {
    await this.request(`/v1/admin/members/${id}`, { method: 'DELETE' });
  }
}

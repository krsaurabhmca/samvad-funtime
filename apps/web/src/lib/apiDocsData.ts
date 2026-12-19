export type ApiCategory =
  | 'Auth & Profile'
  | 'Admin Users'
  | 'Chats & Groups'
  | 'Messages'
  | 'Documents & Vault'
  | 'Statuses & Preview'
  | 'API Keys & Push'
  | 'Webhooks & WebSocket';

export type CodeLang = 'curl' | 'javascript' | 'php' | 'python';

export interface ApiParamDoc {
  name: string;
  location: 'body' | 'query' | 'path' | 'form';
  type: string;
  required?: boolean;
  description: string;
}

export interface ApiEndpointDoc {
  id: string;
  category: ApiCategory;
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' | 'WS';
  path: string;
  title: string;
  access: 'Public' | 'All Users' | 'Full User & Admin' | 'Admin Only';
  summary: string;
  params?: ApiParamDoc[];
  sampleBody?: Record<string, unknown>;
  sampleMultipart?: Record<string, string>;
  useApiKeyExample?: boolean;
  sampleResponse: unknown;
}

export const API_CATEGORIES: ApiCategory[] = [
  'Auth & Profile',
  'Admin Users',
  'Chats & Groups',
  'Messages',
  'Documents & Vault',
  'Statuses & Preview',
  'API Keys & Push',
  'Webhooks & WebSocket',
];

export const API_ENDPOINTS: ApiEndpointDoc[] = [
  {
    id: 'health',
    category: 'Auth & Profile',
    method: 'GET',
    path: '/health',
    title: 'Health & Database Check',
    access: 'Public',
    summary: 'Verify API uptime, MySQL connectivity, and running backend version.',
    sampleResponse: { database: true, status: 'ok', version: '1.6.3' },
  },
  {
    id: 'login',
    category: 'Auth & Profile',
    method: 'POST',
    path: '/v1/auth/login',
    title: 'Login (Mobile, Username, or Email)',
    access: 'Public',
    summary: 'Authenticates an existing user, employee, or admin and returns a JWT Bearer token.',
    params: [
      { name: 'identifier', location: 'body', type: 'string', required: true, description: 'Username (with or without @), mobile number, or email' },
      { name: 'password', location: 'body', type: 'string', required: true, description: 'Account password' },
    ],
    sampleBody: { identifier: 'rahul_admin', password: 'secret123' },
    sampleResponse: {
      token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      user: {
        id: 1,
        username: 'rahul_admin',
        display_name: 'Rahul Sharma',
        mobile: '+919876543210',
        role: 'admin',
      },
    },
  },
  {
    id: 'me',
    category: 'Auth & Profile',
    method: 'GET',
    path: '/v1/me',
    title: 'Get Current Authenticated User',
    access: 'All Users',
    summary: 'Returns the currently authenticated user profile and role.',
    sampleResponse: {
      user: {
        id: 1,
        username: 'rahul_admin',
        display_name: 'Rahul Sharma',
        email: 'rahul@offerplant.com',
        mobile: '+919876543210',
        avatar_url: '/v1/documents/15',
        role: 'admin',
      },
    },
  },
  {
    id: 'update-me',
    category: 'Auth & Profile',
    method: 'PATCH',
    path: '/v1/me',
    title: 'Update Profile Details',
    access: 'Full User & Admin',
    summary: 'Updates display_name, username, email, mobile, or avatar_url (blocked 403 for Employee).',
    params: [
      { name: 'display_name', location: 'body', type: 'string', description: '1-80 characters' },
      { name: 'username', location: 'body', type: 'string', description: '3-32 alphanumeric or underscore characters' },
      { name: 'email', location: 'body', type: 'string', description: 'Email address (or "" to clear)' },
      { name: 'mobile', location: 'body', type: 'string', description: '7-15 digits (optional leading +)' },
    ],
    sampleBody: {
      display_name: 'Rahul S.',
      username: 'rahul_s',
      email: 'rahul@offerplant.com',
    },
    sampleResponse: {
      user: { id: 1, username: 'rahul_s', display_name: 'Rahul S.', role: 'admin' },
    },
  },
  {
    id: 'upload-avatar',
    category: 'Auth & Profile',
    method: 'POST',
    path: '/v1/me/avatar',
    title: 'Upload Profile Photo',
    access: 'Full User & Admin',
    summary: 'Uploads an image file and sets user.avatar_url in one request.',
    params: [{ name: 'file', location: 'form', type: 'file', required: true, description: 'Image file (image/*)' }],
    sampleMultipart: { file: '@avatar.jpg' },
    sampleResponse: {
      attachment: { id: 15, download_url: '/v1/documents/15', mime_type: 'image/jpeg' },
      user: { id: 1, avatar_url: '/v1/documents/15' },
    },
  },
  {
    id: 'admin-list-members',
    category: 'Admin Users',
    method: 'GET',
    path: '/v1/admin/members',
    title: 'List All Managed Users, Employees & Admins',
    access: 'Admin Only',
    summary: 'Returns every other user, employee, and admin account for admin management.',
    sampleResponse: {
      members: [
        {
          id: 5,
          username: 'emp_ravi',
          display_name: 'Ravi Kumar',
          mobile: '9988776655',
          role: 'member',
          created_by: 1,
          created_at: '2026-12-19T10:20:00Z',
        },
      ],
    },
  },
  {
    id: 'admin-create-member',
    category: 'Admin Users',
    method: 'POST',
    path: '/v1/admin/members',
    title: 'Create Admin, Full User, or Employee',
    access: 'Admin Only',
    summary: 'Creates a new account with admin-chosen login ID, password, optional mobile, and role (admin | user | member).',
    params: [
      { name: 'display_name', location: 'body', type: 'string', required: true, description: 'Full name (1-80 chars)' },
      { name: 'username', location: 'body', type: 'string', required: true, description: 'Login ID (3-32 alphanumeric/underscore)' },
      { name: 'password', location: 'body', type: 'string', required: true, description: 'Minimum 4 characters' },
      { name: 'mobile', location: 'body', type: 'string', description: 'Optional 7-15 digit phone number' },
      { name: 'role', location: 'body', type: 'string', description: '"admin", "user" (Full User), or "member" (Employee)' },
    ],
    sampleBody: {
      display_name: 'Ravi Kumar',
      username: 'emp_ravi',
      password: 'emp@2026',
      mobile: '9988776655',
      role: 'member',
    },
    sampleResponse: {
      member: {
        id: 5,
        username: 'emp_ravi',
        display_name: 'Ravi Kumar',
        mobile: '9988776655',
        role: 'member',
        created_by: 1,
      },
    },
  },
  {
    id: 'admin-update-member',
    category: 'Admin Users',
    method: 'PATCH',
    path: '/v1/admin/members/{id}',
    title: 'Update Account Role, Details, or Password',
    access: 'Admin Only',
    summary: 'Changes another account role (admin/user/member), name, login ID, mobile, or resets password.',
    params: [
      { name: 'id', location: 'path', type: 'uint64', required: true, description: 'Target user ID' },
      { name: 'role', location: 'body', type: 'string', description: '"admin", "user", or "member"' },
      { name: 'password', location: 'body', type: 'string', description: 'New password (min 4 chars)' },
    ],
    sampleBody: { role: 'user', password: 'newPassword123' },
    sampleResponse: {
      member: { id: 5, username: 'emp_ravi', role: 'user' },
    },
  },
  {
    id: 'admin-delete-member',
    category: 'Admin Users',
    method: 'DELETE',
    path: '/v1/admin/members/{id}',
    title: 'Delete Managed User / Employee',
    access: 'Admin Only',
    summary: 'Deletes the account cleanly in a transaction (removes DMs/sent messages, transfers owned groups to deleting admin).',
    params: [{ name: 'id', location: 'path', type: 'uint64', required: true, description: 'Target user ID (cannot be your own ID)' }],
    sampleResponse: { deleted: true },
  },
  {
    id: 'list-conversations',
    category: 'Chats & Groups',
    method: 'GET',
    path: '/v1/conversations',
    title: 'List All Conversations',
    access: 'All Users',
    summary: 'Lists 1-to-1, group, and broadcast chats. Employee (member) accounts receive redacted group member lists.',
    sampleResponse: {
      conversations: [
        {
          id: 10,
          type: 'group',
          title: 'Sales Team',
          only_admins_post: false,
          is_pinned: true,
          unread_count: 2,
        },
      ],
    },
  },
  {
    id: 'search-users',
    category: 'Chats & Groups',
    method: 'GET',
    path: '/v1/users?q=anita&exact=1',
    title: 'Search Users by Exact Username or Mobile',
    access: 'Full User & Admin',
    summary: 'Finds peers to start a chat with. exact=1 matches complete username or mobile without exposing private phone/email.',
    params: [
      { name: 'q', location: 'query', type: 'string', required: true, description: 'Exact username or mobile number' },
      { name: 'exact', location: 'query', type: 'string', description: 'Set to "1" for exact lookup' },
    ],
    sampleResponse: {
      users: [{ id: 2, username: 'anita', display_name: 'Anita Verma', role: 'user' }],
    },
  },
  {
    id: 'create-direct',
    category: 'Chats & Groups',
    method: 'POST',
    path: '/v1/conversations/direct',
    title: 'Start or Reuse 1-to-1 Chat',
    access: 'Full User & Admin',
    summary: 'Opens or creates a 1-to-1 conversation by peer_user_id or peer_username (blocked 403 for Employee).',
    params: [
      { name: 'peer_username', location: 'body', type: 'string', description: 'Target username (or pass peer_user_id)' },
      { name: 'peer_user_id', location: 'body', type: 'uint64', description: 'Target user ID' },
    ],
    sampleBody: { peer_username: 'anita' },
    sampleResponse: { conversation: { id: 12, type: 'direct', unread_count: 0 } },
  },
  {
    id: 'create-group',
    category: 'Chats & Groups',
    method: 'POST',
    path: '/v1/conversations/group',
    title: 'Create Group Conversation',
    access: 'Full User & Admin',
    summary: 'Creates a group chat with creator as group admin and listed member_ids as participants.',
    params: [
      { name: 'title', location: 'body', type: 'string', required: true, description: 'Group title' },
      { name: 'description', location: 'body', type: 'string', description: 'Optional group description' },
      { name: 'member_ids', location: 'body', type: 'uint64[]', required: true, description: 'Array of user IDs to add' },
    ],
    sampleBody: { title: 'Project Alpha', description: 'Daily standup & files', member_ids: [2, 5] },
    sampleResponse: { conversation: { id: 14, type: 'group', title: 'Project Alpha' } },
  },
  {
    id: 'create-broadcast',
    category: 'Chats & Groups',
    method: 'POST',
    path: '/v1/conversations/broadcast',
    title: 'Create 1-to-1 Broadcast List',
    access: 'Full User & Admin',
    summary: 'Creates a broadcast list that delivers messages individually as 1-to-1 DMs to each recipient.',
    params: [
      { name: 'title', location: 'body', type: 'string', required: true, description: 'Broadcast list name' },
      { name: 'recipient_ids', location: 'body', type: 'uint64[]', required: true, description: 'Array of recipient user IDs' },
    ],
    sampleBody: { title: 'All Staff Alerts', recipient_ids: [2, 5, 6] },
    sampleResponse: { conversation: { id: 15, type: 'broadcast', title: 'All Staff Alerts' } },
  },
  {
    id: 'group-settings',
    category: 'Chats & Groups',
    method: 'PATCH',
    path: '/v1/conversations/{id}',
    title: 'Update Group Settings / Admin-Only Post',
    access: 'Full User & Admin',
    summary: 'Group admin updates title, description, or toggles only_admins_post.',
    sampleBody: { title: 'Sales HQ', only_admins_post: true },
    sampleResponse: { conversation: { id: 14, only_admins_post: true } },
  },
  {
    id: 'pin-conv',
    category: 'Chats & Groups',
    method: 'POST',
    path: '/v1/conversations/{id}/pin',
    title: 'Pin / Unpin Conversation',
    access: 'Full User & Admin',
    summary: 'Pins or unpins a chat to the top of the conversation list for the current user.',
    sampleBody: { pinned: true },
    sampleResponse: { pinned: true },
  },
  {
    id: 'send-unified-text',
    category: 'Messages',
    method: 'POST',
    path: '/v1/send',
    title: 'Simple Send API — Text / Link (to User, Mobile, or Group)',
    access: 'All Users',
    useApiKeyExample: true,
    summary: 'Single easiest endpoint for sending text or links. Target by "to" (username or mobile), "recipient_user_id", or "conversation_id".',
    params: [
      { name: 'to', location: 'body', type: 'string', description: 'Recipient username (e.g. "anita") OR mobile number (e.g. "9876543210")' },
      { name: 'conversation_id', location: 'body', type: 'uint64', description: 'Target an existing group, broadcast, or 1-to-1 chat ID' },
      { name: 'recipient_user_id', location: 'body', type: 'uint64', description: 'Target by numeric user ID' },
      { name: 'body', location: 'body', type: 'string', required: true, description: 'Message text or link (aliases: "text", "caption")' },
      { name: 'reply_to_id', location: 'body', type: 'uint64', description: 'Optional parent message ID to reply to' },
      { name: 'client_msg_id', location: 'body', type: 'string', description: 'Optional unique idempotency key' },
    ],
    sampleBody: {
      to: 'anita',
      body: 'Hello! Order #INV-2026-41 is confirmed: https://offerplant.com',
      client_msg_id: 'erp_order_41',
    },
    sampleResponse: {
      message: {
        id: 210,
        conversation_id: 12,
        sender_id: 1,
        type: 'text',
        body: 'Hello! Order #INV-2026-41 is confirmed: https://offerplant.com',
        created_at: '2026-12-19T10:25:00Z',
      },
    },
  },
  {
    id: 'send-unified-file',
    category: 'Messages',
    method: 'POST',
    path: '/v1/send',
    title: 'Simple Send API — Upload File (PDF / Image / Voice Note)',
    access: 'All Users',
    useApiKeyExample: true,
    summary: 'Send any file directly using multipart/form-data to "to" (username/mobile) or "conversation_id". Auto-detects image, audio, or document!',
    params: [
      { name: 'file', location: 'form', type: 'file', required: true, description: 'PDF, image, audio, or any document (up to MAX_UPLOAD_MB)' },
      { name: 'to', location: 'form', type: 'string', description: 'Recipient username or mobile (or pass conversation_id)' },
      { name: 'body', location: 'form', type: 'string', description: 'Optional caption (alias: "caption")' },
    ],
    sampleMultipart: {
      to: 'anita',
      file: '@invoice.pdf',
      body: 'October Invoice PDF',
    },
    sampleResponse: {
      attachment: {
        id: 31,
        file_name: 'invoice.pdf',
        mime_type: 'application/pdf',
        download_url: '/v1/documents/31',
      },
      message: { id: 211, conversation_id: 12, type: 'document', body: 'October Invoice PDF' },
    },
  },
  {
    id: 'send-unified-url-base64',
    category: 'Messages',
    method: 'POST',
    path: '/v1/send',
    title: 'Simple Send API — Remote File URL or Base64 in JSON',
    access: 'All Users',
    useApiKeyExample: true,
    summary: 'Send an attachment inside JSON using "file_url" (public PDF/image link) or "file_base64" (raw base64 or data URL) without multipart!',
    params: [
      { name: 'to', location: 'body', type: 'string', description: 'Username, mobile, or pass conversation_id' },
      { name: 'file_url', location: 'body', type: 'string', description: 'Public https:// file URL (Funtime downloads & attaches it automatically)' },
      { name: 'file_base64', location: 'body', type: 'string', description: 'Alternative: base64 file string or data:application/pdf;base64,...' },
      { name: 'file_name', location: 'body', type: 'string', description: 'Optional file name (e.g. "receipt.pdf")' },
      { name: 'body', location: 'body', type: 'string', description: 'Optional caption' },
    ],
    sampleBody: {
      to: '9876543210',
      file_url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
      file_name: 'receipt.pdf',
      body: 'Payment receipt attached',
    },
    sampleResponse: {
      attachment: { id: 32, file_name: 'receipt.pdf', mime_type: 'application/pdf', download_url: '/v1/documents/32' },
      message: { id: 212, conversation_id: 12, type: 'document', body: 'Payment receipt attached' },
    },
  },
  {
    id: 'api-send-message',
    category: 'Messages',
    method: 'POST',
    path: '/v1/messages',
    title: 'Integration API Alias: Send Message or Attachment',
    access: 'All Users',
    useApiKeyExample: true,
    summary: 'Supports the exact same unified capabilities as /v1/send (text, multipart file, file_base64, file_url, attachment_id).',
    params: [
      { name: 'recipient_username', location: 'body', type: 'string', description: 'Creates/reuses 1-to-1 DM automatically' },
      { name: 'recipient_user_id', location: 'body', type: 'uint64', description: 'Alternative to recipient_username' },
      { name: 'conversation_id', location: 'body', type: 'uint64', description: 'Target an existing group or DM chat directly' },
      { name: 'type', location: 'body', type: 'string', description: '"text" (default), "document", "image", or "audio"' },
      { name: 'body', location: 'body', type: 'string', required: true, description: 'Message text or caption' },
      { name: 'client_msg_id', location: 'body', type: 'string', description: 'Optional idempotency key for safe retries' },
    ],
    sampleBody: {
      recipient_username: 'anita',
      type: 'text',
      body: 'Invoice #INV-2026-41 is ready!',
      client_msg_id: 'erp_inv_2026_41',
    },
    sampleResponse: {
      message: {
        id: 210,
        conversation_id: 12,
        sender_id: 1,
        type: 'text',
        body: 'Invoice #INV-2026-41 is ready!',
        created_at: '2026-12-19T10:25:00Z',
      },
    },
  },
  {
    id: 'list-messages',
    category: 'Messages',
    method: 'GET',
    path: '/v1/conversations/{id}/messages?limit=50',
    title: 'List Messages (Cursor Pagination)',
    access: 'All Users',
    summary: 'Fetches messages ordered chronologically. Pass before_id=<oldest_id> to paginate older history (max limit 100).',
    params: [
      { name: 'before_id', location: 'query', type: 'uint64', description: 'Return messages older than this message ID' },
      { name: 'limit', location: 'query', type: 'int', description: '1-100 (defaults to 50)' },
    ],
    sampleResponse: {
      messages: [
        {
          id: 210,
          conversation_id: 12,
          sender_id: 1,
          sender_name: 'Rahul Sharma',
          type: 'text',
          body: 'Invoice #INV-2026-41 is ready!',
          created_at: '2026-12-19T10:25:00Z',
        },
      ],
    },
  },
  {
    id: 'send-conv-message',
    category: 'Messages',
    method: 'POST',
    path: '/v1/conversations/{id}/messages',
    title: 'Send / Reply to a Conversation',
    access: 'All Users',
    summary: 'Sends a text or attachment-linked message into conversation {id}, optionally replying to reply_to_id.',
    sampleBody: {
      type: 'text',
      body: 'Thanks, received!',
      reply_to_id: 210,
      client_msg_id: 'cli_002',
    },
    sampleResponse: {
      message: { id: 211, conversation_id: 12, reply_to_id: 210, body: 'Thanks, received!' },
    },
  },
  {
    id: 'edit-message',
    category: 'Messages',
    method: 'PATCH',
    path: '/v1/messages/{id}',
    title: 'Edit Message (10-Minute Window)',
    access: 'All Users',
    summary: 'Sender can edit message text within 10 minutes of sending (returns 403 after 10 minutes).',
    sampleBody: { body: 'Invoice #INV-2026-42 is ready!' },
    sampleResponse: { message: { id: 210, body: 'Invoice #INV-2026-42 is ready!', edited_at: '2026-12-19T10:27:00Z' } },
  },
  {
    id: 'delete-message',
    category: 'Messages',
    method: 'DELETE',
    path: '/v1/messages/{id}',
    title: 'Delete Message (10-Minute Window)',
    access: 'All Users',
    summary: 'Soft-deletes a message within 10 minutes of sending (also supports POST /v1/conversations/{id}/messages/delete for bulk).',
    sampleResponse: { deleted: true, conversation_id: 12, message_id: 210 },
  },
  {
    id: 'forward-messages',
    category: 'Messages',
    method: 'POST',
    path: '/v1/messages/forward',
    title: 'Forward Messages',
    access: 'All Users',
    summary: 'Forwards one or more messages to one or more target conversations.',
    sampleBody: { message_ids: [210], target_conversation_ids: [14, 15] },
    sampleResponse: { messages: [{ id: 215, conversation_id: 14, forwarded_from_id: 210 }] },
  },
  {
    id: 'mark-read',
    category: 'Messages',
    method: 'POST',
    path: '/v1/conversations/{id}/read',
    title: 'Mark Messages Read (Blue Ticks)',
    access: 'All Users',
    summary: 'Updates last_read_message_id and broadcasts message.read over WebSocket.',
    sampleBody: { message_id: 211 },
    sampleResponse: { ok: true },
  },
  {
    id: 'upload-document',
    category: 'Documents & Vault',
    method: 'POST',
    path: '/v1/documents',
    title: 'Upload & Send PDF, Image, or Audio',
    access: 'All Users',
    useApiKeyExample: true,
    summary: 'Uploads a file (multipart/form-data). If conversation_id is provided, also sends it immediately as a message.',
    params: [
      { name: 'file', location: 'form', type: 'file', required: true, description: 'Document, image, or audio file (up to MAX_UPLOAD_MB)' },
      { name: 'conversation_id', location: 'form', type: 'uint64', description: 'Optional target chat ID to auto-send message' },
      { name: 'body', location: 'form', type: 'string', description: 'Optional caption' },
      { name: 'client_msg_id', location: 'form', type: 'string', description: 'Optional idempotency key' },
    ],
    sampleMultipart: {
      file: '@invoice.pdf',
      conversation_id: '12',
      body: 'Monthly Invoice PDF',
    },
    sampleResponse: {
      attachment: {
        id: 31,
        file_name: 'invoice.pdf',
        mime_type: 'application/pdf',
        size_bytes: 184320,
        download_url: '/v1/documents/31',
      },
      message: { id: 212, conversation_id: 12, type: 'document', body: 'Monthly Invoice PDF' },
    },
  },
  {
    id: 'download-document',
    category: 'Documents & Vault',
    method: 'GET',
    path: '/v1/documents/{id}?download=1',
    title: 'Stream or Download Attachment',
    access: 'All Users',
    summary: 'Streams file with HTTP Range support. Add ?download=1 to force attachment download.',
    sampleResponse: 'Binary file stream (Content-Type & Content-Disposition headers)',
  },
  {
    id: 'vault-documents',
    category: 'Documents & Vault',
    method: 'GET',
    path: '/v1/conversations/{id}/documents?kind=document',
    title: 'List Conversation Files Vault',
    access: 'Full User & Admin',
    summary: 'Lists latest 100 files in a chat. Optional kind=image or kind=document filter.',
    sampleResponse: {
      documents: [
        {
          id: 31,
          file_name: 'invoice.pdf',
          mime_type: 'application/pdf',
          download_url: '/v1/documents/31',
          message_id: 212,
          sender_name: 'Rahul Sharma',
        },
      ],
    },
  },
  {
    id: 'create-status',
    category: 'Statuses & Preview',
    method: 'POST',
    path: '/v1/statuses',
    title: 'Post 24-Hour Text / Link Status',
    access: 'Full User & Admin',
    summary: 'Creates a 24h expiring status visible to users who share a chat or group with you.',
    sampleBody: {
      type: 'text',
      text_body: 'New feature live today!',
      link_url: 'https://offerplant.com',
      bg_color: '#008069',
    },
    sampleResponse: {
      status: { id: 7, type: 'text', text_body: 'New feature live today!', view_count: 0 },
    },
  },
  {
    id: 'upload-status-media',
    category: 'Statuses & Preview',
    method: 'POST',
    path: '/v1/statuses/media',
    title: 'Post 24-Hour Image Status',
    access: 'Full User & Admin',
    summary: 'Uploads an image status with optional text_body caption and link_url.',
    sampleMultipart: {
      file: '@promo.jpg',
      text_body: 'Festive Offer',
      link_url: 'https://offerplant.com',
    },
    sampleResponse: { status: { id: 8, type: 'image', media_url: '/v1/documents/35' } },
  },
  {
    id: 'link-preview',
    category: 'Statuses & Preview',
    method: 'GET',
    path: '/v1/link-preview?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ',
    title: 'Fetch Link / YouTube Metadata Preview',
    access: 'All Users',
    summary: 'Extracts Open Graph & YouTube metadata for public http/https URLs (private/local IPs blocked).',
    sampleResponse: {
      preview: { url: 'https://youtu.be/dQw4w9WgXcQ', title: '...', site_name: 'YouTube', domain: 'youtu.be' },
    },
  },
  {
    id: 'create-api-key',
    category: 'API Keys & Push',
    method: 'POST',
    path: '/v1/api-keys',
    title: 'Create Developer API Key',
    access: 'Full User & Admin',
    summary: 'Generates an ft_live_... API key for server-to-server integrations (raw key shown once).',
    sampleBody: { name: 'ERP Integration', scopes: 'messages:write,conversations:read,documents:write' },
    sampleResponse: {
      id: 3,
      name: 'ERP Integration',
      key_prefix: 'ft_live_9a2f1c0b',
      api_key: 'ft_live_9a2f1c0b...',
    },
  },
  {
    id: 'register-push',
    category: 'API Keys & Push',
    method: 'POST',
    path: '/v1/push-tokens',
    title: 'Register FCM Push Notification Token',
    access: 'All Users',
    summary: 'Associates an Android FCM device token with the authenticated user for background alerts.',
    sampleBody: { platform: 'android', token: 'fcm_device_registration_token' },
    sampleResponse: { registered: true },
  },
  {
    id: 'create-webhook',
    category: 'Webhooks & WebSocket',
    method: 'POST',
    path: '/v1/webhooks',
    title: 'Register Webhook Endpoint',
    access: 'Full User & Admin',
    summary: 'Subscribes an HTTPS endpoint to message.created, document.uploaded, or * with an HMAC secret.',
    sampleBody: { url: 'https://yourapp.com/hooks/funtime', events: 'message.created,document.uploaded' },
    sampleResponse: {
      id: 4,
      url: 'https://yourapp.com/hooks/funtime',
      events: 'message.created,document.uploaded',
      secret: 'whsec_7f4b2c...',
    },
  },
  {
    id: 'websocket',
    category: 'Webhooks & WebSocket',
    method: 'WS',
    path: '/v1/ws?token=<jwt_or_api_key>',
    title: 'Real-Time WebSocket Stream',
    access: 'All Users',
    summary: 'Receives live message.created, message.updated, message.deleted, message.read, typing.start/stop, and user.online/offline.',
    sampleResponse: {
      outbound_events: [
        'ws.ready',
        'pong',
        'message.created',
        'message.updated',
        'message.deleted',
        'message.read',
        'conversation.updated',
        'conversation.removed',
        'typing.start',
        'typing.stop',
        'user.online',
        'user.offline',
      ],
      inbound_frames: [
        { type: 'ping' },
        { type: 'typing.start', conversation_id: 10 },
        { type: 'message.read', conversation_id: 10, message_id: 211 },
      ],
    },
  },
];

export function buildCodeSnippet(
  ep: ApiEndpointDoc,
  lang: CodeLang,
  baseUrl: string,
  authToken: string,
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const fullUrl = `${cleanBase}${ep.path}`;
  const isApiKey = authToken.startsWith('ft_live_') || (ep.useApiKeyExample && !authToken);
  const effectiveToken = authToken || (isApiKey ? 'ft_live_your_api_key' : 'YOUR_JWT_TOKEN');

  if (ep.method === 'WS') {
    const wsBase = cleanBase.replace(/^http/, 'ws');
    const wsUrl = `${wsBase}/v1/ws?token=${effectiveToken}`;
    if (lang === 'javascript') {
      return `const ws = new WebSocket('${wsUrl}');
ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  console.log(data.type, data.payload);
};
ws.onopen = () => ws.send(JSON.stringify({ type: 'ping' }));`;
    }
    if (lang === 'python') {
      return `# pip install websockets
import asyncio, json, websockets

async def listen():
    async with websockets.connect("${wsUrl}") as ws:
        await ws.send(json.dumps({"type": "ping"}))
        async for msg in ws:
            print(json.loads(msg))

asyncio.run(listen())`;
    }
    if (lang === 'php') {
      return `// Connect using Ratchet/Pawl or any WebSocket client to:
// ${wsUrl}
// Send: {"type":"typing.start","conversation_id":10}`;
    }
    return `# Test WebSocket with websocat (or any WS client):
websocat "${wsUrl}"
# Send heartbeat:
{"type":"ping"}`;
  }

  const authHeaderName = isApiKey ? 'X-API-Key' : 'Authorization';
  const authHeaderVal = isApiKey ? effectiveToken : `Bearer ${effectiveToken}`;
  const needsAuth = ep.access !== 'Public';

  if (ep.sampleMultipart) {
    if (lang === 'curl') {
      const formLines = Object.entries(ep.sampleMultipart)
        .map(([k, v]) => `  -F "${k}=${v}"`)
        .join(' \\\n');
      return `curl -X ${ep.method} "${fullUrl}" \\\n${
        needsAuth ? `  -H "${authHeaderName}: ${authHeaderVal}" \\\n` : ''
      }${formLines}`;
    }
    if (lang === 'javascript') {
      const appends = Object.entries(ep.sampleMultipart)
        .map(([k, v]) =>
          v.startsWith('@')
            ? `form.append('${k}', fileInput.files[0]); // ${v.slice(1)}`
            : `form.append('${k}', '${v}');`,
        )
        .join('\n');
      return `const form = new FormData();
${appends}

const res = await fetch('${fullUrl}', {
  method: '${ep.method}',${needsAuth ? `\n  headers: { '${authHeaderName}': '${authHeaderVal}' },` : ''}
  body: form,
});
console.log(await res.json());`;
    }
    if (lang === 'php') {
      const fields = Object.entries(ep.sampleMultipart)
        .map(([k, v]) =>
          v.startsWith('@')
            ? `    '${k}' => new CURLFile('${v.slice(1)}')`
            : `    '${k}' => '${v}'`,
        )
        .join(",\n");
      return `<?php
$ch = curl_init('${fullUrl}');
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,${needsAuth ? `\n  CURLOPT_HTTPHEADER => ['${authHeaderName}: ${authHeaderVal}'],` : ''}
  CURLOPT_POSTFIELDS => [
${fields}
  ],
]);
$response = curl_exec($ch);
echo $response;`;
    }
    const fileField = Object.entries(ep.sampleMultipart).find(([, v]) => v.startsWith('@'));
    const dataFields = Object.entries(ep.sampleMultipart).filter(([, v]) => !v.startsWith('@'));
    return `import requests

url = "${fullUrl}"
${needsAuth ? `headers = {"${authHeaderName}": "${authHeaderVal}"}\n` : ''}files = {"${fileField?.[0] ?? 'file'}": open("${fileField?.[1].slice(1) ?? 'file.pdf'}", "rb")}
data = ${JSON.stringify(Object.fromEntries(dataFields))}
res = requests.post(url, ${needsAuth ? 'headers=headers, ' : ''}files=files, data=data)
print(res.json())`;
  }

  const bodyStr = ep.sampleBody ? JSON.stringify(ep.sampleBody, null, 2) : null;

  if (lang === 'curl') {
    const parts = [`curl -X ${ep.method} "${fullUrl}"`];
    if (needsAuth) parts.push(`  -H "${authHeaderName}: ${authHeaderVal}"`);
    if (bodyStr) {
      parts.push(`  -H "Content-Type: application/json"`);
      parts.push(`  -d '${JSON.stringify(ep.sampleBody)}'`);
    }
    return parts.join(' \\\n');
  }

  if (lang === 'javascript') {
    const hdrs: Record<string, string> = {};
    if (needsAuth) hdrs[authHeaderName] = authHeaderVal;
    if (bodyStr) hdrs['Content-Type'] = 'application/json';
    return `const res = await fetch('${fullUrl}', {
  method: '${ep.method}',${Object.keys(hdrs).length ? `\n  headers: ${JSON.stringify(hdrs, null, 4).replace(/\n/g, '\n  ')},` : ''}${bodyStr ? `\n  body: JSON.stringify(${JSON.stringify(ep.sampleBody)}),` : ''}
});
const data = await res.json();
console.log(data);`;
  }

  if (lang === 'php') {
    const hdrArr: string[] = [];
    if (needsAuth) hdrArr.push(`'${authHeaderName}: ${authHeaderVal}'`);
    if (bodyStr) hdrArr.push(`'Content-Type: application/json'`);
    return `<?php
$ch = curl_init('${fullUrl}');
curl_setopt_array($ch, [
  CURLOPT_CUSTOMREQUEST => '${ep.method}',
  CURLOPT_RETURNTRANSFER => true,${hdrArr.length ? `\n  CURLOPT_HTTPHEADER => [${hdrArr.join(', ')}],` : ''}${bodyStr ? `\n  CURLOPT_POSTFIELDS => '${JSON.stringify(ep.sampleBody)}',` : ''}
]);
$response = curl_exec($ch);
echo $response;`;
  }

  return `import requests

res = requests.${ep.method.toLowerCase()}(
    "${fullUrl}",${needsAuth ? `\n    headers={"${authHeaderName}": "${authHeaderVal}"},` : ''}${bodyStr ? `\n    json=${JSON.stringify(ep.sampleBody)},` : ''}
)
print(res.status_code, res.json())`;
}

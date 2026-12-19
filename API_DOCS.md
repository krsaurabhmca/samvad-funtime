# Funtime API Documentation (v1.6.3)

Complete REST, WebSocket, Document Upload, Push, and Webhook reference for the Funtime backend (`api.offerplant.com`).

- **Base URL (Production):** `https://api.offerplant.com`
- **Base URL (Local Dev):** `http://localhost:8080`
- **Interactive Swagger UI:** `GET /docs` (`/openapi.json`)
- **API Version:** `1.6.3`

---

## Table of Contents

1. [Authentication & Roles](#1-authentication--roles)
2. [Error Format & Limits](#2-error-format--limits)
3. [System & Health](#3-system--health)
4. [Authentication & Profile](#4-authentication--profile)
5. [Users & Contacts](#5-users--contacts)
6. [Admin User Management](#6-admin-user-management)
7. [Conversations, Groups & Broadcasts](#7-conversations-groups--broadcasts)
8. [Messages, Edit, Delete, Forward & Read Receipts](#8-messages-edit-delete-forward--read-receipts)
9. [Documents, Media & Files Vault](#9-documents-media--files-vault)
10. [24-Hour Statuses](#10-24-hour-statuses)
11. [Link Preview](#11-link-preview)
12. [Push Notification Tokens](#12-push-notification-tokens)
13. [Developer API Keys & Webhooks](#13-developer-api-keys--webhooks)
14. [Real-Time WebSocket Protocol (`/v1/ws`)](#14-real-time-websocket-protocol-v1ws)

---

## 1. Authentication & Roles

Protected endpoints accept **either**:

1. **JWT Bearer Token** (returned by `/v1/auth/login` or `/v1/auth/register`):
   ```http
   Authorization: Bearer <jwt_token>
   ```
2. **Developer API Key** (created via `/v1/api-keys`, prefixed with `ft_live_`):
   ```http
   X-API-Key: ft_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```
   *(You can also pass `Authorization: Bearer ft_live_...` or `?token=<jwt_or_api_key>` for media downloads and WebSocket upgrades.)*

### Account Roles (`user.role`)

| Role | Label | Access Scope |
|---|---|---|
| `admin` | Admin | Full platform access + `/v1/admin/members` to create/edit/delete Admins, Full Users, and Employees. |
| `user` | Full User | Full chat access: new 1-to-1 chats, search users/contacts, groups, broadcasts, statuses, profile/vault, API keys & webhooks. |
| `member` | Employee | Restricted chat-only access: can read/send/reply/forward/react in existing chats and upload/download attachments inside them. Blocked (`403`) from starting new 1-to-1 chats, searching users/contacts, creating/editing groups, statuses, profile edits, vault listing, and API keys/webhooks. Group/broadcast member lists are redacted to only the caller's own entry. |

---

## 2. Error Format & Limits

All error responses return JSON:

```json
{
  "error": "human-readable error message"
}
```

Common status codes:
- `400 Bad Request` — validation failure or invalid JSON payload (unknown fields are rejected).
- `401 Unauthorized` — missing/invalid JWT or revoked API key.
- `403 Forbidden` — role restriction, not a conversation member, `only_admins_post`, or 10-minute edit/delete window expired.
- `404 Not Found` — resource does not exist.
- `409 Conflict` — duplicate username, email, or mobile number.
- `413 Request Entity Too Large` — file exceeds `MAX_UPLOAD_MB` (default `50` MB).

**Important Constraints:**
- Messages can only be **edited** or **deleted** within **10 minutes** of sending (`MessageActionWindow = 10m`).
- Usernames (`username` / login ID) must match `^[a-zA-Z0-9_]{3,32}$` (case-insensitive, stored lowercase).
- Mobile numbers must have `7–15` digits (optional leading `+`).

---

## 3. System & Health

### `GET /` — API Root Metadata
**Auth:** Public

```bash
curl -s https://api.offerplant.com/
```

**Response (`200 OK`):**
```json
{
  "docs": "/docs",
  "health": "/health",
  "openapi": "/openapi.json",
  "service": "funtime-api",
  "status": "running",
  "version": "1.6.3",
  "web_ui": "http://localhost:5173"
}
```

### `GET /health` — Service & MySQL Health Check
**Auth:** Public

```bash
curl -s https://api.offerplant.com/health
```

**Response (`200 OK` or `503 Service Unavailable`):**
```json
{
  "database": true,
  "status": "ok",
  "version": "1.6.3"
}
```

---

## 4. Authentication & Profile

### `POST /v1/auth/register` — Register User
**Auth:** Public  
The very first registered user in an empty database is automatically assigned `role: "admin"`. Subsequent registrations receive `role: "user"`.

**Request Body:**
| Field | Type | Required | Notes |
|---|---|---|---|
| `display_name` (or `name`) | string | Yes | 1–80 characters |
| `mobile` | string | Yes | 7–15 digits |
| `password` | string | Yes | Minimum 6 characters |
| `username` | string | No | Auto-generated if omitted (`^[a-zA-Z0-9_]{3,32}$`) |
| `email` | string | No | Valid email address |

```bash
curl -X POST https://api.offerplant.com/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "display_name": "Rahul Sharma",
    "mobile": "+919876543210",
    "password": "secret123"
  }'
```

**Response (`201 Created`):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "username": "rahulsharma_3210_a1b2",
    "display_name": "Rahul Sharma",
    "mobile": "+919876543210",
    "role": "admin",
    "created_at": "2026-12-19T10:00:00Z"
  }
}
```

---

### `POST /v1/auth/login` — Login
**Auth:** Public  
`identifier` accepts mobile number, username (with or without `@`), or email.

```bash
curl -X POST https://api.offerplant.com/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "identifier": "rahul_admin",
    "password": "secret123"
  }'
```

**Response (`200 OK`):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "username": "rahul_admin",
    "display_name": "Rahul Sharma",
    "mobile": "+919876543210",
    "role": "admin",
    "created_at": "2026-12-19T10:00:00Z"
  }
}
```

---

### `GET /v1/me` — Current User Profile
**Auth:** Any authenticated user (`admin`, `user`, `member`)

```bash
curl -H "Authorization: Bearer $TOKEN" \
  https://api.offerplant.com/v1/me
```

**Response (`200 OK`):**
```json
{
  "user": {
    "id": 1,
    "username": "rahul_admin",
    "display_name": "Rahul Sharma",
    "email": "rahul@example.com",
    "mobile": "+919876543210",
    "avatar_url": "/v1/documents/15",
    "role": "admin",
    "created_at": "2026-12-19T10:00:00Z"
  }
}
```

---

### `PATCH /v1/me` (or `PUT /v1/me`) — Update Profile
**Auth:** `admin` or `user` (`403` for `member`)  
All fields are optional pointers; pass `""` for `email` or `avatar_url` to clear them.

```bash
curl -X PATCH https://api.offerplant.com/v1/me \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "display_name": "Rahul S.",
    "username": "rahul_s",
    "email": "rahul@offerplant.com",
    "mobile": "+919876543210"
  }'
```

**Response (`200 OK`):**
```json
{
  "user": {
    "id": 1,
    "username": "rahul_s",
    "display_name": "Rahul S.",
    "email": "rahul@offerplant.com",
    "mobile": "+919876543210",
    "role": "admin",
    "created_at": "2026-12-19T10:00:00Z"
  }
}
```

---

### `POST /v1/me/avatar` — Upload Profile Photo
**Auth:** `admin` or `user` (`403` for `member`)  
**Content-Type:** `multipart/form-data` (`file` must be an `image/*`)

```bash
curl -X POST https://api.offerplant.com/v1/me/avatar \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@avatar.jpg"
```

**Response (`200 OK`):**
```json
{
  "attachment": {
    "id": 15,
    "uploader_id": 1,
    "file_name": "avatar.jpg",
    "mime_type": "image/jpeg",
    "size_bytes": 48210,
    "sha256": "...",
    "download_url": "/v1/documents/15",
    "created_at": "2026-12-19T10:05:00Z"
  },
  "user": {
    "id": 1,
    "username": "rahul_s",
    "display_name": "Rahul S.",
    "avatar_url": "/v1/documents/15",
    "role": "admin",
    "created_at": "2026-12-19T10:00:00Z"
  }
}
```

---

### `POST /v1/me/password` — Change Password
**Auth:** `admin` or `user` (`403` for `member`)  
`new_password` must be at least `6` characters.

```bash
curl -X POST https://api.offerplant.com/v1/me/password \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "current_password": "secret123",
    "new_password": "newSecret456"
  }'
```

**Response (`200 OK`):**
```json
{ "updated": true }
```

---

## 5. Users & Contacts

*(Blocked with `403` for `member` / Employee accounts.)*

### `GET /v1/users` — Search Users
**Auth:** `admin` or `user`

Query parameters:
- `q` — search string (name, username, mobile, or email).
- `exact=1` (or `true`) — exact match on complete `username` (ignoring `@`) or normalized `mobile` number (returns up to 5 matches; returns `[]` if `q` is empty). Without `exact`, returns up to 30 `LIKE` matches.
- Private fields (`mobile`, `email`) are always stripped (`omitted`) in search results.

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "https://api.offerplant.com/v1/users?q=anita&exact=1"
```

**Response (`200 OK`):**
```json
{
  "users": [
    {
      "id": 2,
      "username": "anita",
      "display_name": "Anita Verma",
      "role": "user",
      "created_at": "2026-12-19T10:10:00Z"
    }
  ]
}
```

---

### `GET /v1/contacts` — Existing Chat Contacts
**Auth:** `admin` or `user`  
Returns distinct users who already share at least one `direct` or `group` conversation with the caller (without mobile/email).

```bash
curl -H "Authorization: Bearer $TOKEN" \
  https://api.offerplant.com/v1/contacts
```

**Response (`200 OK`):**
```json
{
  "contacts": [
    {
      "id": 2,
      "username": "anita",
      "display_name": "Anita Verma",
      "avatar_url": "/v1/documents/18",
      "role": "user",
      "created_at": "2026-12-19T10:10:00Z"
    }
  ]
}
```

---

## 6. Admin User Management

*(All `/v1/admin/*` endpoints require `role == "admin"`; non-admins receive `403 admin privileges required`.)*

### `GET /v1/admin/members` — List Managed Accounts
Lists all user, employee, and admin accounts except the caller.

```bash
curl -H "Authorization: Bearer $ADMIN_TOKEN" \
  https://api.offerplant.com/v1/admin/members
```

**Response (`200 OK`):**
```json
{
  "members": [
    {
      "id": 5,
      "username": "emp_ravi",
      "display_name": "Ravi Kumar",
      "mobile": "+919988776655",
      "role": "member",
      "created_by": 1,
      "created_at": "2026-12-19T10:20:00Z"
    }
  ]
}
```

---

### `POST /v1/admin/members` — Create Admin, Full User, or Employee
**Request Body:**
| Field | Type | Required | Notes |
|---|---|---|---|
| `display_name` | string | Yes | 1–80 chars |
| `username` | string | Yes | Login ID (`3–32` alphanumeric/underscore) |
| `password` | string | Yes | Minimum 4 chars |
| `mobile` | string | No | Optional 7–15 digits |
| `role` | string | No | `"admin"`, `"user"` (default), or `"member"` (Employee) |

```bash
curl -X POST https://api.offerplant.com/v1/admin/members \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "display_name": "Ravi Kumar",
    "username": "emp_ravi",
    "password": "emp@2026",
    "mobile": "9988776655",
    "role": "member"
  }'
```

**Response (`201 Created`):**
```json
{
  "member": {
    "id": 5,
    "username": "emp_ravi",
    "display_name": "Ravi Kumar",
    "mobile": "9988776655",
    "role": "member",
    "created_by": 1,
    "created_at": "2026-12-19T10:20:00Z"
  }
}
```

---

### `PATCH /v1/admin/members/{id}` — Update Account Details, Role, or Password
All body fields are optional. Cannot target your own admin user ID (`400`). Send `"mobile": ""` to clear mobile.

```bash
curl -X PATCH https://api.offerplant.com/v1/admin/members/5 \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "role": "admin",
    "password": "newPass123"
  }'
```

**Response (`200 OK`):**
```json
{
  "member": {
    "id": 5,
    "username": "emp_ravi",
    "display_name": "Ravi Kumar",
    "mobile": "9988776655",
    "role": "admin",
    "created_by": 1,
    "created_at": "2026-12-19T10:20:00Z"
  }
}
```

---

### `DELETE /v1/admin/members/{id}` — Delete Account
Deletes the user account inside a transaction (removes their 1-to-1 DM rooms, transfers ownership of any created groups/broadcasts to the deleting admin, and removes their authored messages/uploads). Cannot delete your own account (`400`).

```bash
curl -X DELETE https://api.offerplant.com/v1/admin/members/5 \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

**Response (`200 OK`):**
```json
{ "deleted": true }
```

---

## 7. Conversations, Groups & Broadcasts

### `GET /v1/conversations` — List Conversations
**Auth:** Any authenticated user  
*(For `member` / Employee accounts, `members` inside `group` and `broadcast` conversations is redacted to only their own row.)*

```bash
curl -H "Authorization: Bearer $TOKEN" \
  https://api.offerplant.com/v1/conversations
```

**Response (`200 OK`):**
```json
{
  "conversations": [
    {
      "id": 10,
      "type": "group",
      "title": "Sales Team",
      "description": "Daily updates",
      "avatar_url": "/v1/documents/22",
      "only_admins_post": false,
      "is_pinned": true,
      "pinned_at": "2026-12-19T09:00:00Z",
      "created_by": 1,
      "last_message_at": "2026-12-19T10:15:00Z",
      "created_at": "2026-12-18T08:00:00Z",
      "unread_count": 2,
      "last_message": {
        "id": 101,
        "conversation_id": 10,
        "sender_id": 2,
        "sender_username": "anita",
        "sender_name": "Anita Verma",
        "type": "text",
        "body": "Report uploaded!",
        "created_at": "2026-12-19T10:15:00Z"
      },
      "members": [
        {
          "user_id": 1,
          "username": "rahul_s",
          "display_name": "Rahul S.",
          "role": "admin",
          "last_read_message_id": 99,
          "online": true,
          "joined_at": "2026-12-18T08:00:00Z"
        }
      ]
    }
  ]
}
```

---

### `GET /v1/conversations/{id}` — Get Single Conversation
**Auth:** Any conversation member (`member` / Employee sees redacted group member list).

```bash
curl -H "Authorization: Bearer $TOKEN" \
  https://api.offerplant.com/v1/conversations/10
```

**Response (`200 OK`):** `{ "conversation": { ... } }`

---

### `POST /v1/conversations/direct` — Start or Get 1-to-1 Chat
**Auth:** `admin` or `user` (`403` for `member`)  
Provide either `peer_user_id` or `peer_username`.

```bash
curl -X POST https://api.offerplant.com/v1/conversations/direct \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "peer_username": "anita" }'
```

**Response (`200 OK`):** `{ "conversation": { ... } }`

---

### `POST /v1/conversations/group` — Create Group
**Auth:** `admin` or `user` (`403` for `member`)  
Creator is automatically added as group `admin`; listed `member_ids` are added as `member`.

```bash
curl -X POST https://api.offerplant.com/v1/conversations/group \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Project Alpha",
    "description": "Engineering & QA",
    "member_ids": [2, 5]
  }'
```

**Response (`201 Created`):** `{ "conversation": { ... } }`

---

### `POST /v1/conversations/broadcast` — Create Broadcast List
**Auth:** `admin` or `user` (`403` for `member`)  
Sending a message in a broadcast conversation automatically fans it out as individual 1-to-1 messages to each recipient.

```bash
curl -X POST https://api.offerplant.com/v1/conversations/broadcast \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Office Announcements",
    "recipient_ids": [2, 5, 6]
  }'
```

**Response (`201 Created`):** `{ "conversation": { ... } }`

---

### `PATCH /v1/conversations/{id}` (or `PUT`) — Update Group / Broadcast Settings
**Auth:** Group `admin` (and non-`member` account)

```bash
curl -X PATCH https://api.offerplant.com/v1/conversations/10 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Sales Team HQ",
    "description": "Admins only announcements",
    "only_admins_post": true
  }'
```

**Response (`200 OK`):** `{ "conversation": { ... } }`

---

### `POST /v1/conversations/{id}/avatar` — Upload Group Icon
**Auth:** Group `admin` (and non-`member` account)  
**Content-Type:** `multipart/form-data` (`file` must be `image/*`)

```bash
curl -X POST https://api.offerplant.com/v1/conversations/10/avatar \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@group-icon.png"
```

**Response (`200 OK`):**
```json
{
  "attachment": { "id": 22, "download_url": "/v1/documents/22" },
  "conversation": { "id": 10, "avatar_url": "/v1/documents/22" }
}
```

---

### `POST /v1/conversations/{id}/pin` — Pin / Unpin Conversation
**Auth:** `admin` or `user` (`403` for `member`)

```bash
curl -X POST https://api.offerplant.com/v1/conversations/10/pin \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "pinned": true }'
```

**Response (`200 OK`):** `{ "pinned": true }`

---

### `DELETE /v1/conversations/{id}` — Clear/Hide Chat or Delete Broadcast
**Auth:** `admin` or `user` (`403` for `member`)  
Clears message history before the current message and hides the chat for the caller (or deletes an owned broadcast list).

```bash
curl -X DELETE https://api.offerplant.com/v1/conversations/10 \
  -H "Authorization: Bearer $TOKEN"
```

**Response (`200 OK`):** `{ "deleted": true }`

---

### Group Member Management
*(Blocked for `member` / Employee accounts; requires group `admin`.)*

- **`POST /v1/conversations/{id}/members`** — Add user to group:
  ```bash
  curl -X POST https://api.offerplant.com/v1/conversations/10/members \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{ "user_id": 6 }'
  ```
  Returns `200 OK` `{ "conversation": { ... } }`.

- **`PATCH /v1/conversations/{id}/members/{userId}`** — Promote/demote group member (`"admin"` or `"member"`):
  ```bash
  curl -X PATCH https://api.offerplant.com/v1/conversations/10/members/6 \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{ "role": "admin" }'
  ```
  Returns `200 OK` `{ "conversation": { ... } }`.

- **`DELETE /v1/conversations/{id}/members/{userId}`** — Remove user from group:
  ```bash
  curl -X DELETE https://api.offerplant.com/v1/conversations/10/members/6 \
    -H "Authorization: Bearer $TOKEN"
  ```
  Returns `200 OK` `{ "removed": true }`.

---

## 8. Messages, Edit, Delete, Forward & Read Receipts

*(All routes in this section are available to `admin`, `user`, and `member` / Employee inside conversations they belong to.)*

### `GET /v1/conversations/{id}/messages` — List Messages (Cursor Pagination)
Query parameters:
- `before_id` — return messages with `id < before_id` (for scrolling older history).
- `limit` — number of messages (`1–100`, defaults to `50`).

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "https://api.offerplant.com/v1/conversations/10/messages?limit=50"
```

**Response (`200 OK`):**
```json
{
  "messages": [
    {
      "id": 101,
      "conversation_id": 10,
      "sender_id": 1,
      "sender_username": "rahul_s",
      "sender_name": "Rahul S.",
      "client_msg_id": "msg_1700001",
      "type": "text",
      "body": "Welcome everyone!",
      "reply_to_id": 98,
      "reply_to": {
        "id": 98,
        "sender_id": 2,
        "sender_name": "Anita Verma",
        "type": "text",
        "body": "Ready to start"
      },
      "created_at": "2026-12-19T10:15:00Z"
    }
  ]
}
```

---

### `POST /v1/conversations/{id}/messages` — Send Message
**Request Body:**
| Field | Type | Required | Notes |
|---|---|---|---|
| `body` | string | Conditional | Required unless `attachment_id` is set |
| `type` | string | No | `"text"` (default), `"document"`, `"image"`, `"audio"` |
| `client_msg_id` | string | No | Idempotency key for retry deduplication |
| `attachment_id` | uint64 | No | Existing attachment ID |
| `reply_to_id` | uint64 | No | Parent message ID being replied to |

```bash
curl -X POST https://api.offerplant.com/v1/conversations/10/messages \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "text",
    "body": "Please review the attached invoice.",
    "client_msg_id": "cli_9912a",
    "reply_to_id": 101
  }'
```

**Response (`201 Created`):** `{ "message": { ... } }`

---

### `POST /v1/send` (or `POST /v1/messages`) — Simple Unified Send API (All Message & Attachment Types)
The easiest single endpoint for bots, ERPs, and apps (`X-API-Key` or `Bearer` JWT) to send **text, links, images, audio/voice notes, PDFs, or any attachment** to a 1-to-1 user, group, or broadcast chat.

- **Target fields (pick any one):** `to` (username or mobile number), `recipient_username`, `recipient_mobile`, `recipient_user_id`, or `conversation_id`.
- **Message fields:** `body` (aliases: `text`, `caption`), optional `type` (`"text"`, `"image"`, `"audio"`, `"document"` — auto-detected when sending a file), `reply_to_id`, `client_msg_id`.
- **Attachment options:**
  1. **`multipart/form-data`:** upload `file` directly in the same request.
  2. **JSON `file_url`:** pass a public `http(s)` URL (`file_url` / `attachment_url`) and optional `file_name`.
  3. **JSON `file_base64`:** pass raw base64 or a `data:...;base64,...` URI plus `file_name` / `mime_type`.
  4. **JSON `attachment_id`:** attach a previously uploaded document ID.

#### Example 1 — Send Text / Link by Username or Mobile
```bash
curl -X POST https://api.offerplant.com/v1/send \
  -H "X-API-Key: ft_live_xxxxxxxx..." \
  -H "Content-Type: application/json" \
  -d '{
    "to": "anita",
    "body": "Order #4821 has been dispatched! Track: https://offerplant.com/track/4821"
  }'
```

#### Example 2 — Upload & Send PDF / Image / Audio in One Call (`multipart/form-data`)
```bash
curl -X POST https://api.offerplant.com/v1/send \
  -H "X-API-Key: ft_live_xxxxxxxx..." \
  -F "to=9876543210" \
  -F "file=@invoice.pdf" \
  -F "body=October Invoice PDF"
```

#### Example 3 — Send Remote PDF/Image URL or Base64 via JSON
```bash
curl -X POST https://api.offerplant.com/v1/send \
  -H "X-API-Key: ft_live_xxxxxxxx..." \
  -H "Content-Type: application/json" \
  -d '{
    "conversation_id": 10,
    "file_url": "https://example.com/reports/daily.pdf",
    "file_name": "daily.pdf",
    "body": "Daily Report Attached"
  }'
```

**Response (`201 Created`):** `{ "message": { ... }, "attachment": { ... } }` (`attachment` included when a new file was uploaded)

---

### `GET /v1/conversations/{id}/search` — Search Messages & Document Names
```bash
curl -H "Authorization: Bearer $TOKEN" \
  "https://api.offerplant.com/v1/conversations/10/search?q=invoice"
```

**Response (`200 OK`):** `{ "messages": [ ... ] }`

---

### `POST /v1/conversations/{id}/read` — Mark Messages as Read
Updates `last_read_message_id` and emits `message.read` over WebSocket (turning ticks blue for senders).

```bash
curl -X POST https://api.offerplant.com/v1/conversations/10/read \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "message_id": 101 }'
```

**Response (`200 OK`):** `{ "ok": true }`

---

### `PATCH /v1/messages/{id}` — Edit Message (10-Minute Limit)
Only the sender can edit, within `10 minutes` of `created_at` (`403` after 10 minutes).

```bash
curl -X PATCH https://api.offerplant.com/v1/messages/101 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "body": "Updated message text" }'
```

**Response (`200 OK`):** `{ "message": { ... } }`

---

### `DELETE /v1/messages/{id}` — Delete Single Message (10-Minute Limit)
Soft-deletes a message within `10 minutes` of sending (sender, or group admin within window).

```bash
curl -X DELETE https://api.offerplant.com/v1/messages/101 \
  -H "Authorization: Bearer $TOKEN"
```

**Response (`200 OK`):**
```json
{
  "deleted": true,
  "conversation_id": 10,
  "message_id": 101
}
```

---

### `DELETE /v1/conversations/{id}/messages` (or `POST .../messages/delete`) — Bulk Delete (10-Minute Limit)
```bash
curl -X POST https://api.offerplant.com/v1/conversations/10/messages/delete \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "message_ids": [101, 102] }'
```

**Response (`200 OK`):**
```json
{
  "deleted_ids": [101, 102],
  "conversation_id": 10
}
```

---

### `POST /v1/messages/forward` — Forward Messages
```bash
curl -X POST https://api.offerplant.com/v1/messages/forward \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "message_ids": [101],
    "target_conversation_ids": [12, 14]
  }'
```

**Response (`201 Created`):** `{ "messages": [ ... ] }`

---

## 9. Documents, Media & Files Vault

### `POST /v1/documents` — Upload File / Voice Note / Image
**Auth:** Any authenticated user  
**Content-Type:** `multipart/form-data`

Form fields:
- `file` (required) — uploaded file (PDF, image, audio/voice note, doc, zip, etc.; up to `MAX_UPLOAD_MB`).
- `conversation_id` (optional) — if provided, immediately sends a `"image"`, `"audio"`, or `"document"` message into that conversation.
- `body` (optional) — caption text.
- `client_msg_id` (optional) — idempotency key.
- `reply_to_id` (optional) — parent message ID.

```bash
curl -X POST https://api.offerplant.com/v1/documents \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@invoice.pdf" \
  -F "conversation_id=10" \
  -F "body=October Invoice" \
  -F "client_msg_id=upload_123"
```

**Response (`201 Created`):**
```json
{
  "attachment": {
    "id": 31,
    "uploader_id": 1,
    "file_name": "invoice.pdf",
    "mime_type": "application/pdf",
    "size_bytes": 184320,
    "sha256": "...",
    "download_url": "/v1/documents/31",
    "created_at": "2026-12-19T10:30:00Z"
  },
  "message": {
    "id": 105,
    "conversation_id": 10,
    "sender_id": 1,
    "type": "document",
    "body": "October Invoice",
    "attachment": { "id": 31, "file_name": "invoice.pdf", "download_url": "/v1/documents/31" },
    "created_at": "2026-12-19T10:30:00Z"
  }
}
```

---

### `GET /v1/documents/{id}` — Stream or Download File
**Auth:** Any authenticated user authorized for that file (uploader, conversation member, user/group avatar viewer, or active status viewer).  
Supports HTTP `Range` headers and `?download=1` to force `Content-Disposition: attachment`.

```bash
curl -L -H "Authorization: Bearer $TOKEN" \
  "https://api.offerplant.com/v1/documents/31?download=1" -o invoice.pdf
```

---

### `GET /v1/conversations/{id}/documents` — Files Vault Listing
**Auth:** `admin` or `user` (`403` for `member`)  
Optional query filter: `?kind=image` or `?kind=document` (returns latest `100` attachments in the conversation).

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "https://api.offerplant.com/v1/conversations/10/documents?kind=document"
```

**Response (`200 OK`):**
```json
{
  "documents": [
    {
      "id": 31,
      "uploader_id": 1,
      "file_name": "invoice.pdf",
      "mime_type": "application/pdf",
      "size_bytes": 184320,
      "sha256": "...",
      "download_url": "/v1/documents/31",
      "created_at": "2026-12-19T10:30:00Z",
      "message_id": 105,
      "sender_id": 1,
      "sender_name": "Rahul S."
    }
  ]
}
```

---

## 10. 24-Hour Statuses

*(All `/v1/statuses*` endpoints require `admin` or `user`; blocked with `403` for `member` / Employee.)*

- **`GET /v1/statuses`** — List active (unexpired) statuses from self & chat peers.
- **`POST /v1/statuses`** — Create a text/link status (or reference an `attachment_id`):
  ```bash
  curl -X POST https://api.offerplant.com/v1/statuses \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{
      "type": "text",
      "text_body": "Check out our new release!",
      "link_url": "https://offerplant.com",
      "bg_color": "#008069"
    }'
  ```
  Returns `201 Created`:
  ```json
  {
    "status": {
      "id": 7,
      "user_id": 1,
      "username": "rahul_s",
      "display_name": "Rahul S.",
      "type": "text",
      "text_body": "Check out our new release!",
      "link_url": "https://offerplant.com",
      "bg_color": "#008069",
      "view_count": 0,
      "viewed_by_me": false,
      "created_at": "2026-12-19T10:35:00Z",
      "expires_at": "2026-12-20T10:35:00Z"
    }
  }
  ```

- **`POST /v1/statuses/media`** (`multipart/form-data`) — Upload an image status with optional `text_body`, `link_url`, `bg_color`:
  ```bash
  curl -X POST https://api.offerplant.com/v1/statuses/media \
    -H "Authorization: Bearer $TOKEN" \
    -F "file=@banner.jpg" \
    -F "text_body=Office Event Today" \
    -F "link_url=https://offerplant.com"
  ```
  Returns `201 Created` `{ "attachment": {...}, "status": {...} }`.

- **`POST /v1/statuses/{id}/view`** — Record status view: returns `200 OK` `{ "view_count": 4 }`.
- **`GET /v1/statuses/{id}/views`** — Owner-only list of viewers: returns `200 OK` `{ "viewers": [...] }`.
- **`DELETE /v1/statuses/{id}`** — Owner-only delete: returns `200 OK` `{ "deleted": true }`.

---

## 11. Link Preview

### `GET /v1/link-preview?url=...`
**Auth:** Any authenticated user  
Extracts Open Graph / HTML metadata (and YouTube metadata) for public `http://` or `https://` URLs with SSRF protection (private/loopback IPs blocked).

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "https://api.offerplant.com/v1/link-preview?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ"
```

**Response (`200 OK`):**
```json
{
  "preview": {
    "url": "https://youtu.be/dQw4w9WgXcQ",
    "title": "...",
    "description": "...",
    "image_url": "https://...",
    "site_name": "YouTube",
    "domain": "youtu.be"
  }
}
```

---

## 12. Push Notification Tokens

- **`POST /v1/push-tokens`** — Register/refresh an FCM device token (`platform` defaults to `"android"`):
  ```bash
  curl -X POST https://api.offerplant.com/v1/push-tokens \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{
      "platform": "android",
      "token": "fcm_device_registration_token"
    }'
  ```
  Returns `200 OK` `{ "registered": true }`.

- **`DELETE /v1/push-tokens`** — Remove push token on logout:
  ```bash
  curl -X DELETE https://api.offerplant.com/v1/push-tokens \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{ "token": "fcm_device_registration_token" }'
  ```
  Returns `200 OK` `{ "deleted": true }`.

---

## 13. Developer API Keys & Webhooks

*(Blocked with `403` for `member` / Employee accounts.)*

### API Keys
- **`GET /v1/api-keys`** — List owned API keys (prefixes only).
- **`POST /v1/api-keys`** — Create API key (raw secret `api_key` returned **once**):
  ```bash
  curl -X POST https://api.offerplant.com/v1/api-keys \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{ "name": "CRM Bot", "scopes": "messages:write,conversations:read,documents:write" }'
  ```
  **Response (`201 Created`):**
  ```json
  {
    "id": 3,
    "name": "CRM Bot",
    "key_prefix": "ft_live_9a2f1c0b",
    "scopes": "messages:write,conversations:read,documents:write",
    "api_key": "ft_live_9a2f1c0b..."
  }
  ```
- **`DELETE /v1/api-keys/{id}`** — Revoke API key: returns `200 OK` `{ "revoked": true }`.

### Webhooks
- **`GET /v1/webhooks`** — List active webhooks.
- **`POST /v1/webhooks`** — Register webhook (HMAC secret `whsec_...` returned **once**):
  ```bash
  curl -X POST https://api.offerplant.com/v1/webhooks \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{
      "url": "https://example.com/hooks/funtime",
      "events": "message.created,document.uploaded"
    }'
  ```
  *(Pass `"events": "*"` to subscribe to all events.)*

  **Response (`201 Created`):**
  ```json
  {
    "id": 4,
    "url": "https://example.com/hooks/funtime",
    "events": "message.created,document.uploaded",
    "secret": "whsec_7f4b2c..."
  }
  ```
- **`DELETE /v1/webhooks/{id}`** — Delete webhook: returns `200 OK` `{ "deleted": true }`.

#### Webhook Delivery Headers & Signature Verification
Every webhook `POST` includes:
- `Content-Type: application/json`
- `X-Funtime-Event: message.created` (or `document.uploaded`)
- `X-Funtime-Signature: sha256=<hmac_sha256_hex>`

Payload envelope:
```json
{
  "event": "message.created",
  "sent_at": "2026-12-19T10:40:00Z",
  "data": { "...Message object..." }
}
```

Verify in Node.js:
```js
import crypto from 'node:crypto';

const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
const valid = crypto.timingSafeEqual(Buffer.from(signatureHeader), Buffer.from(expected));
```

---

## 14. Real-Time WebSocket Protocol (`/v1/ws`)

### Connect
Authenticate using `?token=<jwt_or_api_key>` or `Authorization: Bearer <token>` / `X-API-Key` header:

```
wss://api.offerplant.com/v1/ws?token=<jwt_or_api_key>
```

### Outbound Envelope (Server → Client)
```json
{
  "type": "<event_type>",
  "payload": { ... },
  "sent_at": "2026-12-19T10:45:00Z"
}
```

| Event `type` | Payload | Trigger |
|---|---|---|
| `ws.ready` | `{ "user_id": 1, "username": "rahul_s" }` | Initial connection established |
| `pong` | `{ "ok": true }` | Reply to client `ping` |
| `message.created` | `Message` object | New or forwarded message |
| `message.updated` | `Message` object | Message edited |
| `message.deleted` | `{ "conversation_id": 10, "message_ids": [101] }` | Single or bulk message deletion |
| `message.read` | `{ "conversation_id": 10, "user_id": 2, "message_id": 101 }` | Conversation marked read |
| `conversation.updated` | `Conversation` object | Group/broadcast created or settings/members changed |
| `conversation.removed` | `{ "conversation_id": 10 }` | User removed from group |
| `typing.start` / `typing.stop` | `{ "conversation_id": 10, "user_id": 2 }` | Peer typing indicator |
| `user.online` / `user.offline` | `{ "user_id": 2, "online": true }` | Peer WebSocket presence change |

### Inbound Frames (Client → Server)
- **Heartbeat:**
  ```json
  { "type": "ping" }
  ```
- **Typing Indicator:**
  ```json
  { "type": "typing.start", "conversation_id": 10 }
  ```
  ```json
  { "type": "typing.stop", "conversation_id": 10 }
  ```
- **Mark Read over Socket:**
  ```json
  { "type": "message.read", "conversation_id": 10, "message_id": 101 }
  ```

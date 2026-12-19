import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Copy, KeyRound, Megaphone, Plus, Search, ShieldCheck, Trash2, Users, Webhook, X } from 'lucide-react';
import type { APIKeyRecord, Conversation, User, WebhookRecord } from '@funtime/shared';
import { API_BASE_URL, apiClient } from '../lib/funtime';
import { Avatar } from './Avatar';

export function NewDirectModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (conv: Conversation) => void;
}) {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setUsers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = setTimeout(() => {
      apiClient
        .searchUsers(trimmed, { exact: true })
        .then(setUsers)
        .finally(() => setLoading(false));
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  async function startChat(userId: number) {
    const conv = await apiClient.createOrGetDirect({ peer_user_id: userId });
    onCreated(conv);
  }

  return (
    <ModalShell title="Start 1-to-1 Chat" onClose={onClose}>
      <input
        type="text"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Exact username or mobile..."
        className="w-full rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm text-[#111b21] dark:text-[#e9edef] focus:border-[#00a884] focus:outline-none mb-3"
      />
      <div className="max-h-64 overflow-y-auto space-y-1.5">
        {!query.trim() ? (
          <p className="text-xs text-[#667781] dark:text-[#8696a0] text-center py-4">
            Enter a complete username or mobile number to start a chat.
          </p>
        ) : loading ? (
          <p className="text-xs text-[#667781] dark:text-[#8696a0] text-center py-4">Looking up user...</p>
        ) : users.length === 0 ? (
          <p className="text-xs text-[#667781] dark:text-[#8696a0] text-center py-4">
            No user found with that exact username or mobile number.
          </p>
        ) : (
          users.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => void startChat(u.id)}
              className="w-full text-left px-3 py-2.5 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] hover:bg-slate-200/70 dark:hover:bg-[#2a3942] border border-slate-200 dark:border-slate-700 flex items-center justify-between cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Avatar label={u.display_name} avatarUrl={u.avatar_url} size="sm" />
                <div>
                  <p className="text-sm font-medium text-[#111b21] dark:text-[#e9edef]">{u.display_name}</p>
                  <p className="text-xs text-[#667781] dark:text-[#8696a0]">@{u.username}</p>
                </div>
              </div>
              <span className="text-xs font-semibold text-[#008069] dark:text-[#00a884]">Chat</span>
            </button>
          ))
        )}
      </div>
    </ModalShell>
  );
}

export function NewGroupModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (conv: Conversation) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contacts, setContacts] = useState<User[]>([]);
  const [exactQuery, setExactQuery] = useState('');
  const [extraUser, setExtraUser] = useState<User | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiClient.listContacts().then(setContacts);
  }, []);

  useEffect(() => {
    const q = exactQuery.trim();
    if (!q) {
      setExtraUser(null);
      return;
    }
    const t = setTimeout(() => {
      void apiClient.searchUsers(q, { exact: true }).then((list) => setExtraUser(list[0] ?? null));
    }, 220);
    return () => clearTimeout(t);
  }, [exactQuery]);

  function toggle(id: number) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function addExtraUser(u: User) {
    if (!contacts.some((c) => c.id === u.id)) {
      setContacts((prev) => [u, ...prev]);
    }
    if (!selected.includes(u.id)) {
      setSelected((prev) => [...prev, u.id]);
    }
    setExactQuery('');
    setExtraUser(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const conv = await apiClient.createGroup({
        title: title.trim(),
        description: description.trim() || undefined,
        member_ids: selected,
      });
      onCreated(conv);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title="Create Group Chat" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <input
          type="text"
          required
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Group name"
          className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description (optional)"
          className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
        />
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={exactQuery}
            onChange={(e) => setExactQuery(e.target.value)}
            placeholder="Exact username or mobile..."
            className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
          />
        </div>
        {extraUser && (
          <button
            type="button"
            onClick={() => addExtraUser(extraUser)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-500/30 text-xs cursor-pointer"
          >
            <span>
              {extraUser.display_name} <span className="text-slate-500">@{extraUser.username}</span>
            </span>
            <span className="font-semibold text-emerald-600">+ Add</span>
          </button>
        )}
        <p className="text-[11px] font-medium text-slate-500">Your Chat Contacts</p>
        <div className="max-h-44 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-xl p-2 bg-slate-50 dark:bg-slate-950">
          {contacts.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-3">
              No existing chat contacts yet. Search exact username above.
            </p>
          ) : (
            contacts.map((u) => {
              const checked = selected.includes(u.id);
              return (
                <label
                  key={u.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer text-xs"
                >
                  <span>
                    <span className="text-slate-900 dark:text-white font-medium">{u.display_name}</span>{' '}
                    <span className="text-slate-500 dark:text-slate-400">@{u.username}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(u.id)}
                    className="accent-emerald-500"
                  />
                </label>
              );
            })
          )}
        </div>
        {error && <p className="text-xs text-rose-500">{error}</p>}
        <button
          type="submit"
          disabled={!title.trim() || submitting}
          className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
        >
          <Users className="w-4 h-4" />
          {submitting ? 'Creating...' : `Create Group (${selected.length} selected)`}
        </button>
      </form>
    </ModalShell>
  );
}

export function NewBroadcastModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (conv: Conversation) => void;
}) {
  const [title, setTitle] = useState('');
  const [contacts, setContacts] = useState<User[]>([]);
  const [exactQuery, setExactQuery] = useState('');
  const [extraUser, setExtraUser] = useState<User | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiClient.listContacts().then(setContacts);
  }, []);

  useEffect(() => {
    const q = exactQuery.trim();
    if (!q) {
      setExtraUser(null);
      return;
    }
    const t = setTimeout(() => {
      void apiClient.searchUsers(q, { exact: true }).then((list) => setExtraUser(list[0] ?? null));
    }, 220);
    return () => clearTimeout(t);
  }, [exactQuery]);

  function toggle(id: number) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function addExtraUser(u: User) {
    if (!contacts.some((c) => c.id === u.id)) {
      setContacts((prev) => [u, ...prev]);
    }
    if (!selected.includes(u.id)) {
      setSelected((prev) => [...prev, u.id]);
    }
    setExactQuery('');
    setExtraUser(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const conv = await apiClient.createBroadcast({
        title: title.trim(),
        recipient_ids: selected,
      });
      onCreated(conv);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create broadcast list');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title="New Broadcast List (1-to-1)" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <p className="text-xs text-slate-500">
          Messages sent here are delivered privately 1-to-1 to each recipient.
        </p>
        <input
          type="text"
          required
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Broadcast list name"
          className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
        />
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={exactQuery}
            onChange={(e) => setExactQuery(e.target.value)}
            placeholder="Exact username or mobile..."
            className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
          />
        </div>
        {extraUser && (
          <button
            type="button"
            onClick={() => addExtraUser(extraUser)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-500/30 text-xs cursor-pointer"
          >
            <span>
              {extraUser.display_name} <span className="text-slate-500">@{extraUser.username}</span>
            </span>
            <span className="font-semibold text-emerald-600">+ Add</span>
          </button>
        )}
        <div className="max-h-44 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-xl p-2 bg-slate-50 dark:bg-slate-950">
          {contacts.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-3">
              No existing chat contacts yet.
            </p>
          ) : (
            contacts.map((u) => {
              const checked = selected.includes(u.id);
              return (
                <label
                  key={u.id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer text-xs"
                >
                  <span>
                    <span className="text-slate-900 dark:text-white font-medium">{u.display_name}</span>{' '}
                    <span className="text-slate-500 dark:text-slate-400">@{u.username}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(u.id)}
                    className="accent-emerald-500"
                  />
                </label>
              );
            })
          )}
        </div>
        {error && <p className="text-xs text-rose-500">{error}</p>}
        <button
          type="submit"
          disabled={!title.trim() || submitting}
          className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2 text-sm font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
        >
          <Megaphone className="w-4 h-4" />
          {submitting ? 'Creating...' : `Create Broadcast (${selected.length} recipients)`}
        </button>
      </form>
    </ModalShell>
  );
}

export function DeveloperAPIModal({
  onClose,
  onOpenApiDocs,
}: {
  onClose: () => void;
  onOpenApiDocs?: () => void;
}) {
  const [keys, setKeys] = useState<APIKeyRecord[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([]);
  const [keyName, setKeyName] = useState('');
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [whUrl, setWhUrl] = useState('');
  const [whSecret, setWhSecret] = useState<string | null>(null);

  useEffect(() => {
    void apiClient.listAPIKeys().then(setKeys);
    void apiClient.listWebhooks().then(setWebhooks);
  }, []);

  async function handleCreateKey(e: FormEvent) {
    e.preventDefault();
    if (!keyName.trim()) return;
    const created = await apiClient.createAPIKey(keyName.trim());
    setCreatedSecret(created.api_key);
    setKeyName('');
    setKeys(await apiClient.listAPIKeys());
  }

  async function handleRevokeKey(id: number) {
    await apiClient.revokeAPIKey(id);
    setKeys(await apiClient.listAPIKeys());
  }

  async function handleCreateWebhook(e: FormEvent) {
    e.preventDefault();
    if (!whUrl.trim()) return;
    const created = await apiClient.createWebhook(whUrl.trim());
    setWhSecret(created.secret);
    setWhUrl('');
    setWebhooks(await apiClient.listWebhooks());
  }

  async function handleDeleteWebhook(id: number) {
    await apiClient.deleteWebhook(id);
    setWebhooks(await apiClient.listWebhooks());
  }

  const curlExample = `# Text message (to username, mobile, or conversation_id)
curl -X POST ${API_BASE_URL}/v1/send \\
  -H "X-API-Key: ${createdSecret || 'ft_live_your_key'}" \\
  -H "Content-Type: application/json" \\
  -d '{"to":"alice","body":"Invoice attached!"}'

# Send PDF / Image / Audio file directly
curl -X POST ${API_BASE_URL}/v1/send \\
  -H "X-API-Key: ${createdSecret || 'ft_live_your_key'}" \\
  -F "to=alice" -F "file=@invoice.pdf" -F "body=Monthly Invoice"`;

  return (
    <ModalShell title="Developer API Keys & Webhooks" onClose={onClose} wide>
      <div className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <KeyRound className="w-4 h-4" /> API Keys (1-to-1 &amp; Group Messaging API)
          </h4>
          <form onSubmit={handleCreateKey} className="flex gap-2">
            <input
              type="text"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              placeholder="Key label (e.g. ERP)"
              className="flex-1 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Create
            </button>
          </form>

          {createdSecret && (
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-500/40 text-xs space-y-1">
              <p className="text-emerald-800 dark:text-emerald-300 font-semibold">
                Copy your new API key now (shown once):
              </p>
              <div className="flex items-center justify-between gap-2 font-mono text-slate-900 dark:text-white bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-transparent">
                <span className="truncate">{createdSecret}</span>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(createdSecret)}
                  className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-white cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            {keys.map((k) => (
              <div
                key={k.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              >
                <div>
                  <span className="font-medium text-slate-900 dark:text-white">{k.name}</span>{' '}
                  <span className="font-mono text-slate-500 dark:text-slate-400">({k.key_prefix}...)</span>
                  {k.revoked_at && <span className="ml-2 text-rose-500">Revoked</span>}
                </div>
                {!k.revoked_at && (
                  <button
                    type="button"
                    onClick={() => void handleRevokeKey(k.id)}
                    className="text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <h4 className="text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
            <Webhook className="w-4 h-4" /> Webhooks (message.created, document.uploaded)
          </h4>
          <form onSubmit={handleCreateWebhook} className="flex gap-2">
            <input
              type="url"
              value={whUrl}
              onChange={(e) => setWhUrl(e.target.value)}
              placeholder="Webhook URL (https://...)"
              className="flex-1 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white cursor-pointer"
            >
              Add
            </button>
          </form>
          {whSecret && (
            <p className="text-[11px] font-mono text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-slate-950 p-2 rounded-lg border border-sky-500/30">
              Signing secret: {whSecret}
            </p>
          )}
          <div className="space-y-1.5">
            {webhooks.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
              >
                <span className="truncate text-slate-800 dark:text-slate-200">{w.url}</span>
                <button
                  type="button"
                  onClick={() => void handleDeleteWebhook(w.id)}
                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1.5 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Quick API Example (Docs at {API_BASE_URL}/docs)
            </p>
            {onOpenApiDocs && (
              <button
                type="button"
                onClick={onOpenApiDocs}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00a884] hover:bg-[#008f72] text-[11px] font-semibold text-white cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" /> Full API Web Page
              </button>
            )}
          </div>
          <pre className="p-3 rounded-xl bg-slate-900 dark:bg-slate-950 border border-slate-800 text-[11px] text-emerald-300 overflow-x-auto">
            {curlExample}
          </pre>
        </div>
      </div>
    </ModalShell>
  );
}

function ModalShell({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div
        className={`w-full ${
          wide ? 'max-w-xl' : 'max-w-md'
        } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl`}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function AdminMembersModal({
  onClose,
  onOpenApiDocs,
}: {
  onClose: () => void;
  onOpenApiDocs?: () => void;
}) {
  const [members, setMembers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'user' | 'member'>('user');
  const [saving, setSaving] = useState(false);
  const [resetId, setResetId] = useState<number | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      setMembers(await apiClient.listManagedMembers());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!displayName.trim() || !username.trim() || password.length < 4 || saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await apiClient.createManagedMember({
        display_name: displayName.trim(),
        username: username.trim(),
        password,
        mobile: mobile.trim() || undefined,
        role,
      });
      setMembers((prev) => [created, ...prev]);
      setDisplayName('');
      setUsername('');
      setMobile('');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add user');
    } finally {
      setSaving(false);
    }
  }

  async function handleCycleRole(m: User) {
    const nextRole = m.role === 'user' ? 'member' : m.role === 'member' ? 'admin' : 'user';
    setError(null);
    try {
      const updated = await apiClient.updateManagedMember(m.id, { role: nextRole });
      setMembers((prev) => prev.map((x) => (x.id === m.id ? updated : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change access');
    }
  }

  async function handleResetPw(id: number) {
    if (resetPw.length < 4) {
      setError('Password must be at least 4 characters');
      return;
    }
    setError(null);
    try {
      await apiClient.updateManagedMember(id, { password: resetPw });
      setResetId(null);
      setResetPw('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password');
    }
  }

  async function handleDelete(id: number) {
    setError(null);
    try {
      await apiClient.deleteManagedMember(id);
      setMembers((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove user');
    }
  }

  return (
    <ModalShell title="Admin · Add & Manage Users" onClose={onClose} wide>
      <div className="space-y-4">
        {onOpenApiDocs && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 px-3 py-2 border border-slate-200 dark:border-slate-700">
            <span className="text-xs text-slate-600 dark:text-slate-300">
              Need API integration examples, webhooks, or endpoint docs?
            </span>
            <button
              type="button"
              onClick={onOpenApiDocs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#008f72] text-xs font-semibold text-white shrink-0 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" /> API Docs &amp; Guide
            </button>
          </div>
        )}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => setRole('user')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              role === 'user'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Full User
          </button>
          <button
            type="button"
            onClick={() => setRole('member')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              role === 'member'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Employee
          </button>
          <button
            type="button"
            onClick={() => setRole('admin')}
            className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${
              role === 'admin'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Admin
          </button>
        </div>
        <div className="rounded-xl bg-[#00a884]/10 border border-[#00a884]/25 px-3 py-2 text-xs text-[#008069] dark:text-[#00a884]">
          {role === 'admin'
            ? 'Admin has full platform access plus ability to create and manage Admins, Users & Employees.'
            : role === 'user'
              ? 'Full User has all features: Chats, Groups, Broadcasts, Statuses, Profile & Vault.'
              : 'Employee can only message inside existing chats (cannot view group member lists or start new chats).'}
        </div>

        <form onSubmit={handleCreate} className="grid sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            required
            placeholder="Full Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="text"
            required
            placeholder="Login ID (username)"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="password"
            required
            minLength={4}
            placeholder="Password (min 4 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="tel"
            placeholder="Mobile (optional)"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving}
            className="sm:col-span-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 text-sm font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {saving
              ? 'Adding...'
              : role === 'admin'
                ? 'Add Admin'
                : role === 'user'
                  ? 'Add Full User'
                  : 'Add Employee'}
          </button>
        </form>

        {error && <p className="text-xs text-rose-500 font-medium">{error}</p>}

        <div className="max-h-64 overflow-y-auto space-y-2 border-t border-slate-200 dark:border-slate-800 pt-3">
          {loading ? (
            <p className="text-xs text-slate-500">Loading users...</p>
          ) : members.length === 0 ? (
            <p className="text-xs text-slate-500">No users added yet.</p>
          ) : (
            members.map((m) => (
              <div
                key={m.id}
                className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar label={m.display_name} avatarUrl={m.avatar_url} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {m.display_name}
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleCycleRole(m)}
                          title="Click to switch Full User / Employee / Admin"
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                            m.role === 'admin'
                              ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                              : m.role === 'member'
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {m.role === 'admin' ? 'Admin' : m.role === 'member' ? 'Employee' : 'Full Access'}
                        </button>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        ID: @{m.username}
                        {m.mobile ? ` · ${m.mobile}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setResetId(resetId === m.id ? null : m.id);
                        setResetPw('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <ShieldCheck className="w-3 h-3 inline mr-1" />
                      Reset PW
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(m.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      title="Delete user"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {resetId === m.id && (
                  <div className="flex gap-2">
                    <input
                      type="password"
                      placeholder="New password (min 4)"
                      value={resetPw}
                      onChange={(e) => setResetPw(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleResetPw(m.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </ModalShell>
  );
}

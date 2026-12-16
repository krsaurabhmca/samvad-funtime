import { useEffect, useState, type FormEvent } from 'react';
import { Copy, KeyRound, Megaphone, Plus, Search, Trash2, Users, Webhook, X } from 'lucide-react';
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

export function DeveloperAPIModal({ onClose }: { onClose: () => void }) {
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

  const curlExample = `curl -X POST ${API_BASE_URL}/v1/messages \\
  -H "X-API-Key: ${createdSecret || 'ft_live_your_key'}" \\
  -H "Content-Type: application/json" \\
  -d '{"recipient_username":"alice","body":"Invoice attached!"}'`;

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
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Quick API Example (Docs at {API_BASE_URL}/docs)
          </p>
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

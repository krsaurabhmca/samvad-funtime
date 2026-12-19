import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  Search,
  ShieldCheck,
  Terminal,
  Webhook,
} from 'lucide-react';
import type { User } from '@funtime/shared';
import {
  API_CATEGORIES,
  API_ENDPOINTS,
  buildCodeSnippet,
  type ApiCategory,
  type ApiEndpointDoc,
  type CodeLang,
} from '../lib/apiDocsData';
import { API_BASE_URL, apiClient } from '../lib/funtime';

const METHOD_BADGE: Record<ApiEndpointDoc['method'], string> = {
  GET: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  POST: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  PATCH: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  PUT: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  DELETE: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  WS: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
};

const ACCESS_BADGE: Record<ApiEndpointDoc['access'], string> = {
  Public: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  'All Users': 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  'Full User & Admin': 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  'Admin Only': 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
};

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer"
    >
      {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

export function AdminApiDocsPage({
  currentUser,
  onBack,
  onOpenKeysModal,
}: {
  currentUser: User;
  onBack: () => void;
  onOpenKeysModal: () => void;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | ApiCategory>('All');
  const [lang, setLang] = useState<CodeLang>('curl');
  const [sampleToken, setSampleToken] = useState('');
  const [expandedId, setExpandedId] = useState<string>('send-unified-text');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return API_ENDPOINTS.filter((ep) => {
      if (category !== 'All' && ep.category !== category) return false;
      if (!q) return true;
      return (
        ep.title.toLowerCase().includes(q) ||
        ep.path.toLowerCase().includes(q) ||
        ep.summary.toLowerCase().includes(q) ||
        ep.method.toLowerCase().includes(q) ||
        ep.category.toLowerCase().includes(q)
      );
    });
  }, [search, category]);

  const webhookVerifySnippet = `import crypto from 'node:crypto';

// Header: X-Funtime-Signature: sha256=<hex>
const expected = 'sha256=' + crypto
  .createHmac('sha256', process.env.FUNTIME_WEBHOOK_SECRET)
  .update(rawRequestBody)
  .digest('hex');

const isValid = crypto.timingSafeEqual(
  Buffer.from(req.headers['x-funtime-signature']),
  Buffer.from(expected),
);`;

  return (
    <div className="flex-1 h-full flex flex-col bg-[#f0f2f5] dark:bg-[#0b141a] text-[#111b21] dark:text-[#e9edef] overflow-hidden">
      {/* Top Bar */}
      <header className="h-[60px] px-4 md:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#202c33] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#2a3942] hover:bg-slate-200 dark:hover:bg-[#344650] text-xs font-semibold text-[#111b21] dark:text-[#e9edef] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back to Chats</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#00a884] shrink-0" />
              <h1 className="text-sm md:text-base font-bold truncate">
                Funtime API Reference &amp; Integration Guide
              </h1>
              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#00a884]/15 text-[#008069] dark:text-[#00a884]">
                v1.6.3
              </span>
            </div>
            <p className="text-[11px] text-[#667781] dark:text-[#8696a0] truncate">
              Logged in as @{currentUser.username} ({(currentUser.role ?? 'user').toUpperCase()})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenKeysModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-xs font-semibold text-white cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">API Keys &amp; Webhooks</span>
            <span className="sm:hidden">Keys</span>
          </button>
          <a
            href={`${API_BASE_URL}/docs`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#2a3942] text-xs font-semibold text-[#111b21] dark:text-[#e9edef]"
          >
            Swagger
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </header>

      {/* Scrollable Workspace */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-5xl mx-auto space-y-6 pb-10">
          {/* How to Use Quick-Start Section */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111b21] p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#00a884]" />
                  How to Use the Funtime API
                </h2>
                <p className="text-xs text-[#667781] dark:text-[#8696a0] mt-0.5">
                  Send automated alerts, PDFs, invoices, and sync chats from any ERP, CRM, or custom backend.
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-[#202c33] px-3 py-1.5 border border-slate-200 dark:border-slate-700">
                <span className="text-[11px] font-semibold text-[#667781] dark:text-[#8696a0]">Base URL:</span>
                <code className="text-xs font-mono text-[#008069] dark:text-[#00a884]">{API_BASE_URL}</code>
                <CopyButton text={API_BASE_URL} />
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#f7f8fa] dark:bg-[#182229] p-3.5 space-y-1.5">
                <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  Step 1 · Authenticate
                </span>
                <h3 className="text-xs font-bold">API Key or JWT Token</h3>
                <p className="text-[11px] text-[#667781] dark:text-[#8696a0] leading-relaxed">
                  Create an <code className="font-mono">ft_live_...</code> key via <strong>API Keys &amp; Webhooks</strong> and pass{' '}
                  <code className="font-mono">X-API-Key</code>, or call <code className="font-mono">POST /v1/auth/login</code> for a JWT{' '}
                  <code className="font-mono">Bearer</code> token.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#f7f8fa] dark:bg-[#182229] p-3.5 space-y-1.5">
                <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300">
                  Step 2 · Send Messages &amp; Files
                </span>
                <h3 className="text-xs font-bold">1-to-1, Group &amp; Attachments</h3>
                <p className="text-[11px] text-[#667781] dark:text-[#8696a0] leading-relaxed">
                  Call <code className="font-mono">POST /v1/messages</code> with{' '}
                  <code className="font-mono">recipient_username</code> or <code className="font-mono">conversation_id</code>. Use{' '}
                  <code className="font-mono">POST /v1/documents</code> for PDFs/images.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#f7f8fa] dark:bg-[#182229] p-3.5 space-y-1.5">
                <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-700 dark:text-purple-300">
                  Step 3 · Receive Events
                </span>
                <h3 className="text-xs font-bold">Webhooks &amp; WebSocket</h3>
                <p className="text-[11px] text-[#667781] dark:text-[#8696a0] leading-relaxed">
                  Register a webhook (<code className="font-mono">X-Funtime-Signature</code> HMAC-SHA256) or connect via{' '}
                  <code className="font-mono">/v1/ws?token=...</code> for live messages &amp; read ticks.
                </p>
              </div>
            </div>

            {/* Role & Token Injection Bar */}
            <div className="grid md:grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <Code2 className="w-3.5 h-3.5 text-[#00a884]" />
                    Live Example Token / API Key
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSampleToken(apiClient.getToken() ?? '')}
                      className="text-[11px] font-semibold text-[#008069] dark:text-[#00a884] hover:underline cursor-pointer"
                    >
                      Use my session JWT
                    </button>
                    {sampleToken && (
                      <button
                        type="button"
                        onClick={() => setSampleToken('')}
                        className="text-[11px] text-slate-500 hover:text-rose-500 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={sampleToken}
                  onChange={(e) => setSampleToken(e.target.value)}
                  placeholder="Optional: paste ft_live_... or JWT to auto-fill all examples below"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0b141a] px-3 py-1.5 text-xs font-mono focus:border-[#00a884] focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
                  Role Rules &amp; Window Limits
                </span>
                <p className="text-[11px] text-[#667781] dark:text-[#8696a0] leading-relaxed">
                  <strong>Admin:</strong> full access + <code className="font-mono">/v1/admin/members</code> ·{' '}
                  <strong>Full User:</strong> all chats, groups, statuses &amp; keys ·{' '}
                  <strong>Employee (member):</strong> messaging in existing chats only (no member list / new DMs).{' '}
                  Edit/Delete allowed within <strong>10 minutes</strong>.
                </p>
              </div>
            </div>
          </section>

          {/* Search, Category Filter & Code Language Selector */}
          <div className="sticky top-0 z-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#111b21]/95 backdrop-blur-xs p-3.5 space-y-3 shadow-xs">
            <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#667781] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter endpoints (e.g. /v1/messages, employee, upload, webhook)..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#202c33] pl-9 pr-3 py-2 text-xs focus:border-[#00a884] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-[#202c33] p-1 shrink-0">
                {(['curl', 'javascript', 'php', 'python'] as CodeLang[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLang(l)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition cursor-pointer ${
                      lang === l
                        ? 'bg-[#00a884] text-white'
                        : 'text-[#54656f] dark:text-[#aebac1] hover:text-[#111b21] dark:hover:text-white'
                    }`}
                  >
                    {l === 'curl' ? 'cURL' : l === 'javascript' ? 'JavaScript' : l === 'php' ? 'PHP' : 'Python'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['All', ...API_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                    category === cat
                      ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#00a884] border border-[#00a884]/35'
                      : 'bg-slate-100 dark:bg-[#202c33] text-[#54656f] dark:text-[#aebac1] border border-transparent hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Endpoints List */}
          <div className="space-y-3">
            {filtered.map((ep) => {
              const isOpen = expandedId === ep.id;
              const code = buildCodeSnippet(ep, lang, API_BASE_URL, sampleToken.trim());
              const respText =
                typeof ep.sampleResponse === 'string'
                  ? ep.sampleResponse
                  : JSON.stringify(ep.sampleResponse, null, 2);

              return (
                <div
                  key={ep.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111b21] overflow-hidden shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? '' : ep.id)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-[#182229] transition cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border font-mono ${METHOD_BADGE[ep.method]}`}
                      >
                        {ep.method}
                      </span>
                      <code className="text-xs font-mono font-semibold text-[#111b21] dark:text-[#e9edef] break-all">
                        {ep.path}
                      </code>
                      <span className="text-xs text-[#667781] dark:text-[#8696a0]">— {ep.title}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${ACCESS_BADGE[ep.access]}`}>
                        {ep.access}
                      </span>
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-[#667781]" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#667781]" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-4 bg-[#fafbfc] dark:bg-[#0f1920]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-[#3b4a54] dark:text-[#d1d7db]">{ep.summary}</p>
                        <span className={`sm:hidden inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${ACCESS_BADGE[ep.access]}`}>
                          {ep.access}
                        </span>
                      </div>

                      {ep.params && ep.params.length > 0 && (
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111b21]">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 dark:bg-[#182229] text-[10px] uppercase text-[#667781]">
                              <tr>
                                <th className="px-3 py-2">Field</th>
                                <th className="px-3 py-2">In</th>
                                <th className="px-3 py-2">Type</th>
                                <th className="px-3 py-2">Description</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {ep.params.map((p) => (
                                <tr key={p.name}>
                                  <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap">
                                    {p.name}
                                    {p.required && <span className="text-rose-500 ml-1">*</span>}
                                  </td>
                                  <td className="px-3 py-2 text-[#667781]">{p.location}</td>
                                  <td className="px-3 py-2 font-mono text-[11px] text-[#008069] dark:text-[#00a884]">
                                    {p.type}
                                  </td>
                                  <td className="px-3 py-2 text-[#54656f] dark:text-[#aebac1]">{p.description}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      <div className="grid lg:grid-cols-2 gap-3">
                        <div className="rounded-xl border border-slate-800 bg-[#0d141a] overflow-hidden">
                          <div className="px-3 py-2 bg-[#162129] border-b border-slate-800 flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-slate-300">
                              Request Example ({lang === 'curl' ? 'cURL' : lang === 'javascript' ? 'JavaScript' : lang === 'php' ? 'PHP' : 'Python'})
                            </span>
                            <CopyButton text={code} />
                          </div>
                          <pre className="p-3 text-[11px] leading-relaxed text-emerald-300 font-mono overflow-x-auto">
                            {code}
                          </pre>
                        </div>

                        <div className="rounded-xl border border-slate-800 bg-[#0d141a] overflow-hidden">
                          <div className="px-3 py-2 bg-[#162129] border-b border-slate-800 flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-slate-300">Sample Response</span>
                            <CopyButton text={respText} />
                          </div>
                          <pre className="p-3 text-[11px] leading-relaxed text-sky-300 font-mono overflow-x-auto">
                            {respText}
                          </pre>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {filtered.length === 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111b21] p-8 text-center text-xs text-[#667781]">
                No endpoints match "{search}".
              </div>
            )}
          </div>

          {/* Webhook Verification Card */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111b21] p-5 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-2">
                <Webhook className="w-4 h-4 text-sky-500" />
                Verifying Webhook Signatures (`X-Funtime-Signature`)
              </h2>
              <CopyButton text={webhookVerifySnippet} label="Copy Node.js verifier" />
            </div>
            <p className="text-xs text-[#667781] dark:text-[#8696a0]">
              Every webhook POST sends <code className="font-mono">X-Funtime-Event</code> and{' '}
              <code className="font-mono">X-Funtime-Signature: sha256=&lt;hmac&gt;</code> signed with your{' '}
              <code className="font-mono">whsec_...</code> secret:
            </p>
            <pre className="p-3.5 rounded-xl bg-[#0d141a] text-[11px] text-amber-300 font-mono overflow-x-auto">
              {webhookVerifySnippet}
            </pre>
          </section>
        </div>
      </div>
    </div>
  );
}

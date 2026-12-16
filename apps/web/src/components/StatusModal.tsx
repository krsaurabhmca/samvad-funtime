import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Link as LinkIcon,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  formatTime,
  type StatusItem,
  type StatusViewer,
  type User,
} from '@funtime/shared';
import { apiClient } from '../lib/funtime';
import { Avatar } from './Avatar';

const BG_SWATCHES = ['#008069', '#0284c7', '#7c3aed', '#e11d48', '#d97706', '#1e293b'];

export function StatusModal({
  currentUser,
  onClose,
}: {
  currentUser: User;
  onClose: () => void;
}) {
  const [statuses, setStatuses] = useState<StatusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [createMode, setCreateMode] = useState<'text' | 'image'>('text');
  const [textBody, setTextBody] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [bgColor, setBgColor] = useState(BG_SWATCHES[0]);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viewerList, setViewerList] = useState<StatusItem[] | null>(null);
  const [viewerIdx, setViewerIdx] = useState(0);
  const [viewersDrawerOpen, setViewersDrawerOpen] = useState(false);
  const [viewers, setViewers] = useState<StatusViewer[]>([]);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const list = await apiClient.listStatuses();
      setStatuses(list);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const myStatuses = statuses.filter((s) => s.user_id === currentUser.id);
  const peerGroups = Array.from(
    statuses
      .filter((s) => s.user_id !== currentUser.id)
      .reduce((map, item) => {
        const arr = map.get(item.user_id) ?? [];
        arr.push(item);
        map.set(item.user_id, arr);
        return map;
      }, new Map<number, StatusItem[]>())
      .values(),
  );

  function openViewer(items: StatusItem[], startAt = 0) {
    setViewerList(items);
    setViewerIdx(startAt);
    setViewersDrawerOpen(false);
    setViewers([]);
  }

  const activeStatus = viewerList?.[viewerIdx] ?? null;

  useEffect(() => {
    if (!activeStatus) return;
    if (activeStatus.user_id !== currentUser.id) {
      void apiClient.viewStatus(activeStatus.id).then((count) => {
        setStatuses((prev) =>
          prev.map((s) => (s.id === activeStatus.id ? { ...s, viewed_by_me: true, view_count: count } : s)),
        );
      });
    } else if (viewersDrawerOpen) {
      void apiClient.getStatusViewers(activeStatus.id).then(setViewers);
    }
  }, [activeStatus, currentUser.id, viewersDrawerOpen]);

  async function handleCreateStatus(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      if (createMode === 'image') {
        if (!imageFile) {
          setError('Choose an image first');
          return;
        }
        await apiClient.uploadStatusMedia({
          file: imageFile,
          text_body: textBody.trim() || undefined,
          link_url: linkUrl.trim() || undefined,
          bg_color: bgColor,
        });
      } else {
        if (!textBody.trim() && !linkUrl.trim()) {
          setError('Enter status text or a link');
          return;
        }
        await apiClient.createStatus({
          type: 'text',
          text_body: textBody.trim() || undefined,
          link_url: linkUrl.trim() || undefined,
          bg_color: bgColor,
        });
      }
      setTextBody('');
      setLinkUrl('');
      setImageFile(null);
      setImagePreview(null);
      setCreating(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post status');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteStatus(id: number) {
    await apiClient.deleteStatus(id);
    const next = (viewerList ?? []).filter((s) => s.id !== id);
    if (next.length === 0) {
      setViewerList(null);
    } else {
      setViewerList(next);
      setViewerIdx((i) => Math.min(i, next.length - 1));
    }
    await refresh();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111b21] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#f0f2f5] dark:bg-[#202c33] flex items-center justify-between">
          <h3 className="text-base font-bold text-[#111b21] dark:text-[#e9edef]">
            {creating ? 'Post 24h Status' : 'Status Updates'}
          </h3>
          <div className="flex items-center gap-2">
            {!creating && (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="px-3 py-1.5 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <CirclePlus className="w-3.5 h-3.5" /> Add Status
              </button>
            )}
            <button
              type="button"
              onClick={creating ? () => setCreating(false) : onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {creating ? (
          <form onSubmit={handleCreateStatus} className="p-5 space-y-3.5 overflow-y-auto">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] p-1">
              <button
                type="button"
                onClick={() => setCreateMode('text')}
                className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  createMode === 'text' ? 'bg-[#008069] text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Type className="w-3.5 h-3.5" /> Text / Link
              </button>
              <button
                type="button"
                onClick={() => setCreateMode('image')}
                className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  createMode === 'image' ? 'bg-[#008069] text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" /> Image
              </button>
            </div>

            {createMode === 'image' && (
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setImageFile(f);
                    if (imagePreview) URL.revokeObjectURL(imagePreview);
                    setImagePreview(f ? URL.createObjectURL(f) : null);
                  }}
                />
                {imagePreview ? (
                  <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                    <img src={imagePreview} alt="Status preview" className="w-full max-h-52 object-cover" />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-black/70 text-white text-xs cursor-pointer"
                    >
                      Change photo
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="w-full py-8 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-500 hover:border-[#00a884] cursor-pointer flex flex-col items-center gap-1.5"
                  >
                    <ImageIcon className="w-6 h-6 text-[#00a884]" />
                    Tap to choose an image
                  </button>
                )}
              </div>
            )}

            {createMode === 'text' && (
              <div className="flex items-center gap-2">
                {BG_SWATCHES.map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setBgColor(col)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                      bgColor === col ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
            )}

            <input
              type="text"
              value={textBody}
              onChange={(e) => setTextBody(e.target.value)}
              placeholder={createMode === 'image' ? 'Caption (optional)...' : 'Share a status update...'}
              className="w-full rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-sm text-[#111b21] dark:text-[#e9edef] focus:border-[#00a884] focus:outline-none"
            />

            <div className="relative">
              <LinkIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="Attach link URL (optional)..."
                className="w-full rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] border border-slate-300 dark:border-slate-700 pl-9 pr-3.5 py-2 text-sm text-[#111b21] dark:text-[#e9edef] focus:border-[#00a884] focus:outline-none"
              />
            </div>

            {error && <p className="text-xs text-rose-500">{error}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-[#00a884] hover:bg-[#008f72] text-xs font-semibold text-white cursor-pointer"
              >
                {submitting ? 'Posting...' : 'Post Status'}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* My Status */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                My Status
              </p>
              {myStatuses.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className="w-full p-3 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] hover:bg-slate-200/70 dark:hover:bg-[#2a3942] flex items-center gap-3 cursor-pointer text-left"
                >
                  <Avatar label={currentUser.display_name} avatarUrl={currentUser.avatar_url} />
                  <div>
                    <p className="text-sm font-semibold">Tap to add your status</p>
                    <p className="text-xs text-slate-500">Share text, link, or photo for 24h</p>
                  </div>
                </button>
              ) : (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => openViewer(myStatuses, 0)}
                    className="w-full p-3 rounded-xl bg-[#f0f2f5] dark:bg-[#202c33] hover:bg-slate-200/70 dark:hover:bg-[#2a3942] flex items-center justify-between cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-0.5 rounded-full ring-2 ring-[#00a884]">
                        <Avatar label={currentUser.display_name} avatarUrl={currentUser.avatar_url} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          My Updates ({myStatuses.length})
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          Latest {formatTime(myStatuses[0].created_at)}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 text-[#008069] dark:text-[#00a884] text-xs font-semibold">
                      <Eye className="w-3.5 h-3.5" />
                      {myStatuses.reduce((acc, s) => acc + s.view_count, 0)}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Contacts Statuses */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Recent Updates
              </p>
              {loading ? (
                <p className="text-xs text-slate-500 text-center py-6">Loading statuses...</p>
              ) : peerGroups.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No recent status updates from your contacts.
                </p>
              ) : (
                peerGroups.map((group) => {
                  const first = group[0];
                  const hasUnseen = group.some((g) => !g.viewed_by_me);
                  return (
                    <button
                      key={first.user_id}
                      type="button"
                      onClick={() => openViewer(group, 0)}
                      className="w-full p-2.5 rounded-xl hover:bg-[#f0f2f5] dark:hover:bg-[#202c33] flex items-center justify-between cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`p-0.5 rounded-full ring-2 ${
                            hasUnseen ? 'ring-[#00a884]' : 'ring-slate-300 dark:ring-slate-600'
                          }`}
                        >
                          <Avatar label={first.display_name} avatarUrl={first.avatar_url} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{first.display_name}</p>
                          <p className="text-xs text-slate-500">
                            @{first.username} · {formatTime(first.created_at)}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-slate-400">
                        {group.length} {group.length === 1 ? 'update' : 'updates'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Story Viewer */}
      {activeStatus && viewerList && (
        <div className="fixed inset-0 z-[60] bg-black/95 flex flex-col items-center justify-center p-4 text-white">
          <div className="w-full max-w-md flex flex-col h-[86vh] rounded-2xl overflow-hidden bg-slate-950 relative border border-white/10">
            {/* Progress Bars */}
            <div className="absolute top-2 inset-x-3 z-20 flex gap-1">
              {viewerList.map((st, idx) => (
                <div
                  key={st.id}
                  className={`h-1 flex-1 rounded-full ${
                    idx <= viewerIdx ? 'bg-white' : 'bg-white/30'
                  }`}
                />
              ))}
            </div>

            {/* Viewer Header */}
            <div className="absolute top-5 inset-x-3 z-20 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar label={activeStatus.display_name} avatarUrl={activeStatus.avatar_url} size="sm" />
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{activeStatus.display_name}</p>
                  <p className="text-[11px] text-white/75 truncate">
                    @{activeStatus.username} · {formatTime(activeStatus.created_at)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {activeStatus.user_id === currentUser.id && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteStatus(activeStatus.id)}
                    title="Delete Status"
                    className="p-1.5 rounded-lg bg-black/40 hover:bg-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewerList(null)}
                  className="p-1.5 rounded-lg bg-black/40 hover:bg-white/20 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Content Area */}
            <div
              className="flex-1 flex flex-col items-center justify-center p-6 text-center relative"
              style={{
                backgroundColor: activeStatus.type === 'text' ? activeStatus.bg_color : '#000',
              }}
            >
              {activeStatus.type === 'image' && activeStatus.media_url && (
                <img
                  src={apiClient.resolveAssetUrl(activeStatus.media_url) ?? ''}
                  alt="Status"
                  className="max-h-full max-w-full object-contain rounded-lg"
                />
              )}
              {activeStatus.text_body && (
                <p
                  className={`${
                    activeStatus.type === 'image'
                      ? 'mt-3 text-sm bg-black/60 px-3 py-1.5 rounded-xl'
                      : 'text-xl font-semibold leading-snug break-words max-w-sm'
                  }`}
                >
                  {activeStatus.text_body}
                </p>
              )}
              {activeStatus.link_url && (
                <a
                  href={activeStatus.link_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-slate-900 text-xs font-bold shadow-lg hover:bg-emerald-50"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#008069]" />
                  {activeStatus.link_url}
                </a>
              )}

              {viewerIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setViewerIdx((i) => Math.max(0, i - 1))}
                  className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/45 hover:bg-black/70 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {viewerIdx < viewerList.length - 1 && (
                <button
                  type="button"
                  onClick={() => setViewerIdx((i) => Math.min(viewerList.length - 1, i + 1))}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/45 hover:bg-black/70 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Bottom Views Bar for Own Status */}
            {activeStatus.user_id === currentUser.id && (
              <div className="bg-slate-900/95 border-t border-white/10 p-3">
                <button
                  type="button"
                  onClick={() => setViewersDrawerOpen((o) => !o)}
                  className="w-full flex items-center justify-center gap-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-[#00a884]" />
                  Viewed by {activeStatus.view_count}
                </button>
                {viewersDrawerOpen && (
                  <div className="mt-2.5 max-h-36 overflow-y-auto space-y-1.5 border-t border-white/10 pt-2">
                    {viewers.length === 0 ? (
                      <p className="text-[11px] text-white/60 text-center">No views yet</p>
                    ) : (
                      viewers.map((v) => (
                        <div key={v.user_id} className="flex items-center justify-between text-xs px-1">
                          <span>
                            {v.display_name}{' '}
                            <span className="text-white/60">@{v.username}</span>
                          </span>
                          <span className="text-[11px] text-white/60">{formatTime(v.viewed_at)}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { ExternalLink, Globe, X } from 'lucide-react';
import { splitTextWithUrls, type LinkPreview } from '@funtime/shared';
import { apiClient } from '../lib/funtime';

export function LinkifiedText({ text, mine }: { text: string; mine: boolean }) {
  const parts = splitTextWithUrls(text);
  return (
    <p className="whitespace-pre-wrap break-words leading-relaxed">
      {parts.map((part, idx) =>
        part.isUrl ? (
          <a
            key={idx}
            href={part.text}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={`underline underline-offset-2 break-all ${
              mine
                ? 'text-emerald-100 hover:text-white'
                : 'text-emerald-700 dark:text-emerald-300 hover:opacity-80'
            }`}
          >
            {part.text}
          </a>
        ) : (
          <span key={idx}>{part.text}</span>
        ),
      )}
    </p>
  );
}

interface LinkPreviewCardProps {
  url: string;
  mine?: boolean;
  onDismiss?: () => void;
}

export function LinkPreviewCard({ url, mine = false, onDismiss }: LinkPreviewCardProps) {
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    setPreview(null);
    const timer = setTimeout(() => {
      apiClient
        .getLinkPreview(url)
        .then((data) => {
          if (!cancelled) setPreview(data);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [url]);

  if (failed || !preview) return null;

  return (
    <a
      href={preview.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`mt-2 block overflow-hidden rounded-xl border transition relative ${
        mine
          ? 'bg-black/20 hover:bg-black/30 border-white/15 text-white'
          : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/90 dark:hover:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
      }`}
    >
      {onDismiss && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDismiss();
          }}
          className="absolute top-1.5 right-1.5 z-10 p-1 rounded-full bg-black/50 text-white hover:bg-black/70 cursor-pointer"
          title="Dismiss preview"
        >
          <X className="w-3 h-3" />
        </button>
      )}

      {preview.image_url && (
        <img
          src={preview.image_url}
          alt={preview.title}
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="max-h-40 w-full object-cover border-b border-black/10 dark:border-white/10"
        />
      )}

      <div className="p-2.5 space-y-1">
        <div className="flex items-center gap-1.5 text-[10px] opacity-80">
          <Globe className="w-3 h-3 shrink-0" />
          <span className="truncate font-medium">{preview.site_name || preview.domain}</span>
          <ExternalLink className="w-3 h-3 shrink-0 ml-auto" />
        </div>
        <p className="text-xs font-semibold line-clamp-2 leading-snug">{preview.title}</p>
        {preview.description && (
          <p className="text-[11px] opacity-80 line-clamp-2 leading-snug">
            {preview.description}
          </p>
        )}
      </div>
    </a>
  );
}

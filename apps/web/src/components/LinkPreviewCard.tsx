import { useEffect, useState } from 'react';
import { ExternalLink, Globe, Play, X } from 'lucide-react';
import {
  extractYouTubeId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  splitTextWithUrls,
  type LinkPreview,
} from '@funtime/shared';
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
                ? 'text-[#027eb5] dark:text-[#53bdeb] hover:opacity-80'
                : 'text-[#027eb5] dark:text-[#53bdeb] hover:opacity-80'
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
  allowEmbed?: boolean;
  onDismiss?: () => void;
}

export function LinkPreviewCard({
  url,
  mine = false,
  allowEmbed = true,
  onDismiss,
}: LinkPreviewCardProps) {
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);

  const ytId = extractYouTubeId(url);

  useEffect(() => {
    setPlaying(false);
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

  const cardClass = `mt-2 block overflow-hidden rounded-xl border transition relative ${
    mine
      ? 'bg-black/5 hover:bg-black/10 border-black/10 text-[#111b21] dark:bg-black/25 dark:hover:bg-black/35 dark:border-white/15 dark:text-[#e9edef]'
      : 'bg-[#f0f2f5] hover:bg-slate-200/70 dark:bg-[#111b21]/80 dark:hover:bg-[#111b21] border-slate-200 dark:border-slate-700 text-[#111b21] dark:text-[#e9edef]'
  }`;

  // Dedicated YouTube preview card (with inline click-to-play embed)
  if (ytId) {
    const thumb = preview?.image_url || getYouTubeThumbnailUrl(ytId);
    const title = preview?.title || 'YouTube Video';
    const subtitle = preview?.description || 'Click to play video';

    return (
      <div className={cardClass} onClick={(e) => e.stopPropagation()}>
        {onDismiss && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDismiss();
            }}
            className="absolute top-1.5 right-1.5 z-10 p-1 rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
            title="Dismiss preview"
          >
            <X className="w-3 h-3" />
          </button>
        )}

        {playing && allowEmbed ? (
          <div className="relative w-full aspect-video bg-black">
            <iframe
              src={getYouTubeEmbedUrl(ytId)}
              title={title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (allowEmbed) setPlaying(true);
              else window.open(url, '_blank', 'noopener,noreferrer');
            }}
            className="relative w-full aspect-video bg-black overflow-hidden block group/yt cursor-pointer"
            title={allowEmbed ? 'Play YouTube video' : 'Open on YouTube'}
          >
            <img
              src={thumb}
              alt={title}
              className="w-full h-full object-cover group-hover/yt:scale-[1.02] transition duration-200"
            />
            <div className="absolute inset-0 bg-black/25 group-hover/yt:bg-black/35 flex items-center justify-center transition">
              <span className="h-12 w-16 rounded-2xl bg-red-600/95 group-hover/yt:bg-red-600 shadow-lg flex items-center justify-center text-white">
                <Play className="w-6 h-6 fill-white ml-0.5" />
              </span>
            </div>
          </button>
        )}

        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block p-2.5 space-y-0.5 hover:opacity-90"
        >
          <div className="flex items-center gap-1.5 text-[10px] opacity-80">
            <span className="inline-block h-2 w-2 rounded-full bg-red-600 shrink-0" />
            <span className="truncate font-semibold">YouTube</span>
            <ExternalLink className="w-3 h-3 shrink-0 ml-auto" />
          </div>
          <p className="text-xs font-semibold line-clamp-2 leading-snug">{title}</p>
          <p className="text-[11px] opacity-75 line-clamp-1">{subtitle}</p>
        </a>
      </div>
    );
  }

  if (failed || !preview) return null;

  return (
    <a
      href={preview.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={cardClass}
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

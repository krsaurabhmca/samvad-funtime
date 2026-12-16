import { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, Loader2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatFileSize, isImageAttachment, isPdfAttachment } from '@funtime/shared';
import { apiClient } from '../lib/funtime';

export interface PreviewMediaItem {
  id: number;
  file_name: string;
  mime_type: string;
  size_bytes?: number;
}

interface MediaPreviewModalProps {
  item: PreviewMediaItem | null;
  onClose: () => void;
}

/** Fullscreen lightbox / modal preview for Images and PDFs. */
export function MediaPreviewModal({ item, onClose }: MediaPreviewModalProps) {
  const [zoomed, setZoomed] = useState(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState(false);

  const isImage = item ? isImageAttachment(item.mime_type, item.file_name) : false;
  const isPdf = item ? isPdfAttachment(item.mime_type, item.file_name) : false;

  useEffect(() => {
    setZoomed(false);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  useEffect(() => {
    if (!item || !isPdf) {
      setPdfBlobUrl(null);
      setPdfLoading(false);
      setPdfError(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setPdfLoading(true);
    setPdfError(false);
    setPdfBlobUrl(null);

    fetch(apiClient.getDocumentUrl(item.id, false))
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load PDF');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        const typedBlob =
          blob.type === 'application/pdf'
            ? blob
            : new Blob([blob], { type: 'application/pdf' });
        objectUrl = URL.createObjectURL(typedBlob);
        setPdfBlobUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setPdfError(true);
      })
      .finally(() => {
        if (!cancelled) setPdfLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item, isPdf]);

  if (!item) return null;

  const inlineUrl = apiClient.getDocumentUrl(item.id, false);
  const downloadUrl = apiClient.getDocumentUrl(item.id, true);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex flex-col"
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-3 px-4 py-3 bg-black/50 text-white border-b border-white/10"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {isPdf && <FileText className="w-5 h-5 text-rose-400 shrink-0" />}
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{item.file_name}</p>
            {item.size_bytes !== undefined && (
              <p className="text-[11px] text-white/65">{formatFileSize(item.size_bytes)}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isImage && (
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              title={zoomed ? 'Fit to screen' : 'Zoom in'}
              className="p-2 rounded-lg hover:bg-white/10 text-white/90 cursor-pointer"
            >
              {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            </button>
          )}
          <a
            href={inlineUrl}
            target="_blank"
            rel="noreferrer"
            title="Open in new tab"
            className="p-2 rounded-lg hover:bg-white/10 text-white/90"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
          <a
            href={downloadUrl}
            target="_blank"
            rel="noreferrer"
            title="Download"
            className="px-3 py-1.5 rounded-lg bg-[#00a884] hover:bg-[#008f72] text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Download</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            title="Close (Esc)"
            className="p-2 rounded-lg hover:bg-white/10 text-white/90 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Preview Body */}
      <div
        onClick={onClose}
        className="flex-1 overflow-auto flex items-center justify-center p-4"
      >
        {isImage ? (
          <img
            src={inlineUrl}
            alt={item.file_name}
            onClick={(e) => {
              e.stopPropagation();
              setZoomed((z) => !z);
            }}
            className={
              zoomed
                ? 'max-w-none cursor-zoom-out rounded-lg shadow-2xl'
                : 'max-h-[85vh] max-w-[92vw] object-contain cursor-zoom-in rounded-lg shadow-2xl'
            }
          />
        ) : isPdf ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl h-[84vh] rounded-xl overflow-hidden bg-white shadow-2xl flex items-center justify-center"
          >
            {pdfLoading ? (
              <div className="flex flex-col items-center gap-2 text-slate-600 text-sm">
                <Loader2 className="w-6 h-6 animate-spin text-[#00a884]" />
                <span>Loading PDF preview...</span>
              </div>
            ) : pdfError || !pdfBlobUrl ? (
              <div className="text-center p-6 space-y-3">
                <FileText className="w-10 h-10 text-rose-500 mx-auto" />
                <p className="text-sm text-slate-700 font-medium">
                  Could not render inline PDF preview in this browser.
                </p>
                <a
                  href={inlineUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#008069] text-white text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open PDF in New Tab
                </a>
              </div>
            ) : (
              <iframe
                src={pdfBlobUrl}
                title={item.file_name}
                className="w-full h-full border-0"
              />
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

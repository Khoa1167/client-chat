import { useMemo } from 'react';
import { Capacitor } from '@capacitor/core';
import useElementVisibility from '../../hooks/useElementVisibility';
import useLinkPreview from '../../hooks/useLinkPreview';
import { isLinkPreviewEnabled } from '../../utils/fetchLinkPreview';
import Spinner from '../common/Spinner';

// Thẻ xem trước liên kết (chỉ Android, khi người dùng bật trong Cài đặt), tải khi cuộn tới.
export default function LinkPreview({ url }) {
  const domain = useMemo(() => {
    try {
      const parsed = new URL(url);
      return /^https?:$/.test(parsed.protocol) ? parsed.hostname : null;
    } catch {
      return null;
    }
  }, [url]);
  const enabled = Boolean(domain) && Capacitor.isNativePlatform() && isLinkPreviewEnabled();
  const [ref, visible] = useElementVisibility();
  const { preview, loading } = useLinkPreview(url, enabled && visible);

  if (!enabled) return null;
  const hasContent = loading || preview;

  return (
    <div ref={ref} className={hasContent ? 'mt-2' : undefined}>
      {hasContent && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex flex-col gap-2 rounded-lg border border-base-300 bg-base-100 overflow-hidden hover:border-base-400 transition-colors"
        >
          {loading ? (
            <div className="w-full aspect-video flex items-center justify-center bg-base-200">
              <Spinner size="sm" className="text-base-content/40" />
            </div>
          ) : preview?.image ? (
            <img
              src={preview.image}
              alt="preview"
              className="w-full aspect-video object-cover bg-base-200"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          ) : null}

          <div className="px-3 py-2 flex flex-col gap-1">
            <div className="text-xs text-base-content/50 font-medium">{domain}</div>
            {preview?.title && (
              <div className="text-sm font-semibold text-base-content line-clamp-2">
                {preview.title}
              </div>
            )}
            {preview?.description && (
              <div className="text-xs text-base-content/70 line-clamp-2">
                {preview.description}
              </div>
            )}
          </div>
        </a>
      )}
    </div>
  );
}

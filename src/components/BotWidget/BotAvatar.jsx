import { useEffect, useRef, useState } from 'react';

// Hình mặc định là ảnh vector; chỉ nạp three.js khi người dùng tự tải model VRM.
const DEFAULT_IMAGE_URL = '/ivy.svg';
const DEFAULT_ANIMATION_URL = '/models/idle_loop.vrma';

export default function BotAvatar({
  className,
  modelUrl,
  animationUrl = DEFAULT_ANIMATION_URL,
}) {
  const containerRef = useRef(null);
  const sceneRef = useRef(null);
  const [error, setError] = useState(null);
  const [failedUrl, setFailedUrl] = useState(null);
  const effectiveUrl = modelUrl && modelUrl !== failedUrl ? modelUrl : null;

  useEffect(() => {
    if (!effectiveUrl || !containerRef.current) return;
    let disposed = false;
    import('./BotAvatarScene').then(async ({ BotAvatarScene }) => {
      if (disposed || !containerRef.current) return;
      const scene = new BotAvatarScene(containerRef.current);
      sceneRef.current = scene;
      try {
        await scene.loadModel(effectiveUrl);
        await scene.loadAnimation(animationUrl);
      } catch (err) {
        if (scene.destroyed) return;
        if (scene.vrm) {
          console.warn('[BotAvatar] Lỗi tải animation, dùng idle mặc định:', err);
          return;
        }
        console.error('[BotAvatar] Lỗi tải model:', err);
        setFailedUrl(effectiveUrl);
      }
    }).catch((err) => {
      if (!disposed) setError(err.message);
    });

    return () => {
      disposed = true;
      const scene = sceneRef.current;
      sceneRef.current = null;
      scene?.destroy();
    };
  }, [animationUrl, effectiveUrl]);

  if (!effectiveUrl) {
    return <img src={DEFAULT_IMAGE_URL} alt="" draggable={false} className={`${className} object-cover`} />;
  }

  return (
    <div className={className}>
      <div ref={containerRef} className="w-full h-full" />
      {error && (
        <div className="absolute inset-0 flex items-center justify-center text-[10px] text-error text-center p-1">
          Không tải được model
        </div>
      )}
    </div>
  );
}

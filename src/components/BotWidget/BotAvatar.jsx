import { useEffect, useRef, useState } from 'react';

const DEFAULT_MODEL_URL = '/models/AvatarSample_B.vrm';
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
  const effectiveUrl = modelUrl && modelUrl !== failedUrl ? modelUrl : DEFAULT_MODEL_URL;

  useEffect(() => {
    if (!containerRef.current) return;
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
        if (effectiveUrl !== DEFAULT_MODEL_URL) {
          setFailedUrl(effectiveUrl);
          return;
        }
        setError(err.message);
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

// Kích thước panel Ivy trên desktop: nhớ theo từng người dùng, kéo tay nắm góc trên-trái để đổi cỡ.
import { useCallback, useMemo, useRef, useState } from 'react';
import { safeGet, safeSet } from '../../utils/safeStorage';
import { clampSize, parseStoredSize, resizeFromTopLeft } from '../../utils/widgetSize';

const storageKey = (userId) => `bot-widget-size:${userId}`;

export default function useWidgetSize(userId, viewport) {
  const [stored, setStored] = useState(() => parseStoredSize(safeGet(localStorage, storageKey(userId))));
  const drag = useRef(null);
  const [resizing, setResizing] = useState(false);
  const size = useMemo(() => clampSize(stored, viewport), [stored, viewport]);

  // Gắn vào tay nắm: pointer capture giữ sự kiện kể cả khi con trỏ rời khỏi tay nắm; chuột và cảm ứng dùng chung.
  const startResize = useCallback((event, position, setPosition) => {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    setResizing(true);
    drag.current = { x: event.clientX, y: event.clientY, size, position, last: size };
    const move = (moveEvent) => {
      const start = drag.current;
      if (!start) return;
      const next = resizeFromTopLeft({
        startSize: start.size,
        startPosition: start.position,
        delta: { x: moveEvent.clientX - start.x, y: moveEvent.clientY - start.y },
        viewport: { width: window.innerWidth, height: window.innerHeight },
      });
      start.last = next.size;
      setStored(next.size);
      setPosition(next.position);
    };
    const end = () => {
      const last = drag.current?.last;
      drag.current = null;
      setResizing(false);
      if (last) safeSet(localStorage, storageKey(userId), JSON.stringify(last));
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }, [size, userId]);

  return { size, startResize, resizing };
}

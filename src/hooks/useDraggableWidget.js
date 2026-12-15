import { useEffect, useRef, useState } from 'react';

const CLICK_THRESHOLD = 6;
const clampPosition = (x, y, widthLimit, heightLimit) => ({
  x: Math.max(10, Math.min(x, Math.max(10, window.innerWidth - widthLimit - 10))),
  y: Math.max(10, Math.min(y, Math.max(10, window.innerHeight - heightLimit - 10))),
});

// widthLimit/heightLimit đổi theo loại hiển thị (video/audio) — bong bóng vuông vs tròn khác kích thước.
// onClick (tùy chọn): bấm mà không kéo (di chuyển dưới CLICK_THRESHOLD) thì coi là click, không phải kéo thả.
// bottomInset: khoảng cách đáy khi thu nhỏ về góc, để bong bóng không đè thanh điều hướng/ô soạn tin.
export default function useDraggableWidget({ isMinimized, widthLimit, heightLimit, onClick, bottomInset = 10 }) {
  const [position, setPosition] = useState({ x: window.innerWidth - 160, y: window.innerHeight - 240 });
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const elementStartRef = useRef({ x: 0, y: 0 });
  const hasMovedRef = useRef(false);
  const detachRef = useRef(null);
  // Unmount giữa lúc kéo thì gỡ listener đã gắn vào document.
  useEffect(() => () => detachRef.current?.(), []);
  // Thu nhỏ: về góc dưới phải. Mở rộng: dời lên/trái cho khung nằm trọn màn hình, không tràn xuống dưới.
  useEffect(() => {
    const timer = setTimeout(() => setPosition((prev) => (isMinimized
      ? clampPosition(window.innerWidth - widthLimit - 10, window.innerHeight - heightLimit - bottomInset, widthLimit, heightLimit)
      : clampPosition(prev.x, prev.y, widthLimit, heightLimit))), 0);
    return () => clearTimeout(timer);
  }, [isMinimized, widthLimit, heightLimit, bottomInset]);

  useEffect(() => {
    // Đang thu nhỏ thì bám lại góc dưới phải (giữ bottomInset khi bàn phím ảo làm đổi chiều cao màn hình).
    const handleResize = () => {
      setPosition(prev => (isMinimized
        ? clampPosition(window.innerWidth - widthLimit - 10, window.innerHeight - heightLimit - bottomInset, widthLimit, heightLimit)
        : clampPosition(prev.x, prev.y, widthLimit, heightLimit)));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isMinimized, widthLimit, heightLimit, bottomInset]);

  const clamp = (deltaX, deltaY) => clampPosition(
    elementStartRef.current.x + deltaX,
    elementStartRef.current.y + deltaY,
    widthLimit,
    heightLimit,
  );

  const handleMouseMove = (e) => {
    if (!isDraggingRef.current) return;
    const deltaX = e.clientX - dragStartRef.current.x;
    const deltaY = e.clientY - dragStartRef.current.y;
    if (Math.abs(deltaX) > CLICK_THRESHOLD || Math.abs(deltaY) > CLICK_THRESHOLD) hasMovedRef.current = true;
    setPosition(clamp(deltaX, deltaY));
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
    if (!hasMovedRef.current) onClick?.();
    detachRef.current?.();
  };

  const handleMouseDown = (e) => {
    if (e.target.closest('button')) return; // Không kéo khi click nút chức năng
    isDraggingRef.current = true;
    hasMovedRef.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    elementStartRef.current = { x: position.x, y: position.y };
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    detachRef.current = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      detachRef.current = null;
    };
  };

  const handleTouchMove = (e) => {
    if (!isDraggingRef.current) return;
    e.preventDefault(); // Chặn cuộn trang khi drag
    const touch = e.touches[0];
    const deltaX = touch.clientX - dragStartRef.current.x;
    const deltaY = touch.clientY - dragStartRef.current.y;
    if (Math.abs(deltaX) > CLICK_THRESHOLD || Math.abs(deltaY) > CLICK_THRESHOLD) hasMovedRef.current = true;
    setPosition(clamp(deltaX, deltaY));
  };

  const handleTouchEnd = () => {
    isDraggingRef.current = false;
    if (!hasMovedRef.current) onClick?.();
    detachRef.current?.();
  };

  const handleTouchStart = (e) => {
    if (e.target.closest('button')) return;
    const touch = e.touches[0];
    isDraggingRef.current = true;
    hasMovedRef.current = false;
    dragStartRef.current = { x: touch.clientX, y: touch.clientY };
    elementStartRef.current = { x: position.x, y: position.y };
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd);
    detachRef.current = () => {
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      detachRef.current = null;
    };
  };

  return { position, setPosition, handleMouseDown, handleTouchStart };
}

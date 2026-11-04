// Kích thước panel Ivy trên desktop: giới hạn min/max, đọc giá trị đã lưu và tính khi kéo góc trên-trái. Hàm thuần.
export const DEFAULT_SIZE = { w: 320, h: 420 };
export const MIN_SIZE = { w: 300, h: 360 };
export const VIEWPORT_GAP = 20;
const MOBILE_MAX_WIDTH = 639;

// Điện thoại (Android hoặc cửa sổ hẹp) mở panel toàn màn hình, không đổi kích thước.
export const isMobileViewport = (width, platform) => platform === 'android' || width <= MOBILE_MAX_WIDTH;

// Chặn trong [MIN, viewport - gap]; màn hình nhỏ hơn MIN thì lấy theo màn hình.
export const clampSize = (size, viewport) => ({
  w: Math.round(Math.min(Math.max(size.w, MIN_SIZE.w), Math.max(1, viewport.width - VIEWPORT_GAP))),
  h: Math.round(Math.min(Math.max(size.h, MIN_SIZE.h), Math.max(1, viewport.height - VIEWPORT_GAP))),
});

// Giá trị lưu hỏng hoặc không hợp lệ thì dùng kích thước mặc định.
export const parseStoredSize = (raw) => {
  try {
    const { w, h } = JSON.parse(raw);
    return Number.isFinite(w) && Number.isFinite(h) ? { w, h } : DEFAULT_SIZE;
  } catch {
    return DEFAULT_SIZE;
  }
};

// Kéo góc trên-trái: góc dưới-phải đứng yên, kéo sang trái/lên (delta âm) thì panel to ra.
export function resizeFromTopLeft({ startSize, startPosition, delta, viewport }) {
  const size = clampSize({ w: startSize.w - delta.x, h: startSize.h - delta.y }, viewport);
  return {
    size,
    position: { x: startPosition.x + startSize.w - size.w, y: startPosition.y + startSize.h - size.h },
  };
}

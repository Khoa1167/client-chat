// Nhật ký hành động local (loại, người nhận, thời điểm; không lưu nội dung) và giới hạn tần suất.
export const LOG_LIMIT = 50;
export const RATE_LIMIT = { max: 5, windowMs: 60000 };

export const appendLog = (log, entry, limit = LOG_LIMIT) => (
  [...(Array.isArray(log) ? log : []), entry].slice(-limit)
);

// Chỉ tính lệnh gửi/gọi; end_call không bị giới hạn để luôn dập máy được.
export const isRateLimited = (log, now = Date.now(), { max, windowMs } = RATE_LIMIT) => {
  const recent = (Array.isArray(log) ? log : []).filter((entry) => (
    entry?.action !== 'end_call' && now - Date.parse(entry?.at) < windowMs
  ));
  return recent.length >= max;
};

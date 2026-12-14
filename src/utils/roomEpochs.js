// Theo dõi epoch Sender Key mới nhất của từng phòng; epoch chỉ tăng nên luôn giữ giá trị lớn nhất.
const epochs = new Map();
const listeners = new Set();

export const noteRoomEpoch = (roomId, epoch) => {
  const id = String(roomId);
  if (!Number.isInteger(epoch) || epoch <= (epochs.get(id) ?? -1)) return;
  epochs.set(id, epoch);
  listeners.forEach(listener => listener(id, epoch));
};

export const latestRoomEpoch = (roomId, fallback = 0) => Math.max(epochs.get(String(roomId)) ?? 0, fallback ?? 0);

// Trả về hàm hủy đăng ký.
export const onRoomEpoch = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

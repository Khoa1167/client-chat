import { getSenderKeyDoc } from '../api/rooms.api';
import { getSenderKey, unwrapVerifiedDistribution } from './senderKey';

// Lấy Sender Key của tin nhắn: từ cache, hoặc tải bản phân phối và xác minh chữ ký trước khi mở.
export async function resolveMessageKey(roomId, msg) {
  const cached = await getSenderKey(roomId, msg.senderDeviceId, msg.epoch);
  if (cached) return cached;
  const dist = await getSenderKeyDoc(roomId, { epoch: msg.epoch, senderDeviceId: msg.senderDeviceId });
  return unwrapVerifiedDistribution(roomId, dist);
}

import { safeGet, safeSet } from '../utils/safeStorage.js';
import { getCryptoUserId } from './deviceKeys.js';

// Ghim khóa thiết bị lần đầu gặp (TOFU): khóa của một thiết bị đổi về sau là dấu hiệu có thể bị tráo khóa.
const pinsKey = (me) => `e2ee_pins_${me}`;
export const verifiedKey = (me, contactId) => `verified_sn_${me}_${contactId}`;

async function sha256Hex(text) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const deviceFingerprints = async ({ publicKey, signingPublicKey }) => ({
  ...(publicKey ? { enc: await sha256Hex(publicKey) } : {}),
  ...(signingPublicKey ? { sign: await sha256Hex(signingPublicKey) } : {}),
});

// So khớp khóa đang thấy với bản đã ghim: 'new' | 'match' | 'changed'.
export function comparePin(pinned, incoming) {
  if (!pinned) return 'new';
  return ['enc', 'sign'].some((field) => incoming[field] && pinned[field] && incoming[field] !== pinned[field]) ? 'changed' : 'match';
}

const readPins = (me) => {
  try { return JSON.parse(safeGet(localStorage, pinsKey(me)) || '{}'); } catch { return {}; }
};

const notify = (userId, kind) => {
  globalThis.dispatchEvent?.(new CustomEvent('e2ee:identity-changed', { detail: { userId: String(userId), kind } }));
};

// Kiểm tra và ghim khóa một thiết bị của userId. Trả false khi phải từ chối khóa
// (liên hệ đã được xác minh mà khóa đổi — cần xác minh lại Mã an toàn).
export async function checkDeviceKeys(userId, deviceId, keys) {
  const me = getCryptoUserId();
  const incoming = await deviceFingerprints(keys);
  const pins = readPins(me);
  const userPins = pins[userId] || {};
  const status = comparePin(userPins[deviceId], incoming);

  if (status === 'changed') {
    if (safeGet(localStorage, verifiedKey(me, userId)) === 'true') {
      notify(userId, 'changed-blocked');
      return false;
    }
    notify(userId, 'changed');
  } else if (status === 'new' && Object.keys(userPins).length > 0) {
    notify(userId, 'new-device');
  }

  userPins[deviceId] = status === 'changed' ? incoming : { ...userPins[deviceId], ...incoming };
  pins[userId] = userPins;
  safeSet(localStorage, pinsKey(me), JSON.stringify(pins));
  return true;
}

// Ghim lại toàn bộ thiết bị hiện tại của userId (khi người dùng xác minh Mã an toàn).
export async function repinUserDevices(userId, devices) {
  const me = getCryptoUserId();
  const pins = readPins(me);
  pins[userId] = Object.fromEntries(await Promise.all(devices.map(async (d) => [d.deviceId, await deviceFingerprints(d)])));
  safeSet(localStorage, pinsKey(me), JSON.stringify(pins));
}

// Xóa khóa đã ghim và trạng thái đã xác minh của tài khoản (khi đăng xuất).
export function clearPins(me) {
  const prefix = verifiedKey(me, '');
  Object.keys(localStorage).filter((key) => key === pinsKey(me) || key.startsWith(prefix))
    .forEach((key) => localStorage.removeItem(key));
}

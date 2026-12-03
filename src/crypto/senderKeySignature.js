import { arrayBufferToBase64, base64ToArrayBuffer } from './base64.js';

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN_PARAMS = { name: 'ECDSA', hash: 'SHA-256' };

// Dữ liệu được ký của 1 bản phân phối Sender Key — phải khớp từng byte với server (rooms.service.js).
export function senderKeyDistributionBytes({ roomId, epoch, senderDeviceId, encryptedKeys }) {
  const entries = Object.entries(encryptedKeys || {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return new TextEncoder().encode(JSON.stringify(['chat:v2:skd', String(roomId), epoch, senderDeviceId, entries]));
}

// Cặp khóa ký của thiết bị; private key không xuất ra được.
export const generateSigningKeyPair = () => globalThis.crypto.subtle.generateKey(ECDSA, false, ['sign', 'verify']);

export const exportSigningPublicKey = async (publicKey) =>
  JSON.stringify(await globalThis.crypto.subtle.exportKey('jwk', publicKey));

export async function signDistribution(privateKey, distribution) {
  const signature = await globalThis.crypto.subtle.sign(SIGN_PARAMS, privateKey, senderKeyDistributionBytes(distribution));
  return arrayBufferToBase64(signature);
}

// true khi chữ ký hợp lệ với khóa ký (JWK chuỗi) của thiết bị gửi.
export async function verifyDistribution(signingPublicKey, distribution, signature) {
  if (typeof signingPublicKey !== 'string' || typeof signature !== 'string') return false;
  try {
    const key = await globalThis.crypto.subtle.importKey('jwk', JSON.parse(signingPublicKey), ECDSA, false, ['verify']);
    return await globalThis.crypto.subtle.verify(SIGN_PARAMS, key, base64ToArrayBuffer(signature), senderKeyDistributionBytes(distribution));
  } catch {
    return false;
  }
}

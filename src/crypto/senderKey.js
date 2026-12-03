/**
 * Mã hóa phòng (Sender Key) — 1 khóa AES tĩnh/thiết bị gửi/epoch, KHÔNG RSA-wrap mỗi tin nhắn
 * như sessionKey.js, chỉ AES-GCM bằng Sender Key đã có sẵn (phân phối 1 lần khi tạo/khi đổi
 * epoch qua wrapKeyForDevices tái dùng từ sessionKey.js).
 * Xem CLAUDE.md/plan "Sender Key cho mã hóa nhóm" — đánh đổi có chủ đích: khóa tĩnh theo epoch,
 * không tự ratchet từng tin nhắn như Signal thật.
 */

import {
  storePrivateKey, getPrivateKey, getHistoryKey, storePublicKey, getPublicKey, getDeviceId, getE2eeKeyId, listHistoryKeyIds,
} from './deviceKeys';
import { wrapKeyForDevices } from './sessionKey';
import { base64ToArrayBuffer } from './base64';
import { generateSigningKeyPair, exportSigningPublicKey, signDistribution, verifyDistribution } from './senderKeySignature';
import { checkDeviceKeys } from './keyPinning';

export const generateSenderKey = async () => {
  return await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
};

export const wrapSenderKeyForDevices = async (senderKey, devicePublicKeys) => {
  const rawKey = await window.crypto.subtle.exportKey('raw', senderKey);
  return wrapKeyForDevices(rawKey, devicePublicKeys);
};

export const unwrapSenderKey = async (wrappedBase64, privateKey) => {
  const wrappedBuf = base64ToArrayBuffer(wrappedBase64);
  const rawKey = await window.crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privateKey, wrappedBuf);
  return window.crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
};

// Cache Sender Key cục bộ — dùng chung IndexedDB store 'privateKeys' của deviceKeys.js, key
// prefix riêng để không đụng namespace với private key thiết bị.
const senderKeyStorageKey = (roomId, deviceId, epoch) => `senderkey_${roomId}_${deviceId}_${epoch}`;

export const storeSenderKey = (roomId, deviceId, epoch, senderKey) =>
  storePrivateKey(senderKeyStorageKey(roomId, deviceId, epoch), senderKey);

export const getSenderKey = (roomId, deviceId, epoch) =>
  getPrivateKey(senderKeyStorageKey(roomId, deviceId, epoch))
    .then(key => key || getHistoryKey(senderKeyStorageKey(roomId, deviceId, epoch)));

// Khóa ký của thiết bị hiện tại (tạo lần đầu); public key gửi lên server khi đăng ký thiết bị.
const signingKeyId = () => `sign_${getE2eeKeyId()}`;
export async function getOrCreateSigningKey() {
  const [privateKey, signingPublicKey] = await Promise.all([getPrivateKey(signingKeyId()), getPublicKey(signingKeyId())]);
  if (privateKey && signingPublicKey) return { privateKey, signingPublicKey };
  const pair = await generateSigningKeyPair();
  const publicJwk = await exportSigningPublicKey(pair.publicKey);
  await storePrivateKey(signingKeyId(), pair.privateKey);
  await storePublicKey(signingKeyId(), publicJwk);
  return { privateKey: pair.privateKey, signingPublicKey: publicJwk };
}

// Bọc Sender Key cho các thiết bị có khóa đáng tin (đã qua ghim khóa) rồi ký bản phân phối.
export async function buildSignedDistribution(roomId, epoch, senderKey, devices) {
  const senderDeviceId = getDeviceId();
  const trusted = [];
  for (const device of devices) {
    if (device.deviceId === senderDeviceId || await checkDeviceKeys(device.userId, device.deviceId, device)) trusted.push(device);
  }
  const encryptedKeys = await wrapSenderKeyForDevices(senderKey, trusted);
  const { privateKey } = await getOrCreateSigningKey();
  const signature = await signDistribution(privateKey, { roomId, epoch, senderDeviceId, encryptedKeys });
  return { epoch, senderDeviceId, encryptedKeys, signature };
}

// Chỉ mở Sender Key khi chữ ký hợp lệ và khóa ký của thiết bị gửi khớp bản đã ghim; không tin được thì trả null.
export async function unwrapVerifiedDistribution(roomId, dist) {
  const { senderUser, senderDeviceId, epoch, encryptedKeys, signature, senderSigningPublicKey } = dist || {};
  if (!await verifyDistribution(senderSigningPublicKey, { roomId, epoch, senderDeviceId, encryptedKeys }, signature)) {
    console.warn('[E2EE] Bỏ qua Sender Key có chữ ký không hợp lệ');
    return null;
  }
  const devId = getDeviceId();
  if (senderDeviceId !== devId && !await checkDeviceKeys(String(senderUser), senderDeviceId, { signingPublicKey: senderSigningPublicKey })) {
    return null;
  }
  for (const keyId of [devId, ...listHistoryKeyIds()]) {
    const wrapped = encryptedKeys?.[keyId];
    if (!wrapped) continue;
    const privateKey = keyId === devId ? await getPrivateKey(keyId) : await getHistoryKey(keyId);
    if (!privateKey) continue;
    const senderKey = await unwrapSenderKey(wrapped, privateKey);
    await storeSenderKey(roomId, senderDeviceId, epoch, senderKey);
    return senderKey;
  }
  return null;
}

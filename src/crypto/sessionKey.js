import { importPublicKey } from './deviceKeys';
import { arrayBufferToBase64, base64ToArrayBuffer } from './base64';

// AAD gắn bản mã với danh tính tin nhắn: server không đổi chỗ được bản mã giữa các tin/phiếu bầu.
export const messageAad = {
  message: (clientMsgId) => `chat:v2:msg:${clientMsgId}`,
  edit: (messageId) => `chat:v2:edit:${messageId}`,
  vote: (pollId, voterId) => `chat:v2:vote:${pollId}:${voterId}`,
};

// AAD của nội dung một tin đã lưu: bản đã sửa gắn với _id, bản gốc gắn với clientMsgId.
export const aadForMessage = (msg) => (msg.isEdited ? messageAad.edit(msg._id) : messageAad.message(msg.clientMsgId));

const aadBytes = (aad) => {
  if (typeof aad !== 'string' || aad.includes('undefined')) throw new Error('Thiếu ngữ cảnh (AAD) để mã hóa/giải mã tin nhắn');
  return new TextEncoder().encode(aad);
};

// Primitives dùng cho Sender Key. RSA chỉ bọc Sender Key khi phân phối theo epoch,
// không bọc khóa riêng cho từng tin nhắn.
export const encryptTextWithKey = async (text, aesKey, aad) => {
  if (!text) return { content: '', iv: '', tag: '' };

  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aadBytes(aad) }, aesKey, new TextEncoder().encode(text)
  ));

  return {
    content: arrayBufferToBase64(ciphertext.slice(0, -16)),
    iv: arrayBufferToBase64(iv),
    tag: arrayBufferToBase64(ciphertext.slice(-16)),
  };
};

export async function wrapKeyForDevices(rawKeyBuf, devicePublicKeys) {
  const encryptedKeys = {};
  for (const dev of devicePublicKeys) {
    try {
      if (!dev.publicKey) continue;
      const encrypted = await window.crypto.subtle.encrypt(
        { name: 'RSA-OAEP' }, await importPublicKey(dev.publicKey), rawKeyBuf
      );
      encryptedKeys[dev.deviceId] = arrayBufferToBase64(encrypted);
    } catch (err) {
      console.warn(`[E2EE] Cannot encrypt key for device ${dev.deviceId}:`, err);
    }
  }
  return encryptedKeys;
}

export const decryptContentWithKey = async (msg, aesKey, aad) => {
  const content = new Uint8Array(base64ToArrayBuffer(msg.content));
  const tag = new Uint8Array(base64ToArrayBuffer(msg.tag));
  const combined = new Uint8Array(content.length + tag.length);
  combined.set(content);
  combined.set(tag, content.length);
  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToArrayBuffer(msg.iv), additionalData: aadBytes(aad) }, aesKey, combined
  );
  return new TextDecoder().decode(decrypted);
};

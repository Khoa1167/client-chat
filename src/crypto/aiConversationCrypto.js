import { arrayBufferToBase64, base64ToArrayBuffer } from './base64.js';
import { getE2eeKeyId, getPrivateKey, importPublicKey, storePrivateKey } from './deviceKeys.js';

const keyStorageId = (clientConversationId) => `ai_conversation_${clientConversationId}`;
const messageAad = (clientMessageId) => new TextEncoder().encode(`ai-message-v1:${clientMessageId}`);

export async function createAiConversationMaterial(devices) {
  const key = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'],
  );
  const rawKey = await globalThis.crypto.subtle.exportKey('raw', key);
  const keyEnvelopes = {};
  for (const device of devices) {
    const keyId = device.e2eeKeyId || device.deviceId;
    if (!keyId || !device.publicKey || device.isRevoked) continue;
    const wrapped = await globalThis.crypto.subtle.encrypt(
      { name: 'RSA-OAEP' }, await importPublicKey(device.publicKey), rawKey,
    );
    keyEnvelopes[keyId] = arrayBufferToBase64(wrapped);
  }
  const clientConversationId = globalThis.crypto.randomUUID();
  await storePrivateKey(keyStorageId(clientConversationId), key);
  return { clientConversationId, keyEnvelopes, key };
}

// Hội thoại có bản bọc khóa cho thiết bị này hay không (thiết bị mới sau khi đăng nhập lại thì không).
export const hasAiConversationKey = (conversation) => Boolean(conversation.keyEnvelopes?.[getE2eeKeyId()]);

export async function getAiConversationKey(conversation) {
  const storageId = keyStorageId(conversation.clientConversationId);
  const cached = await getPrivateKey(storageId);
  if (cached) return cached;
  const privateKey = await getPrivateKey(getE2eeKeyId());
  const wrapped = conversation.keyEnvelopes?.[getE2eeKeyId()];
  if (!privateKey || !wrapped) throw new Error('Thiết bị này chưa có khóa mở lịch sử AI');
  const rawKey = await globalThis.crypto.subtle.decrypt(
    { name: 'RSA-OAEP' }, privateKey, base64ToArrayBuffer(wrapped),
  );
  const key = await globalThis.crypto.subtle.importKey(
    'raw', rawKey, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'],
  );
  await storePrivateKey(storageId, key);
  return key;
}

export async function encryptAiMessage(message, key) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify({
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
  }));
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: messageAad(message.id) }, key, plaintext,
  );
  return { clientMessageId: message.id, iv: arrayBufferToBase64(iv), ciphertext: arrayBufferToBase64(ciphertext) };
}

export async function decryptAiMessage(record, key) {
  const plaintext = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToArrayBuffer(record.iv), additionalData: messageAad(record.clientMessageId) },
    key,
    base64ToArrayBuffer(record.ciphertext),
  );
  const message = JSON.parse(new TextDecoder().decode(plaintext));
  if (!['user', 'assistant'].includes(message?.role)
    || typeof message.content !== 'string' || !message.content || message.content.length > 4000) {
    throw new Error('Tin nhắn AI đã giải mã không hợp lệ');
  }
  return { id: record.clientMessageId, role: message.role, content: message.content, createdAt: message.createdAt };
}

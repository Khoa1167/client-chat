import { arrayBufferToBase64, base64ToArrayBuffer } from './base64.js';

export const createAiHistoryKey = () => globalThis.crypto.subtle.generateKey(
  { name: 'AES-GCM', length: 256 },
  false,
  ['encrypt', 'decrypt'],
);

export async function encryptAiPayload(payload, key) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return { iv: arrayBufferToBase64(iv), ciphertext: arrayBufferToBase64(ciphertext) };
}

export async function decryptAiPayload(record, key) {
  const plaintext = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToArrayBuffer(record.iv) },
    key,
    base64ToArrayBuffer(record.ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}

export const encryptAiHistory = encryptAiPayload;

export async function decryptAiHistory(record, key) {
  const messages = await decryptAiPayload(record, key);
  if (!Array.isArray(messages) || messages.some((message) => (
    !['user', 'assistant'].includes(message?.role)
    || typeof message.content !== 'string'
    || !message.content
    || message.content.length > 4000
  ))) throw new Error('Lịch sử Trợ lý AI không hợp lệ');
  return messages;
}

// Mã hóa từng bản ghi cache tin nhắn khi lưu trên máy; AAD là id bản ghi để không đổi chỗ được giữa các bản ghi.
const ALGORITHM = { name: 'AES-GCM', length: 256 };

export const generateCacheKey = () => globalThis.crypto.subtle.generateKey(ALGORITHM, false, ['encrypt', 'decrypt']);

export async function sealCacheRecord(key, id, message) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const data = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) },
    key,
    new TextEncoder().encode(JSON.stringify(message)),
  );
  return { iv, data };
}

export async function openCacheRecord(key, id, { iv, data }) {
  const plain = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) },
    key,
    data,
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

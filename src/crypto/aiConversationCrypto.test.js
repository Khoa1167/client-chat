import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { decryptAiMessage, encryptAiMessage } = await import('./aiConversationCrypto.js');

test('tin nhắn AI đồng bộ round-trip và gắn ciphertext với clientMessageId', async () => {
  const key = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'],
  );
  const message = {
    id: 'message_1234567890', role: 'user', content: 'Nội dung riêng tư', createdAt: new Date().toISOString(),
  };
  const encrypted = await encryptAiMessage(message, key);

  assert.deepEqual(await decryptAiMessage(encrypted, key), message);
  await assert.rejects(decryptAiMessage({ ...encrypted, clientMessageId: 'message_0987654321' }, key));
});

import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.localStorage = { getItem: (k) => (k === 'chat_device_id_u1' ? 'dev_now' : null), setItem: () => {}, removeItem: () => {} };
const { decryptAiMessage, encryptAiMessage, hasAiConversationKey } = await import('./aiConversationCrypto.js');
const { setCryptoUserId } = await import('./deviceKeys.js');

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

test('chỉ hội thoại AI có bản bọc khóa cho thiết bị hiện tại mới mở được', () => {
  setCryptoUserId('u1');
  assert.equal(hasAiConversationKey({ keyEnvelopes: { dev_now: 'wrapped' } }), true);
  assert.equal(hasAiConversationKey({ keyEnvelopes: { dev_old: 'wrapped' } }), false);
  assert.equal(hasAiConversationKey({}), false);
});

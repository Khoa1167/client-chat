import assert from 'node:assert/strict';
import test from 'node:test';
import { createAiHistoryKey, decryptAiHistory, encryptAiHistory } from './aiHistoryCrypto.js';

test('lịch sử AI mã hóa round-trip và phát hiện ciphertext bị sửa', async () => {
  const key = await createAiHistoryKey();
  const messages = [{ role: 'user', content: 'Xin chào' }, { role: 'assistant', content: 'Chào bạn' }];
  const encrypted = await encryptAiHistory(messages, key);

  assert.deepEqual(await decryptAiHistory(encrypted, key), messages);

  const tampered = { ...encrypted, ciphertext: `${encrypted.ciphertext.slice(0, -4)}AAAA` };
  await assert.rejects(decryptAiHistory(tampered, key));
});

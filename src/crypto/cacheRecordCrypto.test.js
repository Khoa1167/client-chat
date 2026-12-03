import assert from 'node:assert/strict';
import test from 'node:test';
import { generateCacheKey, openCacheRecord, sealCacheRecord } from './cacheRecordCrypto.js';

const message = { _id: 'm1', content: 'Nội dung bí mật', reactions: [{ emoji: '👍', users: ['u2'] }] };

test('bản ghi cache chỉ lưu bản mã và giải mã lại đầy đủ', async () => {
  const key = await generateCacheKey();
  const sealed = await sealCacheRecord(key, 'u1:r1:m1', message);
  assert.ok(!new TextDecoder().decode(sealed.data).includes('bí mật'));
  assert.deepEqual(await openCacheRecord(key, 'u1:r1:m1', sealed), message);
});

test('đổi chỗ bản ghi (id khác), sửa bản mã hoặc sai khóa đều không giải mã được', async () => {
  const key = await generateCacheKey();
  const sealed = await sealCacheRecord(key, 'u1:r1:m1', message);
  await assert.rejects(openCacheRecord(key, 'u1:r1:m2', sealed));
  const tampered = new Uint8Array(sealed.data.slice(0));
  tampered[0] ^= 1;
  await assert.rejects(openCacheRecord(key, 'u1:r1:m1', { iv: sealed.iv, data: tampered.buffer }));
  await assert.rejects(openCacheRecord(await generateCacheKey(), 'u1:r1:m1', sealed));
});

test('khóa cache không xuất ra được', async () => {
  await assert.rejects(globalThis.crypto.subtle.exportKey('raw', await generateCacheKey()));
});

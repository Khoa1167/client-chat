import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateSigningKeyPair, exportSigningPublicKey, senderKeyDistributionBytes, signDistribution, verifyDistribution,
} from './senderKeySignature.js';

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { comparePin } = await import('./keyPinning.js');

const dist = { roomId: 'room-1', epoch: 3, senderDeviceId: 'dev_sender', encryptedKeys: { dev_b: 'wrapB', dev_a: 'wrapA' } };

test('dữ liệu ký chuẩn hóa không phụ thuộc thứ tự encryptedKeys và khớp định dạng của server', () => {
  const reordered = { ...dist, encryptedKeys: { dev_a: 'wrapA', dev_b: 'wrapB' } };
  const expected = JSON.stringify(['chat:v2:skd', 'room-1', 3, 'dev_sender', [['dev_a', 'wrapA'], ['dev_b', 'wrapB']]]);
  assert.equal(new TextDecoder().decode(senderKeyDistributionBytes(dist)), expected);
  assert.deepEqual(senderKeyDistributionBytes(reordered), senderKeyDistributionBytes(dist));
});

test('chữ ký hợp lệ được chấp nhận, mọi thay đổi bản phân phối hoặc khóa khác đều bị từ chối', async () => {
  const pair = await generateSigningKeyPair();
  const publicJwk = await exportSigningPublicKey(pair.publicKey);
  const signature = await signDistribution(pair.privateKey, dist);
  assert.equal(await verifyDistribution(publicJwk, dist, signature), true);

  assert.equal(await verifyDistribution(publicJwk, { ...dist, encryptedKeys: { ...dist.encryptedKeys, dev_evil: 'x' } }, signature), false);
  assert.equal(await verifyDistribution(publicJwk, { ...dist, epoch: 4 }, signature), false);
  assert.equal(await verifyDistribution(publicJwk, { ...dist, senderDeviceId: 'dev_other' }, signature), false);
  const other = await generateSigningKeyPair();
  assert.equal(await verifyDistribution(await exportSigningPublicKey(other.publicKey), dist, signature), false);
  assert.equal(await verifyDistribution(publicJwk, dist, undefined), false);
});

test('private key ký không xuất ra được', async () => {
  const pair = await generateSigningKeyPair();
  await assert.rejects(globalThis.crypto.subtle.exportKey('jwk', pair.privateKey));
});

test('so khớp ghim khóa phân biệt thiết bị mới, khớp và bị đổi', () => {
  assert.equal(comparePin(undefined, { enc: 'a', sign: 'b' }), 'new');
  assert.equal(comparePin({ enc: 'a', sign: 'b' }, { sign: 'b' }), 'match');
  assert.equal(comparePin({ enc: 'a', sign: 'b' }, { enc: 'a', sign: 'c' }), 'changed');
  assert.equal(comparePin({ enc: 'a' }, { enc: 'z' }), 'changed');
});

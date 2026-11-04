import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ASSISTANT_NAME, VRM_MAX_BYTES, VrmValidationError, WAKE_PHRASE_MAX,
  normalizeAssistantName, normalizeWakePhrase, validateVrm, validateVrmSize,
} from './vrmValidator.js';

const pad = (bytes, fill) => {
  const size = Math.ceil(bytes.length / 4) * 4;
  const padded = new Uint8Array(size).fill(fill);
  padded.set(bytes);
  return padded;
};

const buildGlb = (json, bin = new Uint8Array(0)) => {
  const jsonChunk = pad(new TextEncoder().encode(JSON.stringify(json)), 0x20);
  const binChunk = pad(bin, 0);
  const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonChunk.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(jsonChunk, 20);
  const binStart = 20 + jsonChunk.length;
  view.setUint32(binStart, binChunk.length, true);
  view.setUint32(binStart + 4, 0x004e4942, true);
  out.set(binChunk, binStart + 8);
  return out.buffer;
};

const png = (width, height) => {
  const out = new Uint8Array(33);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(out.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return out;
};

const jpeg = (width, height) => {
  const out = new Uint8Array(21);
  out.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3]);
  return out;
};

const baseJson = (overrides = {}) => ({
  asset: { version: '2.0' },
  extensions: { VRMC_vrm: { specVersion: '1.0' } },
  buffers: [{ byteLength: 64 }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 33 }],
  accessors: [{ count: 300 }, { count: 90 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  ...overrides,
});

const expectInvalid = (buffer, pattern) => assert.throws(
  () => validateVrm(buffer),
  (error) => error instanceof VrmValidationError && pattern.test(error.message),
);

test('model VRM hợp lệ được chấp nhận và đếm tam giác', () => {
  const json = baseJson({ images: [{ bufferView: 0, mimeType: 'image/png' }] });
  const result = validateVrm(buildGlb(json, png(1024, 512)));
  assert.equal(result.triangles, 30);
  assert.equal(result.oversized, false);
});

test('chấp nhận VRM 0.x và ảnh JPEG trong giới hạn', () => {
  const json = baseJson({
    extensions: { VRM: {} },
    images: [{ bufferView: 0, mimeType: 'image/jpeg' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 21 }],
  });
  assert.equal(validateVrm(buildGlb(json, jpeg(2048, 2048))).triangles, 30);
});

test('từ chối file sai header, sai độ dài hoặc thiếu extension VRM', () => {
  const good = new Uint8Array(buildGlb(baseJson()));
  const badMagic = good.slice();
  badMagic[0] = 0;
  expectInvalid(badMagic.buffer, /GLB/);

  const badLength = good.slice();
  new DataView(badLength.buffer).setUint32(8, good.length + 4, true);
  expectInvalid(badLength.buffer, /độ dài/i);

  expectInvalid(buildGlb(baseJson({ extensions: {} })), /VRM/);
  expectInvalid(new ArrayBuffer(8), /không phải VRM/);
});

test('từ chối tài nguyên ngoài (buffer hoặc ảnh có uri)', () => {
  expectInvalid(buildGlb(baseJson({ buffers: [{ byteLength: 1, uri: 'https://example.com/a.bin' }] })), /tài nguyên ngoài/);
  expectInvalid(buildGlb(baseJson({ images: [{ uri: 'data:image/png;base64,AAAA' }] })), /tài nguyên ngoài/);
});

test('từ chối model quá nhiều tam giác', () => {
  const json = baseJson({ accessors: [{ count: 9 }, { count: 300003 }] });
  expectInvalid(buildGlb(json), /tam giác/);
});

test('từ chối texture quá lớn, sai định dạng hoặc không đóng gói', () => {
  const withImage = (image, bytes, byteLength) => buildGlb(
    baseJson({ images: [image], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength }] }), bytes,
  );
  expectInvalid(withImage({ bufferView: 0, mimeType: 'image/png' }, png(4096, 64), 33), /Texture/);
  expectInvalid(withImage({ bufferView: 0, mimeType: 'image/jpeg' }, jpeg(64, 4096), 21), /Texture/);
  expectInvalid(withImage({ bufferView: 0, mimeType: 'image/webp' }, png(64, 64), 33), /PNG hoặc JPEG/);
  expectInvalid(withImage({ bufferView: 0, mimeType: 'image/png' }, jpeg(64, 64), 21), /PNG hoặc JPEG/);
  expectInvalid(buildGlb(baseJson({ images: [{ bufferView: 5, mimeType: 'image/png' }] })), /đóng gói/);
});

test('giới hạn dung lượng và cảnh báo trên 15 MB', () => {
  assert.throws(() => validateVrmSize(VRM_MAX_BYTES + 1), VrmValidationError);
  assert.throws(() => validateVrmSize(0), VrmValidationError);
  const result = validateVrm(buildGlb(baseJson(), new Uint8Array(16 * 1024 * 1024)));
  assert.equal(result.oversized, true);
});

test('chuẩn hóa tên trợ lý', () => {
  assert.equal(normalizeAssistantName('  Mai   Linh \n'), 'Mai Linh');
  assert.equal(normalizeAssistantName(''), DEFAULT_ASSISTANT_NAME);
  assert.equal(normalizeAssistantName(null), DEFAULT_ASSISTANT_NAME);
  assert.equal(normalizeAssistantName('a'.repeat(40)).length, 24);
});

test('chuẩn hóa cụm từ gọi trợ lý', () => {
  assert.equal(normalizeWakePhrase('  Này   Mai \n', 'Mai'), 'Này Mai');
  assert.equal(normalizeWakePhrase('', 'Mai'), 'Mai');
  assert.equal(normalizeWakePhrase(null), DEFAULT_ASSISTANT_NAME);
  assert.equal(normalizeWakePhrase('a'.repeat(60)).length, WAKE_PHRASE_MAX);
});

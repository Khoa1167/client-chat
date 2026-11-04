// Kiểm tra file VRM (GLB) và chuẩn hóa tên trợ lý trước khi lưu.
export const DEFAULT_ASSISTANT_NAME = 'Ivy';
export const ASSISTANT_NAME_MAX = 24;
export const WAKE_PHRASE_MAX = 32;
export const VRM_WARN_BYTES = 15 * 1024 * 1024;
export const VRM_MAX_BYTES = 30 * 1024 * 1024;
const MAX_TRIANGLES = 100000;
const MAX_TEXTURE_SIDE = 2048;
const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

export class VrmValidationError extends Error {}

const fail = (message) => { throw new VrmValidationError(message); };

const cleanText = (value, max) => String(value ?? '')
  .replace(/\s+/g, ' ')
  .replace(/\p{Cc}/gu, '')
  .trim()
  .slice(0, max)
  .trim();

export const normalizeAssistantName = (value) => cleanText(value, ASSISTANT_NAME_MAX) || DEFAULT_ASSISTANT_NAME;

// Wake phrase rỗng thì dùng tên trợ lý.
export const normalizeWakePhrase = (value, assistantName = DEFAULT_ASSISTANT_NAME) => (
  cleanText(value, WAKE_PHRASE_MAX) || assistantName
);

export const validateVrmSize = (size) => {
  if (!Number.isFinite(size) || size <= 0) fail('File model trống');
  if (size > VRM_MAX_BYTES) fail(`Model vượt quá ${VRM_MAX_BYTES / 1024 / 1024} MB`);
};

const pngSize = (bytes) => {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || signature.some((value, index) => bytes[index] !== value)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
};

const jpegSize = (bytes) => {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    if (marker === 0xff) { offset += 1; continue; }
    if ((marker >= 0xd0 && marker <= 0xd8) || marker === 0x01) { offset += 2; continue; }
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      if (offset + 9 > bytes.length) return null;
      return {
        height: (bytes[offset + 5] << 8) | bytes[offset + 6],
        width: (bytes[offset + 7] << 8) | bytes[offset + 8],
      };
    }
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
};

const readChunks = (buffer) => {
  if (buffer.byteLength < 20) fail('File không phải VRM hợp lệ');
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== GLB_MAGIC) fail('File không phải định dạng GLB/VRM');
  if (view.getUint32(4, true) !== 2) fail('Chỉ hỗ trợ GLB phiên bản 2');
  if (view.getUint32(8, true) !== buffer.byteLength) fail('Độ dài file GLB không khớp');

  let json = null;
  let bin = null;
  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + length > buffer.byteLength) fail('File GLB bị cắt cụt');
    if (type === CHUNK_JSON && !json) {
      try {
        json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, start, length)));
      } catch {
        fail('Phần mô tả của model không hợp lệ');
      }
    } else if (type === CHUNK_BIN && !bin) {
      bin = new Uint8Array(buffer, start, length);
    }
    offset = start + length;
  }
  if (!json || typeof json !== 'object') fail('File GLB thiếu phần mô tả');
  return { json, bin };
};

const countTriangles = (json) => {
  const accessors = Array.isArray(json.accessors) ? json.accessors : [];
  let total = 0;
  for (const mesh of json.meshes || []) {
    for (const primitive of mesh.primitives || []) {
      const mode = primitive.mode ?? 4;
      if (mode < 4) continue;
      const source = primitive.indices ?? primitive.attributes?.POSITION;
      const count = accessors[source]?.count;
      if (!Number.isInteger(count) || count < 0) fail('Model có dữ liệu hình học không hợp lệ');
      total += mode === 4 ? Math.floor(count / 3) : Math.max(count - 2, 0);
    }
  }
  return total;
};

const checkTextures = (json, bin) => {
  for (const image of json.images || []) {
    const view = json.bufferViews?.[image.bufferView];
    if (!view || (view.buffer ?? 0) !== 0 || !bin) fail('Ảnh trong model không được đóng gói sẵn');
    const start = view.byteOffset ?? 0;
    if (!Number.isInteger(view.byteLength) || start + view.byteLength > bin.byteLength) fail('Ảnh trong model bị hỏng');
    const bytes = bin.subarray(start, start + view.byteLength);
    const size = image.mimeType === 'image/png' ? pngSize(bytes)
      : image.mimeType === 'image/jpeg' ? jpegSize(bytes) : null;
    if (!size) fail('Model chỉ được dùng ảnh PNG hoặc JPEG hợp lệ');
    if (size.width > MAX_TEXTURE_SIDE || size.height > MAX_TEXTURE_SIDE) {
      fail(`Texture lớn hơn ${MAX_TEXTURE_SIDE}×${MAX_TEXTURE_SIDE}`);
    }
  }
};

// Ném VrmValidationError nếu model không an toàn; trả về cảnh báo hiệu năng nếu có.
export function validateVrm(buffer) {
  validateVrmSize(buffer.byteLength);
  const { json, bin } = readChunks(buffer);

  if (!json.extensions?.VRMC_vrm && !json.extensions?.VRM) fail('File không phải VRM (thiếu extension VRM)');
  const external = [...(json.buffers || []), ...(json.images || [])].some((item) => item.uri !== undefined);
  if (external) fail('Model chứa tài nguyên ngoài; chỉ chấp nhận file VRM đóng gói sẵn');

  const triangles = countTriangles(json);
  if (triangles > MAX_TRIANGLES) fail(`Model có ${triangles} tam giác, tối đa ${MAX_TRIANGLES}`);
  checkTextures(json, bin);

  return { triangles, oversized: buffer.byteLength > VRM_WARN_BYTES };
}

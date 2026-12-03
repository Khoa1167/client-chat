// Safety Number — đối chiếu giữa 2 người để phát hiện bị tráo khóa (MITM).
// Tính trên cả khóa mã hóa lẫn khóa ký của mọi thiết bị đang hoạt động, nên đổi/thêm thiết bị thì số đổi.
export const computeSafetyNumber = async (devices) => {
  const active = (devices || [])
    .filter(d => !d.isRevoked && d.publicKey)
    .map(d => [d.deviceId, d.publicKey, d.signingPublicKey || ''])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (!active.length) return '';
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(active)));
  const digits = Array.from(new Uint8Array(hashBuffer), b => b.toString().padStart(3, '0')).join('');
  const groups = [];
  for (let i = 0; i < 60; i += 5) groups.push(digits.substring(i, i + 5));
  return groups.join(' ');
};

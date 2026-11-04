// Tra quyền của trợ lý theo danh mục server: action → capability, và capability đang bật hay tắt.
export const capabilityForAction = (catalog, action) => (
  (Array.isArray(catalog) ? catalog : [])
    .find((item) => Array.isArray(item?.actions) && item.actions.includes(action)) ?? null
);

export const isPermitted = (permissions, capability) => Boolean(
  capability && typeof capability.field === 'string' && permissions?.[capability.field] === true,
);

// Bật quyền cấp 2 phải xác nhận lại bằng Passkey hoặc TOTP (server kiểm tra).
export const requiresProof = (capability) => capability?.tier === 2;

// Cách xác nhận khả dụng trên thiết bị này từ trạng thái MFA của tài khoản.
export const proofMethods = (mfaStatus, passkeySupported) => {
  const passkey = Boolean(passkeySupported && mfaStatus?.passkeyCount > 0);
  const totp = Boolean(mfaStatus?.totpEnabled);
  return { passkey, totp, setupRequired: !passkey && !totp };
};

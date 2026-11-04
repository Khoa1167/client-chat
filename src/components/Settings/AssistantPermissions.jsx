import { useState } from 'react';
import useAiPermissions from '../../hooks/bot/useAiPermissions';
import Button from '../common/Button';
import { beginPasskeyStepUp, getMfaStatus, verifyPasskeyStepUp } from '../../api/auth.api';
import { proofMethods, requiresProof } from '../../utils/assistant/capabilities';

const errorMessage = (err, fallback) => err.response?.data?.message || fallback;

// Permission Center: bật/tắt từng quyền của trợ lý bằng chạm; quyền lưu ở server, bật quyền cấp 2 cần Passkey hoặc TOTP.
export default function AssistantPermissions() {
  const { catalog, permissions, loading, error: loadError, update } = useAiPermissions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [proof, setProof] = useState(null);
  const [code, setCode] = useState('');

  const closeProof = () => { setProof(null); setCode(''); };

  const save = async (field, value, proofBody) => {
    setBusy(true);
    setError('');
    try {
      await update(field, value, proofBody);
      closeProof();
      return true;
    } catch (err) {
      setError(errorMessage(err, 'Không thể lưu quyền của trợ lý'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (event, capability) => {
    // Chỉ nhận thao tác thật của người dùng, không nhận sự kiện do script giả lập.
    if (!event.nativeEvent?.isTrusted) return;
    const { field } = capability;
    const checked = event.target.checked;
    if (!checked || !requiresProof(capability)) {
      closeProof();
      await save(field, checked);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const methods = proofMethods(await getMfaStatus(), typeof window !== 'undefined' && !!window.PublicKeyCredential);
      setProof({ field, methods });
    } catch (err) {
      setError(errorMessage(err, 'Không thể kiểm tra xác thực hai bước'));
    } finally {
      setBusy(false);
    }
  };

  const confirmWithPasskey = async (event) => {
    if (!event.nativeEvent?.isTrusted) return;
    setBusy(true);
    setError('');
    try {
      const stepUp = await beginPasskeyStepUp();
      const { startAuthentication } = await import('@simplewebauthn/browser');
      const assertion = await startAuthentication({ optionsJSON: stepUp.options });
      const verified = await verifyPasskeyStepUp(stepUp.challengeToken, assertion);
      setBusy(false);
      await save(proof.field, true, { stepUpChallengeToken: verified.challengeToken });
    } catch (err) {
      setBusy(false);
      setError(errorMessage(err, proof.methods.totp ? 'Passkey không dùng được, hãy nhập mã xác thực.' : 'Xác nhận Passkey thất bại'));
    }
  };

  const confirmWithCode = async (event) => {
    event.preventDefault();
    if (!event.nativeEvent?.isTrusted) return;
    await save(proof.field, true, { code });
  };

  return (
    <section aria-labelledby="assistant-permissions-heading" className="mb-4 rounded-xl border border-base-300 p-3 space-y-3">
      <div>
        <h3 id="assistant-permissions-heading" className="text-sm font-semibold">Quyền của trợ lý</h3>
        <p className="mt-1 text-xs text-base-content/60">
          Tính năng chưa được cấp quyền sẽ không hoạt động. Quyền giữ hiệu lực đến khi bạn thu hồi. Trợ lý không bao giờ đổi được cài đặt hay quyền của bạn.
        </p>
      </div>

      {loading && <p className="text-xs text-base-content/50">Đang tải quyền...</p>}

      {catalog.map((capability) => (
        <div key={capability.key} className="rounded-lg border border-base-300 p-2">
          <label className="flex items-start justify-between gap-3 cursor-pointer">
            <span className="min-w-0">
              <span className="text-sm font-semibold">{capability.label}</span>
              <span className="block mt-0.5 text-xs text-base-content/60">{capability.description}</span>
            </span>
            <input
              type="checkbox"
              className="toggle toggle-primary toggle-sm shrink-0"
              checked={permissions[capability.field] === true}
              disabled={busy}
              onChange={(event) => toggle(event, capability)}
              aria-label={capability.label}
            />
          </label>

          {proof?.field === capability.field && (
            <div className="mt-2 space-y-2 border-t border-base-300 pt-2">
              {proof.methods.setupRequired ? (
                <p role="alert" className="text-xs text-warning">
                  Cần bật xác thực hai bước (TOTP) hoặc thêm Passkey trong mục Bảo mật trước khi cấp quyền này.
                </p>
              ) : (
                <>
                  <p className="text-xs text-base-content/70">Xác nhận đây là bạn để bật quyền này.</p>
                  {proof.methods.passkey && (
                    <Button variant="primary" size="sm" className="w-full sm:w-auto" disabled={busy} onClick={confirmWithPasskey}>
                      Xác nhận bằng Passkey
                    </Button>
                  )}
                  {proof.methods.totp && (
                    <form onSubmit={confirmWithCode} className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="\d{6}"
                        maxLength={6}
                        className="input input-bordered input-sm w-32"
                        placeholder="Mã 6 số"
                        aria-label="Mã xác thực TOTP"
                        value={code}
                        onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                      />
                      <Button type="submit" variant="primary" size="sm" disabled={busy || code.length !== 6}>Xác nhận</Button>
                    </form>
                  )}
                </>
              )}
              <Button variant="ghost" size="xs" disabled={busy} onClick={closeProof}>Hủy</Button>
            </div>
          )}
        </div>
      ))}

      {(error || loadError) && <p role="alert" className="text-xs text-error">{error || loadError}</p>}
    </section>
  );
}

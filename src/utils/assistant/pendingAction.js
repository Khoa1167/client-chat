// State machine khoảng chờ hủy: action chỉ chạy khi hết giờ mà chưa bị hủy, còn quyền, và chưa từng chạy.
export const CANCEL_WINDOW_MS = 3000;

export function createPendingAction({
  delayMs = CANCEL_WINDOW_MS, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now,
} = {}) {
  let current = null;
  const executedIds = new Set();
  const listeners = new Set();

  const notify = () => {
    const snapshot = current && { actionId: current.actionId, label: current.label, expiresAt: current.expiresAt };
    listeners.forEach((listener) => listener(snapshot));
  };

  const settle = (entry, result) => {
    clearTimer(entry.timer);
    if (current === entry) current = null;
    notify();
    entry.resolve(result);
  };

  const allowed = (entry) => {
    try {
      return Boolean(entry.isStillAllowed());
    } catch {
      return false;
    }
  };

  const fire = (entry) => {
    if (current !== entry) return;
    if (!allowed(entry)) {
      settle(entry, { status: 'cancelled', reason: 'revoked' });
      return;
    }
    executedIds.add(entry.actionId);
    current = null;
    notify();
    Promise.resolve().then(entry.run).then(
      (value) => entry.resolve({ status: 'executed', value }),
      (error) => entry.resolve({ status: 'failed', error }),
    );
  };

  // Trả về { ok: false, reason } nếu trùng actionId hoặc đang có lệnh khác chờ; ngược lại { ok: true, done }.
  const schedule = ({ actionId, label, run, isStillAllowed }) => {
    if (executedIds.has(actionId) || current?.actionId === actionId) return { ok: false, reason: 'duplicate' };
    if (current) return { ok: false, reason: 'busy' };
    let resolve;
    const done = new Promise((resolver) => { resolve = resolver; });
    const entry = { actionId, label, run, isStillAllowed, expiresAt: now() + delayMs, resolve };
    entry.timer = setTimer(() => fire(entry), delayMs);
    current = entry;
    notify();
    return { ok: true, done };
  };

  const cancel = (reason = 'user') => {
    if (!current) return false;
    settle(current, { status: 'cancelled', reason });
    return true;
  };

  // Gọi khi quyền thay đổi: hủy ngay nếu action đang chờ không còn được phép.
  const revalidate = () => {
    if (current && !allowed(current)) cancel('revoked');
  };

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return { schedule, cancel, revalidate, subscribe };
}

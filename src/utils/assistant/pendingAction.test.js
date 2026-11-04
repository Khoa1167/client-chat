import assert from 'node:assert/strict';
import test from 'node:test';
import { createPendingAction } from './pendingAction.js';

// Đồng hồ giả: giữ callback và cho test tự chạy khi hết giờ.
const fakeClock = () => {
  const timers = new Map();
  let nextId = 1;
  return {
    setTimer: (callback) => { timers.set(nextId, callback); return nextId++; },
    clearTimer: (id) => { timers.delete(id); },
    fireAll: () => { [...timers.values()].forEach((callback) => callback()); timers.clear(); },
    pendingTimers: () => timers.size,
  };
};

const make = () => {
  const clock = fakeClock();
  return { clock, manager: createPendingAction({ setTimer: clock.setTimer, clearTimer: clock.clearTimer, now: () => 1000 }) };
};

const action = (overrides = {}) => {
  const calls = [];
  return {
    calls,
    options: {
      actionId: 'a1', label: 'Gửi cho Bob', isStillAllowed: () => true, run: async () => { calls.push('run'); return 'ok'; },
      ...overrides,
    },
  };
};

test('chỉ chạy sau khi hết khoảng chờ và trả kết quả', async () => {
  const { clock, manager } = make();
  const { calls, options } = action();
  const scheduled = manager.schedule(options);
  assert.equal(scheduled.ok, true);
  assert.deepEqual(calls, []);
  clock.fireAll();
  assert.deepEqual(await scheduled.done, { status: 'executed', value: 'ok' });
  assert.deepEqual(calls, ['run']);
});

test('hủy trong khoảng chờ thì không bao giờ chạy', async () => {
  const { clock, manager } = make();
  const { calls, options } = action();
  const scheduled = manager.schedule(options);
  assert.equal(manager.cancel(), true);
  clock.fireAll();
  assert.deepEqual(await scheduled.done, { status: 'cancelled', reason: 'user' });
  assert.deepEqual(calls, []);
  assert.equal(manager.cancel(), false);
});

test('quyền bị thu hồi trước giờ chạy thì không chạy', async () => {
  const { clock, manager } = make();
  let allowed = true;
  const { calls, options } = action({ isStillAllowed: () => allowed });
  const scheduled = manager.schedule(options);
  allowed = false;
  clock.fireAll();
  assert.deepEqual(await scheduled.done, { status: 'cancelled', reason: 'revoked' });
  assert.deepEqual(calls, []);
});

test('revalidate hủy ngay khi quyền không còn, giữ nguyên khi còn quyền', async () => {
  const { clock, manager } = make();
  let allowed = true;
  const { calls, options } = action({ isStillAllowed: () => allowed });
  const scheduled = manager.schedule(options);
  manager.revalidate();
  assert.equal(clock.pendingTimers(), 1);
  allowed = false;
  manager.revalidate();
  assert.deepEqual(await scheduled.done, { status: 'cancelled', reason: 'revoked' });
  assert.equal(clock.pendingTimers(), 0);
  assert.deepEqual(calls, []);
});

test('isStillAllowed ném lỗi thì coi như không được phép', async () => {
  const { clock, manager } = make();
  const { calls, options } = action({ isStillAllowed: () => { throw new Error('lỗi'); } });
  const scheduled = manager.schedule(options);
  clock.fireAll();
  assert.equal((await scheduled.done).status, 'cancelled');
  assert.deepEqual(calls, []);
});

test('chống chạy trùng: cùng actionId chỉ chạy một lần, lệnh khác phải chờ', async () => {
  const { clock, manager } = make();
  const { calls, options } = action();
  const first = manager.schedule(options);
  assert.deepEqual(manager.schedule(options), { ok: false, reason: 'duplicate' });
  assert.deepEqual(manager.schedule({ ...options, actionId: 'a2' }), { ok: false, reason: 'busy' });
  clock.fireAll();
  await first.done;
  assert.deepEqual(manager.schedule(options), { ok: false, reason: 'duplicate' });
  assert.deepEqual(calls, ['run']);
});

test('action lỗi được báo failed và cho phép lệnh mới', async () => {
  const { clock, manager } = make();
  const { options } = action({ run: async () => { throw new Error('mất mạng'); } });
  const scheduled = manager.schedule(options);
  clock.fireAll();
  const result = await scheduled.done;
  assert.equal(result.status, 'failed');
  assert.equal(manager.schedule({ ...options, actionId: 'a2' }).ok, true);
});

test('subscribe nhận trạng thái chờ rồi null khi xong', () => {
  const { clock, manager } = make();
  const seen = [];
  manager.subscribe((state) => seen.push(state && state.label));
  manager.schedule(action().options);
  clock.fireAll();
  assert.deepEqual(seen, ['Gửi cho Bob', null]);
});

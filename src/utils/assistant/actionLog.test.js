import assert from 'node:assert/strict';
import test from 'node:test';
import { appendLog, isRateLimited } from './actionLog.js';

const NOW = Date.parse('2026-01-01T00:10:00.000Z');
const at = (secondsAgo) => new Date(NOW - secondsAgo * 1000).toISOString();

test('nhật ký chỉ giữ số mục gần nhất và không lưu nội dung', () => {
  let log = [];
  for (let i = 0; i < 60; i += 1) log = appendLog(log, { at: at(i), action: 'send_message', recipientId: 'bob' });
  assert.equal(log.length, 50);
  assert.deepEqual(Object.keys(log[0]), ['at', 'action', 'recipientId']);
  assert.deepEqual(appendLog(null, { action: 'end_call' }), [{ action: 'end_call' }]);
});

test('giới hạn tần suất theo cửa sổ thời gian', () => {
  const recent = Array.from({ length: 5 }, (_, i) => ({ at: at(i * 5), action: 'send_message' }));
  assert.equal(isRateLimited(recent.slice(0, 4), NOW), false);
  assert.equal(isRateLimited(recent, NOW), true);
  const old = Array.from({ length: 5 }, () => ({ at: at(120), action: 'send_message' }));
  assert.equal(isRateLimited(old, NOW), false);
});

test('end_call và dữ liệu hỏng không bị tính vào giới hạn', () => {
  const log = Array.from({ length: 10 }, () => ({ at: at(1), action: 'end_call' }));
  assert.equal(isRateLimited(log, NOW), false);
  assert.equal(isRateLimited('rác', NOW), false);
  assert.equal(isRateLimited([null, { action: 'send_message' }], NOW), false);
});

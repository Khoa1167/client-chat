import assert from 'node:assert/strict';
import test from 'node:test';
import { latestRoomEpoch, noteRoomEpoch, onRoomEpoch } from './roomEpochs.js';

test('giữ epoch lớn nhất của từng phòng và bỏ qua giá trị cũ hoặc không hợp lệ', () => {
  assert.equal(latestRoomEpoch('r1', 2), 2);
  noteRoomEpoch('r1', 4);
  noteRoomEpoch('r1', 3);
  noteRoomEpoch('r1', undefined);
  noteRoomEpoch('r1', '9');
  assert.equal(latestRoomEpoch('r1', 2), 4);
  assert.equal(latestRoomEpoch('r1', 7), 7);
  assert.equal(latestRoomEpoch('r2'), 0);
  assert.equal(latestRoomEpoch(undefined, null), 0);
});

test('chỉ báo cho listener khi epoch tăng, hủy đăng ký thì thôi báo', () => {
  const seen = [];
  const off = onRoomEpoch((roomId, epoch) => seen.push([roomId, epoch]));
  noteRoomEpoch({ toString: () => 'r3' }, 1);
  noteRoomEpoch('r3', 1);
  noteRoomEpoch('r3', 2);
  off();
  noteRoomEpoch('r3', 3);
  assert.deepEqual(seen, [['r3', 1], ['r3', 2]]);
  assert.equal(latestRoomEpoch('r3'), 3);
});

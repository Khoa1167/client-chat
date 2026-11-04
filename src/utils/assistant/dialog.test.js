import assert from 'node:assert/strict';
import test from 'node:test';
import { DIALOG_TTL_MS, createDialog, nextStep, promptFor } from './dialog.js';

const SEND_BOB = { action: 'send_message', params: { recipientQuery: 'bob' } };

test('hỏi lại nội dung rồi chạy lệnh với nội dung nguyên văn', () => {
  const state = createDialog('content', SEND_BOB, {}, 0);
  assert.equal(promptFor(state), 'Bạn muốn nhắn gì cho bob?');
  const step = nextStep(state, 'Tôi về muộn, đừng đợi!', 1000);
  assert.deepEqual(step, { kind: 'ready', command: { action: 'send_message', params: { recipientQuery: 'bob', content: 'Tôi về muộn, đừng đợi!' } } });
});

test('hỏi lại người nhận bỏ chữ "cho" thừa', () => {
  const state = createDialog('recipient', { action: 'start_audio_call', params: {} }, {}, 0);
  assert.equal(promptFor(state), 'Bạn muốn gọi cho ai?');
  assert.equal(nextStep(state, 'cho Lan Anh', 10).command.params.recipientQuery, 'lan anh');
});

test('hủy, hết hạn và câu trả lời rỗng được xử lý', () => {
  const state = createDialog('content', SEND_BOB, {}, 0);
  assert.equal(nextStep(state, 'Hủy', 10).kind, 'cancel');
  assert.equal(nextStep(state, 'xin chào', DIALOG_TTL_MS + 1).kind, 'expired');
  const first = nextStep(state, '  ', 10);
  assert.equal(first.kind, 'retry');
  const second = nextStep(first.state, '', 20);
  assert.equal(nextStep(second.state, '', 30).kind, 'abort');
});

test('chọn trong nhiều người bằng số thứ tự hoặc tên', () => {
  const candidates = [{ id: 'a', name: 'Lê Anh' }, { id: 'b', name: 'Anh Tú' }];
  const state = createDialog('choose', SEND_BOB, { candidates }, 0);
  assert.match(promptFor(state), /1\. Lê Anh, 2\. Anh Tú/);
  assert.equal(nextStep(state, 'người thứ hai', 1).command.params.contactId, 'b');
  assert.equal(nextStep(state, '1', 1).command.params.contactId, 'a');
  assert.equal(nextStep(state, 'Anh Tú', 1).command.params.contactId, 'b');
  assert.equal(nextStep(state, 'ai cũng được', 1).kind, 'retry');
  assert.equal(nextStep(state, 'số 9', 1).kind, 'retry');
});

test('xác nhận khớp mờ: có thì dùng đúng người, không thì hủy, "đừng" không bị hiểu là "đúng"', () => {
  const state = createDialog('confirm', SEND_BOB, { candidate: { id: 'b', name: 'Bob' } }, 0);
  assert.equal(promptFor(state), 'Ý bạn là Bob đúng không?');
  assert.equal(nextStep(state, 'Đúng rồi', 1).command.params.contactId, 'b');
  assert.equal(nextStep(state, 'vâng', 1).command.params.contactId, 'b');
  assert.equal(nextStep(state, 'không phải', 1).kind, 'cancel');
  assert.equal(nextStep(state, 'đừng', 1).kind, 'cancel');
  assert.equal(nextStep(state, 'dung', 1).kind, 'retry');
  assert.equal(nextStep(state, 'có lẽ', 1).kind, 'retry');
});

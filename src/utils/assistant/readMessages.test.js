import assert from 'node:assert/strict';
import test from 'node:test';
import { USER_COMMAND, authorizeAction } from './actionRegistry.js';
import { buildAiContext, MAX_CONTEXT_MESSAGES } from './aiContext.js';
import { parseCommand } from './commandParser.js';
import { createDialog, nextStep, promptFor } from './dialog.js';
import { READ_LIMIT, describeMessage, findMatches, formatMatches, formatRecent } from './messageDigest.js';

const CATALOG = [
  { key: 'messages.read', field: 'messagesRead', label: 'Đọc tin nhắn', tier: 1, actions: ['find_room', 'read_recent_messages', 'search_messages'] },
];
const DIRECT = { origin: USER_COMMAND, tainted: false };
const ME = 'u1';
const BOB = { _id: 'u2', nickname: 'Bob' };
const NOW = Date.parse('2026-12-14T10:00:00Z');
const msg = (id, extra) => ({ _id: id, sender: BOB, type: 'text', createdAt: `2026-12-14T0${id}:00:00Z`, ...extra });

test('parse lệnh đọc, tìm tin và mở nhóm', () => {
  assert.deepEqual(parseCommand('Đọc tin nhắn của Bob'), { action: 'read_recent_messages', params: { recipientQuery: 'bob' } });
  assert.deepEqual(parseCommand('Bob nhắn gì vậy?'), { action: 'read_recent_messages', params: { recipientQuery: 'bob' } });
  assert.deepEqual(parseCommand('đọc tin nhắn mới nhất nhóm Dự án'), { action: 'read_recent_messages', params: { roomQuery: 'du an' } });
  assert.deepEqual(parseCommand('tìm tin nhắn về họp trong nhóm Dự án'), { action: 'search_messages', params: { keyword: 'hop', roomQuery: 'du an' } });
  assert.deepEqual(parseCommand('Tìm tin nhắn về lịch thi với Lan Anh'), { action: 'search_messages', params: { keyword: 'lich thi', recipientQuery: 'lan anh' } });
  assert.deepEqual(parseCommand('tìm tin nhắn về họp'), { action: 'search_messages', params: { keyword: 'hop' } });
  assert.deepEqual(parseCommand('mở nhóm Dự án'), { action: 'find_room', params: { roomQuery: 'du an' } });
});

test('lệnh tìm tin nhận nhiều cách nói và không lẫn với tìm bạn', () => {
  assert.deepEqual(parseCommand('Tìm tin nhắn có chữ máy chiếu'), { action: 'search_messages', params: { keyword: 'may chieu' } });
  assert.deepEqual(parseCommand('tìm tin nhắn có từ khóa lịch thi trong nhóm Dự án'), { action: 'search_messages', params: { keyword: 'lich thi', roomQuery: 'du an' } });
  assert.deepEqual(parseCommand('Tìm tin nhắn máy chiếu'), { action: 'search_messages', params: { keyword: 'may chieu' } });
  assert.deepEqual(parseCommand('tìm kiếm tin nhắn họp với Lan Anh'), { action: 'search_messages', params: { keyword: 'hop', recipientQuery: 'lan anh' } });
  assert.deepEqual(parseCommand('tìm tin nhắn của Minh Anh'), { action: 'read_recent_messages', params: { recipientQuery: 'minh anh' } });
  assert.deepEqual(parseCommand('tìm tin nhắn trong nhóm Dự án'), { action: 'read_recent_messages', params: { roomQuery: 'du an' } });
  assert.equal(parseCommand('tìm tin nhắn'), null);
});

test('lệnh đọc không có đích thì không bị hiểu nhầm, lệnh cũ giữ nguyên', () => {
  assert.equal(parseCommand('xem tin nhắn'), null);
  assert.deepEqual(parseCommand('tìm bạn Lan'), { action: 'find_contact', params: { recipientQuery: 'lan' } });
  assert.deepEqual(parseCommand('nhắn Bob là đọc tin nhắn đi'), { action: 'send_message', params: { recipientQuery: 'bob', content: 'đọc tin nhắn đi' } });
});

test('action đọc cần quyền messages.read và đúng tham số', () => {
  const read = { action: 'read_recent_messages', params: { recipientQuery: 'bob' } };
  assert.equal(authorizeAction({}, CATALOG, read, DIRECT).reason, 'no_grant');
  assert.deepEqual(authorizeAction({ messagesRead: true }, CATALOG, read, DIRECT), { ok: true, capability: CATALOG[0], delayed: false });
  assert.equal(authorizeAction({ messagesRead: true }, CATALOG, read, { origin: 'model' }).reason, 'untrusted_origin');
  assert.equal(authorizeAction({ messagesRead: true }, CATALOG, { action: 'read_recent_messages', params: {} }, DIRECT).reason, 'invalid_params');
  assert.equal(authorizeAction({ messagesRead: true }, CATALOG, { action: 'search_messages', params: { keyword: 'x'.repeat(101) } }, DIRECT).reason, 'invalid_params');
  assert.equal(authorizeAction({ messagesRead: true }, CATALOG, { action: 'find_room', params: { recipientQuery: 'bob' } }, DIRECT).reason, 'invalid_params');
});

test('hỏi lại khi trùng tên nhóm thì gán roomId, không gán contactId', () => {
  const command = { action: 'read_recent_messages', params: { roomQuery: 'du an' } };
  const dialog = createDialog('choose', command, { candidates: [{ id: 'r1', name: 'Dự án A' }, { id: 'r2', name: 'Dự án B' }], idKey: 'roomId' });
  assert.match(promptFor(dialog), /nhóm nào/);
  assert.deepEqual(nextStep(dialog, 'số 2').command.params, { roomQuery: 'du an', roomId: 'r2' });
});

test('đọc tối đa 5 tin mới nhất, bỏ tin tự hủy đã hết hạn và tin hệ thống', () => {
  const messages = [
    msg(1, { decryptedText: 'một' }), msg(2, { decryptedText: 'hai' }), msg(3, { decryptedText: 'ba' }),
    msg(4, { decryptedText: 'bốn', sender: { _id: ME } }), msg(5, { decryptedText: 'năm' }), msg(6, { decryptedText: 'sáu' }),
    msg(7, { decryptedText: 'bí mật', expiresAt: '2026-12-14T09:00:00Z' }), msg(8, { type: 'system', decryptedText: 'hệ thống' }),
  ];
  const reply = formatRecent(messages, { selfId: ME, title: 'với Bob', now: NOW });
  const lines = reply.split('\n');
  assert.equal(lines.length, READ_LIMIT + 1);
  assert.match(lines[1], /^- Bob .*: hai$/);
  assert.match(lines[3], /^- Bạn .*: bốn$/);
  assert.ok(!reply.includes('bí mật') && !reply.includes('hệ thống') && !reply.includes('một'));
  assert.match(formatRecent([], { selfId: ME, title: 'với Bob', now: NOW }), /chưa thấy tin nhắn nào với Bob/);
});

test('mô tả tin không phải văn bản bằng nhãn, không lộ chuỗi thô', () => {
  assert.equal(describeMessage({ type: 'image', decryptedText: '{"attachmentId":"x"}' }), '[Hình ảnh]');
  assert.equal(describeMessage({ type: 'poll', decryptedText: '{"question":"Ăn gì?","options":["Phở"]}' }), '[Khảo sát] Ăn gì?');
  assert.equal(describeMessage({ type: 'text', isDeleted: true, decryptedText: 'cũ' }), '[Tin nhắn đã thu hồi]');
  assert.equal(describeMessage({ type: 'text', content: 'ciphertext' }), '[Không đọc được nội dung]');
  assert.equal(describeMessage({ type: 'text', decryptedText: 'a'.repeat(300) }).length, 201);
});

test('tìm không phân biệt dấu, mới nhất trước, bỏ tin hết hạn và tin thu hồi', () => {
  const messages = [
    msg(1, { decryptedText: 'Họp lúc 9h' }), msg(2, { decryptedText: 'không liên quan' }),
    msg(3, { decryptedText: 'dời HỌP sang chiều' }), msg(4, { decryptedText: 'họp kín', expiresAt: '2026-12-14T09:00:00Z' }),
    msg(5, { decryptedText: 'họp bị thu hồi', isDeleted: true }), msg(6, { type: 'poll', decryptedText: '{"question":"Họp ở đâu?","options":[]}' }),
  ];
  const found = findMatches(messages, 'hop', NOW);
  assert.deepEqual(found.map((item) => item._id), [6, 3, 1]);
  assert.match(formatMatches(found, { selfId: ME, keyword: 'hop', title: 'với Bob' }), /tìm thấy 3 tin có "hop" với Bob/);
  assert.match(formatMatches([], { selfId: ME, keyword: 'hop' }), /không thấy tin nhắn nào có "hop"/);
});

test('lượt chỉ local (tin Ivy đọc từ máy) không bao giờ vào ngữ cảnh gửi Gemini', () => {
  const history = [
    { role: 'user', content: 'Đọc tin nhắn của Bob' },
    { role: 'assistant', content: 'Bob: mật khẩu wifi là 123', localOnly: true },
    { role: 'assistant', content: 'lỗi', failed: true },
    { role: 'user', content: 'Thời tiết hôm nay?' },
  ];
  const shared = buildAiContext(history, true);
  assert.ok(shared.every((message) => !message.localOnly && !message.failed));
  assert.deepEqual(shared.map((message) => message.content), ['Đọc tin nhắn của Bob', 'Thời tiết hôm nay?']);
  assert.deepEqual(buildAiContext(history, false), [history[3]]);
  const long = Array.from({ length: 40 }, (_, index) => ({ role: 'user', content: String(index), localOnly: index % 2 === 0 }));
  const context = buildAiContext(long, true);
  assert.ok(context.length <= MAX_CONTEXT_MESSAGES && context.every((message) => !message.localOnly));
});

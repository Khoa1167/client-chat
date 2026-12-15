import assert from 'node:assert/strict';
import test from 'node:test';
import { USER_COMMAND, authorizeAction } from './actionRegistry.js';
import { findContacts, matchContacts } from './contactMatcher.js';
import { normalizeText, parseCommand } from './commandParser.js';

test('chuẩn hóa bỏ dấu, dấu câu và khoảng trắng thừa', () => {
  assert.equal(normalizeText('  Mở   Cài đặt!! '), 'mo cai dat');
});

test('parse lệnh điều hướng và tra cứu', () => {
  assert.equal(parseCommand('Mở cài đặt'), null);
  assert.equal(parseCommand('vào cài đặt'), null);
  assert.deepEqual(parseCommand('vào danh sách bạn bè.'), { action: 'open_friends', params: {} });
  assert.deepEqual(parseCommand('Mở chat với Bob'), { action: 'open_chat', params: { recipientQuery: 'bob' } });
  assert.deepEqual(parseCommand('tìm bạn Lan Anh'), { action: 'find_contact', params: { recipientQuery: 'lan anh' } });
});

test('câu không khớp quy tắc thì trả null để đi tầng sau', () => {
  assert.equal(parseCommand('hôm nay trời thế nào'), null);
  assert.equal(parseCommand(''), null);
  assert.equal(parseCommand(null), null);
});

test('parse lệnh gửi tin giữ nguyên văn nội dung', () => {
  assert.deepEqual(parseCommand('Nhắn Bob là Tôi về muộn, đừng đợi!'), {
    action: 'send_message', params: { recipientQuery: 'bob', content: 'Tôi về muộn, đừng đợi!' },
  });
  assert.deepEqual(parseCommand('nhắn tin cho Lan Anh rằng mai họp lúc 9h'), {
    action: 'send_message', params: { recipientQuery: 'lan anh', content: 'mai họp lúc 9h' },
  });
  assert.deepEqual(parseCommand('gửi tin cho Bob nói hẹn gặp'), {
    action: 'send_message', params: { recipientQuery: 'bob', content: 'hẹn gặp' },
  });
});

test('lệnh gửi tin thiếu nội dung được nhận để hỏi lại, câu mơ hồ thì bỏ qua', () => {
  assert.deepEqual(parseCommand('nhắn tin cho Bob'), { action: 'send_message', params: { recipientQuery: 'bob' } });
  assert.deepEqual(parseCommand('nhắn Bob là'), { action: 'send_message', params: { recipientQuery: 'bob' } });
  assert.deepEqual(parseCommand('gửi tin nhắn'), { action: 'send_message', params: {} });
  assert.equal(parseCommand('nhắn Bob'), null);
  assert.equal(parseCommand('nhắn'), null);
  assert.equal(parseCommand('nhắn là xin chào'), null);
});

test('parse lệnh soạn tin và gọi thiếu người nhận', () => {
  assert.deepEqual(parseCommand('soạn tin cho Bob về việc dời họp sang thứ sáu'), {
    action: 'draft_message', params: { recipientQuery: 'bob', content: 'việc dời họp sang thứ sáu' },
  });
  assert.deepEqual(parseCommand('Soạn tin nhắn cho Lan Anh'), { action: 'draft_message', params: { recipientQuery: 'lan anh' } });
  assert.deepEqual(parseCommand('soạn tin'), { action: 'draft_message', params: {} });
  assert.deepEqual(parseCommand('gọi điện'), { action: 'start_audio_call', params: {} });
  assert.deepEqual(parseCommand('gọi video'), { action: 'start_video_call', params: {} });
});

test('khớp mờ chịu lỗi nhận dạng nhưng đánh dấu để hỏi xác nhận', () => {
  const contacts = [{ id: '1', name: 'Bob' }, { id: '2', name: 'Lan Anh' }, { id: '3', name: 'Nguyễn Minh Khoa' }];
  assert.deepEqual(findContacts(contacts, 'bob'), { matches: [contacts[0]], fuzzy: false });
  assert.deepEqual(findContacts(contacts, 'bop'), { matches: [contacts[0]], fuzzy: true });
  assert.deepEqual(findContacts(contacts, 'lan ahn'), { matches: [contacts[1]], fuzzy: true });
  assert.deepEqual(findContacts(contacts, 'nguyen minh koa').matches.map((item) => item.id), ['3']);
  assert.deepEqual(findContacts(contacts, 'xyz'), { matches: [], fuzzy: false });
  assert.deepEqual(findContacts(contacts, 'xo'), { matches: [], fuzzy: false });
  assert.deepEqual(findContacts(contacts, ''), { matches: [], fuzzy: false });
});

test('khớp mờ trả mọi người cùng độ gần để hỏi lại thay vì đoán', () => {
  const contacts = [{ id: '1', name: 'Hùng' }, { id: '2', name: 'Hưng' }];
  assert.equal(findContacts(contacts, 'hung').matches.length, 2);
});

test('parse lệnh gọi, kết thúc cuộc gọi và hủy', () => {
  assert.deepEqual(parseCommand('gọi điện cho Bob'), { action: 'start_audio_call', params: { recipientQuery: 'bob' } });
  assert.deepEqual(parseCommand('gọi điện thoại cho Lan Anh'), { action: 'start_audio_call', params: { recipientQuery: 'lan anh' } });
  assert.deepEqual(parseCommand('gọi Bob'), { action: 'start_audio_call', params: { recipientQuery: 'bob' } });
  assert.equal(parseCommand('Gợi ý 3 mẹo thuyết trình')?.action === 'start_audio_call', false);
  assert.deepEqual(parseCommand('gọi video cho Bob'), { action: 'start_video_call', params: { recipientQuery: 'bob' } });
  assert.deepEqual(parseCommand('kết thúc cuộc gọi'), { action: 'end_call', params: {} });
  assert.deepEqual(parseCommand('Hủy!'), { action: 'cancel_pending', params: {} });
  assert.deepEqual(parseCommand('dừng lại'), { action: 'cancel_pending', params: {} });
});

test('khớp danh bạ: chính xác ưu tiên, không dấu vẫn khớp, trùng thì trả nhiều kết quả', () => {
  const contacts = [
    { id: '1', name: 'Bob' }, { id: '2', name: 'Bob Marley' }, { id: '3', name: 'Lê Anh' }, { id: '4', name: 'Anh Tú' },
  ];
  assert.deepEqual(matchContacts(contacts, 'bob').map((item) => item.id), ['1']);
  assert.deepEqual(matchContacts(contacts, 'marley').map((item) => item.id), ['2']);
  assert.deepEqual(matchContacts(contacts, 'anh').map((item) => item.id), ['3', '4']);
  assert.deepEqual(matchContacts(contacts, 'xyz'), []);
  assert.deepEqual(matchContacts(contacts, '  '), []);
});

const CATALOG = [
  { key: 'contacts.read', field: 'contactsRead', label: 'Xem danh bạ', tier: 1, actions: ['open_friends', 'open_chat', 'find_contact'] },
  { key: 'messages.send', field: 'messagesSend', label: 'Gửi tin nhắn', tier: 2, actions: ['send_message'] },
  { key: 'calls.start', field: 'callsStart', label: 'Bắt đầu cuộc gọi', tier: 2, actions: ['start_audio_call', 'start_video_call'] },
  { key: 'messages.draft', field: 'messagesDraft', label: 'Soạn tin nhắn', tier: 1, actions: ['draft_message'] },
  { key: 'calls.end', field: 'callsEnd', label: 'Kết thúc cuộc gọi', tier: 1, actions: ['end_call'] },
];
const DIRECT = { origin: USER_COMMAND, tainted: false };
const authorize = (permissions, command, context = DIRECT, catalog = CATALOG) => authorizeAction(permissions, catalog, command, context);

test('action phải có quyền tương ứng mới được phép', () => {
  const open = { action: 'open_friends', params: {} };
  const denied = authorize({}, open);
  assert.equal(denied.reason, 'no_grant');
  assert.equal(denied.capability.key, 'contacts.read');
  assert.equal(authorize({ contactsRead: true }, open).ok, true);
  assert.equal(authorize({ contactsRead: true }, { action: 'end_call', params: {} }).ok, false);
});

test('không còn action mở cài đặt: bị từ chối dù có đủ mọi quyền', () => {
  const everything = { contactsRead: true, messagesSend: true, messagesDraft: true, callsStart: true, callsEnd: true, settingsRead: true };
  assert.equal(authorize(everything, { action: 'open_settings', params: {} }).reason, 'unknown_action');
});

test('chỉ lệnh trực tiếp của người dùng được chạy', () => {
  const open = { action: 'open_friends', params: {} };
  for (const origin of [undefined, 'external_data', 'assistant', 'USER_COMMAND']) {
    assert.equal(authorize({ contactsRead: true }, open, { origin }).reason, 'untrusted_origin');
  }
});

test('lượt bị taint không chạy được gửi tin/gọi nhưng vẫn điều hướng được', () => {
  const tainted = { origin: USER_COMMAND, tainted: true };
  const permissions = { messagesSend: true, callsStart: true, contactsRead: true };
  assert.equal(authorize(permissions, { action: 'send_message', params: { recipientQuery: 'bob', content: 'hi' } }, tainted).reason, 'tainted');
  assert.equal(authorize(permissions, { action: 'start_video_call', params: { recipientQuery: 'bob' } }, tainted).reason, 'tainted');
  assert.equal(authorize(permissions, { action: 'open_friends', params: {} }, tainted).ok, true);
});

test('gửi tin/gọi là cấp 2 có khoảng chờ hủy, kết thúc cuộc gọi chạy ngay', () => {
  const send = { action: 'send_message', params: { recipientQuery: 'bob', content: 'hi' } };
  const call = { action: 'start_audio_call', params: { recipientQuery: 'bob' } };
  const end = { action: 'end_call', params: {} };
  assert.equal(authorize({}, send).reason, 'no_grant');
  const permissions = { messagesSend: true, callsEnd: true };
  assert.equal(authorize(permissions, send).delayed, true);
  assert.equal(authorize(permissions, call).reason, 'no_grant');
  assert.deepEqual({ ok: authorize(permissions, end).ok, delayed: authorize(permissions, end).delayed }, { ok: true, delayed: false });
});

test('danh mục chưa tải hoặc thiếu action thì từ chối, action cấp 3 bị từ chối', () => {
  const open = { action: 'open_friends', params: {} };
  assert.equal(authorize({ contactsRead: true }, open, DIRECT, []).reason, 'unknown_action');
  assert.equal(authorize({ contactsRead: true }, open, DIRECT, null).reason, 'unknown_action');
  const tier3 = [{ key: 'contacts.read', field: 'contactsRead', tier: 3, actions: ['open_friends'] }];
  assert.equal(authorize({ contactsRead: true }, open, DIRECT, tier3).reason, 'unknown_action');
});

test('gửi tin cần nội dung hợp lệ và không vượt giới hạn', () => {
  const permissions = { messagesSend: true };
  const send = (content) => ({ action: 'send_message', params: { recipientQuery: 'bob', content } });
  assert.equal(authorize(permissions, send('hi')).ok, true);
  assert.equal(authorize(permissions, send('a'.repeat(4001))).reason, 'invalid_params');
  assert.equal(authorize(permissions, { action: 'send_message', params: { contactId: 'u1', content: 'hi' } }).ok, true);
});

test('thiếu thông tin chỉ được hỏi lại sau khi qua kiểm tra quyền và nguồn lệnh', () => {
  const send = (params) => ({ action: 'send_message', params });
  assert.equal(authorize({}, send({ recipientQuery: 'bob' })).reason, 'no_grant');
  const permissions = { messagesSend: true, callsStart: true, messagesDraft: true };
  assert.deepEqual(authorize(permissions, send({ recipientQuery: 'bob' })).missing, ['content']);
  assert.deepEqual(authorize(permissions, send({ content: 'hi' })).missing, ['recipient']);
  assert.deepEqual(authorize(permissions, send({})).missing, ['recipient', 'content']);
  assert.equal(authorize(permissions, send({ recipientQuery: 'bob', content: '   ' })).reason, 'missing_slot');
  assert.deepEqual(authorize(permissions, { action: 'start_audio_call', params: {} }).missing, ['recipient']);
  assert.equal(authorize(permissions, { action: 'draft_message', params: { recipientQuery: 'bob', content: 'hi' } }).delayed, false);
  assert.equal(authorize(permissions, send({ recipientQuery: 'bob' }), { origin: 'external_data' }).reason, 'untrusted_origin');
  assert.equal(authorize(permissions, send({ recipientQuery: 'bob' }), { origin: USER_COMMAND, tainted: true }).reason, 'tainted');
});

test('action lạ hoặc thiếu tham số bị từ chối, kể cả tên kế thừa từ Object', () => {
  const permissions = { contactsRead: true };
  assert.equal(authorize(permissions, { action: 'delete_account', params: {} }).reason, 'unknown_action');
  assert.equal(authorize(permissions, { action: 'toString', params: {} }).reason, 'unknown_action');
  assert.equal(authorize(permissions, { action: 'open_chat', params: {} }).reason, 'invalid_params');
  assert.equal(authorize(permissions, { action: 'open_chat', params: { recipientQuery: 'bob' } }).ok, true);
});

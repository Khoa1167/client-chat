// Allowlist action của trợ lý: validate tham số, nguồn lệnh và quyền theo danh mục server trước khi thực hiện.
import { capabilityForAction, isPermitted } from './capabilities.js';

export const USER_COMMAND = 'user_command';

const MAX_CONTENT_CHARS = 4000;
const hasText = (value) => typeof value === 'string' && value.trim() !== '';
// Người nhận có thể là chuỗi tên (recipientQuery) hoặc một contact đã chọn (contactId).
const hasRecipient = (params) => hasText(params?.recipientQuery) || hasText(params?.contactId);
const needsRecipient = hasRecipient;
const needsMessage = (params) => hasRecipient(params) && hasText(params.content) && params.content.length <= MAX_CONTENT_CHARS;

const MAX_KEYWORD_CHARS = 100;
// Đích đọc tin: phòng nhóm (roomQuery/roomId) hoặc bạn bè (chat 1-1).
const hasRoom = (params) => hasText(params?.roomQuery) || hasText(params?.roomId);
const hasReadTarget = (params) => hasRoom(params) || hasRecipient(params);
const hasKeyword = (params) => hasText(params?.keyword) && params.keyword.length <= MAX_KEYWORD_CHARS;

const missingRecipient = (params) => (hasRecipient(params) ? [] : ['recipient']);
const missingMessage = (params) => [...missingRecipient(params), ...(hasText(params?.content) ? [] : ['content'])];

// missing(params): các thông tin còn thiếu để Ivy hỏi lại; chỉ hỏi sau khi đã qua kiểm tra quyền.
export const ACTIONS = {
  open_friends: { isValid: () => true },
  open_chat: { isValid: needsRecipient },
  find_contact: { isValid: needsRecipient },
  send_message: { isValid: needsMessage, missing: missingMessage },
  draft_message: { isValid: needsMessage, missing: missingMessage },
  start_audio_call: { isValid: needsRecipient, missing: missingRecipient },
  start_video_call: { isValid: needsRecipient, missing: missingRecipient },
  end_call: { isValid: () => true },
  find_room: { isValid: hasRoom },
  read_recent_messages: { isValid: hasReadTarget },
  search_messages: { isValid: hasKeyword },
};

// Trả về { ok, reason?, capability?, delayed? }. delayed: cấp 2, phải xin token server và qua khoảng chờ hủy.
// tainted: lượt đã đưa dữ liệu ngoài (tin người khác, web) vào mô hình — không được chạy action cấp 2.
export const authorizeAction = (permissions, catalog, command, { origin, tainted = false } = {}) => {
  if (origin !== USER_COMMAND) return { ok: false, reason: 'untrusted_origin' };
  const spec = Object.hasOwn(ACTIONS, command?.action) ? ACTIONS[command.action] : null;
  if (!spec) return { ok: false, reason: 'unknown_action' };
  const missing = spec.missing?.(command.params) ?? [];
  if (!missing.length && !spec.isValid(command.params)) return { ok: false, reason: 'invalid_params' };
  const capability = capabilityForAction(catalog, command.action);
  // ponytail: chưa có luồng chạm xác nhận nên action cấp 3 bị từ chối; thêm khi làm Phần 10.
  if (!capability || ![1, 2].includes(capability.tier)) return { ok: false, reason: 'unknown_action' };
  const delayed = capability.tier === 2;
  if (delayed && tainted) return { ok: false, reason: 'tainted', capability };
  if (!isPermitted(permissions, capability)) return { ok: false, reason: 'no_grant', capability };
  if (missing.length) return { ok: false, reason: 'missing_slot', missing, capability };
  return { ok: true, capability, delayed };
};

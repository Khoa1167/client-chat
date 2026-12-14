// Máy trạng thái hỏi lại của Ivy: thiếu thông tin, chọn trong nhiều người, xác nhận khớp mờ. Hàm thuần, không phụ thuộc React.
import { normalizeText } from './commandParser.js';
import { findContacts } from './contactMatcher.js';

export const DIALOG_TTL_MS = 60 * 1000;
export const MAX_CHOICES = 5;
const MAX_RETRIES = 2;

const CANCEL = new Set(['huy', 'huy bo', 'thoi', 'bo qua', 'dung lai', 'khong can']);
// Giữ dấu vì "đúng" và "đừng" cùng thành "dung" khi bỏ dấu.
const YES = new Set(['có', 'co', 'đúng', 'đúng rồi', 'phải', 'ừ', 'ừm', 'ok', 'oke', 'vâng', 'dạ', 'chuẩn', 'đồng ý', 'chính xác']);
const NO = new Set(['không', 'khong', 'sai', 'sai rồi', 'không phải', 'thôi', 'đừng', 'hủy']);
const ORDINALS = { 1: 0, mot: 0, dau: 0, 'dau tien': 0, nhat: 0, 2: 1, hai: 1, 3: 2, ba: 2, 4: 3, bon: 3, 5: 4, nam: 4 };

const keepAccents = (text) => String(text ?? '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const ordinalIndex = (text) => ORDINALS[normalizeText(text).replace(/^(?:(?:nguoi|thu|so|cai|tu) )+/, '')];

// idKey: tham số nhận id được chọn — 'contactId' (bạn bè) hoặc 'roomId' (phòng nhóm).
export const createDialog = (kind, command, { candidates, candidate, idKey = 'contactId' } = {}, now = Date.now()) => ({
  kind, command, candidates, candidate, idKey, retries: 0, expiresAt: now + DIALOG_TTL_MS,
});

const VERBS = { send_message: 'nhắn', draft_message: 'soạn tin', start_audio_call: 'gọi', start_video_call: 'gọi video' };
const nameOf = (state) => state.candidate?.name || state.command.params.recipientQuery || 'người này';

// Câu Ivy nói để hỏi lại theo trạng thái.
export function promptFor(state) {
  const verb = VERBS[state.command.action] ?? 'làm việc này';
  if (state.kind === 'content') return state.command.action === 'draft_message' ? `Bạn muốn soạn tin gì cho ${nameOf(state)}?` : `Bạn muốn nhắn gì cho ${nameOf(state)}?`;
  if (state.kind === 'recipient') return `Bạn muốn ${verb} cho ai?`;
  if (state.kind === 'confirm') return `Ý bạn là ${state.candidate.name} đúng không?`;
  const room = state.idKey === 'roomId';
  return `Có nhiều ${room ? 'nhóm' : 'người'} khớp: ${state.candidates.map((item, index) => `${index + 1}. ${item.name}`).join(', ')}. Bạn chọn ${room ? 'nhóm nào' : 'ai'}?`;
}

const retry = (state, now, reply) => (state.retries >= MAX_RETRIES
  ? { kind: 'abort', reply: 'Mình chưa hiểu, bạn thử ra lệnh lại nhé.' }
  : { kind: 'retry', reply, state: { ...state, retries: state.retries + 1, expiresAt: now + DIALOG_TTL_MS } });

const withParams = (state, extra) => ({ kind: 'ready', command: { ...state.command, params: { ...state.command.params, ...extra } } });

// Kết quả: expired | cancel | ready{command} | retry{state,reply} | abort{reply}.
export function nextStep(state, text, now = Date.now()) {
  if (now > state.expiresAt) return { kind: 'expired' };
  const answer = String(text ?? '').trim();
  if (CANCEL.has(normalizeText(answer))) return { kind: 'cancel' };
  if (!answer) return retry(state, now, promptFor(state));

  if (state.kind === 'content') return withParams(state, { content: answer });
  if (state.kind === 'recipient') {
    const recipientQuery = normalizeText(answer).replace(/^cho /, '');
    return recipientQuery ? withParams(state, { recipientQuery }) : retry(state, now, promptFor(state));
  }
  if (state.kind === 'confirm') {
    const reply = keepAccents(answer);
    if (YES.has(reply)) return withParams(state, { [state.idKey ?? 'contactId']: state.candidate.id });
    if (NO.has(reply)) return { kind: 'cancel' };
    return retry(state, now, promptFor(state));
  }
  const index = ordinalIndex(answer);
  if (index !== undefined && state.candidates[index]) return withParams(state, { [state.idKey ?? 'contactId']: state.candidates[index].id });
  const { matches } = findContacts(state.candidates, answer);
  return matches.length === 1 ? withParams(state, { [state.idKey ?? 'contactId']: matches[0].id }) : retry(state, now, promptFor(state));
}

// Chọn và diễn đạt tin nhắn đã lưu trên máy để Ivy đọc/tìm; hàm thuần, không gọi mạng.
import { normalizeText } from './commandParser.js';

export const READ_LIMIT = 5;
export const SEARCH_LIMIT = 5;
const MAX_TEXT_CHARS = 200;

const LABELS = { image: '[Hình ảnh]', audio: '[Tin nhắn thoại]', file: '[Tệp đính kèm]' };

const clip = (text) => (text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS)}…` : text);

// Tin tự hủy đã hết hạn và tin hệ thống không bao giờ được đọc.
const isReadable = (message, now) => message?.type !== 'system'
  && !(message?.expiresAt && new Date(message.expiresAt).getTime() <= now);

const pollQuestion = (message) => {
  try {
    const question = JSON.parse(message.decryptedText)?.question;
    return typeof question === 'string' ? question : '';
  } catch {
    return '';
  }
};

// Phần chữ dùng để tìm kiếm: tin văn bản và câu hỏi khảo sát.
const searchableText = (message) => {
  if (message.isDeleted) return '';
  if (message.type === 'poll') return pollQuestion(message);
  return (message.type ?? 'text') === 'text' && typeof message.decryptedText === 'string' ? message.decryptedText : '';
};

export const describeMessage = (message) => {
  if (message.isDeleted) return '[Tin nhắn đã thu hồi]';
  if (LABELS[message.type]) return LABELS[message.type];
  if (message.type === 'poll') return clip(`[Khảo sát] ${pollQuestion(message)}`.trim());
  return typeof message.decryptedText === 'string' && message.decryptedText
    ? clip(message.decryptedText)
    : '[Không đọc được nội dung]';
};

const senderName = (message, selfId) => {
  const sender = message.sender ?? {};
  if (String(sender._id ?? sender) === String(selfId)) return 'Bạn';
  return sender.nickname || sender.username || 'Ai đó';
};

const pad = (value) => String(value).padStart(2, '0');
const stamp = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : ` (${pad(date.getHours())}:${pad(date.getMinutes())} ${pad(date.getDate())}/${pad(date.getMonth() + 1)})`;
};

const line = (message, selfId, roomName) => `- ${roomName ? `[${roomName}] ` : ''}${senderName(message, selfId)}${stamp(message.createdAt)}: ${describeMessage(message)}`;

const byTime = (a, b) => new Date(a.createdAt) - new Date(b.createdAt);

// messages: tin của một phòng; trả về câu trả lời gồm tối đa READ_LIMIT tin mới nhất, cũ → mới.
export const formatRecent = (messages, { selfId, title, now = Date.now() }) => {
  const recent = messages.filter((message) => isReadable(message, now)).sort(byTime).slice(-READ_LIMIT);
  if (!recent.length) return `Mình chưa thấy tin nhắn nào ${title} được lưu trên máy này.`;
  return [`Tin nhắn gần đây ${title}:`, ...recent.map((message) => line(message, selfId))].join('\n');
};

// Tìm không phân biệt dấu; trả về tin khớp mới nhất trước, tối đa SEARCH_LIMIT.
export const findMatches = (messages, keyword, now = Date.now()) => {
  const wanted = normalizeText(keyword);
  if (!wanted) return [];
  return messages
    .filter((message) => isReadable(message, now) && normalizeText(searchableText(message)).includes(wanted))
    .sort((a, b) => byTime(b, a))
    .slice(0, SEARCH_LIMIT);
};

// roomNames: Map roomId → tên phòng, chỉ dùng khi tìm trên mọi phòng.
export const formatMatches = (matches, { selfId, keyword, title = '', roomNames }) => {
  const scope = title ? ` ${title}` : '';
  if (!matches.length) return `Mình không thấy tin nhắn nào có "${keyword}"${scope} trên máy này.`;
  return [
    `Mình tìm thấy ${matches.length} tin có "${keyword}"${scope} (mới nhất trước):`,
    ...matches.map((message) => line(message, selfId, roomNames?.get(String(message.room ?? message.roomId)))),
  ].join('\n');
};

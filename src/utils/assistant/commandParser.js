// Parse lệnh tiếng Việt bằng quy tắc, không gọi Gemini.
export const normalizeText = (value) => String(value ?? '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/\p{M}/gu, '')
  .replace(/đ/g, 'd')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const RULES = [
  { action: 'open_friends', pattern: /^(?:mo|vao) (?:danh sach )?ban be$/ },
  { action: 'open_chat', pattern: /^(?:mo|vao) (?:chat|tin nhan|cuoc tro chuyen|doan chat) (?:voi|cua) (.+)$/, query: 1 },
  { action: 'find_contact', pattern: /^tim (?:ban )?(.+)$/, query: 1 },
  { action: 'start_video_call', pattern: /^goi video$/ },
  { action: 'start_audio_call', pattern: /^goi(?: (?:dien thoai|dien|thoai))?$/ },
  { action: 'start_video_call', pattern: /^goi video (?:cho |voi )?(.+)$/, query: 1 },
  { action: 'start_audio_call', pattern: /^goi (?:(?:dien thoai|dien|thoai) )?(?:cho )?(.+)$/, query: 1 },
  { action: 'end_call', pattern: /^(?:ket thuc cuoc goi|dung cuoc goi|tat may|cup may|dap may)$/ },
  { action: 'cancel_pending', pattern: /^(?:huy|huy bo|dung lai)$/ },
];

// Các lệnh soạn nội dung: "<động từ> [tin [nhắn]] [cho] <tên> <từ nối> <nội dung>"; nội dung giữ nguyên văn người dùng nhập.
const COMPOSE_RULES = [
  {
    action: 'send_message',
    separators: new Set(['la', 'rang', 'noi']),
    // Trả về vị trí bắt đầu phần tên, hoặc -1 nếu không phải lệnh này.
    verbEnd: (w) => {
      if (w[0] === 'nhan') return w[1] === 'tin' ? (w[2] === 'nhan' ? 3 : 2) : 1;
      return w[0] === 'gui' && w[1] === 'tin' ? (w[2] === 'nhan' ? 3 : 2) : -1;
    },
  },
  {
    action: 'draft_message',
    separators: new Set(['la', 'rang', 'noi', 've']),
    verbEnd: (w) => (w[0] === 'soan' ? (w[1] === 'tin' ? (w[2] === 'nhan' ? 3 : 2) : 1) : -1),
  },
];

// Lệnh thiếu thông tin vẫn được nhận (params thiếu trường) để Ivy hỏi lại; câu mơ hồ không có "cho" thì bỏ qua.
const parseCompose = (text) => {
  const tokens = String(text ?? '').trim().split(/\s+/);
  const words = tokens.map(normalizeText);
  for (const { action, separators, verbEnd } of COMPOSE_RULES) {
    let start = verbEnd(words);
    if (start < 0) continue;
    const bare = words.length === start;
    const hasFor = words[start] === 'cho';
    if (hasFor) start += 1;
    if (bare) return start >= 2 || action === 'draft_message' ? { action, params: {} } : null;
    const separator = words.findIndex((word, index) => index > start && separators.has(word));
    if (separator !== -1) {
      const recipientQuery = words.slice(start, separator).join(' ');
      const content = tokens.slice(separator + 1).join(' ');
      if (!recipientQuery) return null;
      return { action, params: content ? { recipientQuery, content } : { recipientQuery } };
    }
    const recipientQuery = words.slice(start).join(' ');
    return hasFor && recipientQuery ? { action, params: { recipientQuery } } : null;
  }
  return null;
};

// Trả về { action, params } hoặc null nếu không khớp quy tắc nào.
export const parseCommand = (text) => {
  const composed = parseCompose(text);
  if (composed) return composed;
  const normalized = normalizeText(text);
  for (const { action, pattern, query } of RULES) {
    const match = pattern.exec(normalized);
    if (match) return { action, params: query ? { recipientQuery: match[query] } : {} };
  }
  return null;
};

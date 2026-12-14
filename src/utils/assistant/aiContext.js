// Chọn các lượt hội thoại được gửi lên Gemini: bỏ lượt lỗi và lượt chỉ local (tin nhắn Ivy đọc từ máy).
// Luôn bắt đầu context bằng lượt user và chừa dưới giới hạn 30 message của server.
export const MAX_CONTEXT_MESSAGES = 29;

export const buildAiContext = (history, shareHistory) => {
  const allowed = history.filter((message) => !message.failed && !message.localOnly);
  return shareHistory ? allowed.slice(-MAX_CONTEXT_MESSAGES) : allowed.slice(-1);
};

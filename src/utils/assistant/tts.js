// Đọc phản hồi bằng Web Speech Synthesis (chạy local); không có API thì bỏ qua im lặng.
const synth = () => (typeof window !== 'undefined' ? window.speechSynthesis : undefined);

let current = null;

// Dừng đọc; onEnd của câu đang đọc sẽ không được gọi.
export const stopSpeaking = () => {
  current = null;
  synth()?.cancel();
};

// onEnd chạy khi câu đọc xong tự nhiên (hoặc không đọc được); bị hủy bởi stopSpeaking/speak mới thì không chạy.
export function speak(text, voiceURI, onEnd) {
  const engine = synth();
  if (!engine || !text) { onEnd?.(); return; }
  stopSpeaking();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'vi-VN';
  const voice = voiceURI ? engine.getVoices().find((item) => item.voiceURI === voiceURI) : null;
  if (voice) utterance.voice = voice;
  const finish = () => {
    if (current !== utterance) return;
    current = null;
    onEnd?.();
  };
  utterance.onend = finish;
  utterance.onerror = finish;
  current = utterance;
  engine.speak(utterance);
}

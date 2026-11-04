// Chọn engine nhận dạng giọng nói: engine cloud chỉ ở Hybrid khi đã có consent giọng nói; còn lại Whisper local.
export function chooseSttEngine({ mode, voiceConsent, platform, nativeAvailable }) {
  if (mode !== 'hybrid' || voiceConsent !== true) return 'whisper';
  return platform === 'android' && nativeAvailable ? 'native' : 'gemini';
}

// Engine cloud lỗi thì lùi về Whisper local; Whisper lỗi thì dừng.
export const fallbackEngine = (engine) => (engine === 'whisper' ? null : 'whisper');

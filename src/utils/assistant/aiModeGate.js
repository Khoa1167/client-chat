// Cổng chế độ AI duy nhất: chỉ Hybrid mới được gửi request tới Gemini; chưa biết chế độ thì chặn.
let currentMode = null;
let voiceConsent = false;

export class GeminiBlockedError extends Error {
  code = 'GEMINI_BLOCKED';
}

export const setAiMode = (mode, hasVoiceConsent = false) => {
  currentMode = mode === 'hybrid' || mode === 'private' ? mode : null;
  voiceConsent = currentMode === 'hybrid' && hasVoiceConsent === true;
};

export const getAiMode = () => currentMode;
export const getVoiceConsent = () => voiceConsent;

export const assertGeminiAllowed = () => {
  if (currentMode !== 'hybrid') throw new GeminiBlockedError('Chế độ AI hiện tại không cho phép gọi Gemini');
};

// Mọi đường audio lên cloud (Gemini, nhận dạng native) phải qua cổng này.
export const assertCloudVoiceAllowed = () => {
  assertGeminiAllowed();
  if (!voiceConsent) throw new GeminiBlockedError('Chưa có consent giọng nói cho dịch vụ nhận dạng cloud');
};

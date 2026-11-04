// Tiện ích thuần cho lệnh giọng nói: mã hóa WAV 16-bit mono và bộ phát hiện im lặng (VAD).
export const MAX_COMMAND_SECONDS = 15;
export const SILENCE_STOP_MS = 1200;
export const NO_SPEECH_TIMEOUT_MS = 5000;
const SPEECH_RMS = 0.02;

// Float32 [-1, 1] → WAV PCM 16-bit mono (Uint8Array gồm header 44 byte).
export function encodeWav(samples, sampleRate) {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const writeText = (offset, text) => { for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i)); };
  writeText(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + index * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  });
  return bytes;
}

export const rmsLevel = (samples) => {
  if (!samples.length) return 0;
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
};

// Nhận (rms, nowMs); trả 'continue' | 'stop' (đã nói xong) | 'no-speech' (không ai nói) | 'max' (quá giờ).
export function createSilenceDetector(startMs) {
  let lastSpeechMs = null;
  return (rms, nowMs) => {
    if (nowMs - startMs >= MAX_COMMAND_SECONDS * 1000) return 'max';
    if (rms >= SPEECH_RMS) lastSpeechMs = nowMs;
    if (lastSpeechMs === null) return nowMs - startMs >= NO_SPEECH_TIMEOUT_MS ? 'no-speech' : 'continue';
    return nowMs - lastSpeechMs >= SILENCE_STOP_MS ? 'stop' : 'continue';
  };
}

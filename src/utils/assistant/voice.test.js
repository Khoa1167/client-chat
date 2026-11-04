import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseSttEngine, fallbackEngine } from './sttEngine.js';
import { assertCloudVoiceAllowed, GeminiBlockedError, getVoiceConsent, setAiMode } from './aiModeGate.js';
import {
  MAX_COMMAND_SECONDS, NO_SPEECH_TIMEOUT_MS, SILENCE_STOP_MS, createSilenceDetector, encodeWav, rmsLevel,
} from './voice.js';

test('encodeWav tạo header WAV 16-bit mono đúng kích thước', () => {
  const wav = encodeWav(new Float32Array([0, 1, -1, 2]), 16000);
  const view = new DataView(wav.buffer);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
  assert.equal(wav.length, 44 + 8);
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getInt16(46, true), 0x7fff);
  assert.equal(view.getInt16(48, true), -0x8000);
  assert.equal(view.getInt16(50, true), 0x7fff);
});

test('15 giây âm thanh 16 kHz nằm trong giới hạn 1 MB của server', () => {
  assert.ok(encodeWav(new Float32Array(MAX_COMMAND_SECONDS * 16000), 16000).length < 1024 * 1024);
});

test('rmsLevel của im lặng bằng 0 và của tín hiệu lớn thì dương', () => {
  assert.equal(rmsLevel(new Float32Array(0)), 0);
  assert.equal(rmsLevel(new Float32Array(10)), 0);
  assert.ok(rmsLevel(new Float32Array(10).fill(0.5)) > 0.4);
});

test('VAD dừng sau khi nói xong và im lặng đủ lâu', () => {
  const next = createSilenceDetector(0);
  assert.equal(next(0.001, 100), 'continue');
  assert.equal(next(0.2, 1000), 'continue');
  assert.equal(next(0.001, 1000 + SILENCE_STOP_MS - 1), 'continue');
  assert.equal(next(0.001, 1000 + SILENCE_STOP_MS), 'stop');
});

test('VAD báo không có tiếng nói và dừng ở thời lượng tối đa', () => {
  assert.equal(createSilenceDetector(0)(0.001, NO_SPEECH_TIMEOUT_MS), 'no-speech');
  const next = createSilenceDetector(0);
  assert.equal(next(0.2, MAX_COMMAND_SECONDS * 1000 - 1), 'continue');
  assert.equal(next(0.2, MAX_COMMAND_SECONDS * 1000), 'max');
});

test('engine cloud chỉ khi Hybrid có consent giọng nói', () => {
  const base = { platform: 'web', nativeAvailable: false };
  assert.equal(chooseSttEngine({ ...base, mode: 'private', voiceConsent: true }), 'whisper');
  assert.equal(chooseSttEngine({ ...base, mode: null, voiceConsent: true }), 'whisper');
  assert.equal(chooseSttEngine({ ...base, mode: 'hybrid', voiceConsent: false }), 'whisper');
  assert.equal(chooseSttEngine({ ...base, mode: 'hybrid', voiceConsent: true }), 'gemini');
  assert.equal(chooseSttEngine({ platform: 'android', nativeAvailable: true, mode: 'hybrid', voiceConsent: true }), 'native');
  assert.equal(chooseSttEngine({ platform: 'android', nativeAvailable: false, mode: 'hybrid', voiceConsent: true }), 'gemini');
  assert.equal(chooseSttEngine({ platform: 'android', nativeAvailable: true, mode: 'private', voiceConsent: true }), 'whisper');
});

test('engine lỗi lùi về Whisper local và Whisper lỗi thì dừng', () => {
  assert.equal(fallbackEngine('native'), 'whisper');
  assert.equal(fallbackEngine('gemini'), 'whisper');
  assert.equal(fallbackEngine('whisper'), null);
});

test('audio lên cloud cần Hybrid và consent giọng nói', () => {
  setAiMode('hybrid');
  assert.throws(assertCloudVoiceAllowed, GeminiBlockedError);
  setAiMode('private', true);
  assert.equal(getVoiceConsent(), false);
  assert.throws(assertCloudVoiceAllowed, GeminiBlockedError);
  setAiMode('hybrid', true);
  assert.doesNotThrow(assertCloudVoiceAllowed);
  setAiMode(null, true);
  assert.throws(assertCloudVoiceAllowed, GeminiBlockedError);
});

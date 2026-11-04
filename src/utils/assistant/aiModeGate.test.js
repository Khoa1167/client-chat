import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GeminiBlockedError, assertGeminiAllowed, getAiMode, setAiMode,
} from './aiModeGate.js';

test('chưa biết chế độ thì chặn Gemini', () => {
  setAiMode(null);
  assert.throws(assertGeminiAllowed, GeminiBlockedError);
});

test('chế độ Riêng tư luôn bị chặn, Hybrid được phép', () => {
  setAiMode('private');
  assert.throws(assertGeminiAllowed, GeminiBlockedError);
  setAiMode('hybrid');
  assert.doesNotThrow(assertGeminiAllowed);
});

test('giá trị chế độ lạ bị coi là chưa biết', () => {
  setAiMode('hybrid');
  setAiMode('admin');
  assert.equal(getAiMode(), null);
  assert.throws(assertGeminiAllowed, GeminiBlockedError);
});

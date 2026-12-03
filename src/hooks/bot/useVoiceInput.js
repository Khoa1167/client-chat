// Thu và nhận dạng một lệnh giọng nói: engine chọn theo chế độ AI, VAD tự dừng, lỗi cloud lùi về Whisper local.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { transcribeAudio } from '../../api/ai.api';
import { decodeToMono16k, transcribeOnDevice } from '../../utils/onDeviceTranscriber';
import { assertCloudVoiceAllowed, getAiMode, getVoiceConsent } from '../../utils/assistant/aiModeGate';
import { chooseSttEngine } from '../../utils/assistant/sttEngine';
import { MAX_COMMAND_SECONDS, createSilenceDetector, encodeWav, rmsLevel } from '../../utils/assistant/voice';

const voiceError = (code, message) => Object.assign(new Error(message), { code });
const NO_SPEECH = () => voiceError('NO_SPEECH', 'Mình chưa nghe thấy gì, bạn thử nói lại nhé.');
const CANCELLED = () => voiceError('CANCELLED', 'Đã hủy');

async function isNativeAvailable() {
  if (Capacitor.getPlatform() !== 'android') return false;
  try { return (await SpeechRecognition.available()).available; } catch { return false; }
}

// Nhận dạng native của Android: kết quả tạm thời chảy về onPartial, dừng khi hệ thống báo 'stopped'.
async function listenNative(onPartial, controls) {
  assertCloudVoiceAllowed();
  if ((await SpeechRecognition.requestPermissions()).speechRecognition !== 'granted') {
    throw voiceError('PERMISSION', 'Chưa cấp quyền micro cho ứng dụng.');
  }
  let last = '';
  const handles = [];
  let maxDurationTimer;
  try {
    return await new Promise((resolve, reject) => {
      const finish = () => (last ? resolve(last) : reject(NO_SPEECH()));
      const stopListening = () => SpeechRecognition.stop().catch(() => {});
      controls.current = { stop: stopListening, cancel: () => { stopListening(); reject(CANCELLED()); } };
      (async () => {
        handles.push(await SpeechRecognition.addListener('partialResults', ({ matches }) => {
          last = matches?.[0] || last;
          onPartial(last);
        }));
        handles.push(await SpeechRecognition.addListener('listeningState', ({ status }) => { if (status === 'stopped') finish(); }));
        await SpeechRecognition.start({ language: 'vi-VN', maxResults: 1, popup: false, partialResults: true });
        maxDurationTimer = setTimeout(stopListening, MAX_COMMAND_SECONDS * 1000);
      })().catch(reject);
    });
  } finally {
    clearTimeout(maxDurationTimer);
    handles.forEach((handle) => handle.remove());
  }
}

// Ghi âm bằng MediaRecorder; VAD đọc mức âm từ AnalyserNode để tự dừng.
async function recordCommand(onLevel, controls) {
  // Hủy (vd unmount) trong lúc chờ quyền micro thì nhả mic ngay khi có stream.
  let cancelledEarly = false;
  controls.current = { stop: () => { cancelledEarly = true; }, cancel: () => { cancelledEarly = true; } };
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  if (cancelledEarly) {
    stream.getTracks().forEach((track) => track.stop());
    throw CANCELLED();
  }
  const audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const analyser = audioContext.createAnalyser();
  audioContext.createMediaStreamSource(stream).connect(analyser);
  const frame = new Float32Array(analyser.fftSize);
  const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks = [];
  recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };

  let timer;
  const release = () => {
    clearInterval(timer);
    stream.getTracks().forEach((track) => track.stop());
    audioContext.close();
  };
  return new Promise((resolve, reject) => {
    const detector = createSilenceDetector(performance.now());
    let settled = false;
    const end = (error) => {
      if (settled) return;
      settled = true;
      if (error) {
        release();
        reject(error);
        return;
      }
      recorder.onstop = () => {
        release();
        resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
      };
      recorder.stop();
    };
    controls.current = { stop: () => end(), cancel: () => end(CANCELLED()) };
    recorder.start();
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(frame);
      const rms = rmsLevel(frame);
      onLevel(Math.min(1, rms * 8));
      const verdict = detector(rms, performance.now());
      if (verdict === 'no-speech') end(NO_SPEECH());
      else if (verdict !== 'continue') end();
    }, 100);
  });
}

async function transcribeRecording(engine, blob) {
  if (engine === 'gemini') {
    try {
      const wav = encodeWav(await decodeToMono16k(blob), 16000);
      return (await transcribeAudio(wav)).text;
    } catch {
      // ponytail: engine cloud lỗi thì dùng Whisper local trên cùng đoạn audio, không ghi âm lại.
    }
  }
  return transcribeOnDevice(blob);
}

export default function useVoiceInput() {
  const [state, setState] = useState('idle');
  const [level, setLevel] = useState(0);
  const [partial, setPartial] = useState('');
  const [error, setError] = useState('');
  const controls = useRef(null);
  const busy = useRef(false);
  const nativeBroken = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controls.current?.cancel(); };
  }, []);

  const update = useCallback((setter, value) => { if (mounted.current) setter(value); }, []);

  // Trả về transcript đã nhận dạng, hoặc chuỗi rỗng nếu không có gì / đã hủy.
  const start = useCallback(async () => {
    if (busy.current) return '';
    busy.current = true;
    update(setError, '');
    update(setPartial, '');
    update(setState, 'listening');
    try {
      const nativeAvailable = !nativeBroken.current && await isNativeAvailable();
      const engine = chooseSttEngine({
        mode: getAiMode(), voiceConsent: getVoiceConsent(), platform: Capacitor.getPlatform(), nativeAvailable,
      });
      if (engine === 'native') {
        try {
          return await listenNative((text) => update(setPartial, text), controls);
        } catch (err) {
          if (err.code) throw err;
          nativeBroken.current = true;
          throw voiceError('NATIVE', 'Nhận dạng của thiết bị gặp lỗi, bạn thử nói lại nhé.');
        }
      }
      const blob = await recordCommand((value) => update(setLevel, value), controls);
      update(setState, 'transcribing');
      return (await transcribeRecording(engine, blob)).trim();
    } catch (err) {
      if (err.code !== 'CANCELLED') {
        update(setError, err.code ? err.message : err.name === 'NotAllowedError'
          ? 'Chưa cấp quyền micro cho ứng dụng.' : 'Không thể nhận dạng giọng nói.');
      }
      return '';
    } finally {
      controls.current = null;
      busy.current = false;
      update(setLevel, 0);
      update(setState, 'idle');
    }
  }, [update]);

  const stop = useCallback(() => controls.current?.stop(), []);
  const cancel = useCallback(() => controls.current?.cancel(), []);

  return { state, level, partial, error, start, stop, cancel };
}

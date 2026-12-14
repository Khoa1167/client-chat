import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import useBotProfile from '../../hooks/bot/useBotProfile';
import { saveBotProfile } from '../../storage/botProfileStore';
import {
  ASSISTANT_NAME_MAX, VRM_MAX_BYTES, VRM_WARN_BYTES, VrmValidationError,
  normalizeAssistantName, normalizeWakePhrase, validateVrm, validateVrmSize,
} from '../../utils/vrmValidator';
import Button from '../common/Button';

const toMb = (bytes) => bytes / 1024 / 1024;

// Danh sách giọng đọc của trình duyệt; getVoices() có thể rỗng đến khi phát sự kiện voiceschanged.
function useSpeechVoices() {
  const [voices, setVoices] = useState([]);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return undefined;
    const update = () => setVoices(synth.getVoices());
    update();
    synth.addEventListener('voiceschanged', update);
    return () => synth.removeEventListener('voiceschanged', update);
  }, []);
  return voices;
}

export default function BotProfileSettings() {
  const { user } = useAuth();
  const { assistantName, wakePhrase, voiceURI, enabled, modelUrl } = useBotProfile(user._id);
  const voices = useSpeechVoices();
  const [draft, setDraft] = useState(null);
  const [wakeDraft, setWakeDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const nameValue = draft ?? assistantName;
  const wakeValue = wakeDraft ?? wakePhrase;
  const nextName = normalizeAssistantName(nameValue);
  const nextWake = normalizeWakePhrase(wakeValue, nextName);
  const canSaveName = (draft !== null || wakeDraft !== null) && (nextName !== assistantName || nextWake !== wakePhrase);

  const run = async (task, failureMessage) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (err) {
      setError(err instanceof VrmValidationError ? err.message : failureMessage);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveName = (event) => {
    event.preventDefault();
    if (!canSaveName) return;
    run(async () => {
      await saveBotProfile(user._id, { assistantName: nextName, wakePhrase: nextWake });
      setDraft(null);
      setWakeDraft(null);
      setNotice('Đã lưu hồ sơ trợ lý.');
    }, 'Không thể lưu hồ sơ trợ lý');
  };

  const handleEnabled = (event) => run(
    () => saveBotProfile(user._id, { enabled: event.target.checked }),
    'Không thể đổi trạng thái trợ lý',
  );

  const handleVoice = (event) => run(
    () => saveBotProfile(user._id, { voiceURI: event.target.value }),
    'Không thể lưu giọng đọc',
  );

  const handleFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    run(async () => {
      validateVrmSize(file.size);
      const buffer = await file.arrayBuffer();
      const { oversized } = validateVrm(buffer);
      await saveBotProfile(user._id, { avatarBlob: new Blob([buffer], { type: 'model/gltf-binary' }) });
      setNotice(oversized
        ? `Đã đổi avatar. Model trên ${toMb(VRM_WARN_BYTES)} MB có thể gây giật lag và tốn pin.`
        : 'Đã đổi avatar.');
    }, 'Không thể lưu model');
  };

  const handleReset = () => run(async () => {
    await saveBotProfile(user._id, { avatarBlob: null });
    setNotice('Đã quay lại avatar mặc định.');
  }, 'Không thể khôi phục avatar mặc định');

  return (
    <section aria-labelledby="bot-profile-heading" className="mb-4 rounded-xl border border-base-300 p-3 space-y-3">
      <h3 id="bot-profile-heading" className="text-sm font-semibold">Hồ sơ trợ lý</h3>

      <label className="flex items-center justify-between gap-2 text-sm" htmlFor="bot-enabled">
        <span>Hiển thị trợ lý trong ứng dụng</span>
        <input
          id="bot-enabled"
          type="checkbox"
          className="toggle toggle-sm"
          checked={enabled}
          disabled={busy}
          onChange={handleEnabled}
        />
      </label>

      <form onSubmit={handleSaveName} className="space-y-2">
        <label className="block text-xs text-base-content/60" htmlFor="bot-name">Tên trợ lý</label>
        <input
          id="bot-name"
          className="input input-sm input-bordered w-full"
          value={nameValue}
          maxLength={ASSISTANT_NAME_MAX}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
        />
        {/* ponytail: ẩn ô "Câu lệnh đánh thức" vì chưa có tính năng gọi bằng tên; mở lại khi làm xong phần wake word.
        <label className="block text-xs text-base-content/60" htmlFor="bot-wake-phrase">Câu lệnh đánh thức</label>
        <input
          id="bot-wake-phrase"
          className="input input-sm input-bordered w-full"
          value={wakeValue}
          maxLength={WAKE_PHRASE_MAX}
          disabled={busy}
          onChange={(event) => setWakeDraft(event.target.value)}
        />
        <p className="text-xs text-base-content/60">Câu lệnh đánh thức mới được lưu, chưa có tác dụng cho đến khi hỗ trợ gọi bằng tên.</p>
        */}
        <Button type="submit" size="sm" disabled={busy || !canSaveName}>Lưu hồ sơ</Button>
      </form>

      <div className="space-y-1">
        <label className="block text-xs text-base-content/60" htmlFor="bot-voice">Giọng đọc</label>
        <select
          id="bot-voice"
          className="select select-sm select-bordered w-full"
          value={voiceURI}
          disabled={busy}
          onChange={handleVoice}
        >
          <option value="">Giọng mặc định</option>
          {voices.map((voice) => (
            <option key={voice.voiceURI} value={voice.voiceURI}>{`${voice.name} (${voice.lang})`}</option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <label className="block text-xs text-base-content/60" htmlFor="bot-vrm-file">
          Avatar VRM (tối đa {toMb(VRM_MAX_BYTES)} MB, nên dưới {toMb(VRM_WARN_BYTES)} MB). Model chỉ lưu trên thiết bị này.
        </label>
        <input
          id="bot-vrm-file"
          type="file"
          accept=".vrm,.glb"
          className="file-input file-input-sm file-input-bordered w-full"
          disabled={busy}
          onChange={handleFile}
        />
        {modelUrl && (
          <Button type="button" size="sm" disabled={busy} onClick={handleReset}>
            Dùng avatar mặc định
          </Button>
        )}
      </div>

      {busy && <p role="status" className="text-xs text-base-content/60">Đang xử lý…</p>}
      {notice && <p role="status" className="text-xs text-success">{notice}</p>}
      {error && <p role="alert" className="text-xs text-error">{error}</p>}
    </section>
  );
}

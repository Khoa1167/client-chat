import { useEffect, useRef, useState } from 'react';
import { getAiSettings, updateAiSettings } from '../../api/ai.api';
import { useAuth } from '../../context/AuthContext';
import Button from '../common/Button';
import { clearAiHistory, clearAiMemories, loadAiMemories, saveAiMemories } from '../../storage/aiHistoryStore';
import { setAiMode } from '../../utils/assistant/aiModeGate';

const AI_MODES = [
  {
    value: 'hybrid',
    label: 'Hybrid',
    description: 'Thông minh hơn: dùng quy tắc, model local và Gemini. Nội dung bạn gửi cho trợ lý có thể rời máy tới Gemini và không còn mã hóa đầu cuối.',
  },
  {
    value: 'private',
    label: 'Riêng tư',
    description: 'Chỉ xử lý trên máy bạn, không có request nào tới Gemini. Kém thông minh hơn: hiện chỉ hiểu lệnh mẫu, chưa trả lời câu hỏi tự do.',
  },
];

export default function AiSettings() {
  const { user, setUser } = useAuth();
  const headingRef = useRef(null);
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [memories, setMemories] = useState([]);
  const [memoryInput, setMemoryInput] = useState('');
  const [mode, setMode] = useState(null);
  const [ack, setAck] = useState(false);

  useEffect(() => {
    let active = true;
    loadAiMemories(user._id)
      .then((saved) => { if (active) setMemories(saved); })
      .catch(() => { if (active) setError('Không thể mở bộ nhớ Trợ lý AI'); });
    return () => { active = false; };
  }, [user._id]);

  useEffect(() => {
    let active = true;
    getAiSettings()
      .then((result) => {
        if (!active) return;
        setData(result);
        setMode(result.settings.mode);
        setAck(false);
        setAiMode(result.settings.mode, result.settings.voiceConsent);
        setForm({
          enabled: result.settings.enabled,
          shareAiConversationHistory: result.settings.shareAiConversationHistory,
          storeAiHistory: result.settings.storeAiHistory,
          syncAiHistory: result.settings.syncAiHistory,
          enableAiMemory: result.settings.enableAiMemory,
          voiceConsent: result.settings.voiceConsent,
        });
        setError('');
        requestAnimationFrame(() => headingRef.current?.focus());
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Không thể tải thông tin quyền AI');
      });
    return () => { active = false; };
  }, [reload]);

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await updateAiSettings({ ...form, policyId: data.policy.id });
      setData(result);
      setMode(result.settings.mode);
      setAck(false);
      setAiMode(result.settings.mode, result.settings.voiceConsent);
      setForm({
        enabled: result.settings.enabled,
        shareAiConversationHistory: result.settings.shareAiConversationHistory,
        storeAiHistory: result.settings.storeAiHistory,
        syncAiHistory: result.settings.syncAiHistory,
        enableAiMemory: result.settings.enableAiMemory,
        voiceConsent: result.settings.voiceConsent,
      });
      setUser(current => ({ ...current, aiSettings: {
        enabled: result.settings.enabled,
        shareAiConversationHistory: result.settings.shareAiConversationHistory,
        storeAiHistory: result.settings.storeAiHistory,
        syncAiHistory: result.settings.syncAiHistory,
        enableAiMemory: result.settings.enableAiMemory,
        voiceConsent: result.settings.voiceConsent,
        policyId: result.settings.policyId,
        decidedAt: result.settings.decidedAt,
      } }));
      if (!result.settings.storeAiHistory) await clearAiHistory(user._id);
    } catch (err) {
      setError(err.response?.data?.message || 'Không thể lưu cài đặt Trợ lý AI');
      if (err.response?.data?.code === 'AI_CONSENT_POLICY_CHANGED') setReload(value => value + 1);
    } finally {
      setSaving(false);
    }
  };

  const persistMemories = async (next) => {
    setError('');
    try {
      await saveAiMemories(user._id, next);
      setMemories(next);
      return true;
    } catch {
      setError('Không thể lưu bộ nhớ Trợ lý AI');
      return false;
    }
  };

  const handleAddMemory = async () => {
    const content = memoryInput.trim();
    if (!content || memories.length >= 20) return;
    const saved = await persistMemories([...memories, {
      id: globalThis.crypto.randomUUID(), content, createdAt: new Date().toISOString(),
    }]);
    if (saved) setMemoryInput('');
  };

  const handleModeChange = (next) => {
    const hybrid = next === 'hybrid';
    setMode(next);
    setAck(false);
    setForm(current => ({
      enabled: hybrid,
      shareAiConversationHistory: hybrid && current.shareAiConversationHistory,
      storeAiHistory: hybrid && current.storeAiHistory,
      syncAiHistory: hybrid && current.syncAiHistory,
      enableAiMemory: hybrid && current.enableAiMemory,
      voiceConsent: hybrid && current.voiceConsent,
    }));
  };

  if (!data || !form) {
    return (
      <div className="flex flex-col items-start gap-3" role="status">
        <p className="text-sm text-base-content/60">{error || 'Đang tải chính sách Trợ lý AI...'}</p>
        {error && <Button size="sm" className="bg-base-200" onClick={() => setReload(value => value + 1)}>Thử lại</Button>}
      </div>
    );
  }

  const { policy, settings } = data;
  const needsAck = mode === 'hybrid' && settings.mode !== 'hybrid';
  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4">
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold outline-none">{policy.title}</h2>
        <p className="mt-1 text-xs text-base-content/60">Nhà cung cấp: {policy.provider} · Chính sách phiên bản {policy.version}</p>
      </div>

      <div role="alert" className="alert alert-warning items-start text-sm">
        <span>{policy.notice}</span>
      </div>

      {settings.status === 'pending' && (
        <p className="text-sm font-semibold text-warning" role="status">
          Bạn cần lựa chọn quyền trước khi sử dụng chatbot.
        </p>
      )}
      {settings.status !== 'pending' && (
        <p className={`text-sm font-semibold ${settings.mode === 'hybrid' ? 'text-success' : 'text-base-content/60'}`} role="status">
          Chế độ hiện tại: {AI_MODES.find((option) => option.value === settings.mode)?.label}
        </p>
      )}

      <fieldset className="flex flex-col gap-2" disabled={saving}>
        <legend className="mb-1 text-sm font-semibold">Chế độ AI</legend>
        {AI_MODES.map((option) => (
          <label
            key={option.value}
            className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer ${mode === option.value ? 'border-primary' : 'border-base-300'}`}
          >
            <input
              type="radio"
              name="ai-mode"
              className="radio radio-primary radio-sm mt-1 shrink-0"
              checked={mode === option.value}
              onChange={() => handleModeChange(option.value)}
            />
            <span className="min-w-0">
              <span className="text-sm font-semibold">{option.label}</span>
              <span className="block mt-1 text-xs text-base-content/60">{option.description}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {needsAck && (
        <label className="flex items-start gap-3 text-sm cursor-pointer">
          <input
            type="checkbox"
            className="checkbox checkbox-sm mt-0.5 shrink-0"
            checked={ack}
            onChange={(event) => setAck(event.target.checked)}
          />
          <span>Tôi hiểu nội dung có thể được gửi tới Gemini (bên thứ ba) và không còn mã hóa đầu cuối.</span>
        </label>
      )}

      <label className={`flex items-start justify-between gap-4 rounded-xl border border-base-300 bg-base-100 p-3 ${form.enabled ? 'cursor-pointer' : 'opacity-60'}`}>
        <span className="min-w-0">
          <span className="text-sm font-semibold">Bộ nhớ cá nhân của Trợ lý AI</span>
          <span className="block mt-1 text-xs text-base-content/60">Lưu mã hóa trên thiết bị này và chỉ gửi các mục bạn tự thêm tới Gemini.</span>
        </span>
        <input
          type="checkbox"
          className="toggle toggle-primary shrink-0"
          checked={form.enableAiMemory}
          disabled={!form.enabled || saving}
          onChange={(event) => setForm(current => ({ ...current, enableAiMemory: event.target.checked }))}
        />
      </label>

      <label className={`flex items-start justify-between gap-4 rounded-xl border border-base-300 bg-base-100 p-3 ${form.enabled ? 'cursor-pointer' : 'opacity-60'}`}>
        <span className="min-w-0">
          <span className="text-sm font-semibold">Nhận dạng giọng nói chính xác hơn</span>
          <span className="block mt-1 text-xs text-base-content/60">
            Âm thanh lệnh bạn nói sẽ được gửi tới Gemini hoặc dịch vụ nhận dạng của thiết bị (có thể là Google) để chuyển thành văn bản, không được mã hóa đầu cuối và không được lưu ở máy chủ của ứng dụng. Tắt thì nhận dạng ngay trên máy, kém chính xác hơn.
          </span>
        </span>
        <input
          type="checkbox"
          className="toggle toggle-primary shrink-0"
          checked={form.voiceConsent}
          disabled={!form.enabled || saving}
          onChange={(event) => setForm(current => ({ ...current, voiceConsent: event.target.checked }))}
        />
      </label>

      {form.enableAiMemory && (
        <section aria-labelledby="ai-memory-heading" className="rounded-xl border border-base-300 p-3 space-y-2">
          <h3 id="ai-memory-heading" className="text-sm font-semibold">Thông tin được ghi nhớ</h3>
          <div className="flex gap-2">
            <input
              className="input input-sm input-bordered min-w-0 flex-1"
              value={memoryInput}
              maxLength={500}
              onChange={(event) => setMemoryInput(event.target.value)}
              placeholder="Ví dụ: Tôi muốn câu trả lời ngắn gọn"
              aria-label="Thông tin muốn Trợ lý AI ghi nhớ"
            />
            <Button
              type="button"
              size="sm"
              disabled={!memoryInput.trim() || memories.length >= 20}
              onClick={handleAddMemory}
            >
              Thêm
            </Button>
          </div>
          {memories.length === 0 ? <p className="text-xs text-base-content/50">Chưa có thông tin nào.</p> : (
            <ul className="space-y-1">
              {memories.map((memory) => (
                <li key={memory.id} className="flex items-start justify-between gap-2 text-xs">
                  <span className="break-words min-w-0">{memory.content}</span>
                  <button
                    type="button"
                    className="link link-error shrink-0"
                    onClick={() => persistMemories(memories.filter((item) => item.id !== memory.id))}
                  >
                    Xóa
                  </button>
                </li>
              ))}
            </ul>
          )}
          {memories.length > 0 && (
            <button
              type="button"
              className="link link-error text-xs"
              onClick={async () => {
                try { await clearAiMemories(user._id); setMemories([]); }
                catch { setError('Không thể xóa bộ nhớ Trợ lý AI'); }
              }}
            >
              Xóa toàn bộ bộ nhớ
            </button>
          )}
        </section>
      )}

      <label className={`flex items-start justify-between gap-4 rounded-xl border border-base-300 bg-base-100 p-3 ${form.enabled ? 'cursor-pointer' : 'opacity-60'}`}>
        <span className="min-w-0">
          <span className="text-sm font-semibold">Lưu lịch sử trên thiết bị này</span>
          <span className="block mt-1 text-xs text-base-content/60">Nội dung được mã hóa và tự xóa sau 30 ngày.</span>
        </span>
        <input
          type="checkbox"
          className="toggle toggle-primary shrink-0"
          checked={form.storeAiHistory}
          disabled={!form.enabled || saving}
          onChange={(event) => setForm(current => ({
            ...current,
            storeAiHistory: event.target.checked,
            syncAiHistory: event.target.checked && current.syncAiHistory,
          }))}
        />
      </label>

      <label className={`flex items-start justify-between gap-4 rounded-xl border border-base-300 bg-base-100 p-3 ${form.storeAiHistory ? 'cursor-pointer' : 'opacity-60'}`}>
        <span className="min-w-0">
          <span className="text-sm font-semibold">Đồng bộ lịch sử mã hóa</span>
          <span className="block mt-1 text-xs text-base-content/60">Server chỉ lưu ciphertext để các thiết bị đã đăng ký có thể tải lại.</span>
        </span>
        <input
          type="checkbox"
          className="toggle toggle-primary shrink-0"
          checked={form.syncAiHistory}
          disabled={!form.storeAiHistory || saving}
          onChange={(event) => setForm(current => ({ ...current, syncAiHistory: event.target.checked }))}
        />
      </label>

      <label className={`flex items-start justify-between gap-4 rounded-xl border border-base-300 bg-base-100 p-3 ${form.enabled ? 'cursor-pointer' : 'opacity-60'}`}>
        <span className="min-w-0">
          <span className="text-sm font-semibold">{policy.historyLabel}</span>
          <span className="block mt-1 text-xs text-base-content/60">{policy.historyDescription}</span>
        </span>
        <input
          type="checkbox"
          className="toggle toggle-primary shrink-0"
          checked={form.shareAiConversationHistory}
          disabled={!form.enabled || saving}
          onChange={(event) => setForm(current => ({ ...current, shareAiConversationHistory: event.target.checked }))}
        />
      </label>

      {policy.inaccessibleData.length > 0 && (
        <section aria-labelledby="ai-no-access-heading" className="rounded-xl border border-base-300 p-3">
          <h3 id="ai-no-access-heading" className="text-sm font-semibold">Chatbot không được tự truy cập</h3>
          <ul className="mt-2 list-disc pl-5 text-xs text-base-content/60 space-y-1">
            {policy.inaccessibleData.map(item => <li key={item}>{item}</li>)}
          </ul>
        </section>
      )}

      {settings.decidedAt && (
        <p className="text-xs text-base-content/50">
          Cập nhật lần cuối: {new Date(settings.decidedAt).toLocaleString('vi-VN')}
        </p>
      )}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}

      <Button type="submit" variant="primary" className="rounded-full self-start" disabled={saving || !mode || (needsAck && !ack)}>
        {saving ? 'Đang lưu...' : 'Lưu cài đặt'}
      </Button>
    </form>
  );
}

import Button from '../common/Button';

const LABELS = { listening: 'Đang nghe...', transcribing: 'Đang nhận dạng...' };

// Trạng thái nghe lệnh: mức âm, transcript tạm và nút hủy; chỉ hiện khi đang nghe hoặc nhận dạng.
export default function VoiceOverlay({ state, level, partial, mode, onCancel }) {
  if (state === 'idle') return null;
  return (
    <div className="px-3 py-2 border-t border-base-300 bg-base-200/60 space-y-1" role="status" aria-live="polite">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold flex-1 min-w-0">{LABELS[state]}</span>
        <Button variant="ghost" size="xs" onClick={onCancel}>Hủy</Button>
      </div>
      <div className="h-1.5 rounded-full bg-base-300 overflow-hidden" aria-hidden="true">
        <div className="h-full bg-primary transition-[width] duration-100" style={{ width: `${Math.round(level * 100)}%` }} />
      </div>
      {partial && <p className="text-xs text-base-content/70 break-words">{partial}</p>}
      {mode === 'private' && <p className="text-[10px] text-base-content/50">Nhận dạng ngay trên máy nên độ chính xác thấp hơn chế độ Hybrid.</p>}
    </div>
  );
}

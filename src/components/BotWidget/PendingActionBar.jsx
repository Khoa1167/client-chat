import Button from '../common/Button';

// Thanh báo lệnh đang trong khoảng chờ hủy.
export default function PendingActionBar({ pending, onCancel }) {
  if (!pending) return null;
  return (
    <div role="status" className="flex items-center justify-between gap-2 px-3 py-2 border-t border-base-300 bg-warning/10 text-xs">
      <span className="min-w-0 truncate">{pending.label}…</span>
      <Button type="button" size="xs" variant="ghost" onClick={onCancel}>Hủy</Button>
    </div>
  );
}

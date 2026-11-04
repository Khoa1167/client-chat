import { useCallback, useState } from 'react';
import { listPostReports, resolvePostReport, postMediaUrl } from '../../api/posts.api';
import usePostCursor from '../../hooks/usePostCursor';
import Button from '../common/Button';
import ConfirmModal from '../common/ConfirmModal';
import { toast } from '../common/toastStore';
import { ListStatus, errorText, nameOf, relativeTime } from './PostShared';

const reasons = { spam: 'Spam', scam: 'Lừa đảo', harassment: 'Quấy rối / đe dọa', abuse: 'Nội dung độc hại', other: 'Khác' };
const statuses = { pending: 'Chờ xử lý', removed: 'Đã gỡ nội dung', dismissed: 'Đã bác báo cáo' };
export default function PostReportsPanel() {
  const [status, setStatus] = useState('pending');
  return <section className="space-y-4 p-4 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">Báo cáo bài viết và bình luận</h2><label className="text-sm">Trạng thái<select className="select select-bordered select-sm ml-2" value={status} onChange={e => setStatus(e.target.value)}><option value="">Tất cả</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></div><ReportRows key={status} status={status} /></section>;
}
function ReportRows({ status }) {
  const fetchPage = useCallback(cursor => listPostReports({ cursor, status }), [status]);
  const list = usePostCursor(fetchPage);
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const resolve = async () => {
    if (busy) return;
    setBusy(true);
    try { await resolvePostReport(target.row._id, target.status); setTarget(null); list.reload(); toast.success('Đã xử lý báo cáo'); }
    catch (err) { toast.error(errorText(err)); }
    finally { setBusy(false); }
  };
  return <><ListStatus loading={list.loading && !list.items.length} error={list.error} onRetry={list.reload} empty={!list.items.length}>Chưa có báo cáo phù hợp.</ListStatus><div className="space-y-4">{list.items.map(row => <article key={row._id} className="space-y-3 rounded-xl border border-base-300 bg-base-100 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{row.comment ? 'Bình luận' : 'Bài viết'} · {reasons[row.reason]}</p><span className="badge badge-outline text-xs">{statuses[row.status]}</span></div><p className="text-xs text-base-content/60">Người báo cáo: {nameOf(row.reporter)} · {relativeTime(row.createdAt)}</p><div className="rounded-lg bg-base-200 p-3"><p className="whitespace-pre-wrap break-words text-sm">{row.comment ? row.comment.content || 'Bình luận đã bị xóa' : row.post?.content || (row.post?.status === 'active' ? 'Bài viết có media' : 'Bài viết đã bị xóa')}</p>{!row.comment && row.post?.status === 'active' && row.media?.map(item => <div key={item._id} className="mt-3">{item.type === 'video' ? <video controls preload="metadata" src={`${postMediaUrl(item._id).replace('/media/', `/reports/${row._id}/media/`)}`} className="max-h-80 w-full" /> : <img src={postMediaUrl(item._id).replace('/media/', `/reports/${row._id}/media/`)} alt="Ảnh trong bài viết bị báo cáo" loading="lazy" className="max-h-80 rounded-lg object-contain" />}</div>)}</div>{row.status === 'pending' && <div className="flex flex-wrap justify-end gap-2"><Button size="sm" onClick={() => setTarget({ row, status: 'dismissed' })}>Bác báo cáo</Button><Button size="sm" variant="soft-error" onClick={() => setTarget({ row, status: 'removed' })}>Gỡ {row.comment ? 'bình luận' : 'bài viết'}</Button></div>}</article>)}</div>{list.cursor && <Button className="mt-4 w-full" disabled={list.loading} onClick={list.more}>Xem thêm báo cáo</Button>}{target && <ConfirmModal title={target.status === 'removed' ? 'Gỡ nội dung bị báo cáo?' : 'Bác báo cáo này?'} description={target.status === 'removed' ? 'Nội dung sẽ bị gỡ cho tất cả người dùng.' : 'Nội dung được giữ nguyên.'} confirmLabel={busy ? 'Đang xử lý...' : 'Xác nhận'} onConfirm={resolve} onCancel={() => setTarget(null)} />}</>;
}

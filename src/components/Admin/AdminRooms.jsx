// Tab Phòng công khai (Admin, CHỈ XEM): phòng nhóm isPrivate=false — tên, người tạo, số thành viên, chính sách
// tham gia, hoạt động gần nhất; bấm dòng xem danh sách thành viên. Không có nội dung tin nhắn (E2EE).
import { Fragment, useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { listPublicRooms } from '../../api/admin.api';
import { Search, ChevronLeft, ChevronRight } from '../icons';
import Button from '../common/Button';
import Spinner from '../common/Spinner';

const nameOf = u => u?.nickname || u?.username || 'Người dùng';
const ngay = d => (d ? format(new Date(d), 'dd/MM/yyyy HH:mm') : '—');

export default function AdminRooms() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setData(await listPublicRooms({ q: search, page })); }
    catch (err) { setError(err.response?.data?.message || 'Không thể tải danh sách phòng'); }
    finally { setLoading(false); }
  }, [search, page]);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);
  useEffect(() => { const timer = setTimeout(() => { setSearch(q); setPage(1); }, 300); return () => clearTimeout(timer); }, [q]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return <div className="p-6 flex flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold">Phòng trò chuyện công khai</h2>
        <p className="text-xs text-base-content/60">{data ? `${data.total} phòng` : ''} · Chỉ xem. Nội dung tin nhắn được mã hóa đầu cuối nên không hiển thị.</p>
      </div>
      <label className="input input-bordered input-sm flex items-center gap-2 w-full sm:w-72">
        <Search className="w-4 h-4 opacity-50" />
        <input type="search" className="grow" placeholder="Tìm theo tên phòng..." value={q} onChange={e => setQ(e.target.value)} aria-label="Tìm phòng" />
      </label>
    </div>
    {error && <div role="alert" className="flex items-center gap-3 text-sm text-error">{error}<Button size="sm" onClick={load}>Thử lại</Button></div>}
    <div className="bg-base-100 border border-base-300 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>Phòng</th><th>Người tạo</th><th className="text-right">Thành viên</th><th>Tham gia</th><th>Hoạt động gần nhất</th><th>Ngày tạo</th></tr></thead>
          <tbody>
            {loading && !data && <tr><td colSpan={6}><div className="flex justify-center py-8"><Spinner /></div></td></tr>}
            {data && !data.rooms.length && <tr><td colSpan={6} className="text-center py-8 text-sm text-base-content/50">Không có phòng công khai nào</td></tr>}
            {data?.rooms.map(r => <Fragment key={r._id}>
              <tr className="hover cursor-pointer" onClick={() => setOpen(open === r._id ? null : r._id)} aria-expanded={open === r._id}>
                <td><p className="font-semibold">{r.name || 'Phòng không tên'}</p><p className="text-xs text-base-content/50 max-w-64 truncate">{r.description}</p></td>
                <td className="text-sm whitespace-nowrap">{nameOf(r.createdBy)}<span className="block text-xs text-base-content/50">@{r.createdBy?.username}</span></td>
                <td className="text-right tabular-nums">{r.memberCount}<span className="block text-xs text-base-content/50">{r.adminCount} quản trị</span></td>
                <td><span className={`badge badge-sm whitespace-nowrap ${r.joinPolicy === 'approval' ? 'badge-warning' : 'badge-success'}`}>{r.joinPolicy === 'approval' ? 'Cần duyệt' : 'Tự do'}</span>{r.pendingCount > 0 && <span className="block text-xs text-base-content/50">{r.pendingCount} chờ duyệt</span>}</td>
                <td className="text-sm tabular-nums whitespace-nowrap">{ngay(r.lastActivityAt)}</td>
                <td className="text-sm tabular-nums whitespace-nowrap">{ngay(r.createdAt)}</td>
              </tr>
              {open === r._id && <tr><td colSpan={6} className="bg-base-200/60">
                <p className="text-xs font-bold mb-2">Thành viên ({r.memberCount})</p>
                <ul className="flex flex-wrap gap-2">{r.members.map(m => <li key={m._id} className="badge badge-ghost gap-1 py-3">{nameOf(m)}<span className="text-base-content/50">@{m.username}</span></li>)}</ul>
              </td></tr>}
            </Fragment>)}
          </tbody>
        </table>
      </div>
    </div>
    {pages > 1 && <div className="flex items-center justify-end gap-2 text-sm">
      <Button size="sm" circle disabled={page <= 1} onClick={() => setPage(p => p - 1)} aria-label="Trang trước"><ChevronLeft className="w-4 h-4" /></Button>
      <span className="tabular-nums">{page}/{pages}</span>
      <Button size="sm" circle disabled={page >= pages} onClick={() => setPage(p => p + 1)} aria-label="Trang sau"><ChevronRight className="w-4 h-4" /></Button>
    </div>}
  </div>;
}

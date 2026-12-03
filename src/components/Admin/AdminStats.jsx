// Tab Thống kê hệ thống (Admin): ô số + biểu đồ cột theo ngày (SVG tự vẽ) + top phòng nhóm sôi nổi.
// Chỉ số lượng — server không đọc nội dung tin nhắn E2EE; tin nhắn luôn tính 7 ngày (server chỉ giữ bản mã 7 ngày).
import { useCallback, useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Activity01Icon, BubbleChatIcon, Flag02Icon, Message01Icon, News01Icon, UserMultipleIcon } from '@hugeicons/core-free-icons';
import { getAdminStats } from '../../api/admin.api';
import Tabs from '../common/Tabs';
import Spinner from '../common/Spinner';
import Button from '../common/Button';

const KHOANG = [{ key: 7, label: '7 ngày' }, { key: 30, label: '30 ngày' }, { key: 90, label: '90 ngày' }];
const so = n => Number(n || 0).toLocaleString('vi-VN');
const ddmm = ngay => `${ngay.slice(8)}/${ngay.slice(5, 7)}`;

function OSo({ icon, label, value, sub, cls }) {
  return <div className="bg-base-100 border border-base-300 rounded-xl p-4 flex items-center gap-3 min-w-0">
    <div className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center ${cls}`}><HugeiconsIcon icon={icon} size={20} strokeWidth={1.8} /></div>
    <div className="min-w-0">
      <p className="text-xl font-bold leading-none tabular-nums">{value}</p>
      <p className="text-xs text-base-content/60 mt-1 truncate">{label}</p>
      {sub && <p className="text-[11px] text-base-content/50 truncate">{sub}</p>}
    </div>
  </div>;
}

// Biểu đồ cột theo ngày: trục y 0 → max (làm tròn), nhãn x thưa dần theo số ngày, rê chuột xem số
function BieuDoCot({ title, note, data, cls }) {
  const W = 640, H = 200, L = 34, R = 8, T = 12, B = 26;
  const max = Math.max(1, ...data.map(d => d.so));
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const tron = Math.ceil(max / step) * step;
  const top = tron % 2 ? tron + step : tron; // chẵn → vạch giữa vẫn là số nguyên
  const cw = (W - L - R) / data.length;
  const y = v => T + (H - T - B) * (1 - v / top);
  const moi = Math.ceil(data.length / 8);
  const tong = data.reduce((s, d) => s + d.so, 0);
  return <section className="bg-base-100 border border-base-300 rounded-xl p-4 min-w-0">
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="text-sm font-bold">{title}</h3>
      <span className="text-xs text-base-content/60 tabular-nums">Tổng {so(tong)}</span>
    </div>
    {note && <p className="text-[11px] text-base-content/50">{note}</p>}
    <svg viewBox={`0 0 ${W} ${H}`} className={`mt-2 w-full h-auto ${cls}`} role="img" aria-label={`${title}: tổng ${tong}`}>
      {[0, top / 2, top].map(v => <g key={v}>
        <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="currentColor" strokeOpacity="0.12" />
        <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" className="fill-base-content/50">{so(v)}</text>
      </g>)}
      {data.map((d, i) => <g key={d.ngay}>
        <title>{`${ddmm(d.ngay)}: ${d.so}`}</title>
        <rect x={L + i * cw + cw * 0.15} y={y(d.so)} width={Math.max(1, cw * 0.7)} height={Math.max(0, y(0) - y(d.so))} rx="2" fill="currentColor" opacity={i === data.length - 1 ? 0.55 : 0.9} />
        {((i % moi === 0 && data.length - 1 - i >= moi / 2) || i === data.length - 1) &&<text x={i === data.length - 1 ? W - R : L + i * cw + cw / 2} y={H - 8} textAnchor={i === data.length - 1 ? 'end' : 'middle'} fontSize="11" className="fill-base-content/50">{i === data.length - 1 ? 'Hôm nay' : ddmm(d.ngay)}</text>}
      </g>)}
    </svg>
  </section>;
}

export default function AdminStats() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setData(await getAdminStats(days)); }
    catch (err) { setError(err.response?.data?.message || 'Không thể tải thống kê'); }
    finally { setLoading(false); }
  }, [days]);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);

  const t = data?.totals;
  return <div className="p-6 flex flex-col gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">Thống kê hệ thống</h2>
      <Tabs className="w-fit" active={days} onChange={setDays} tabs={KHOANG} />
    </div>
    {error && <div role="alert" className="flex items-center gap-3 text-sm text-error">{error}<Button size="sm" onClick={load}>Thử lại</Button></div>}
    {loading && !data && <div className="flex justify-center p-10"><Spinner /></div>}
    {data && <>
      <div className={`grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 ${loading ? 'opacity-60' : ''}`}>
        <OSo icon={UserMultipleIcon} label="Người dùng" value={so(t.users)} sub={`+${so(t.newUsers)} mới trong ${data.days} ngày`} cls="bg-primary/10 text-primary" />
        <OSo icon={Activity01Icon} label="Hoạt động 24 giờ" value={so(t.active24h)} sub="theo lần online gần nhất" cls="bg-success/10 text-success" />
        <OSo icon={BubbleChatIcon} label="Phòng nhóm" value={so(t.groupRooms)} sub={`${so(t.publicRooms)} công khai · ${so(t.dmRooms)} phòng 1-1`} cls="bg-info/10 text-info" />
        <OSo icon={Message01Icon} label={`Tin nhắn ${data.messageDays} ngày`} value={so(t.messages)} sub={`Hôm nay ${so(t.messagesToday)}`} cls="bg-secondary/10 text-secondary" />
        <OSo icon={News01Icon} label={`Bài viết ${data.days} ngày`} value={so(t.posts)} sub={`${so(t.comments)} bình luận`} cls="bg-accent/10 text-accent" />
        <OSo icon={Flag02Icon} label="Báo cáo chờ xử lý" value={so(t.pendingReports)} sub="bài viết + tin nhắn" cls="bg-warning/10 text-warning" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <BieuDoCot title="Người dùng mới theo ngày" data={data.series.users} cls="text-primary" />
        <BieuDoCot title="Bài viết theo ngày" data={data.series.posts} cls="text-accent" />
        <BieuDoCot title="Tin nhắn theo ngày" note={`Luôn ${data.messageDays} ngày gần nhất: server chỉ giữ bản mã tin nhắn ${data.messageDays} ngày, không đọc nội dung.`} data={data.series.messages} cls="text-secondary" />
        <section className="bg-base-100 border border-base-300 rounded-xl p-4 min-w-0">
          <h3 className="text-sm font-bold">Phòng nhóm sôi nổi nhất ({data.messageDays} ngày)</h3>
          {data.topRooms.length ? <ol className="mt-3 flex flex-col gap-3">
            {data.topRooms.map((r, i) => <li key={r._id} className="flex items-center gap-3 text-sm">
              <span className="w-6 h-6 shrink-0 rounded-full bg-base-200 flex items-center justify-center text-xs font-bold">{i + 1}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.name || 'Phòng không tên'}</span><span className="text-xs text-base-content/50">{r.isPrivate ? 'Riêng tư' : 'Công khai'} · {so(r.memberCount)} thành viên</span></span>
              <span className="w-28 shrink-0"><span className="block h-2 rounded-full bg-secondary" style={{ width: `${(r.messages / data.topRooms[0].messages) * 100}%` }} /></span>
              <span className="w-14 shrink-0 text-right tabular-nums font-semibold">{so(r.messages)}</span>
            </li>)}
          </ol> : <p className="mt-3 text-sm text-base-content/50">Chưa có tin nhắn trong phòng nhóm.</p>}
        </section>
      </div>
    </>}
  </div>;
}

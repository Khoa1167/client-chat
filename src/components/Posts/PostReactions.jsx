import { useCallback, useEffect, useRef, useState } from 'react';
import { listReactions, reactToPost } from '../../api/posts.api';
import usePostCursor from '../../hooks/usePostCursor';
import Button from '../common/Button';
import { toast } from '../common/toastStore';
import { REACTIONS, REACTION_ICONS, ReactionIcon, PostDialog, AuthorLink, ListStatus, errorText } from './PostShared';

// Nút cảm xúc: bấm mở hàng icon; bấm lại icon đang chọn = bỏ cảm xúc. Hiển thị lựa chọn ngay, gửi server sau.
export function ReactionButton({ postId, commentId, value, onChanged }) {
  const [pending, setPending] = useState(undefined);
  const wanted = useRef(null);
  const sending = useRef(false);
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!box.current?.contains(event.target)) setOpen(false); };
    const esc = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc); };
  }, [open]);
  const shown = pending !== undefined ? pending : value;
  const current = REACTIONS[shown] ? shown : null;
  // Đổi ý khi yêu cầu trước chưa xong: chỉ gửi tiếp lựa chọn cuối cùng.
  const choose = async kind => {
    const next = kind === current ? null : kind;
    setOpen(false); setPending(next); wanted.current = next;
    if (sending.current) return;
    sending.current = true;
    try {
      let sent; let result;
      do { sent = wanted.current; result = await reactToPost(postId, sent, commentId); } while (sent !== wanted.current);
      onChanged(result);
    } catch (err) { toast.error(errorText(err)); }
    finally { sending.current = false; setPending(undefined); }
  };
  const small = Boolean(commentId);
  const color = current ? REACTION_ICONS[current].color : '';
  return <div ref={box} className={`relative inline-flex ${small ? '' : 'w-full'}`}>
    <button type="button" aria-busy={pending !== undefined} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(v => !v)}
      aria-label={`${commentId ? 'Cảm xúc bình luận' : 'Cảm xúc bài viết'}: ${current ? REACTIONS[current] : 'chưa chọn'}`}
      className={small ? `inline-flex items-center gap-1 font-semibold hover:underline ${color}` : `btn btn-ghost btn-sm w-full gap-1.5 px-1 ${color || 'text-base-content/70'}`}>
      <ReactionIcon kind={current || 'like'} size={small ? 14 : 18} />{current ? REACTIONS[current] : 'Thích'}
    </button>
    {open && <div role="menu" aria-label="Chọn cảm xúc" className="absolute bottom-full left-0 z-30 mb-1.5 flex gap-0.5 rounded-full border border-base-300 bg-base-100 p-1 shadow-lg">
      {Object.entries(REACTIONS).map(([kind, label]) => <button key={kind} type="button" role="menuitemradio" aria-checked={kind === current} aria-label={kind === current ? `Bỏ ${label}` : label} title={label}
        onClick={() => choose(kind)} className={`btn btn-ghost btn-circle btn-sm transition-transform hover:scale-125 ${REACTION_ICONS[kind].color} ${kind === current ? 'bg-base-200' : ''}`}>
        <ReactionIcon kind={kind} size={20} />
      </button>)}
    </div>}
  </div>;
}
export function ReactionList({ postId, commentId, onClose }) {
  const [kind, setKind] = useState('');
  return <PostDialog title="Người đã bày tỏ cảm xúc" onClose={onClose}><div className="p-4"><div role="group" aria-label="Lọc cảm xúc" className="mb-3 flex flex-wrap gap-1">{[['', 'Tất cả'], ...Object.entries(REACTIONS)].map(([k, label]) => <button key={k || 'all'} type="button" aria-pressed={kind === k} aria-label={label} title={label} onClick={() => setKind(k)} className={`btn btn-sm ${kind === k ? 'btn-active' : 'btn-ghost'} ${k ? REACTION_ICONS[k].color : ''}`}>{k ? <ReactionIcon kind={k} size={18} /> : label}</button>)}</div><ReactionRows key={kind} {...{ postId, commentId, kind }} /></div></PostDialog>;
}
function ReactionRows({ postId, commentId, kind }) {
  const fetchPage = useCallback(cursor => listReactions(postId, { cursor, comment: commentId, kind }), [postId, commentId, kind]);
  const list = usePostCursor(fetchPage);
  return <><ListStatus loading={list.loading && !list.items.length} error={list.error} onRetry={list.reload} empty={!list.items.length}>Chưa có cảm xúc phù hợp.</ListStatus><ul className="divide-y divide-base-300">{list.items.map(row => <li key={row._id} className="flex items-center justify-between gap-3 py-3"><AuthorLink user={row.user} /><span className={`inline-flex items-center gap-1 text-sm ${REACTION_ICONS[row.kind]?.color || ''}`}><ReactionIcon kind={row.kind} size={18} />{REACTIONS[row.kind]}</span></li>)}</ul>{list.cursor && <Button disabled={list.loading} onClick={list.more} className="w-full">Xem thêm</Button>}</>;
}

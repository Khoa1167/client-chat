import { useCallback, useState } from 'react';
import { listReactions, reactToPost } from '../../api/posts.api';
import usePostCursor from '../../hooks/usePostCursor';
import Button from '../common/Button';
import { toast } from '../common/toastStore';
import { REACTIONS, PostDialog, AuthorLink, ListStatus, errorText } from './PostShared';

export function ReactionButton({ postId, commentId, value, onChanged }) {
  const [busy, setBusy] = useState(false);
  const choose = async kind => {
    setBusy(true);
    try { onChanged(await reactToPost(postId, kind || null, commentId)); }
    catch (err) { toast.error(errorText(err)); }
    finally { setBusy(false); }
  };
  return <label className="inline-flex min-w-0 items-center gap-1 text-sm"><span className="sr-only">Cảm xúc</span><select aria-label={commentId ? 'Cảm xúc bình luận' : 'Cảm xúc bài viết'} className={`select select-ghost select-sm max-w-full ${value ? 'text-primary font-semibold' : ''}`} value={value || ''} disabled={busy} onChange={e => choose(e.target.value)}><option value="">{value ? 'Bỏ cảm xúc' : 'Cảm xúc'}</option>{Object.entries(REACTIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>;
}
export function ReactionList({ postId, commentId, onClose }) {
  const [kind, setKind] = useState('');
  return <PostDialog title="Người đã bày tỏ cảm xúc" onClose={onClose}><div className="p-4"><label className="sr-only" htmlFor="reaction-filter">Lọc cảm xúc</label><select id="reaction-filter" className="select select-bordered select-sm mb-3" value={kind} onChange={e => setKind(e.target.value)}><option value="">Tất cả cảm xúc</option>{Object.entries(REACTIONS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select><ReactionRows key={kind} {...{ postId, commentId, kind }} /></div></PostDialog>;
}
function ReactionRows({ postId, commentId, kind }) {
  const fetchPage = useCallback(cursor => listReactions(postId, { cursor, comment: commentId, kind }), [postId, commentId, kind]);
  const list = usePostCursor(fetchPage);
  return <><ListStatus loading={list.loading && !list.items.length} error={list.error} onRetry={list.reload} empty={!list.items.length}>Chưa có cảm xúc phù hợp.</ListStatus><ul className="divide-y divide-base-300">{list.items.map(row => <li key={row._id} className="flex items-center justify-between gap-3 py-3"><AuthorLink user={row.user} /><span className="text-sm text-primary">{REACTIONS[row.kind]}</span></li>)}</ul>{list.cursor && <Button disabled={list.loading} onClick={list.more} className="w-full">Xem thêm</Button>}</>;
}

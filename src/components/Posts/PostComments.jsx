import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { createComment, updateComment, deleteComment, listComments, getComment } from '../../api/posts.api';
import usePostCursor from '../../hooks/usePostCursor';
import Button from '../common/Button';
import ConfirmModal from '../common/ConfirmModal';
import { toast } from '../common/toastStore';
import { Avatar, AuthorLink, ListStatus, errorText, relativeTime } from './PostShared';
import { ReactionButton, ReactionList } from './PostReactions';
import { ReportDialog } from './PostActions';

function CommentForm({ postId, parent, existing, onSaved, onCancel }) {
  const [content, setContent] = useState(existing?.content || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [uncertain, setUncertain] = useState(false);
  const clientId = useRef(crypto.randomUUID());
  const submit = async event => {
    event.preventDefault();
    if (busy || !content.trim()) return;
    setBusy(true); setError(null);
    try {
      const result = existing ? await updateComment(postId, existing._id, { content }) : await createComment(postId, { content, parent, clientId: clientId.current });
      setContent(''); setUncertain(false); clientId.current = crypto.randomUUID(); onSaved(result);
    } catch (err) { setError(err); if (!existing && (!err.response || err.response.status >= 500)) setUncertain(true); }
    finally { setBusy(false); }
  };
  return <form onSubmit={submit} className="space-y-2"><textarea aria-label={existing ? 'Sửa bình luận' : parent ? 'Viết câu trả lời' : 'Viết bình luận'} className="textarea textarea-bordered min-h-20 w-full text-sm" placeholder={parent ? 'Viết câu trả lời...' : 'Viết bình luận...'} maxLength={3000} value={content} disabled={busy || uncertain} onChange={e => setContent(e.target.value)} />{error && <p role="alert" className="text-xs text-error">{errorText(error)}</p>}{uncertain && <p role="status" className="text-xs text-base-content/60">Chưa xác nhận kết quả. Bấm gửi lại để kiểm tra cùng bình luận.</p>}<div className="flex justify-end gap-2">{onCancel && <Button size="sm" onClick={onCancel}>Hủy</Button>}<Button size="sm" type="submit" variant="primary" disabled={busy || !content.trim()}>{busy ? 'Đang gửi...' : existing ? 'Lưu' : 'Gửi'}</Button></div></form>;
}

function CommentRow({ row, post, onChanged, focusId, focusRootId, focusReply, revision }) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);
  const [replies, setReplies] = useState(Boolean(focusReply && focusRootId === row._id));
  const node = useRef(null);
  useEffect(() => { if (focusId === row._id) node.current?.scrollIntoView({ block: 'center' }); }, [focusId, row._id]);
  const [report, setReport] = useState(false);
  const [reactions, setReactions] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const own = row.author?._id === user._id;
  const remove = async () => {
    setDeleting(true);
    try { await deleteComment(post._id, row._id); onChanged({ ...row, content: '', deleted: true, reactions: {} }); setConfirm(false); }
    catch (err) { toast.error(errorText(err)); }
    finally { setDeleting(false); }
  };
  return <li ref={node} id={`comment-${row._id}`} className={`min-w-0 scroll-mt-24 ${focusId === row._id ? 'rounded-xl ring-2 ring-primary/50 p-2' : ''}`}>
    <div className="flex gap-2.5"><Avatar user={row.author} size="h-8 w-8" /><div className="min-w-0 flex-1">
      <div className="rounded-2xl bg-base-200 p-3"><AuthorLink user={row.author}><span className="text-sm font-semibold hover:underline">{row.author.nickname || row.author.username}</span></AuthorLink>{row.deleted ? <p className="mt-1 text-sm italic text-base-content/50">Bình luận đã bị xóa</p> : editing ? <CommentForm postId={post._id} existing={row} onCancel={() => setEditing(false)} onSaved={next => { onChanged(next); setEditing(false); }} /> : <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{row.content}</p>}</div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1 text-xs text-base-content/60"><time title={new Date(row.createdAt).toLocaleString('vi-VN')}>{relativeTime(row.createdAt)}</time>{row.editedAt && <span>Đã chỉnh sửa</span>}{!row.deleted && <><ReactionButton postId={post._id} commentId={row._id} value={row.reaction} onChanged={onChanged} /><button className="hover:underline" onClick={() => setReactions(true)} aria-label="Xem cảm xúc bình luận">{Object.values(row.reactions || {}).reduce((a, b) => a + b, 0)} cảm xúc</button></>}{!row.parent && <button className="font-semibold hover:underline" onClick={() => setReplying(v => !v)}>Trả lời</button>}{own && !row.deleted && <button className="hover:underline" onClick={() => setEditing(true)}>Sửa</button>}{!row.deleted && (own || post.author._id === user._id) && <button className="hover:underline" onClick={() => setConfirm(true)}>Xóa</button>}{!own && !row.deleted && <button className="hover:underline" onClick={() => setReport(true)}>Báo cáo</button>}</div>
      {!row.parent && row.replyCount > 0 && <button className="mb-2 text-sm font-semibold text-primary hover:underline" onClick={() => setReplies(v => !v)}>{replies ? 'Ẩn câu trả lời' : `Xem ${row.replyCount} câu trả lời`}</button>}
      {replying && <div className="my-2"><CommentForm postId={post._id} parent={row._id} onCancel={() => setReplying(false)} onSaved={() => { setReplying(false); setReplies(true); onChanged({ ...row, replyCount: row.replyCount + 1 }); }} /></div>}
      {replies && !row.parent && <CommentRows key={row.replyCount} post={post} parent={row._id} focusId={focusId} focusRow={focusRootId === row._id ? focusReply : null} refresh={revision} />}
    </div></div>
    {report && <ReportDialog postId={post._id} commentId={row._id} onClose={() => setReport(false)} />}
    {reactions && <ReactionList postId={post._id} commentId={row._id} onClose={() => setReactions(false)} />}
    {confirm && <ConfirmModal title="Xóa bình luận?" description="Nội dung bình luận sẽ được gỡ bỏ; các câu trả lời vẫn được giữ." confirmLabel={deleting ? 'Đang xóa...' : 'Xóa'} onConfirm={deleting ? () => {} : remove} onCancel={() => setConfirm(false)} />}
  </li>;
}

function CommentRows({ post, parent = null, focusId, focusRow, focusReply, refresh = 0 }) {
  const fetchPage = useCallback(cursor => listComments(post._id, { parent, cursor }), [post._id, parent]);
  const list = usePostCursor(fetchPage);
  const { reload } = list;
  const reloadRef = useRef(reload);
  useEffect(() => { reloadRef.current = reload; }, [reload]);
  useEffect(() => { if (refresh) reloadRef.current(); }, [refresh]);
  const rows = focusRow && !list.items.some(r => r._id === focusRow._id) ? [focusRow, ...list.items] : list.items;
  return <div className="mt-3"><ListStatus loading={list.loading && !rows.length} error={list.error} empty={!rows.length} onRetry={list.reload}>{parent ? 'Chưa có câu trả lời.' : 'Hãy là người đầu tiên bình luận.'}</ListStatus><ul className="space-y-4">{rows.map(row => <CommentRow key={`${row._id}:${focusRow?._id === row._id ? focusId || '' : ''}`} row={row} post={post} focusId={focusId} focusRootId={focusRow?._id} focusReply={focusReply} revision={refresh} onChanged={next => list.setItems(previous => previous.some(r => r._id === next._id) ? previous.map(r => r._id === next._id ? next : r) : [next, ...previous])} />)}</ul>{list.cursor && <Button size="sm" className="mt-3" disabled={list.loading} onClick={list.more}>Xem thêm {parent ? 'câu trả lời' : 'bình luận'}</Button>}</div>;
}

export default function PostComments({ post, focusId, revision = 0 }) {
  const [refresh, setRefresh] = useState(0);
  const [focused, setFocused] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!focusId) return;
    let active = true;
    getComment(post._id, focusId).then(async row => {
      const parent = row.parent ? await getComment(post._id, row.parent) : row;
      if (active) { setFocused({ target: focusId, root: parent, reply: row.parent ? row : null }); setError(null); }
    }).catch(err => { if (active) { setError(err); setFocused(null); } });
    return () => { active = false; };
  }, [post._id, focusId, revision]);
  const current = focusId && focused?.target === focusId ? focused : null; // không có focusId: undefined === undefined không được coi là khớp
  return <section aria-label="Bình luận" className="border-t border-base-300 p-4 sm:p-5"><CommentForm postId={post._id} onSaved={() => setRefresh(v => v + 1)} />{error && <p role="alert" className="mt-3 text-sm text-error">{errorText(error)}</p>}<CommentRows post={post} focusId={focusId} focusRow={current?.root ?? null} focusReply={current?.reply ?? null} refresh={refresh + revision} /></section>;
}

import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { deletePost, setPostState, postMediaUrl } from '../../api/posts.api';
import { toast } from '../common/toastStore';
import Button from '../common/Button';
import ConfirmModal from '../common/ConfirmModal';
import { MoreVertical, MessageCircle, Link2, ChevronLeft, ChevronRight } from '../icons';
import { AUDIENCES, AuthorLink, Avatar, nameOf, relativeTime, errorText, PostDialog } from './PostShared';
import { ReactionButton, ReactionList } from './PostReactions';
import { ShareDialog, ReportDialog } from './PostActions';
import PostComposer from './PostComposer';
import PostComments from './PostComments';

function MediaItem({ item, onOpen, index }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const src = `${postMediaUrl(item._id)}?retry=${attempt}`;
  if (failed) return <div className="flex aspect-video flex-col items-center justify-center gap-2 bg-base-200 p-4 text-center text-sm"><p>Không thể tải media hoặc quyền xem đã thay đổi.</p><Button size="sm" onClick={() => { setFailed(false); setAttempt(v => v + 1); }}>Thử lại</Button></div>;
  return item.type === 'video' ? <video src={src} controls playsInline preload="metadata" className="max-h-[65dvh] w-full bg-base-200 object-contain" onError={() => setFailed(true)} aria-label={`Video ${index + 1}`} /> : <button className="block h-full w-full overflow-hidden bg-base-200 focus-visible:outline-2 focus-visible:outline-primary" onClick={onOpen} aria-label={`Mở ảnh ${index + 1}`}><img src={src} alt={`Ảnh ${index + 1} trong bài viết`} loading="lazy" className="h-full max-h-[620px] w-full object-cover" onError={() => setFailed(true)} /></button>;
}
function MediaGrid({ items }) {
  const [selected, setSelected] = useState(null);
  return <><div className={`grid gap-1 ${items.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>{items.map((item, index) => <div key={item._id} className={items.length > 1 ? 'min-w-0 aspect-square overflow-hidden [&>video]:h-full' : 'min-w-0'}><MediaItem item={item} index={index} onOpen={() => setSelected(index)} /></div>)}</div>{selected !== null && <PostDialog title={`Media ${selected + 1}/${items.length}`} onClose={() => setSelected(null)} wide><div className="bg-base-200">{items[selected].type === 'video' ? <video key={items[selected]._id} src={postMediaUrl(items[selected]._id)} controls playsInline className="max-h-[65dvh] w-full object-contain" /> : <img src={postMediaUrl(items[selected]._id)} alt={`Ảnh ${selected + 1}`} className="max-h-[65dvh] w-full object-contain" />}</div><div className="flex justify-between p-3"><Button disabled={selected === 0} onClick={() => setSelected(v => v - 1)} aria-label="Media trước"><ChevronLeft className="h-4 w-4" /></Button><Button disabled={selected === items.length - 1} onClick={() => setSelected(v => v + 1)} aria-label="Media sau"><ChevronRight className="h-4 w-4" /></Button></div></PostDialog>}</>;
}
function Content({ text }) {
  const [expanded, setExpanded] = useState(false);
  const rendered = expanded || text.length <= 600 ? text : `${text.slice(0, 600)}…`;
  return <div className="px-4 pb-4 sm:px-5"><p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{rendered.split(/(https?:\/\/[^\s]+)/g).map((part, index) => /^https?:\/\//.test(part) ? <a key={index} href={part} target="_blank" rel="noopener noreferrer" className="text-primary underline break-all">{part}</a> : part)}</p>{text.length > 600 && <button className="mt-1 text-sm font-semibold hover:underline" onClick={() => setExpanded(v => !v)}>{expanded ? 'Thu gọn' : 'Xem thêm'}</button>}</div>;
}
function OriginalPost({ post }) {
  return <div className="mx-4 mb-4 overflow-hidden rounded-xl border border-base-300 sm:mx-5"><div className="flex items-center gap-2 p-4"><AuthorLink user={post.author}><Avatar user={post.author} size="h-8 w-8" /><span className="text-sm font-semibold">{nameOf(post.author)}</span></AuthorLink><Link className="ml-auto text-xs text-base-content/60 hover:underline" to={`/posts/${post._id}`}>Xem bài gốc</Link></div>{post.content && <Content text={post.content} />}{post.media.length > 0 && <MediaGrid items={post.media} />}</div>;
}

export default function PostCard({ post, onChanged, onRemoved, onCreated, detail = false, focusId, revision = 0 }) {
  const { user } = useAuth();
  const [comments, setComments] = useState(detail || Boolean(focusId));
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const menu = useRef(null);
  const pick = action => () => { menu.current?.removeAttribute('open'); action(); }; // chọn xong thì đóng menu ⋮
  const own = post.author._id === user._id;
  const unavailable = Boolean(post.originalId && !post.original);
  const updateState = async field => {
    setBusy(true);
    try {
      const next = await setPostState(post._id, { [field]: !post[field] });
      onChanged({ ...post, ...next });
      if (field === 'hidden') { toast.success(post.hidden ? 'Đã hiện lại bài viết' : 'Đã ẩn bài khỏi bảng tin'); onRemoved?.(post._id); }
    } catch (err) { toast.error(errorText(err)); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try { await deletePost(post._id); toast.success('Đã xóa bài viết'); setDialog(null); onRemoved?.(post._id); }
    catch (err) { toast.error(errorText(err)); }
    finally { setBusy(false); }
  };
  const reactionCount = Object.values(post.reactions).reduce((a, b) => a + b, 0);
  return <article className="rounded-2xl border border-base-300 bg-base-100 shadow-xs">
    <header className="flex items-start justify-between gap-3 p-4 sm:p-5"><div className="flex min-w-0 gap-3"><AuthorLink user={post.author}><Avatar user={post.author} /></AuthorLink><div className="min-w-0"><AuthorLink user={post.author}><span className="truncate font-semibold hover:underline">{nameOf(post.author)}</span></AuthorLink><div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-base-content/60"><Link to={`/posts/${post._id}`} className="hover:underline"><time title={new Date(post.createdAt).toLocaleString('vi-VN')}>{relativeTime(post.createdAt)}</time></Link><span aria-label={`Đối tượng xem: ${AUDIENCES[post.audience]}`}>{AUDIENCES[post.audience]}</span>{post.editedAt && <span>Đã chỉnh sửa</span>}</div></div></div>
      <details ref={menu} className="dropdown dropdown-end"><summary className="btn btn-ghost btn-sm btn-circle" aria-label="Tùy chọn bài viết"><MoreVertical className="h-5 w-5" /></summary><ul className="dropdown-content menu z-10 w-56 rounded-xl border border-base-300 bg-base-100 p-2 shadow-lg"><li><button disabled={busy} onClick={pick(() => updateState('saved'))}>{post.saved ? 'Bỏ lưu bài viết' : 'Lưu bài viết'}</button></li><li><button disabled={busy} onClick={pick(() => updateState('hidden'))}>{post.hidden ? 'Hiện lại trên bảng tin' : 'Ẩn khỏi bảng tin'}</button></li>{own && <><li><button onClick={pick(() => setDialog('edit'))}>Chỉnh sửa bài viết</button></li><li><button className="text-error" onClick={pick(() => setDialog('delete'))}>Xóa bài viết</button></li></>}{!own && <li><button onClick={pick(() => setDialog('report'))}>Báo cáo bài viết</button></li>}</ul></details>
    </header>
    {post.content && <Content key={post.content} text={post.content} />}
    {post.media.length > 0 && <MediaGrid items={post.media} />}
    {post.originalId && (post.original ? <OriginalPost post={post.original} /> : <div className="mx-4 mb-4 rounded-xl border border-base-300 p-6 text-sm text-base-content/60">Bài viết gốc đã bị xóa hoặc bạn không còn quyền xem.</div>)}
    <div className="mx-4 flex items-center justify-between gap-3 border-b border-base-300 py-3 text-xs text-base-content/60 sm:mx-5"><button disabled={unavailable} onClick={() => setDialog('reactions')} className="hover:underline">{reactionCount} cảm xúc</button><div className="flex gap-3"><button onClick={() => setComments(v => !v)} className="hover:underline">{post.commentCount} bình luận</button><span>{post.shareCount} chia sẻ</span></div></div>
    <div className="grid grid-cols-3 items-center px-2 py-1 sm:px-3"><div className={unavailable ? 'pointer-events-none opacity-50' : ''}><ReactionButton postId={post._id} value={post.reaction} onChanged={onChanged} /></div><Button size="sm" className="px-1" disabled={unavailable} onClick={() => setComments(v => !v)}><MessageCircle className="hidden h-4 w-4 sm:block" /> Bình luận</Button><Button size="sm" className="px-1" disabled={unavailable} onClick={() => setDialog('share')}><Link2 className="hidden h-4 w-4 sm:block" /> Chia sẻ</Button></div>
    {comments && !unavailable && <PostComments post={post} focusId={focusId} revision={revision} />}
    {dialog === 'reactions' && <ReactionList postId={post._id} onClose={() => setDialog(null)} />}
    {dialog === 'report' && <ReportDialog postId={post._id} onClose={() => setDialog(null)} />}
    {dialog === 'share' && <ShareDialog post={post} onClose={() => setDialog(null)} onShareFeed={() => setDialog('shareFeed')} />}
    {dialog === 'edit' && <PostComposer post={post} onClose={() => setDialog(null)} onSaved={next => { onChanged(next); setDialog(null); toast.success('Đã lưu bài viết'); }} />}
    {dialog === 'shareFeed' && <PostComposer original={post.original || post} onClose={() => setDialog(null)} onSaved={next => { setDialog(null); onCreated?.(next); toast.success('Đã chia sẻ bài viết'); }} />}
    {dialog === 'delete' && <ConfirmModal title="Xóa bài viết?" description="Bài viết, bình luận và media đi kèm sẽ được gỡ bỏ. Các bài chia sẻ sẽ không còn xem được nội dung gốc." confirmLabel={busy ? 'Đang xóa...' : 'Xóa bài viết'} onConfirm={remove} onCancel={() => setDialog(null)} />}
  </article>;
}

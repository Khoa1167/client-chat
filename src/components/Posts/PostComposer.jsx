import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { createPost, editPost, uploadPostMedia, discardPostMedia, postMediaUrl } from '../../api/posts.api';
import Button from '../common/Button';
import { Paperclip, ChevronLeft, ChevronRight, X } from '../icons';
import { AUDIENCES, Avatar, nameOf, PostDialog, errorText } from './PostShared';

export default function PostComposer({ post, original, onClose, onSaved }) {
  const { user } = useAuth();
  const [content, setContent] = useState(post?.content || '');
  const [audience, setAudience] = useState(post?.audience || 'friends');
  const [files, setFiles] = useState(() => (post?.media || []).map(m => ({ ...m, id: m._id, url: postMediaUrl(m._id), existing: true, progress: 100 })));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const clientId = useRef(crypto.randomUUID());
  const abort = useRef(null);
  const currentFiles = useRef(files);
  const committed = useRef(false);
  const originalId = original?._id || post?.originalId || null;
  useEffect(() => { currentFiles.current = files; }, [files]);
  const dirty = content !== (post?.content || '') || audience !== (post?.audience || 'friends') || files.some((f, index) => !f.existing || f.id !== post?.media?.[index]?._id) || files.length !== (post?.media.length || 0);
  useEffect(() => {
    const warn = event => { if (dirty || busy) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);
  useEffect(() => () => {
    abort.current?.abort();
    for (const item of currentFiles.current) {
      if (item.url?.startsWith('blob:')) URL.revokeObjectURL(item.url);
      if (item.id && !item.existing && !committed.current) discardPostMedia(item.id).catch(() => {});
    }
  }, []);
  const close = useCallback(() => {
    if ((dirty || busy) && !window.confirm(busy ? 'Hủy thao tác đang thực hiện? Bài có thể đã được lưu nếu đang chờ xác nhận từ server.' : 'Bỏ những thay đổi chưa đăng?')) return;
    abort.current?.abort();
    onClose();
  }, [busy, dirty, onClose]);
  const selectFiles = event => {
    const selected = [...event.target.files];
    event.target.value = '';
    if (files.length + selected.length > 10) { setError('Mỗi bài tối đa 10 ảnh/video.'); return; }
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'];
    if (selected.some(f => !allowed.includes(f.type) || f.size > (f.type.startsWith('video/') ? 100 : 10) * 1024 * 1024)) { setError('Ảnh JPG/PNG/WebP tối đa 10 MB; video MP4/WebM tối đa 100 MB.'); return; }
    setError('');
    setFiles(previous => [...previous, ...selected.map(file => ({ key: crypto.randomUUID(), file, type: file.type.startsWith('video/') ? 'video' : 'image', url: URL.createObjectURL(file), progress: 0 }))]);
  };
  const removeFile = index => {
    const file = files[index];
    if (file.url.startsWith('blob:')) URL.revokeObjectURL(file.url);
    if (file.id && !file.existing) discardPostMedia(file.id).catch(() => {});
    setFiles(previous => previous.filter((_, i) => i !== index));
  };
  const move = (index, step) => setFiles(previous => {
    const next = [...previous];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    return next;
  });
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setUploading(true); setError('');
    abort.current = new AbortController();
    const uploaded = [...files];
    try {
      for (let index = 0; index < uploaded.length; index++) {
        if (uploaded[index].id) continue;
        const item = uploaded[index];
        const media = await uploadPostMedia(item.file, { signal: abort.current.signal, onProgress: progress => setFiles(previous => previous.map(f => f.key === item.key ? { ...f, progress } : f)) });
        uploaded[index] = { ...item, ...media, progress: 100 };
        setFiles(previous => previous.map(f => f.key === item.key ? uploaded[index] : f));
      }
      const body = { content, audience, media: uploaded.map(f => f.id), original: originalId, clientId: clientId.current, version: post?.version };
      setUploading(false);
      const result = post ? await editPost(post._id, body) : await createPost(body);
      committed.current = true;
      onSaved(result);
    } catch (err) {
      if (err.code === 'ERR_CANCELED') setError('Đã hủy upload. Nội dung bài vẫn được giữ để thử lại.');
      else { setError(errorText(err)); if ((!err.response || err.response.status >= 500) && uploaded.every(f => f.id)) setUncertain(true); }
    } finally { setBusy(false); setUploading(false); }
  };
  return <PostDialog title={post ? 'Chỉnh sửa bài viết' : original ? 'Chia sẻ lên bảng tin' : 'Tạo bài viết'} onClose={close}>
    <form onSubmit={submit} className="space-y-4 p-4 sm:p-5">
      <div className="flex items-center gap-3"><Avatar user={user} /><div><p className="mb-1 font-semibold">{nameOf(user)}</p><label className="sr-only" htmlFor="post-audience">Ai có thể xem bài viết</label><select id="post-audience" className="select select-bordered select-sm" value={audience} onChange={e => setAudience(e.target.value)} disabled={busy || uncertain}>{Object.entries(AUDIENCES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div></div>
      <label htmlFor="post-content" className="sr-only">Nội dung bài viết</label>
      <textarea id="post-content" className="textarea w-full resize-y min-h-36 border-base-300 text-base leading-relaxed" placeholder={`${nameOf(user)}, bạn đang nghĩ gì?`} maxLength={10000} value={content} onChange={e => setContent(e.target.value)} disabled={busy || uncertain} />
      <p className="text-right text-xs text-base-content/50">{content.length.toLocaleString('vi-VN')}/10.000</p>
      {original && <div className="rounded-xl border border-base-300 p-4"><p className="font-semibold">Bài viết của {nameOf(original.author)}</p><p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-sm">{original.content || 'Ảnh / video'}</p></div>}
      {files.length > 0 && <ol className="grid grid-cols-2 gap-3">{files.map((file, index) => <li key={file.key || file.id} className="relative overflow-hidden rounded-xl border border-base-300 bg-base-200">
        {file.type === 'video' ? <video src={file.url} className="aspect-square w-full object-contain" controls preload="metadata" /> : <img src={file.url} className="aspect-square w-full object-cover" alt={`Ảnh đính kèm ${index + 1}`} />}
        <div className="flex items-center justify-between gap-1 p-1"><div><Button size="xs" disabled={busy || uncertain || index === 0} onClick={() => move(index, -1)} aria-label={`Chuyển media ${index + 1} lên trước`}><ChevronLeft className="h-4 w-4" /></Button><Button size="xs" disabled={busy || uncertain || index === files.length - 1} onClick={() => move(index, 1)} aria-label={`Chuyển media ${index + 1} ra sau`}><ChevronRight className="h-4 w-4" /></Button></div><Button size="xs" disabled={busy || uncertain} onClick={() => removeFile(index)} aria-label={`Xóa media ${index + 1}`}><X className="h-4 w-4" /></Button></div>
        {busy && !file.existing && <progress className="progress progress-primary block h-1 w-full" value={file.progress} max={100} aria-label={`Upload media ${index + 1}`} />}
      </li>)}</ol>}
      {!originalId && <label className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-base-300 p-3 text-sm ${busy || uncertain ? 'pointer-events-none opacity-50' : ''}`}><span>Thêm ảnh / video <span className="text-base-content/50">({files.length}/10)</span></span><Paperclip className="h-5 w-5 text-primary" /><input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" multiple disabled={busy || uncertain} onChange={selectFiles} /></label>}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      {uncertain && <p role="status" className="text-sm text-base-content/70">Chưa xác nhận được kết quả. Bấm đăng lại với cùng nội dung để kiểm tra, tránh tạo bài trùng.</p>}
      <Button type="submit" variant="primary" className="w-full" disabled={busy || (!content.trim() && !files.length && !originalId)}>{busy ? <><span className="loading loading-spinner loading-xs" /> Đang lưu bài...</> : post ? 'Lưu thay đổi' : uncertain ? 'Đăng lại / kiểm tra kết quả' : 'Đăng bài'}</Button>
      {uploading && <Button className="w-full" onClick={() => abort.current?.abort()}>Hủy upload</Button>}
    </form>
  </PostDialog>;
}

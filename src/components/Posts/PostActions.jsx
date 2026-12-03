import { useCallback, useEffect, useRef, useState } from 'react';
import Button from '../common/Button';
import { toast } from '../common/toastStore';
import { useAuth } from '../../context/AuthContext';
import { useSocketContext } from '../../context/SocketContext';
import useRoomEncryption, { distributeOutboxSenderKey } from '../../hooks/chat/useRoomEncryption';
import { getMyRooms } from '../../api/rooms.api';
import { getPost, reportPost } from '../../api/posts.api';
import { PostDialog, errorText, postLink, nameOf, ListStatus } from './PostShared';
import { messageAad } from '../../crypto';

export function ReportDialog({ postId, commentId, onClose }) {
  const [reason, setReason] = useState('spam');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async event => {
    event.preventDefault(); setBusy(true); setError(null);
    try { await reportPost(postId, { reason, comment: commentId }); toast.success('Đã gửi báo cáo'); onClose(); }
    catch (err) { setError(err); }
    finally { setBusy(false); }
  };
  return <PostDialog title={commentId ? 'Báo cáo bình luận' : 'Báo cáo bài viết'} onClose={onClose}><form onSubmit={submit} className="space-y-4 p-5"><label className="block text-sm">Lý do báo cáo<select className="select select-bordered mt-2 w-full" value={reason} onChange={e => setReason(e.target.value)}>{Object.entries({ spam: 'Spam', scam: 'Lừa đảo', harassment: 'Quấy rối / đe dọa', abuse: 'Nội dung độc hại', other: 'Khác' }).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><p className="text-sm text-base-content/60">Nội dung được chuyển cho quản trị viên xem xét.</p>{error && <p role="alert" className="text-sm text-error">{errorText(error)}</p>}<Button type="submit" variant="primary" className="w-full" disabled={busy}>{busy ? 'Đang gửi...' : 'Gửi báo cáo'}</Button></form></PostDialog>;
}

export function ShareDialog({ post, onClose, onShareFeed }) {
  const [chat, setChat] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(postLink(post._id)); toast.success('Đã sao chép liên kết'); }
    catch { toast.error('Không thể sao chép. Bạn có thể chọn liên kết bên dưới.'); }
  };
  return <PostDialog title="Chia sẻ bài viết" onClose={onClose}><div className="space-y-3 p-5"><p className="text-sm text-base-content/60">Người nhận chỉ xem được nếu có quyền truy cập bài gốc.</p><Button className="w-full justify-start" onClick={onShareFeed}>Chia sẻ lên bảng tin</Button><Button className="w-full justify-start" onClick={() => setChat(true)}>Gửi liên kết vào cuộc trò chuyện</Button><Button className="w-full justify-start" onClick={copy}>Sao chép liên kết</Button><input aria-label="Liên kết bài viết" readOnly value={postLink(post._id)} className="input input-bordered input-sm w-full" onFocus={e => e.target.select()} />{chat && <ShareToChat post={post} />}</div></PostDialog>;
}

function ShareToChat({ post }) {
  const { user } = useAuth();
  const { socket } = useSocketContext();
  const { encryptForRoom } = useRoomEncryption(user._id);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [sending, setSending] = useState(null);
  const [sent, setSent] = useState([]);
  const messages = useRef(new Map());
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try { setRooms(await getMyRooms()); } catch (err) { setError(err); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);
  const roomName = room => room.isDM ? nameOf(room.members.find(m => m._id !== user._id)) : room.name;
  const send = async room => {
    if (sending) return;
    setSending(room._id); setError(null);
    try {
      await getPost(post._id);
      if (!socket?.connected) throw new Error('Mất kết nối. Hãy thử lại khi có mạng.');
      const current = (await getMyRooms()).find(r => r._id === room._id);
      if (!current) throw new Error('Bạn không còn ở cuộc trò chuyện này.');
      let payload = messages.current.get(room._id);
      if (!payload || payload.epoch !== current.senderKeyEpoch) {
        const clientMsgId = payload?.clientMsgId || crypto.randomUUID();
        payload = { ...await encryptForRoom(current, postLink(post._id), { aad: messageAad.message(clientMsgId) }), roomId: room._id, type: 'text', clientMsgId };
        messages.current.set(room._id, payload);
      }
      await distributeOutboxSenderKey(room._id, payload.senderDeviceId, payload.epoch);
      const result = await new Promise((resolve, reject) => socket.timeout(10000).emit('message:send', payload, (err, ack) => err ? reject(new Error('Chưa nhận được xác nhận. Bấm gửi lại để kiểm tra cùng tin nhắn.')) : resolve(ack)));
      if (!result?.success) throw new Error(result?.message || 'Chưa gửi được liên kết');
      setSent(previous => [...previous, room._id]);
    } catch (err) { setError(err); }
    finally { setSending(null); }
  };
  return <section className="border-t border-base-300 pt-4"><label className="sr-only" htmlFor="share-room-search">Tìm cuộc trò chuyện</label><input id="share-room-search" className="input input-bordered input-sm w-full" placeholder="Tìm cuộc trò chuyện..." value={query} onChange={e => setQuery(e.target.value)} /><ListStatus loading={loading} error={error} onRetry={load} empty={!rooms.length}>Chưa có cuộc trò chuyện.</ListStatus><ul className="mt-2 max-h-64 overflow-y-auto">{rooms.filter(r => roomName(r).toLowerCase().includes(query.toLowerCase())).map(room => <li key={room._id} className="flex items-center justify-between gap-3 py-2"><span className="truncate text-sm">{roomName(room)}</span><Button size="sm" disabled={Boolean(sending) || sent.includes(room._id)} onClick={() => send(room)}>{sent.includes(room._id) ? 'Đã gửi' : sending === room._id ? 'Đang gửi...' : 'Gửi'}</Button></li>)}</ul></section>;
}

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  cacheMessages, getCachedMessagesPage, updateCachedMessage, deleteCachedMessage, markCachedMessageDeleted, messageAad,
} from '../../crypto';
import {
  decryptIncomingMessage as decryptIncomingMessageFor,
  decryptReplyToPreview as decryptReplyToPreviewFor,
  decryptPollVotes as decryptPollVotesFor,
  decryptCachedMessages,
} from '../../crypto/messageDecryption';
import { toast } from '../../components/common/toastStore';
import { getOutboxEntries, onOutboxChange, removeOutboxEntry } from '../../storage/outboxStore';

const mergeMessages = (...groups) => [...new Map(groups.flat().map(message => [message._id, message])).values()]
  .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

// Chỉ cho thu hồi tin nhắn trong vòng 24h — khớp RECALL_WINDOW_MS phía server
// (server/src/socket/handlers/message.handler.js), chỉ dùng để không hiện nút Edit quá hạn ở UI.

// Quản lý danh sách tin nhắn: tải/phân trang, giải mã E2EE, socket event message:*/typing:*, react/edit.
export default function useChatMessages(room, user, { emit, on, isConnected }, { bottomRef, containerRef, encryptForRoom }) {
  const [messages, setMessages] = useState([]);
  const [outboxMessages, setOutboxMessages] = useState([]);
  const [hasMore, setHasMore] = useState(true);
  const [typing, setTyping] = useState([]);
  const [replyTo, setReplyTo] = useState(null);
  const unreadWhileHiddenRef = useRef(false);
  const localCursorRef = useRef(null);
  const loadingOlderRef = useRef(false);
  // Mốc đối phương đọc gần nhất (chỉ DM) — khởi tạo từ room (đã tính sẵn server-side), cập nhật live qua 'room:read'.
  const [partnerReadAt, setPartnerReadAt] = useState(room?.partnerReadAt ? new Date(room.partnerReadAt) : null);
  // Tin nhắn tự hủy — id đã hẹn giờ ẩn rồi, tránh đặt setTimeout trùng mỗi lần messages đổi
  const expiryTimersRef = useRef(new Map());
  const typingNamesRef = useRef(new Map());
  const patchCache = (messageId, patch) => updateCachedMessage(user._id, room._id, messageId, patch).catch(() => {});

  // Wrapper gắn roomId hiện tại — logic giải mã thuần túy sống ở crypto/messageDecryption.js (test được độc lập).
  const decryptIncomingMessage = (msg) => decryptIncomingMessageFor(room._id, msg);
  const decryptReplyToPreview = (replyToMsg) => decryptReplyToPreviewFor(room._id, replyToMsg);
  const decryptPollVotes = (pollVotes, pollId) => decryptPollVotesFor(room._id, pollVotes, pollId);
  const processDecryption = (cached) => decryptCachedMessages(user._id, room._id, cached);

  useEffect(() => {
    if (!room) return;
    let active = true;
    let revision = 0;
    const reload = async () => {
      const request = ++revision;
      try {
        const entries = await getOutboxEntries(user._id, room._id);
        const optimistic = await Promise.all(entries.map(async entry => {
          const { text, key } = await decryptIncomingMessageFor(room._id, entry);
          const uncertain = ['timeout', 'unconfirmed', 'send_failed'].includes(entry.reason);
          const withinDedup = entry.attemptedAt && Date.now() - Date.parse(entry.attemptedAt) < 300000;
          return { ...entry, _id: entry.clientMsgId, sender: user, content: text, canRetry: !!key && entry.reason !== 'no_permission' && (!uncertain || withinDedup), outboxStatus: entry.status };
        }));
        if (active && request === revision) setOutboxMessages(optimistic);
      } catch (err) {
        console.error('[Outbox] Không thể tải tin nhắn chờ gửi:', err);
      }
    };
    void reload();
    const off = onOutboxChange(() => { void reload(); });
    return () => { active = false; off(); };
  }, [room, user]);

  useEffect(() => {
    if (!room) return;

    let active = true;
    localCursorRef.current = null;
    getCachedMessagesPage(user._id, room._id, null, 50)
      .then(async page => {
        const decrypted = await processDecryption(page.items);
        if (!active) return;
        localCursorRef.current = page.nextCursor;
        setMessages(decrypted);
        setHasMore(page.hasMore);
        setTimeout(() => bottomRef.current?.scrollIntoView(), 100);
        // Báo "đã đọc" sau khi giải mã xong — không phải lúc fetch ciphertext (xem rooms.service.js).
        emit('room:read', { roomId: room._id });
      })
      .catch(err => {
        console.error('Lỗi khi tải tin nhắn:', err);
        if (active) toast.error('Không thể tải lịch sử tin nhắn trên thiết bị');
      });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  // Tin nhắn tự hủy tự ẩn đúng lúc hết hạn — MongoDB TTL chỉ dọn vật lý phía server, ẩn UI phải tự lo ở client.
  // Timer giữ trong ref, chỉ hủy khi unmount: messages đổi không được làm mất hẹn giờ đã đặt.
  useEffect(() => {
    const timers = expiryTimersRef.current;
    messages.forEach(m => {
      if (!m.expiresAt || timers.has(m._id)) return;
      const msUntilExpiry = new Date(m.expiresAt).getTime() - Date.now();
      const hide = () => {
        setMessages(prev => prev.filter(x => x._id !== m._id));
        deleteCachedMessage(user._id, room._id, m._id).catch(() => {});
      };
      timers.set(m._id, msUntilExpiry <= 0 ? null : setTimeout(hide, msUntilExpiry));
      if (msUntilExpiry <= 0) hide();
    });
  }, [messages, room, user]);

  useEffect(() => {
    const timers = expiryTimersRef.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, []);

  // Tin đến lúc ứng dụng đang ẩn thì báo "đã đọc" khi người dùng quay lại phòng đang mở.
  useEffect(() => {
    if (!room) return undefined;
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !unreadWhileHiddenRef.current) return;
      unreadWhileHiddenRef.current = false;
      emit('room:read', { roomId: room._id });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [room, emit]);

  // Lắng nghe các sự kiện WebSocket liên quan tới danh sách tin nhắn (message:*, typing:*)
  useEffect(() => {
    if (!room) return;

    // Nhận tin nhắn mới — chỉ tự cuộn xuống khi chính mình vừa gửi, tránh giật cuộn khi người khác nhắn.
    const offNew = on('message:new', async (msg) => {
      if (msg.room?.toString() === room._id?.toString()) {
        const { text: decryptedText, key } = await decryptIncomingMessage(msg);
        const replyToMsg = await decryptReplyToPreview(msg.replyTo);
        const pollVotes = msg.type === 'poll' ? await decryptPollVotes(msg.pollVotes, msg._id) : undefined;
        const processedMsg = { ...msg, replyTo: replyToMsg, pollVotes, decryptedText, content: decryptedText, rawContent: msg.content, __key: key };
        setMessages(prev => mergeMessages(prev.filter(item => !msg.clientMsgId || item.clientMsgId !== msg.clientMsgId), [processedMsg]));
        try {
          await cacheMessages(user._id, room._id, [processedMsg]);
          if (msg.clientMsgId && msg.sender?._id?.toString() === user._id?.toString()) {
            await removeOutboxEntry(user._id, msg.clientMsgId);
          }
        } catch (err) {
          console.error('[Outbox] Không thể lưu tin nhắn đã nhận:', err);
        }
        if (msg.sender?._id?.toString() === user._id?.toString()) {
          bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        } else if (document.visibilityState === 'visible') {
          emit('room:read', { roomId: room._id });
        } else {
          unreadWhileHiddenRef.current = true;
        }
      }
    });

    const offDeleted = on('message:deleted', ({ messageId }) => {
      // Trích dẫn ở các tin trả lời cũng phải ẩn nội dung gốc.
      setMessages(prev => prev.map(m => {
        if (m._id === messageId) return { ...m, isDeleted: true };
        return String(m.replyTo?._id) === messageId ? { ...m, replyTo: { ...m.replyTo, isDeleted: true, content: '' } } : m;
      }));
      markCachedMessageDeleted(user._id, room._id, messageId).catch(() => {});
    });

    const offReacted = on('message:reacted', ({ messageId, reactions }) => {
      setMessages(prev =>
        prev.map(m => m._id === messageId ? { ...m, reactions } : m)
      );
      patchCache(messageId, { reactions });
    });

    const offEdited = on('message:edited', async ({ messageId, content, iv, tag, encryptedKeys, scheme, senderDeviceId, epoch, isEdited }) => {
      const { text: decryptedText, key } = await decryptIncomingMessage({ _id: messageId, content, iv, tag, encryptedKeys, scheme, senderDeviceId, epoch, isEdited: true });
      patchCache(messageId, { content: decryptedText, decryptedText, rawContent: content, iv, tag, encryptedKeys, scheme, senderDeviceId, epoch, isEdited });
      setMessages(prev =>
        prev.map(m => m._id === messageId
          ? { ...m, content: decryptedText, decryptedText, rawContent: content, iv, tag, encryptedKeys, scheme, senderDeviceId, epoch, isEdited, __key: key }
          : m)
      );
    });

    const offPollVoted = on('poll:voted', async ({ messageId, pollVotes }) => {
      const decryptedVotes = await decryptPollVotes(pollVotes, messageId);
      setMessages(prev => prev.map(m => m._id === messageId ? { ...m, pollVotes: decryptedVotes } : m));
      patchCache(messageId, { pollVotes: decryptedVotes });
    });

    const offRead = on('room:read', ({ roomId, userId: readerId, readAt }) => {
      if (roomId === room._id && readerId !== user._id) setPartnerReadAt(new Date(readAt));
    });

    const offTypingStart = on('typing:start', ({ userId: uid, username, roomId }) => {
      if (roomId === room._id && uid !== user._id) {
        typingNamesRef.current.set(String(uid), username);
        setTyping([...new Set(typingNamesRef.current.values())]);
      }
    });
    const offTypingStop = on('typing:stop', ({ userId: uid, roomId }) => {
      if (roomId !== room._id) return;
      typingNamesRef.current.delete(String(uid));
      setTyping([...new Set(typingNamesRef.current.values())]);
    });

    return () => {
      offNew(); offDeleted(); offReacted(); offEdited(); offPollVoted(); offRead();
      offTypingStart(); offTypingStop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, user, on, isConnected]);

  const loadMore = async () => {
    const cursor = localCursorRef.current;
    if (!cursor || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    const scroller = containerRef.current;
    const previousHeight = scroller?.scrollHeight;
    try {
      const page = await getCachedMessagesPage(user._id, room._id, cursor, 50);
      const decrypted = await processDecryption(page.items);
      localCursorRef.current = page.nextCursor;
      setMessages(prev => mergeMessages(prev, decrypted));
      setHasMore(page.hasMore);
      if (scroller && previousHeight !== undefined) {
        requestAnimationFrame(() => {
          scroller.scrollTop += scroller.scrollHeight - previousHeight;
        });
      }
    } catch (err) {
      console.error('Lỗi khi tải thêm tin nhắn cũ:', err);
      toast.error('Không thể tải thêm tin nhắn');
    } finally {
      loadingOlderRef.current = false;
    }
  };

  const handleReact = useCallback((messageId, emoji) => {
    emit('message:react', { messageId, emoji });
  }, [emit]);

  const handleTyping = useCallback((isTyping) => {
    emit(isTyping ? 'typing:start' : 'typing:stop', { roomId: room?._id });
  }, [emit, room]);

  const handleEdit = useCallback(async (messageId, newContent) => {
    try {
      const payload = await encryptForRoom(newContent, messageAad.edit(messageId));
      emit('message:edit', { messageId, ...payload });
    } catch (err) {
      console.error('[E2EE] Edit error:', err);
      toast.error('Không thể mã hóa nội dung chỉnh sửa tin nhắn.');
    }
  }, [emit, encryptForRoom]);

  const handlePollVote = useCallback(async (messageId, optionIndex) => {
    try {
      const payload = await encryptForRoom(JSON.stringify({ optionIndex }), messageAad.vote(messageId, user._id));
      emit('poll:vote', { messageId, ...payload }, (response) => {
        if (!response?.success) toast.error(response?.message || 'Không thể bỏ phiếu');
      });
    } catch (err) {
      console.error('[E2EE] Poll vote error:', err);
      toast.error('Không thể mã hóa phiếu bầu');
    }
  }, [emit, encryptForRoom, user]);

  return {
    messages: mergeMessages(messages, outboxMessages.filter(item => item.roomId === room?._id && !messages.some(msg => msg.clientMsgId === item.clientMsgId))), setMessages,
    hasMore, typing, replyTo, setReplyTo,
    processDecryption, loadMore,
    handleReact, handleTyping, handleEdit, handlePollVote,
    partnerReadAt,
  };
}

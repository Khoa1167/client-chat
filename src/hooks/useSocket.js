import { useCallback, useEffect, useRef } from 'react';
import { useSocketContext } from '../context/SocketContext';
import { debugLog } from '../utils/debugLog';
import { addOutboxEntry } from '../storage/outboxStore';

export const useSocket = () => {
  const { socket, isConnected, reconnectFailed, mailboxEmitter, userId } = useSocketContext() || {};
  const pendingQueue = useRef([]);

  useEffect(() => {
    if (isConnected && socket && pendingQueue.current.length > 0) {
      debugLog(`⚡ Socket reconnected — flushing ${pendingQueue.current.length} queued event(s)`);
      pendingQueue.current.forEach(({ event, data }) => {
        socket.emit(event, data);
      });
      pendingQueue.current = [];
    }
  }, [isConnected, socket]);

  // callback (tùy chọn): ack socket.io cho action cần biết kết quả ngay (vd thu hồi tin nhắn) —
  // có callback thì KHÔNG queue khi mất kết nối, báo lỗi ngay thay vì để UI treo chờ.
  const emit = useCallback((event, data, callback) => {
    if (event === 'message:send' && data?.type === 'text' && data.clientMsgId) {
      return addOutboxEntry({
        userId, clientMsgId: data.clientMsgId, roomId: data.roomId,
        content: data.content, iv: data.iv, tag: data.tag, encryptedKeys: data.encryptedKeys,
        scheme: data.scheme, senderDeviceId: data.senderDeviceId, epoch: data.epoch,
        type: data.type, replyTo: data.replyTo, fileName: data.fileName,
        ttlSeconds: data.ttlSeconds, aiActionToken: data.aiActionToken, status: 'pending', retryCount: 0,
        createdAt: new Date().toISOString(),
      });
    }
    if (!socket) {
      debugLog(`⚠️ Socket chưa khởi tạo, không thể emit: ${event}`);
      if (callback) callback({ success: false, message: 'Mất kết nối, vui lòng thử lại' });
      return;
    }
    if (!socket.connected) {
      if (callback) {
        debugLog(`⚠️ Socket chưa kết nối, không thể emit có ack: ${event}`);
        callback({ success: false, message: 'Mất kết nối, vui lòng thử lại' });
        return;
      }
      // Queue lại để gửi khi kết nối xong (chỉ với các event quan trọng)
      debugLog(`⚠️ Socket chưa kết nối, queued: ${event}`);
      pendingQueue.current.push({ event, data });
      return;
    }
    if (callback) {
      socket.emit(event, data, callback);
    } else {
      socket.emit(event, data);
    }
  }, [socket, userId]);

  // Lắng nghe cả sự kiện real-time từ socket lẫn sự kiện mailbox catch-up (phát nội bộ, không qua
  // network) — để các phòng đang mở tự cập nhật khi kéo được tin nhắn nhỡ sau khi mất mạng.
  const on = useCallback((event, handler) => {
    if (!socket) return () => {};
    const fromMailbox = (e) => handler(e.detail);
    socket.on(event, handler);
    mailboxEmitter?.addEventListener(event, fromMailbox);
    return () => {
      socket.off(event, handler);
      mailboxEmitter?.removeEventListener(event, fromMailbox);
    };
  }, [socket, mailboxEmitter]);

  return { emit, on, isConnected: !!isConnected, reconnectFailed: !!reconnectFailed, socketRef: { current: socket } };
};

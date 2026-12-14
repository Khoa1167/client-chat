import { useMemo } from 'react';
import { ChevronDown } from '../icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { MessageCircleIcon } from '@hugeicons/core-free-icons';
import MessageItem from './MessageItem';
import Button from '../common/Button';

export default function MessageList({
  containerRef, onScroll, hasMore, backgroundStyle,
  messages, onReact, onReply, isDM, partnerReadAt, onForwardClick, onEdit, onViewProfile,
  onRetryOutbox,
  canPin, pinnedMessageId, onPinMessage, onUnpinMessage, onPollVote, messageTextColor,
  typing, bottomRef, showScrollBottom, onScrollToBottom,
}) {
  // Tin gốc đã thu hồi thì trích dẫn ở tin trả lời cũng phải ẩn, kể cả với dữ liệu lưu từ trước.
  const deletedIds = useMemo(() => new Set(messages.filter(m => m.isDeleted).map(m => String(m._id))), [messages]);
  return (
    <>
      <div
        ref={containerRef}
        onScroll={onScroll}
        className={`flex-1 overflow-y-auto p-4 flex flex-col gap-2.5 hide-scrollbar ${backgroundStyle ? '' : 'bg-base-100'}`}
        style={backgroundStyle || undefined}
      >
        {hasMore && <p className="self-center mb-4 text-xs text-base-content/50">Cuộn lên để tải tin nhắn cũ</p>}

        <div className="flex flex-col gap-1.5">
          {messages.map((msg, idx) => {
            if (msg.outboxStatus) return (
              <div key={msg.clientMsgId} className="self-end max-w-[min(75vw,26rem)] ml-auto" aria-live="polite">
                <div className="chat-bubble chat-bubble-primary rounded-2xl rounded-br-[4px] px-3.5 py-2 text-sm whitespace-pre-wrap break-words">{msg.content}</div>
                {msg.outboxStatus === 'failed' ? (
                  <button type="button" className="block text-xs text-error mt-1 ml-auto underline disabled:opacity-50" disabled={!msg.canRetry} onClick={() => onRetryOutbox?.(msg)} title={msg.reason || 'Gửi thất bại'}>
                    {msg.canRetry ? 'Gửi thất bại — gửi lại' : msg.reason === 'no_permission' ? 'Không còn quyền gửi trong phòng' : msg.reason === 'unconfirmed' || msg.reason === 'timeout' ? 'Chưa xác nhận đã gửi — kiểm tra lịch sử' : 'Không thể gửi lại trên thiết bị này'}
                  </button>
                ) : <p className="text-xs text-base-content/50 text-right mt-1" role="status">◷ Đang gửi</p>}
              </div>
            );
            return (
              <MessageItem
                key={msg._id}
                message={msg}
                replyToDeleted={deletedIds.has(String(msg.replyTo?._id))}
                onReact={onReact}
                onReply={onReply}
                isGrouped={false}
                isDM={isDM}
                seenAt={isDM && idx === messages.length - 1 ? partnerReadAt : null}
                onForwardClick={onForwardClick}
                onEdit={onEdit}
                onViewProfile={onViewProfile}
                canPin={canPin}
                isPinned={pinnedMessageId === msg._id}
                onPinMessage={onPinMessage}
                onUnpinMessage={onUnpinMessage}
                onPollVote={onPollVote}
                messageTextColor={messageTextColor}
              />
            );
          })}
        </div>

        {typing.length > 0 && (
          <p className="text-[11px] text-base-content/40 italic mt-1 px-4 flex items-center gap-1">
            <HugeiconsIcon icon={MessageCircleIcon} size={13} strokeWidth={1.8} />{typing.join(', ')} đang nhập...
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      {showScrollBottom && (
        <Button
          onClick={onScrollToBottom}
          size="sm" circle className="!bg-base-100 border-base-300 shadow-md absolute bottom-20 right-6 hover:!text-primary z-20 animate-bounce"
          title="Cuộn xuống dưới"
        >
          <ChevronDown className="w-5 h-5" />
        </Button>
      )}
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import Button from '../common/Button';
import Spinner from '../common/Spinner';
import { Mic, Send } from '../icons';
import useBotLLM from '../../hooks/bot/useBotLLM';
import useAiHistoryPersistence from '../../hooks/bot/useAiHistoryPersistence';
import useAssistantActions from '../../hooks/bot/useAssistantActions';
import useAiPermissions from '../../hooks/bot/useAiPermissions';
import useVoiceInput from '../../hooks/bot/useVoiceInput';
import { speak, stopSpeaking } from '../../utils/assistant/tts';
import { USER_COMMAND } from '../../utils/assistant/actionRegistry';
import PendingActionBar from './PendingActionBar';
import VoiceOverlay from './VoiceOverlay';
import { publishDraft } from '../../utils/botDraftBus';
import { toast } from '../common/toastStore';
import { loadAiMemories } from '../../storage/aiHistoryStore';
import { getVoiceConsent } from '../../utils/assistant/aiModeGate';

const createMessage = (role, content, extra = {}) => ({
  id: globalThis.crypto.randomUUID(),
  role,
  content,
  createdAt: new Date().toISOString(),
  ...extra,
});

export default function BotChatPanel({
  assistantName, mode, onClose, onConsentRequired, shareAiConversationHistory, storeAiHistory, syncAiHistory, enableAiMemory, userId, voiceURI,
}) {
  const [messages, setMessages] = useState([]);
  const messagesRef = useRef(messages);
  useEffect(() => { messagesRef.current = messages; });
  const [memories, setMemories] = useState([]);
  const [input, setInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const { generate, status, error } = useBotLLM(onConsentRequired);
  const { catalog, permissions } = useAiPermissions();
  const { runCommand, pending, cancelPending, resetDialog } = useAssistantActions(userId, permissions, catalog);
  const voice = useVoiceInput();
  const cloudVoice = mode === 'hybrid' && getVoiceConsent();
  const listEndRef = useRef(null);
  const {
    conversations, activeConversationId, isHistoryLoading,
    historyError, syncStatus, retryLoad,
    selectConversation, startNewConversation, removeCurrentConversation,
  } = useAiHistoryPersistence({
    userId, storeAiHistory, syncAiHistory, messages, setMessages, onError: toast.error,
  });

  useEffect(() => {
    let active = true;
    if (enableAiMemory) {
      loadAiMemories(userId)
        .then((saved) => { if (active) setMemories(saved); })
        .catch(() => toast.error('Không thể mở bộ nhớ Trợ lý AI'));
    }
    return () => { active = false; };
  }, [enableAiMemory, userId]);

  useEffect(() => stopSpeaking, []);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, status]);

  // Chỉ đọc to khi người dùng ra lệnh bằng giọng; Ivy vừa hỏi lại thì nghe tiếp câu trả lời sau khi đọc xong.
  const speakIf = (voiceInitiated, text, expectReply = false) => {
    if (!voiceInitiated) return;
    if (!text) {
      if (expectReply) listenRef.current();
      return;
    }
    speak(text, voiceURI, expectReply ? () => listenRef.current() : undefined);
  };

  // Câu trả lời được nối vào danh sách hiện tại (không thay cả danh sách) để không xóa mất
  // kết quả action đến cùng lúc.
  const requestReply = async (history, voiceInitiated = false) => {
    const append = (message) => setMessages((current) => [...current, message]);
    if (mode === 'private') {
      // ponytail: chưa có model local (Phần 6) nên chế độ Riêng tư chưa trả lời được câu hỏi tự do.
      const reply = 'Chế độ Riêng tư: mình chưa trả lời được câu hỏi tự do. Bạn có thể chuyển sang Hybrid trong Cài đặt.';
      append(createMessage('assistant', reply));
      speakIf(voiceInitiated, reply);
      return;
    }
    setIsGenerating(true);
    try {
      const reply = await generate(
        history, shareAiConversationHistory, memories.slice(-20).map((memory) => memory.content), assistantName,
      );
      append(createMessage('assistant', reply));
      speakIf(voiceInitiated, reply);
    } catch {
      append(createMessage('assistant', 'Xin lỗi, mình gặp lỗi khi trả lời.', { failed: true }));
    } finally {
      setIsGenerating(false);
    }
  };

  const canSubmit = !isGenerating && !isHistoryLoading && !historyError;

  const submit = async (text, { voiceInitiated = false } = {}) => {
    const userMessage = createMessage('user', text);
    setIsGenerating(true);
    let local;
    try {
      local = await runCommand(text, { origin: USER_COMMAND, tainted: false });
    } finally {
      setIsGenerating(false);
    }
    if (local.handled) {
      setMessages((current) => [
        ...current, userMessage, ...(local.reply ? [createMessage('assistant', local.reply, local.localOnly ? { localOnly: true } : {})] : []),
      ]);
      speakIf(voiceInitiated, local.reply, local.expectReply);
      local.done?.then((reply) => {
        if (!reply) return;
        setMessages((current) => [...current, createMessage('assistant', reply)]);
        speakIf(voiceInitiated, reply);
      });
      return;
    }
    // messagesRef: bản mới nhất, không phải bản trong closure có thể đã cũ (luồng giọng nói chờ tới 15 giây).
    const history = [...messagesRef.current, userMessage];
    setMessages((current) => [...current, userMessage]);
    await requestReply(history, voiceInitiated);
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !canSubmit) return;
    setInput('');
    await submit(text);
  };

  const listenForReply = async () => {
    if (voice.state !== 'idle' || !canSubmit) return;
    stopSpeaking();
    const text = await voice.start();
    if (text) await submit(text, { voiceInitiated: true });
  };
  const listenRef = useRef(listenForReply);
  useEffect(() => { listenRef.current = listenForReply; });

  const handleMic = async (event) => {
    // Chỉ nhận chạm thật của người dùng; chạm lần hai khi đang nghe thì dừng sớm.
    if (!event.nativeEvent?.isTrusted) return;
    if (voice.state === 'listening') { voice.stop(); return; }
    await listenForReply();
  };

  const handleClose = () => {
    voice.cancel();
    stopSpeaking();
    resetDialog();
    onClose();
  };

  const handleRetry = async () => {
    if (isGenerating) return;
    const lastUserIndex = messages.findLastIndex((message) => message.role === 'user');
    if (lastUserIndex < 0) return;
    const history = messages.slice(0, lastUserIndex + 1);
    setMessages(history);
    await requestReply(history);
  };

  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Đã sao chép câu trả lời');
    } catch {
      toast.error('Không thể sao chép câu trả lời');
    }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-base-300">
        <span className="font-semibold text-sm truncate min-w-0">{assistantName}</span>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => startNewConversation().catch(() => toast.error('Không thể tạo cuộc trò chuyện mới'))}
            disabled={isGenerating || messages.length === 0}
          >
            Cuộc trò chuyện mới
          </Button>
          <Button variant="ghost" size="xs" circle onClick={handleClose} aria-label={`Đóng ${assistantName}`}>✕</Button>
        </div>
      </div>

      {syncAiHistory && conversations.length > 0 ? (
        <div className="flex items-center gap-1 px-2 py-1 border-b border-base-300">
          <label htmlFor="ai-conversation" className="sr-only">{`Lịch sử ${assistantName}`}</label>
          <select
            id="ai-conversation"
            className="select select-xs select-bordered min-w-0 flex-1"
            value={activeConversationId || ''}
            disabled={isGenerating || isHistoryLoading}
            onChange={(event) => {
              const action = event.target.value
                ? selectConversation(event.target.value)
                : startNewConversation();
              action.catch(() => toast.error('Không thể mở cuộc trò chuyện'));
            }}
          >
            <option value="">Cuộc trò chuyện mới</option>
            {conversations.map((conversation) => (
              <option key={conversation.id} value={conversation.id}>
                {new Date(conversation.lastMessageAt).toLocaleString('vi-VN')}
              </option>
            ))}
          </select>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => removeCurrentConversation().catch(() => toast.error('Không thể xóa cuộc trò chuyện'))}
            disabled={!activeConversationId || isGenerating}
          >
            Xóa
          </Button>
        </div>
      ) : null}

      {syncAiHistory && syncStatus !== 'idle' ? (
        <div className={`px-3 py-1 text-[10px] border-b border-base-300 ${syncStatus === 'error' ? 'text-error' : 'text-base-content/50'}`} role="status">
          {syncStatus === 'syncing' && 'Đang đồng bộ lịch sử...'}
          {syncStatus === 'synced' && 'Lịch sử đã được đồng bộ'}
          {syncStatus === 'error' && 'Chưa thể đồng bộ lịch sử; sẽ thử lại khi có mạng'}
        </div>
      ) : null}

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2" aria-live="polite" aria-busy={isGenerating || isHistoryLoading}>
        {isHistoryLoading && (
          <div className="text-xs text-base-content/50 text-center">Đang tải lịch sử...</div>
        )}
        {historyError && (
          <div className="text-xs text-error text-center">
            Không thể tải lịch sử.{' '}
            <button type="button" className="underline" onClick={retryLoad}>Thử lại</button>
          </div>
        )}
        {messages.length === 0 && (
          <p className="text-xs text-base-content/50 text-center mt-4">Hỏi mình bất cứ điều gì</p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`chat ${m.role === 'user' ? 'chat-end' : 'chat-start'}`}>
            <div className="chat-bubble text-sm whitespace-pre-line break-words">
              {m.content}
              {m.role === 'assistant' && (
                <span className="flex gap-2 mt-1">
                  <button
                    type="button"
                    onClick={() => publishDraft(m.content)}
                    className="text-[10px] underline opacity-70 hover:opacity-100"
                  >
                    Chèn vào ô chat
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(m.content)}
                    className="text-[10px] underline opacity-70 hover:opacity-100"
                  >
                    Sao chép
                  </button>
                </span>
              )}
            </div>
          </div>
        ))}
        {status === 'loading' && (
          <div className="text-xs text-base-content/50 text-center">
            Đang trả lời...
          </div>
        )}
        {status === 'error' && (
          <div className="text-xs text-error text-center">
            {error}{' '}
            <button type="button" className="underline" onClick={handleRetry}>Thử lại</button>
          </div>
        )}
        <div ref={listEndRef} />
      </div>

      <PendingActionBar pending={pending} onCancel={cancelPending} />
      <VoiceOverlay state={voice.state} level={voice.level} partial={voice.partial} mode={mode} onCancel={voice.cancel} />
      {voice.error && <p role="alert" className="px-3 py-1 text-xs text-error">{voice.error}</p>}

      <div className="flex items-center gap-1 p-2 border-t border-base-300">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Nhập câu hỏi..."
          rows={1}
          maxLength={4000}
          className="textarea textarea-sm textarea-bordered min-h-8 max-h-24 flex-1 resize-none"
          disabled={isGenerating || isHistoryLoading || historyError}
          aria-label={`Câu hỏi cho ${assistantName}`}
        />
        {/* ponytail: nhận dạng trên máy (Whisper) đang lỗi nên chỉ hiện mic khi dùng được nhận dạng cloud; bỏ điều kiện khi Whisper chạy lại. */}
        {cloudVoice && (
          <Button
            variant="ghost"
            size="sm"
            circle
            onClick={handleMic}
            disabled={voice.state === 'transcribing' || (voice.state === 'idle' && !canSubmit)}
            aria-label={voice.state === 'listening' ? 'Dừng nghe' : `Nói với ${assistantName}`}
            aria-pressed={voice.state === 'listening'}
          >
            <Mic className="w-4 h-4" />
          </Button>
        )}
        <Button variant="primary" size="sm" circle onClick={handleSend} disabled={!canSubmit || !input.trim()}>
          {isGenerating ? <Spinner size="xs" /> : <Send className="w-4 h-4" />}
        </Button>
      </div>
    </div>
  );
}

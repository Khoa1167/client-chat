import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { sendAiChat } from '../../api/ai.api';

// Luôn bắt đầu context bằng lượt user và chừa dưới giới hạn 30 message của server.
const MAX_CONTEXT_MESSAGES = 29;

export default function useBotLLM(onConsentRequired) {
  const navigate = useNavigate();
  const [status, setStatus] = useState('idle'); // idle | loading | ready | error
  const [error, setError] = useState(null);
  const requestRef = useRef(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  const generate = useCallback(async (history, shareAiConversationHistory, memories = [], assistantName) => {
    setStatus('loading');
    setError(null);
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const validHistory = history.filter((message) => !message.failed);
      const context = shareAiConversationHistory ? validHistory.slice(-MAX_CONTEXT_MESSAGES) : validHistory.slice(-1);
      const data = await sendAiChat(context, memories, controller.signal, assistantName);
      setStatus('ready');
      return data.reply;
    } catch (err) {
      setStatus('error');
      setError(err.response?.data?.message || 'Không thể kết nối trợ lý AI');
      if ([
        'AI_CONSENT_REQUIRED', 'AI_HISTORY_CONSENT_REQUIRED', 'AI_MEMORY_CONSENT_REQUIRED',
        'AI_HISTORY_SYNC_REQUIRED', 'AI_POLICY_UNAVAILABLE',
      ].includes(err.response?.data?.code)) {
        onConsentRequired?.();
        navigate('/settings?tab=ai');
      }
      throw err;
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }, [navigate, onConsentRequired]);

  return { generate, status, error };
}

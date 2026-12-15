import { useCallback, useEffect, useRef, useState } from 'react';
import { getDevices } from '../../api/auth.api';
import {
  createAiConversation, deleteAiConversation, listAiConversations, listAiMessages, saveAiMessage,
} from '../../api/ai.api';
import {
  createAiConversationMaterial, decryptAiMessage, encryptAiMessage, getAiConversationKey, hasAiConversationKey,
} from '../../crypto/aiConversationCrypto';
import { clearAiHistory, loadAiHistory, saveAiHistory } from '../../storage/aiHistoryStore';

const normalizeMessages = (messages) => messages.map((message) => ({
  ...message,
  id: message.id || globalThis.crypto.randomUUID(),
  createdAt: message.createdAt || new Date().toISOString(),
}));

export default function useAiHistoryPersistence({
  userId, storeAiHistory, syncAiHistory, messages, setMessages, onError,
}) {
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [isHistoryLoading, setIsHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(false);
  const [syncStatus, setSyncStatus] = useState('idle');
  const [reloadToken, setReloadToken] = useState(0);
  const [syncRetryToken, setSyncRetryToken] = useState(0);
  const activeConversationRef = useRef(null);
  const conversationKeyRef = useRef(null);
  const syncedIdsRef = useRef(new Set());
  const loadedForRef = useRef(null);
  const syncQueueRef = useRef(Promise.resolve());
  const localQueueRef = useRef(Promise.resolve());
  const reportError = useCallback((error) => {
    onError(error?.response?.data?.message || error?.message || 'Không thể lưu lịch sử Trợ lý AI');
  }, [onError]);

  const loadRemoteConversation = useCallback(async (conversation) => {
    const key = await getAiConversationKey(conversation);
    let cursor;
    let encryptedMessages = [];
    do {
      const page = await listAiMessages(conversation.id, cursor);
      encryptedMessages = [...page.items, ...encryptedMessages].slice(-200);
      cursor = encryptedMessages.length < 200 ? page.nextCursor : null;
    } while (cursor);
    const saved = await Promise.all(encryptedMessages.map((message) => decryptAiMessage(message, key)));
    activeConversationRef.current = conversation;
    conversationKeyRef.current = key;
    syncedIdsRef.current = new Set(saved.map((message) => message.id));
    setActiveConversationId(conversation.id);
    setMessages(saved);
    loadedForRef.current = userId;
  }, [setMessages, userId]);

  useEffect(() => {
    let active = true;
    loadedForRef.current = null;
    (async () => {
      if (syncAiHistory) {
        const remote = (await listAiConversations()).filter(hasAiConversationKey);
        if (!active) return;
        setConversations(remote);
        if (remote[0]) {
          await loadRemoteConversation(remote[0]);
          return;
        }
      }
      const saved = storeAiHistory ? normalizeMessages(await loadAiHistory(userId)) : [];
      if (!active) return;
      setMessages(saved);
      loadedForRef.current = userId;
      setHistoryError(false);
    })().catch((error) => {
      if (!active) return;
      setHistoryError(true);
      reportError(error);
    }).finally(() => { if (active) setIsHistoryLoading(false); });
    return () => { active = false; };
  }, [loadRemoteConversation, reloadToken, reportError, storeAiHistory, syncAiHistory, userId, setMessages]);

  useEffect(() => {
    if (!syncAiHistory) return undefined;
    const retry = () => {
      if (historyError) {
        setHistoryError(false);
        setIsHistoryLoading(true);
        setReloadToken((value) => value + 1);
      } else setSyncRetryToken((value) => value + 1);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [historyError, syncAiHistory]);

  useEffect(() => {
    if (loadedForRef.current !== userId) return;
    if (storeAiHistory) {
      localQueueRef.current = localQueueRef.current
        .then(() => saveAiHistory(userId, messages))
        .catch(reportError);
    }
    if (!syncAiHistory || messages.length === 0) return;

    syncQueueRef.current = syncQueueRef.current.then(async () => {
      setSyncStatus('syncing');
      let conversation = activeConversationRef.current;
      let key = conversationKeyRef.current;
      if (!conversation) {
        const material = await createAiConversationMaterial(await getDevices());
        conversation = await createAiConversation({
          clientConversationId: material.clientConversationId,
          keyEnvelopes: material.keyEnvelopes,
        });
        key = material.key;
        activeConversationRef.current = conversation;
        conversationKeyRef.current = key;
        setActiveConversationId(conversation.id);
        setConversations((current) => [conversation, ...current]);
      }
      for (const message of messages) {
        if (message.failed || message.localOnly || syncedIdsRef.current.has(message.id)) continue;
        await saveAiMessage(conversation.id, await encryptAiMessage(message, key));
        syncedIdsRef.current.add(message.id);
      }
      setSyncStatus('synced');
    }).catch((error) => {
      setSyncStatus('error');
      reportError(error);
    });
  }, [messages, reportError, storeAiHistory, syncAiHistory, syncRetryToken, userId]);

  const startNewConversation = useCallback(async () => {
    await syncQueueRef.current;
    activeConversationRef.current = null;
    conversationKeyRef.current = null;
    syncedIdsRef.current = new Set();
    setActiveConversationId(null);
    setMessages([]);
    if (storeAiHistory) await clearAiHistory(userId);
  }, [setMessages, storeAiHistory, userId]);

  const selectConversation = useCallback(async (conversationId) => {
    const conversation = conversations.find((item) => item.id === conversationId);
    if (conversation) {
      setIsHistoryLoading(true);
      try {
        await syncQueueRef.current;
        await loadRemoteConversation(conversation);
      }
      finally { setIsHistoryLoading(false); }
    }
  }, [conversations, loadRemoteConversation]);

  const removeCurrentConversation = useCallback(async () => {
    await syncQueueRef.current;
    if (activeConversationId) await deleteAiConversation(activeConversationId);
    setConversations((current) => current.filter((item) => item.id !== activeConversationId));
    await startNewConversation();
  }, [activeConversationId, startNewConversation]);

  return {
    conversations, activeConversationId, isHistoryLoading, historyError, syncStatus,
    retryLoad: () => {
      setHistoryError(false);
      setIsHistoryLoading(true);
      setReloadToken((value) => value + 1);
    },
    selectConversation, startNewConversation, removeCurrentConversation,
  };
}

import api from './client';
import { assertCloudVoiceAllowed, assertGeminiAllowed } from '../utils/assistant/aiModeGate';

export const getAiSettings = () =>
  api.get('/ai/settings').then(res => res.data);

export const updateAiSettings = (settings) =>
  api.put('/ai/settings', settings).then(res => res.data);

// wavBytes: WAV 16 kHz mono (tối đa 1 MB); trả về { text }.
export const transcribeAudio = (wavBytes, signal) => {
  assertCloudVoiceAllowed();
  return api.post('/ai/transcribe', new Blob([wavBytes], { type: 'audio/wav' }), {
    headers: { 'Content-Type': 'audio/wav' }, signal,
  }).then(res => res.data);
};

export const sendAiChat = (history, memories, signal, assistantName) => {
  assertGeminiAllowed();
  return api.post('/ai/chat', { history, memories, assistantName }, { signal }).then(res => res.data);
};

export const listAiConversations = () =>
  api.get('/ai/conversations').then(res => res.data);

export const createAiConversation = (payload) =>
  api.post('/ai/conversations', payload).then(res => res.data);

export const listAiMessages = (conversationId, cursor) =>
  api.get(`/ai/conversations/${conversationId}/messages`, { params: cursor ? { cursor } : undefined }).then(res => res.data);

export const saveAiMessage = (conversationId, payload) =>
  api.post(`/ai/conversations/${conversationId}/messages`, payload).then(res => res.data);

export const deleteAiConversation = (conversationId) =>
  api.delete(`/ai/conversations/${conversationId}`);

export const deleteAllAiHistory = () => api.delete('/ai/conversations');

export const getAiCapabilities = () => api.get('/ai/capabilities').then(res => res.data.capabilities);

export const getAiPermissions = () => api.get('/ai/permissions').then(res => res.data.permissions);

// proof ({ code } hoặc { stepUpChallengeToken }) bắt buộc khi bật quyền cấp 2.
export const updateAiPermissions = (permissions, proof) => api.put('/ai/permissions', { permissions, proof }).then(res => res.data.permissions);

// Trả về { allowed, reason?, token? } cho action cấp 2 (gửi tin, gọi điện) của trợ lý.
export const authorizeAiAction = (payload) => api.post('/ai/actions/authorize', payload).then(res => res.data);

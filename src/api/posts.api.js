import axios from 'axios';
import api from './client';

export const listPosts = params => api.get('/posts', { params }).then(r => r.data);
export const resolvePosts = (ids, filters = {}) => api.get('/posts/resolve', { params: { ...filters, ids: ids.join(',') } }).then(r => r.data);
export const getPost = id => api.get(`/posts/${id}`).then(r => r.data);
export const getPostProfile = id => api.get(`/posts/profiles/${id}`).then(r => r.data);
export const createPost = body => api.post('/posts', body).then(r => r.data);
export const editPost = (id, body) => api.patch(`/posts/${id}`, body).then(r => r.data);
export const deletePost = id => api.delete(`/posts/${id}`);
export const setPostState = (id, body) => api.put(`/posts/${id}/state`, body).then(r => r.data);
export const listComments = (id, params) => api.get(`/posts/${id}/comments`, { params }).then(r => r.data);
export const getComment = (id, comment) => api.get(`/posts/${id}/comments/${comment}`).then(r => r.data);
export const createComment = (id, body) => api.post(`/posts/${id}/comments`, body).then(r => r.data);
export const updateComment = (id, comment, body) => api.patch(`/posts/${id}/comments/${comment}`, body).then(r => r.data);
export const deleteComment = (id, comment) => api.delete(`/posts/${id}/comments/${comment}`);
export const reactToPost = (id, kind, comment) => api.put(`/posts/${id}/${comment ? `comments/${comment}/` : ''}reaction`, { kind }).then(r => r.data);
export const listReactions = (id, params) => api.get(`/posts/${id}/reactions`, { params }).then(r => r.data);
export const reportPost = (id, body) => api.post(`/posts/${id}/reports`, body).then(r => r.data);
export const listPostReports = params => api.get('/posts/reports', { params }).then(r => r.data);
export const resolvePostReport = (id, status) => api.patch(`/posts/reports/${id}`, { status }).then(r => r.data);
export const discardPostMedia = id => api.delete(`/posts/media/${id}`);
export const postMediaUrl = id => `${(api.defaults.baseURL || '/api').replace(/\/$/, '')}/posts/media/${id}`;
export async function uploadPostMedia(file, { signal, onProgress }) {
  const reservation = await api.post('/posts/media', { mime: file.type, size: file.size }, { signal }).then(r => r.data);
  try {
    await axios.put(reservation.uploadUrl, file, { signal, withCredentials: false, headers: { 'Content-Type': file.type, 'If-None-Match': '*' }, onUploadProgress: event => onProgress(Math.round((event.loaded / file.size) * 100)) });
    return await api.post(`/posts/media/${reservation.id}/complete`, {}, { signal }).then(r => r.data);
  } catch (err) {
    await discardPostMedia(reservation.id).catch(() => {});
    throw err;
  }
}

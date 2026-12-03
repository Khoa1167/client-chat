import api from './client';

// params: { q, page }
export const listUsers = (params) =>
  api.get('/admin/users', { params }).then(res => res.data);

export const banUser = (userId) =>
  api.post(`/admin/users/${userId}/ban`).then(res => res.data);

export const unbanUser = (userId) =>
  api.post(`/admin/users/${userId}/unban`).then(res => res.data);

// days: 7 | 30 | 90
export const getAdminStats = (days) =>
  api.get('/admin/stats', { params: { days } }).then(res => res.data);

// params: { q, page } — phòng nhóm công khai, chỉ xem
export const listPublicRooms = (params) =>
  api.get('/admin/rooms', { params }).then(res => res.data);

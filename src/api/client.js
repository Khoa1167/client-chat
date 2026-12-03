import axios from 'axios';
import { getCookie } from '../utils/cookie';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true, // gửi kèm cookie token (httpOnly) + csrf_token
  timeout: 20000, // tránh request treo vô hạn khi mạng chập chờn/server không phản hồi
});

// Token CSRF server trả qua header; native/khác origin không đọc được cookie bằng document.cookie.
let csrfFromHeader = null;
const rememberCsrf = (headers) => {
  const token = headers?.['x-csrf-token'];
  if (token) csrfFromHeader = token;
};

api.interceptors.request.use((config) => {
  const csrfToken = csrfFromHeader || getCookie('csrf_token');
  if (csrfToken) config.headers['X-CSRF-Token'] = csrfToken;
  return config;
});

api.interceptors.response.use(
  (res) => { rememberCsrf(res.headers); return res; },
  (err) => {
    rememberCsrf(err.response?.headers);
    // /auth/me: 401 là bình thường lúc check đăng nhập khi mở app — redirect ở đây sẽ lặp vô hạn.
    const url = err.config?.url || '';
    const isAuthCheck = url.includes('/auth/login') || url.includes('/auth/me');
    if (!isAuthCheck && err.response?.status === 401) {
      window.location.href = '/login';
    } else if (!isAuthCheck && err.response?.data?.code === 'ACCOUNT_BANNED') {
      window.location.href = '/login?banned=1';
    }
    return Promise.reject(err);
  }
);

export default api;

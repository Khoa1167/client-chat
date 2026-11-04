// Lưu hồ sơ trợ lý (tên, VRM tùy chỉnh) cục bộ theo userId và báo thay đổi cho widget.
const DB_NAME = 'ChatAppBot';
const STORE_NAME = 'profile';
const CHANGE_EVENT = 'bot-profile-changed';

const openDB = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'userId' });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const notify = (userId) => {
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { userId: String(userId) } }));
};

export const subscribeBotProfile = (userId, listener) => {
  const handler = (event) => { if (event.detail?.userId === String(userId)) listener(); };
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
};

export async function loadBotProfile(userId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(String(userId));
    request.onsuccess = () => { db.close(); resolve(request.result || null); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}

// silent: không báo thay đổi (dùng cho nhật ký, tránh nạp lại avatar).
export async function saveBotProfile(userId, patch, { silent = false } = {}) {
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(String(userId));
    request.onsuccess = () => store.put({ ...request.result, ...patch, userId: String(userId) });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
  if (!silent) notify(userId);
}

export async function clearBotProfile(userId) {
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(String(userId));
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
  notify(userId);
}

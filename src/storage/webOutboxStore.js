const openDB = () => new Promise((resolve, reject) => {
  const request = indexedDB.open('ChatAppOutbox', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('outbox', { keyPath: 'clientMsgId' });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const transact = async (mode, work) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', mode);
    const request = work(tx.objectStore('outbox'));
    tx.oncomplete = () => { db.close(); resolve(request?.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
};

export const addOutboxEntry = entry => transact('readwrite', store => store.put(entry));
export const getOutboxEntries = async (userId, roomId) =>
  (await transact('readonly', store => store.getAll()))
    .filter(entry => entry.userId === userId && (!roomId || entry.roomId === roomId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.clientMsgId.localeCompare(b.clientMsgId));
export const removeOutboxEntry = async (userId, clientMsgId) => transact('readwrite', store => {
  const request = store.get(clientMsgId);
  request.onsuccess = () => { if (request.result?.userId === userId) store.delete(clientMsgId); };
});
export const updateOutboxStatus = async (userId, clientMsgId, status, reason, retryCount, attemptedAt) => transact('readwrite', store => {
  const request = store.get(clientMsgId);
  request.onsuccess = () => {
    if (request.result?.userId === userId) store.put({ ...request.result, status, reason, retryCount, attemptedAt: request.result.attemptedAt || attemptedAt });
  };
});

export const clearUserOutbox = async (userId) => transact('readwrite', store => {
  const request = store.openCursor();
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;
    if (cursor.value?.userId === userId) cursor.delete();
    cursor.continue();
  };
});

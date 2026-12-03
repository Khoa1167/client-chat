import { getPrivateKey, storePrivateKey } from './deviceKeys.js';
import { generateCacheKey, openCacheRecord, sealCacheRecord } from './cacheRecordCrypto.js';

const DB_NAME = 'ChatAppMessages';
const STORE_NAME = 'messages';
const CACHE_KEY_ID = 'message_cache_key';

// Version 6: bản ghi chỉ chứa bản mã (iv, data); cache plaintext cũ bị xóa khi nâng cấp.
const openDB = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 6);
  request.onupgradeneeded = (event) => {
    const db = request.result;
    const store = db.objectStoreNames.contains(STORE_NAME)
      ? request.transaction.objectStore(STORE_NAME)
      : db.createObjectStore(STORE_NAME, { keyPath: 'id' });
    if (event.oldVersion > 0 && event.oldVersion < 6) store.clear();
    if (!store.indexNames.contains('byUserRoom')) store.createIndex('byUserRoom', ['userId', 'roomId']);
    if (!store.indexNames.contains('byUser')) store.createIndex('byUser', 'userId');
    if (!store.indexNames.contains('byUserId')) store.createIndex('byUserId', ['userId', 'id']);
    if (!store.indexNames.contains('byUserRoomCreatedId')) {
      store.createIndex('byUserRoomCreatedId', ['userId', 'roomId', 'createdAt', 'id']);
    }
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

// Chạy 1 transaction, trả kết quả của request cuối (nếu có) khi transaction hoàn tất.
const transact = async (mode, work) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    let result;
    work(tx.objectStore(STORE_NAME), (value) => { result = value; });
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
};

// Khóa cache AES-GCM không xuất được, theo tài khoản; logout xóa khóa (clearUserCryptoData) nên cache cũ thành vô dụng.
const cacheKeyPromises = new Map();
const getCacheKey = (userId) => {
  if (!cacheKeyPromises.has(userId)) {
    cacheKeyPromises.set(userId, (async () => {
      const existing = await getPrivateKey(CACHE_KEY_ID);
      if (existing) return existing;
      const key = await generateCacheKey();
      await storePrivateKey(CACHE_KEY_ID, key);
      return key;
    })().catch((error) => { cacheKeyPromises.delete(userId); throw error; }));
  }
  return cacheKeyPromises.get(userId);
};

// Ghi cache tuần tự: thao tác crypto nằm giữa đọc và ghi (khác transaction) nên không được chạy chồng nhau.
let writeQueue = Promise.resolve();
const serialized = (task) => {
  const run = writeQueue.then(task);
  writeQueue = run.catch(() => {});
  return run;
};

const cacheId = (userId, roomId, messageId) => `${userId}:${roomId}:${messageId}`;
const withoutKey = (message) => Object.fromEntries(Object.entries(message).filter(([key]) => key !== '__key'));

async function sealRecord(userId, roomId, message) {
  const id = cacheId(userId, roomId, message._id);
  const sealed = await sealCacheRecord(await getCacheKey(userId), id, withoutKey(message));
  return { id, userId, roomId, createdAt: message.createdAt || new Date().toISOString(), ...sealed };
}

// Giải mã đầy đủ các bản ghi; bản ghi không mở được (khóa đã mất/hỏng) bị bỏ qua và xóa.
async function openRecords(userId, records) {
  if (!records.length) return [];
  const key = await getCacheKey(userId);
  const opened = await Promise.all(records.map(async (record) => {
    try { return await openCacheRecord(key, record.id, record); } catch { return null; }
  }));
  const broken = records.filter((_, index) => !opened[index]).map((record) => record.id);
  if (broken.length) transact('readwrite', (store) => broken.forEach((id) => store.delete(id))).catch(() => {});
  return opened.filter(Boolean);
}

const putRecords = (records) => transact('readwrite', (store) => records.forEach((record) => store.put(record)));

export const cacheMessages = (userId, roomId, messages) => serialized(async () => {
  const records = await Promise.all(messages.filter((message) => message?._id).map((message) => sealRecord(userId, roomId, message)));
  if (records.length) await putRecords(records);
});

export const getCachedMessages = async (userId, roomId) => {
  const records = await transact('readonly', (store, done) => {
    const request = store.index('byUserRoom').getAll(IDBKeyRange.only([userId, roomId]));
    request.onsuccess = () => done(request.result);
  });
  return (await openRecords(userId, records)).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
};

export const getCachedMessagesPage = async (userId, roomId, cursor, limit = 50) => {
  const pageSize = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const lower = [userId, roomId, '', ''];
  const upper = cursor
    ? [userId, roomId, cursor.createdAt, cursor.id]
    : [userId, roomId, '￿', '￿'];
  const range = IDBKeyRange.bound(lower, upper, false, Boolean(cursor));

  const records = await transact('readonly', (store, done) => {
    const found = [];
    const request = store.index('byUserRoomCreatedId').openCursor(range, 'prev');
    request.onsuccess = () => {
      const current = request.result;
      if (current && found.length <= pageSize) {
        found.push(current.value);
        current.continue();
      } else {
        done(found);
      }
    };
  });
  const page = records.slice(0, pageSize);
  const oldest = page.at(-1);
  return {
    items: await openRecords(userId, page.reverse()),
    hasMore: records.length > pageSize,
    nextCursor: records.length > pageSize && oldest ? { createdAt: oldest.createdAt, id: oldest.id } : null,
  };
};

export const getAllCachedMessages = async (userId) => {
  const records = await transact('readonly', (store, done) => {
    const request = store.index('byUser').getAll(IDBKeyRange.only(userId));
    request.onsuccess = () => done(request.result);
  });
  return openRecords(userId, records);
};

export const getAllCachedMessagesPage = async (userId, cursor, limit = 100) => {
  const pageSize = Math.min(Math.max(Number(limit) || 100, 1), 100);
  const lower = cursor ? [userId, cursor.id] : [userId, ''];
  const range = IDBKeyRange.bound(lower, [userId, '￿'], Boolean(cursor), false);
  const records = await transact('readonly', (store, done) => {
    const found = [];
    const request = store.index('byUserId').openCursor(range);
    request.onsuccess = () => {
      const current = request.result;
      if (current && found.length < pageSize) {
        found.push(current.value);
        current.continue();
      } else {
        done(found);
      }
    };
  });
  const last = records.at(-1);
  return {
    items: await openRecords(userId, records),
    nextCursor: records.length === pageSize && last ? { id: last.id } : null,
  };
};

// Đọc nhiều bản ghi theo id; Map được điền đầy trước khi transaction hoàn tất.
const getRecords = (ids) => transact('readonly', (store, done) => {
  const found = new Map();
  done(found);
  ids.forEach((id) => {
    const request = store.get(id);
    request.onsuccess = () => { if (request.result) found.set(id, request.result); };
  });
});

export const mergeCachedMessages = (userId, roomId, messages) => serialized(async () => {
  const incoming = messages.filter((message) => message?._id);
  if (!incoming.length) return;
  const existing = await getRecords(incoming.map((message) => cacheId(userId, roomId, message._id)));
  const key = await getCacheKey(userId);
  const records = [];
  for (const message of incoming) {
    const record = existing.get(cacheId(userId, roomId, message._id));
    const current = record ? await openCacheRecord(key, record.id, record).catch(() => null) : null;
    if (current && new Date(current.updatedAt || current.createdAt) > new Date(message.updatedAt || message.createdAt)) continue;
    records.push(await sealRecord(userId, roomId, message));
  }
  if (records.length) await putRecords(records);
});

export const updateCachedMessage = (userId, roomId, messageId, patch) => serialized(async () => {
  const id = cacheId(userId, roomId, messageId);
  const record = (await getRecords([id])).get(id);
  if (!record) return;
  const current = await openCacheRecord(await getCacheKey(userId), id, record).catch(() => null);
  if (!current) return;
  await putRecords([await sealRecord(userId, roomId, { ...current, ...patch, _id: messageId })]);
});

export const deleteCachedMessage = (userId, roomId, messageId) =>
  transact('readwrite', (store) => store.delete(cacheId(userId, roomId, messageId)));

// Xóa toàn bộ tin nhắn đã cache của 1 tài khoản (khi đăng xuất).
export const clearUserMessages = async (userId) => {
  cacheKeyPromises.delete(userId);
  await transact('readwrite', (store) => {
    const request = store.index('byUser').openKeyCursor(IDBKeyRange.only(userId));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      store.delete(cursor.primaryKey);
      cursor.continue();
    };
  });
};

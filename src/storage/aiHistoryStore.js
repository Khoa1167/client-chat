import { getPrivateKey, storePrivateKey } from '../crypto/deviceKeys.js';
import {
  createAiHistoryKey, decryptAiHistory, decryptAiPayload, encryptAiHistory, encryptAiPayload,
} from '../crypto/aiHistoryCrypto.js';

const DB_NAME = 'ChatAppAi';
const STORE_NAME = 'history';
const MEMORY_STORE_NAME = 'memory';
const KEY_NAME = 'ai_history_local';
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_MESSAGES = 200;

const openDB = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 2);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'userId' });
    if (!db.objectStoreNames.contains(MEMORY_STORE_NAME)) db.createObjectStore(MEMORY_STORE_NAME, { keyPath: 'userId' });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const getKey = async () => {
  let key = await getPrivateKey(KEY_NAME);
  if (!key) {
    key = await createAiHistoryKey();
    await storePrivateKey(KEY_NAME, key);
  }
  return key;
};

const readRecord = async (storeName, userId) => {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const request = tx.objectStore(storeName).get(String(userId));
    request.onsuccess = () => { db.close(); resolve(request.result || null); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
};

export async function loadAiHistory(userId) {
  const record = await readRecord(STORE_NAME, userId);
  if (!record) return [];
  if (Date.now() - new Date(record.updatedAt).getTime() > RETENTION_MS) {
    await clearAiHistory(userId);
    return [];
  }
  const cutoff = Date.now() - RETENTION_MS;
  return (await decryptAiHistory(record, await getKey()))
    .filter((message) => new Date(message.createdAt || record.updatedAt).getTime() > cutoff)
    .slice(-MAX_MESSAGES);
}

export async function saveAiHistory(userId, messages) {
  const cutoff = Date.now() - RETENTION_MS;
  const retained = messages
    .filter((message) => new Date(message.createdAt || Date.now()).getTime() > cutoff)
    .slice(-MAX_MESSAGES);
  const encrypted = await encryptAiHistory(retained, await getKey());
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      userId: String(userId),
      ...encrypted,
      updatedAt: new Date().toISOString(),
    });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function clearAiHistory(userId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(String(userId));
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function loadAiMemories(userId) {
  const record = await readRecord(MEMORY_STORE_NAME, userId);
  if (!record) return [];
  const memories = await decryptAiPayload(record, await getKey());
  if (!Array.isArray(memories) || memories.some((memory) => (
    typeof memory?.id !== 'string' || typeof memory.content !== 'string'
    || !memory.content || memory.content.length > 500
  ))) throw new Error('Bộ nhớ Trợ lý AI không hợp lệ');
  return memories.slice(-50);
}

export async function saveAiMemories(userId, memories) {
  const encrypted = await encryptAiPayload(memories.slice(-50), await getKey());
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEMORY_STORE_NAME, 'readwrite');
    tx.objectStore(MEMORY_STORE_NAME).put({ userId: String(userId), ...encrypted, updatedAt: new Date().toISOString() });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function clearAiMemories(userId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEMORY_STORE_NAME, 'readwrite');
    tx.objectStore(MEMORY_STORE_NAME).delete(String(userId));
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

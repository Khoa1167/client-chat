import { CapacitorSQLite } from '@capacitor-community/sqlite';

const DB_NAME = 'chat_messages';
const cacheId = (userId, roomId, messageId) => `${userId}:${roomId}:${messageId}`;
let databasePromise;

let secretPromise;
// Passphrase SQLCipher chỉ nằm trong kho secret của plugin (EncryptedSharedPreferences/Keystore trên Android).
export const ensureEncryptionSecret = () => secretPromise ??= (async () => {
  if ((await CapacitorSQLite.isSecretStored()).result) return;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const passphrase = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  await CapacitorSQLite.setEncryptionSecret({ passphrase });
})().catch(error => { secretPromise = undefined; throw error; });

const openDatabase = async () => {
  await ensureEncryptionSecret();

  // mode 'secret': mở/tạo DB SQLCipher bằng passphrase đã lưu ('encryption' chỉ dùng để mã hóa file DB thường có sẵn).
  await CapacitorSQLite.createConnection({ database: DB_NAME, encrypted: true, mode: 'secret', version: 1 });
  await CapacitorSQLite.open({ database: DB_NAME });
  await CapacitorSQLite.execute({
    database: DB_NAME,
    statements: `
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        room_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        message TEXT NOT NULL
      );
      DROP INDEX IF EXISTS idx_messages_user_room;
      CREATE INDEX IF NOT EXISTS idx_messages_page
        ON messages(user_id, room_id, created_at DESC, id DESC);
    `,
  });
};

const getDatabase = () => {
  databasePromise ??= openDatabase().catch(async error => {
    databasePromise = undefined;
    await CapacitorSQLite.closeConnection({ database: DB_NAME }).catch(() => {});
    throw error;
  });
  return databasePromise;
};

const cacheableMessage = message => Object.fromEntries(Object.entries(message).filter(([key]) => key !== '__key'));

export const cacheMessages = async (userId, roomId, messages) => {
  await getDatabase();
  const database = CapacitorSQLite;
  const set = messages.filter(message => message?._id).map(message => ({
    statement: 'INSERT OR REPLACE INTO messages (id, user_id, room_id, created_at, message) VALUES (?, ?, ?, ?, ?)',
    values: [
      cacheId(userId, roomId, message._id),
      userId,
      roomId,
      message.createdAt || new Date().toISOString(),
      JSON.stringify(cacheableMessage(message)),
    ],
  }));
  if (set.length) await database.executeSet({ database: DB_NAME, set });
};

export const getCachedMessages = async (userId, roomId) => {
  await getDatabase();
  const database = CapacitorSQLite;
  const result = await database.query({
    database: DB_NAME,
    statement: 'SELECT message FROM messages WHERE user_id = ? AND room_id = ? ORDER BY created_at ASC',
    values: [userId, roomId],
  });
  return (result.values || []).map(row => JSON.parse(row.message));
};

export const getCachedMessagesPage = async (userId, roomId, cursor, limit = 50) => {
  await getDatabase();
  const database = CapacitorSQLite;
  const pageSize = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const cursorClause = cursor ? ' AND (created_at < ? OR (created_at = ? AND id < ?))' : '';
  const values = cursor
    ? [userId, roomId, cursor.createdAt, cursor.createdAt, cursor.id, pageSize + 1]
    : [userId, roomId, pageSize + 1];
  const result = await database.query({
    database: DB_NAME,
    statement: `SELECT id, created_at, message FROM messages WHERE user_id = ? AND room_id = ?${cursorClause} ORDER BY created_at DESC, id DESC LIMIT ?`,
    values,
  });
  const records = result.values || [];
  const page = records.slice(0, pageSize);
  const oldest = page.at(-1);
  return {
    items: page.reverse().map(row => JSON.parse(row.message)),
    hasMore: records.length > pageSize,
    nextCursor: records.length > pageSize && oldest ? { createdAt: oldest.created_at, id: oldest.id } : null,
  };
};

export const getAllCachedMessages = async (userId) => {
  await getDatabase();
  const database = CapacitorSQLite;
  const result = await database.query({
    database: DB_NAME,
    statement: 'SELECT message FROM messages WHERE user_id = ? ORDER BY created_at ASC',
    values: [userId],
  });
  return (result.values || []).map(row => JSON.parse(row.message));
};

export const getAllCachedMessagesPage = async (userId, cursor, limit = 100) => {
  await getDatabase();
  const database = CapacitorSQLite;
  const pageSize = Math.min(Math.max(Number(limit) || 100, 1), 100);
  const result = await database.query({
    database: DB_NAME,
    statement: `SELECT id, message FROM messages WHERE user_id = ?${cursor ? ' AND id > ?' : ''} ORDER BY id ASC LIMIT ?`,
    values: cursor ? [userId, cursor.id, pageSize] : [userId, pageSize],
  });
  const records = result.values || [];
  const last = records.at(-1);
  return {
    items: records.map(row => JSON.parse(row.message)),
    nextCursor: records.length === pageSize && last ? { id: last.id } : null,
  };
};

export const mergeCachedMessages = async (userId, roomId, messages) => {
  const valid = messages.filter(message => message?._id);
  if (!valid.length) return;
  await getDatabase();
  const database = CapacitorSQLite;
  const ids = valid.map(message => cacheId(userId, roomId, message._id));
  const existing = await database.query({
    database: DB_NAME,
    statement: `SELECT id, message FROM messages WHERE id IN (${ids.map(() => '?').join(',')})`,
    values: ids,
  });
  const current = new Map((existing.values || []).map(row => [row.id, JSON.parse(row.message)]));
  const set = valid
    .filter(message => {
      const previous = current.get(cacheId(userId, roomId, message._id));
      return !previous || new Date(previous.updatedAt || previous.createdAt) <= new Date(message.updatedAt || message.createdAt);
    })
    .map(message => ({
      statement: 'INSERT OR REPLACE INTO messages (id, user_id, room_id, created_at, message) VALUES (?, ?, ?, ?, ?)',
      values: [cacheId(userId, roomId, message._id), userId, roomId, message.createdAt || new Date().toISOString(), JSON.stringify(cacheableMessage(message))],
    }));
  if (set.length) await database.executeSet({ database: DB_NAME, set });
};

export const updateCachedMessage = async (userId, roomId, messageId, patch) => {
  await getDatabase();
  const database = CapacitorSQLite;
  const id = cacheId(userId, roomId, messageId);
  const result = await database.query({
    database: DB_NAME,
    statement: 'SELECT message FROM messages WHERE id = ? AND user_id = ? AND room_id = ?',
    values: [id, userId, roomId],
  });
  if (!result.values?.[0]) return;

  const message = { ...JSON.parse(result.values[0].message), ...patch };
  await database.run({
    database: DB_NAME,
    statement: 'UPDATE messages SET message = ? WHERE id = ? AND user_id = ? AND room_id = ?',
    values: [JSON.stringify(cacheableMessage(message)), id, userId, roomId],
  });
};

export const deleteCachedMessage = async (userId, roomId, messageId) => {
  await getDatabase();
  const database = CapacitorSQLite;
  await database.run({
    database: DB_NAME,
    statement: 'DELETE FROM messages WHERE id = ? AND user_id = ? AND room_id = ?',
    values: [cacheId(userId, roomId, messageId), userId, roomId],
  });
};

// Xóa toàn bộ tin nhắn đã cache của 1 tài khoản (khi đăng xuất).
export const clearUserMessages = async (userId) => {
  await getDatabase();
  const database = CapacitorSQLite;
  await database.run({ database: DB_NAME, statement: 'DELETE FROM messages WHERE user_id = ?', values: [userId] });
};

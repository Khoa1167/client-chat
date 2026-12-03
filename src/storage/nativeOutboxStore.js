import { CapacitorSQLite } from '@capacitor-community/sqlite';
import { ensureEncryptionSecret } from '../crypto/sqliteStore';

const DB = 'chat_outbox';
let databasePromise;
const openDatabase = async () => {
  await ensureEncryptionSecret();
  await CapacitorSQLite.createConnection({ database: DB, encrypted: true, mode: 'secret', version: 1 });
  await CapacitorSQLite.open({ database: DB });
  await CapacitorSQLite.execute({ database: DB, statements: 'CREATE TABLE IF NOT EXISTS outbox (client_msg_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, room_id TEXT NOT NULL, created_at TEXT NOT NULL, entry TEXT NOT NULL);' });
};
const getDatabase = () => databasePromise ??= openDatabase().catch(async error => {
  databasePromise = undefined;
  await CapacitorSQLite.closeConnection({ database: DB }).catch(() => {});
  throw error;
});

export async function addOutboxEntry(entry) {
  await getDatabase();
  const db = CapacitorSQLite;
  await db.run({ database: DB, statement: 'INSERT OR REPLACE INTO outbox VALUES (?, ?, ?, ?, ?)', values: [entry.clientMsgId, entry.userId, entry.roomId, entry.createdAt, JSON.stringify(entry)] });
}
export async function getOutboxEntries(userId, roomId) {
  await getDatabase();
  const db = CapacitorSQLite;
  const result = await db.query({ database: DB, statement: `SELECT entry FROM outbox WHERE user_id = ?${roomId ? ' AND room_id = ?' : ''} ORDER BY created_at, client_msg_id`, values: roomId ? [userId, roomId] : [userId] });
  return (result.values || []).map(row => JSON.parse(row.entry));
}
export async function removeOutboxEntry(userId, clientMsgId) {
  await getDatabase();
  const db = CapacitorSQLite;
  await db.run({ database: DB, statement: 'DELETE FROM outbox WHERE user_id = ? AND client_msg_id = ?', values: [userId, clientMsgId] });
}
export async function updateOutboxStatus(userId, clientMsgId, status, reason, retryCount, attemptedAt) {
  await getDatabase();
  const db = CapacitorSQLite;
  const result = await db.query({ database: DB, statement: 'SELECT entry FROM outbox WHERE user_id = ? AND client_msg_id = ?', values: [userId, clientMsgId] });
  if (!result.values?.[0]) return;
  const previous = JSON.parse(result.values[0].entry);
  const entry = { ...previous, status, reason, retryCount, attemptedAt: previous.attemptedAt || attemptedAt };
  await db.run({ database: DB, statement: 'UPDATE outbox SET entry = ? WHERE user_id = ? AND client_msg_id = ?', values: [JSON.stringify(entry), userId, clientMsgId] });
}

export async function clearUserOutbox(userId) {
  await getDatabase();
  const db = CapacitorSQLite;
  await db.run({ database: DB, statement: 'DELETE FROM outbox WHERE user_id = ?', values: [userId] });
}

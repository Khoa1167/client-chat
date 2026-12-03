import { Capacitor } from '@capacitor/core';

let enginePromise;
const changes = new EventTarget();
const getEngine = () => enginePromise ??= Capacitor.isNativePlatform()
  ? import('./nativeOutboxStore.js') : import('./webOutboxStore.js');

export const onOutboxChange = (handler) => {
  changes.addEventListener('change', handler);
  return () => changes.removeEventListener('change', handler);
};
const changed = (kind) => changes.dispatchEvent(new CustomEvent('change', { detail: kind }));

export async function addOutboxEntry(entry) {
  await (await getEngine()).addOutboxEntry(entry);
  changed('add');
}
export const getOutboxEntries = async (userId, roomId) =>
  (await getEngine()).getOutboxEntries(userId, roomId);
export async function removeOutboxEntry(userId, clientMsgId) {
  await (await getEngine()).removeOutboxEntry(userId, clientMsgId);
  changed('remove');
}
export async function updateOutboxStatus(userId, clientMsgId, status, reason, retryCount, attemptedAt, enqueue = false) {
  await (await getEngine()).updateOutboxStatus(userId, clientMsgId, status, reason, retryCount, attemptedAt);
  changed(enqueue ? 'add' : 'update');
}

export async function clearUserOutbox(userId) {
  await (await getEngine()).clearUserOutbox(userId);
  changed('remove');
}

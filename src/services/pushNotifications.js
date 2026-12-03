import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { registerPushSubscription, removePushSubscription } from '../api/auth.api';
import { safeGet, safeRemove, safeSet } from '../utils/safeStorage';

const PUSH_ROOM_KEY = 'chat_push_room_id';
const pushEnabledKey = userId => `chat_push_enabled_${userId}`;
const isValidRoomId = value => /^[0-9a-f]{24}$/i.test(value || '');
let tokenRegistration;

export const isAndroidPushSupported = () => Capacitor.getPlatform() === 'android';
export const isPushNotificationsEnabled = userId => safeGet(localStorage, pushEnabledKey(userId)) === '1';

async function registerCurrentTokenImpl() {
  let timeoutId;
  let resolveToken;
  let rejectToken;
  const registered = new Promise((resolve, reject) => { resolveToken = resolve; rejectToken = reject; });
  registered.catch(() => {}); // lỗi đến sau timeout không thành unhandled rejection; race vẫn nhận lỗi
  const [registration, registrationError] = await Promise.all([
    PushNotifications.addListener('registration', async ({ value }) => {
      try {
        await registerPushSubscription(value);
        resolveToken();
      } catch (err) {
        rejectToken(err);
      }
    }),
    PushNotifications.addListener('registrationError', ({ error }) => rejectToken(new Error(error || 'Không thể đăng ký thông báo'))),
  ]);
  try {
    await PushNotifications.register();
    await Promise.race([
      registered,
      new Promise((_, reject) => { timeoutId = setTimeout(() => reject(new Error('Đăng ký thông báo quá lâu')), 15000); }),
    ]);
  } finally {
    clearTimeout(timeoutId);
    await Promise.all([registration.remove(), registrationError.remove()]);
  }
}

function registerCurrentToken() {
  if (!tokenRegistration) tokenRegistration = registerCurrentTokenImpl().finally(() => { tokenRegistration = null; });
  return tokenRegistration;
}

export async function enablePushNotifications(userId) {
  if (!isAndroidPushSupported()) throw new Error('Thông báo đẩy hiện chỉ hỗ trợ Android');
  let permission = await PushNotifications.checkPermissions();
  if (permission.receive === 'prompt') permission = await PushNotifications.requestPermissions();
  if (permission.receive !== 'granted') throw new Error('Bạn chưa cấp quyền thông báo');

  await PushNotifications.createChannel({
    id: 'messages', name: 'Tin nhắn', description: 'Thông báo tin nhắn mới', importance: 3, visibility: 0, vibration: true,
  });
  await registerCurrentToken();
  safeSet(localStorage, pushEnabledKey(userId), '1');
}

export async function disablePushNotifications(userId, keepPreference = false) {
  if (!isAndroidPushSupported()) return;
  try {
    await removePushSubscription();
  } finally {
    await PushNotifications.unregister();
  }
  if (!keepPreference) safeRemove(localStorage, pushEnabledKey(userId));
}

export async function refreshPushNotifications(userId) {
  if (!isAndroidPushSupported() || !isPushNotificationsEnabled(userId)) return;
  const permission = await PushNotifications.checkPermissions();
  if (permission.receive === 'granted') await registerCurrentToken();
}

export async function listenForPushActions() {
  if (!isAndroidPushSupported()) return () => {};
  const handle = await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const roomId = notification?.data?.roomId;
    if (!isValidRoomId(roomId)) return;
    safeSet(sessionStorage, PUSH_ROOM_KEY, roomId);
    window.location.assign(`/?room=${encodeURIComponent(roomId)}`);
  });
  return () => handle.remove();
}

export const takePendingPushRoomId = () => {
  const roomId = safeGet(sessionStorage, PUSH_ROOM_KEY);
  safeRemove(sessionStorage, PUSH_ROOM_KEY);
  return isValidRoomId(roomId) ? roomId : null;
};

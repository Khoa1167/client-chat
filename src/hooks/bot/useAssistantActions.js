// Kernel duy nhất thực thi lệnh của trợ lý: kiểm tra nguồn lệnh và quyền; gửi tin/gọi cần token server và khoảng chờ hủy 3 giây.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authorizeAiAction, sendAiChat } from '../../api/ai.api';
import { getDmRoom, getFriends } from '../../api/friends.api';
import { getMyRooms } from '../../api/rooms.api';
import { useCall } from '../../context/CallContext';
import { loadBotProfile, saveBotProfile } from '../../storage/botProfileStore';
import { publishDraft } from '../../utils/botDraftBus';
import { getAiMode } from '../../utils/assistant/aiModeGate';
import { USER_COMMAND, authorizeAction } from '../../utils/assistant/actionRegistry';
import { appendLog, isRateLimited } from '../../utils/assistant/actionLog';
import { parseCommand } from '../../utils/assistant/commandParser';
import { findContacts } from '../../utils/assistant/contactMatcher';
import { MAX_CHOICES, createDialog, nextStep, promptFor } from '../../utils/assistant/dialog';
import { CANCEL_WINDOW_MS, createPendingAction } from '../../utils/assistant/pendingAction';
import useRoomEncryption from '../chat/useRoomEncryption';
import { useSocket } from '../useSocket';
import { messageAad } from '../../crypto';

const CANCEL_HINT = 'Gõ "hủy" hoặc bấm Hủy để dừng.';
const WINDOW_SECONDS = CANCEL_WINDOW_MS / 1000;

const loadContacts = async (userId) => (await getFriends())
  .map((item) => (item.sender?._id?.toString() === userId.toString() ? item.receiver : item.sender))
  .filter((friend) => friend?._id)
  .map((friend) => ({ id: friend._id, name: friend.nickname || '', user: friend }));

// Trả về { contact } nếu chắc chắn một người; { dialog } nếu cần hỏi lại (nhiều người hoặc khớp mờ); { reply } nếu không thấy.
const resolveContact = async (userId, params, command) => {
  const contacts = await loadContacts(userId);
  if (params.contactId) {
    const contact = contacts.find((item) => String(item.id) === String(params.contactId));
    return contact ? { contact } : { reply: 'Mình không tìm thấy người này trong danh sách bạn bè nữa.' };
  }
  const { matches, fuzzy } = findContacts(contacts, params.recipientQuery);
  if (matches.length === 0) return { reply: `Mình không thấy ai tên "${params.recipientQuery}" trong danh sách bạn bè.` };
  if (matches.length > 1) return { dialog: createDialog('choose', command, { candidates: matches.slice(0, MAX_CHOICES) }) };
  if (fuzzy) return { dialog: createDialog('confirm', command, { candidate: matches[0] }) };
  return { contact: matches[0] };
};

// Hybrid: nhờ Gemini viết lại ý thành tin nhắn tự nhiên (chỉ gửi phần ý, không gửi tên hay danh bạ); lỗi hoặc Riêng tư thì dùng nguyên văn.
const composeDraft = async (content) => {
  if (getAiMode() !== 'hybrid') return content;
  try {
    const { reply } = await sendAiChat([{
      role: 'user',
      content: `Viết lại ý sau thành một tin nhắn ngắn gọn, tự nhiên bằng tiếng Việt. Chỉ trả về nội dung tin nhắn, không giải thích.\nÝ: ${content}`,
    }], []);
    return reply?.trim() || content;
  } catch {
    return content;
  }
};

const recordAction = async (userId, entry) => {
  const record = await loadBotProfile(userId);
  await saveBotProfile(userId, { actionLog: appendLog(record?.actionLog, entry) }, { silent: true });
};

const cancelledReply = (reason) => {
  if (reason === 'revoked') return 'Đã hủy vì quyền không còn hiệu lực.';
  return reason === 'user' ? 'Đã hủy.' : null;
};

// Xin token server cho action cấp 2; trả về { token } hoặc { reply } giải thích vì sao không làm được.
const requestActionToken = async (payload, contactName) => {
  try {
    const result = await authorizeAiAction(payload);
    if (result.allowed && result.token) return { token: result.token };
    return {
      reply: result.reason === 'invalid_target'
        ? `Mình không gửi được cho ${contactName} lúc này.`
        : 'Mình chưa được phép làm việc này. Bạn kiểm tra quyền trong Cài đặt → Trợ lý AI nhé.',
    };
  } catch (err) {
    if (err?.response?.status === 429) return { reply: 'Bạn nhờ mình gửi tin/gọi quá nhiều, hãy thử lại sau ít phút nhé.' };
    return { reply: 'Mình cần kết nối máy chủ để xác minh quyền, bạn thử lại khi có mạng nhé.' };
  }
};

export default function useAssistantActions(userId, permissions, catalog) {
  const navigate = useNavigate();
  const { emit } = useSocket();
  const { encryptForRoom } = useRoomEncryption(userId);
  const { startCall, endCall, callState } = useCall();
  const manager = useMemo(() => createPendingAction(), []);
  const [pending, setPending] = useState(null);
  const permissionsRef = useRef(permissions);
  const catalogRef = useRef(catalog);
  const callStateRef = useRef(callState);
  const dialogRef = useRef(null);

  useEffect(() => manager.subscribe(setPending), [manager]);
  useEffect(() => {
    permissionsRef.current = permissions;
    catalogRef.current = catalog;
    manager.revalidate();
  }, [permissions, catalog, manager]);
  useEffect(() => { callStateRef.current = callState; }, [callState]);
  useEffect(() => () => { manager.cancel('closed'); }, [manager]);

  const log = useCallback((action, recipientId) => (
    recordAction(userId, { at: new Date().toISOString(), action, recipientId: recipientId ?? null }).catch(() => {})
  ), [userId]);

  // Mã hóa và đưa tin vào outbox bằng đúng luồng của ChatWindow; actionId làm clientMsgId và jti của token.
  const sendMessage = useCallback(async (contact, room, content, actionId, aiActionToken) => {
    const payload = await encryptForRoom(room, content, { aad: messageAad.message(actionId), allowDeferredDistribution: true });
    await emit('message:send', {
      roomId: room._id, clientMsgId: actionId, ...payload, type: 'text', fileName: null, ttlSeconds: null, aiActionToken,
    });
    await log('send_message', contact.id);
    return `Đã đưa tin nhắn cho ${contact.name} vào hàng gửi.`;
  }, [emit, encryptForRoom, log]);

  const callContact = useCallback(async (command, contact, aiActionToken) => {
    if (callStateRef.current !== 'idle') return 'Bạn đang trong một cuộc gọi khác.';
    await startCall(contact.user, command.action === 'start_video_call' ? 'video' : 'audio', { aiActionToken });
    await log(command.action, contact.id);
    return `Đang gọi ${contact.name}.`;
  }, [log, startCall]);

  // Mở một lượt hỏi lại; expectReply cho panel biết nên nghe tiếp câu trả lời.
  const openDialog = useCallback((dialog) => {
    dialogRef.current = dialog;
    return { handled: true, reply: promptFor(dialog), expectReply: true };
  }, []);

  const runDelayed = useCallback(async (command, context) => {
    const resolved = await resolveContact(userId, command.params, command);
    if (resolved.dialog) return openDialog(resolved.dialog);
    if (!resolved.contact) return { handled: true, reply: resolved.reply };
    const { contact } = resolved;
    if (isRateLimited((await loadBotProfile(userId))?.actionLog)) {
      return { handled: true, reply: 'Bạn gửi tin/gọi quá nhiều trong thời gian ngắn, hãy thử lại sau ít phút nhé.' };
    }
    const isSend = command.action === 'send_message';
    const actionId = globalThis.crypto.randomUUID();
    let room;
    if (isSend) {
      const dmRoom = await getDmRoom(contact.id);
      room = (await getMyRooms()).find((item) => item._id === dmRoom?._id);
      if (!room) return { handled: true, reply: `Mình không tìm thấy cuộc trò chuyện với ${contact.name}.` };
    }
    const granted = await requestActionToken(
      isSend ? { action: command.action, actionId, roomId: room._id } : { action: command.action, actionId, receiverId: contact.id },
      contact.name,
    );
    if (!granted.token) return { handled: true, reply: granted.reply };
    const scheduled = manager.schedule({
      actionId,
      label: isSend ? `Sắp gửi tin cho ${contact.name}` : `Sắp gọi ${contact.name}`,
      isStillAllowed: () => authorizeAction(permissionsRef.current, catalogRef.current, command, context).ok,
      run: () => (isSend
        ? sendMessage(contact, room, command.params.content, actionId, granted.token)
        : callContact(command, contact, granted.token)),
    });
    if (!scheduled.ok) {
      return { handled: true, reply: scheduled.reason === 'busy' ? 'Đang có một lệnh chờ, hãy hủy hoặc đợi nó xong nhé.' : 'Lệnh này đã được xử lý.' };
    }
    const announce = isSend
      ? `Sắp gửi cho ${contact.name}: "${command.params.content}" sau ${WINDOW_SECONDS} giây. ${CANCEL_HINT}`
      : `Sắp gọi ${command.action === 'start_video_call' ? 'video ' : ''}${contact.name} sau ${WINDOW_SECONDS} giây. ${CANCEL_HINT}`;
    const done = scheduled.done.then((result) => {
      if (result.status === 'executed') return result.value;
      if (result.status === 'cancelled') return cancelledReply(result.reason);
      return 'Mình chưa thực hiện được, bạn thử lại nhé.';
    });
    return { handled: true, reply: announce, done };
  }, [callContact, manager, openDialog, sendMessage, userId]);

  const runImmediate = useCallback(async (command) => {
    const { action, params } = command;
    if (action === 'open_friends') {
      navigate('/', { state: { view: 'friends' } });
      return 'Đã mở danh sách bạn bè.';
    }
    if (action === 'end_call') {
      if (!['ringing-out', 'active'].includes(callStateRef.current)) return 'Hiện không có cuộc gọi nào.';
      endCall();
      await log('end_call');
      return 'Đã kết thúc cuộc gọi.';
    }
    const resolved = await resolveContact(userId, params, command);
    if (resolved.dialog) return openDialog(resolved.dialog);
    if (!resolved.contact) return resolved.reply;
    const { contact } = resolved;
    if (action === 'find_contact') return `Đã tìm thấy ${contact.name}.`;
    const room = await getDmRoom(contact.id);
    navigate(`/?room=${room._id}`);
    if (action === 'draft_message') {
      const draft = await composeDraft(params.content);
      // ponytail: chờ ChatWindow gắn xong ô nhập mới chèn được bản nháp; chưa có cơ chế chờ chính xác hơn.
      await new Promise((resolve) => { setTimeout(resolve, 600); });
      publishDraft(draft);
      await log('draft_message', contact.id);
      return `Mình đã soạn sẵn tin cho ${contact.name} trong ô chat, bạn xem lại rồi tự gửi nhé.`;
    }
    return `Đang mở chat với ${contact.name}.`;
  }, [endCall, log, navigate, openDialog, userId]);

  const execute = useCallback(async (command, context) => {
    const authorization = authorizeAction(permissionsRef.current, catalogRef.current, command, context);
    if (!authorization.ok) {
      if (authorization.reason === 'missing_slot') return openDialog(createDialog(authorization.missing[0], command));
      const replies = {
        no_grant: `Mình chưa được cấp quyền "${authorization.capability?.label}". Bạn bật trong Cài đặt → Trợ lý AI nhé.`,
        tainted: 'Mình không thực hiện lệnh sinh ra từ nội dung bên ngoài.',
        untrusted_origin: 'Mình chỉ làm theo lệnh trực tiếp của bạn.',
      };
      return { handled: true, reply: replies[authorization.reason] ?? 'Mình chưa hiểu lệnh này.' };
    }
    try {
      if (authorization.delayed) return await runDelayed(command, context);
      const result = await runImmediate(command);
      return typeof result === 'string' ? { handled: true, reply: result } : result;
    } catch {
      return { handled: true, reply: 'Mình chưa thực hiện được, bạn thử lại nhé.' };
    }
  }, [openDialog, runDelayed, runImmediate]);

  // context: { origin, tainted } của lượt hiện tại. Trả về { handled: false } nếu không phải lệnh của trợ lý.
  // done (nếu có) là Promise kết quả sau khoảng chờ hủy; expectReply: Ivy vừa hỏi lại và đang chờ câu trả lời.
  const runCommand = useCallback(async (text, context = {}) => {
    const dialog = dialogRef.current;
    dialogRef.current = null;
    // Câu trả lời cho lượt hỏi lại chỉ có hiệu lực khi là lệnh trực tiếp của người dùng.
    if (dialog && context.origin === USER_COMMAND && !context.tainted) {
      const step = nextStep(dialog, text);
      if (step.kind === 'ready') return execute(step.command, context);
      if (step.kind === 'cancel') return { handled: true, reply: 'Đã hủy.' };
      if (step.kind === 'abort') return { handled: true, reply: step.reply };
      if (step.kind === 'retry') {
        dialogRef.current = step.state;
        return { handled: true, reply: step.reply, expectReply: true };
      }
    }
    const command = parseCommand(text);
    if (!command) return { handled: false };
    if (command.action === 'cancel_pending') {
      return { handled: true, reply: manager.cancel('user') ? null : 'Không có lệnh nào đang chờ.' };
    }
    return execute(command, context);
  }, [execute, manager]);

  const resetDialog = useCallback(() => { dialogRef.current = null; }, []);

  const cancelPending = useCallback(() => manager.cancel('user'), [manager]);

  return { runCommand, pending, cancelPending, resetDialog };
}

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ACTIONS } from './actionRegistry.js';
import { capabilityForAction, isPermitted, proofMethods, requiresProof } from './capabilities.js';

const CATALOG = [
  { key: 'contacts.read', field: 'contactsRead', tier: 1, actions: ['open_friends'] },
  { key: 'messages.send', field: 'messagesSend', tier: 2, actions: ['send_message'] },
];

test('tra capability theo action trong danh mục server', () => {
  assert.equal(capabilityForAction(CATALOG, 'send_message').key, 'messages.send');
  assert.equal(capabilityForAction(CATALOG, 'delete_account'), null);
  assert.equal(capabilityForAction(null, 'send_message'), null);
  assert.equal(capabilityForAction([{ key: 'x' }], 'send_message'), null);
});

test('quyền chỉ bật khi giá trị đúng là true', () => {
  const capability = capabilityForAction(CATALOG, 'send_message');
  assert.equal(isPermitted({ messagesSend: true }, capability), true);
  for (const value of [false, 'true', 1, undefined]) assert.equal(isPermitted({ messagesSend: value }, capability), false);
  assert.equal(isPermitted({ messagesSend: true }, null), false);
  assert.equal(isPermitted(null, capability), false);
});

test('chỉ quyền cấp 2 cần xác nhận khi bật', () => {
  assert.equal(requiresProof(capabilityForAction(CATALOG, 'send_message')), true);
  assert.equal(requiresProof(capabilityForAction(CATALOG, 'open_friends')), false);
  assert.equal(requiresProof(null), false);
});

test('chọn cách xác nhận theo thiết bị và trạng thái MFA', () => {
  assert.deepEqual(proofMethods({ passkeyCount: 1, totpEnabled: true }, true), { passkey: true, totp: true, setupRequired: false });
  assert.deepEqual(proofMethods({ passkeyCount: 1, totpEnabled: true }, false), { passkey: false, totp: true, setupRequired: false });
  assert.deepEqual(proofMethods({ passkeyCount: 1, totpEnabled: false }, false), { passkey: false, totp: false, setupRequired: true });
  assert.deepEqual(proofMethods({ passkeyCount: 0, totpEnabled: false }, true), { passkey: false, totp: false, setupRequired: true });
  assert.equal(proofMethods(null, true).setupRequired, true);
});

test('không có action nào đổi cài đặt, quyền, khóa, dữ liệu, thiết bị hay mật khẩu', () => {
  for (const action of Object.keys(ACTIONS)) {
    assert.doesNotMatch(action, /settings_|update_|grant|revoke|delete|export|device|password|permission/i);
  }
});

// Chỉ Kernel và các điểm truyền token được chạm tới aiActionToken.
test('aiActionToken chỉ xuất hiện ở Kernel và đường truyền token', () => {
  const srcDir = fileURLToPath(new URL('../../', import.meta.url));
  const allowed = new Set([
    'hooks/bot/useAssistantActions.js', 'hooks/useSocket.js', 'context/CallContext.jsx', 'api/ai.api.js',
    'utils/assistant/capabilities.test.js',
  ]);
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(js|jsx)$/.test(name) && readFileSync(path, 'utf8').includes('aiActionToken')) {
        found.push(relative(srcDir, path).split(sep).join('/'));
      }
    }
  };
  walk(srcDir);
  assert.deepEqual(found.filter((path) => !allowed.has(path)), []);
});

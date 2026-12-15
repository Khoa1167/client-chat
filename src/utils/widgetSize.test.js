import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SIZE, MIN_SIZE, clampSize, isMobileViewport, parseStoredSize, resizeFromTopLeft,
} from './widgetSize.js';

const DESKTOP = { width: 1440, height: 900 };

test('điện thoại là Android hoặc cửa sổ hẹp, desktop thì không', () => {
  assert.equal(isMobileViewport(390, 'web'), true);
  assert.equal(isMobileViewport(767, 'web'), true);
  assert.equal(isMobileViewport(768, 'web'), false);
  assert.equal(isMobileViewport(1440, 'android'), true);
  assert.equal(isMobileViewport(1440, 'electron'), false);
});

test('kích thước bị chặn trong khoảng nhỏ nhất đến cỡ màn hình', () => {
  assert.deepEqual(clampSize({ w: 100, h: 100 }, DESKTOP), MIN_SIZE);
  assert.deepEqual(clampSize({ w: 5000, h: 5000 }, DESKTOP), { w: 1420, h: 880 });
  assert.deepEqual(clampSize({ w: 500, h: 600 }, DESKTOP), { w: 500, h: 600 });
  assert.deepEqual(clampSize({ w: 500, h: 600 }, { width: 250, height: 300 }), { w: 230, h: 280 });
});

test('giá trị đã lưu hỏng thì dùng mặc định', () => {
  assert.deepEqual(parseStoredSize('{"w":500,"h":600}'), { w: 500, h: 600 });
  for (const raw of [null, undefined, '', 'abc', '{}', '{"w":"500","h":600}', '{"w":null,"h":1}', '[1,2]']) {
    assert.deepEqual(parseStoredSize(raw), DEFAULT_SIZE);
  }
});

test('kéo góc trên-trái sang trái/lên làm panel to ra, góc dưới-phải đứng yên', () => {
  const startSize = { w: 320, h: 420 };
  const startPosition = { x: 1000, y: 460 };
  const grown = resizeFromTopLeft({ startSize, startPosition, delta: { x: -100, y: -80 }, viewport: DESKTOP });
  assert.deepEqual(grown.size, { w: 420, h: 500 });
  assert.equal(grown.position.x + grown.size.w, startPosition.x + startSize.w);
  assert.equal(grown.position.y + grown.size.h, startPosition.y + startSize.h);
  const shrunk = resizeFromTopLeft({ startSize, startPosition, delta: { x: 200, y: 200 }, viewport: DESKTOP });
  assert.deepEqual(shrunk.size, MIN_SIZE);
  assert.equal(shrunk.position.x + shrunk.size.w, startPosition.x + startSize.w);
});

test('kéo quá lớn bị chặn bằng cỡ màn hình', () => {
  const result = resizeFromTopLeft({
    startSize: { w: 320, h: 420 }, startPosition: { x: 1000, y: 460 }, delta: { x: -5000, y: -5000 }, viewport: DESKTOP,
  });
  assert.deepEqual(result.size, { w: 1420, h: 880 });
});

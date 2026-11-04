import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
const TOKENS = [
  '--ctl-on', '--ctl-on-content', '--ctl-off', '--btn-solid', '--btn-solid-hover', '--btn-solid-content',
  '--btn-ghost', '--btn-ghost-hover', '--btn-disabled', '--btn-disabled-content',
];
const TEXT_MIN = 4.5;
const CONTROL_MIN = 3;

const themeIds = [...read('./context/ThemeContext.jsx').matchAll(/id: '([a-z]+)'/g)].map((match) => match[1]);
const templates = Object.fromEntries(
  [...read('./theme-templates.css').matchAll(/\[data-theme="([a-z]+)"\]\s*\{([^}]*)\}/g)].map(([, id, body]) => [id, body]),
);
const token = (id, name) => templates[id].match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();

// Màu nền gốc: aurora nằm trong index.css, các theme còn lại trong daisyUI.
const themeSource = (id) => (id === 'aurora'
  ? read('./index.css').split('[data-theme="aurora"]')[1].split('}')[0]
  : read(`../node_modules/daisyui/theme/${id}.css`));

const decode = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const encode = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const toRgb = (value) => {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16) / 255);
  const m = value.match(/oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/);
  const L = m[2] ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
  const h = (parseFloat(m[4]) * Math.PI) / 180;
  const a = parseFloat(m[3]) * Math.cos(h);
  const b = parseFloat(m[3]) * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ].map((c) => encode(Math.min(1, Math.max(0, c))));
};
const luminance = (rgb) => {
  const [r, g, b] = rgb.map(decode);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(toRgb(a)), luminance(toRgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const base100 = (id) => themeSource(id).match(/--color-base-100:\s*([^;]+);/)[1].trim();
const percent = (value) => Number(value.match(/(\d+)%/)[1]);

test('mỗi theme trong ThemeContext có đúng một khối template với đủ token', () => {
  assert.equal(themeIds.length, 17);
  assert.deepEqual(Object.keys(templates).sort(), [...themeIds].sort());
  for (const id of themeIds) for (const name of TOKENS) assert.ok(token(id, name), `${id} thiếu ${name}`);
});

test('chữ trên nút chính và dấu tích đạt tương phản chữ ở mọi theme', () => {
  for (const id of themeIds) {
    assert.ok(contrast(token(id, '--btn-solid'), token(id, '--btn-solid-content')) >= TEXT_MIN, `${id}: chữ trên nút`);
    assert.ok(contrast(token(id, '--btn-solid-hover'), token(id, '--btn-solid-content')) >= TEXT_MIN, `${id}: chữ trên nút khi hover`);
    assert.ok(contrast(token(id, '--ctl-on'), token(id, '--ctl-on-content')) >= TEXT_MIN, `${id}: dấu tích`);
  }
});

test('công tắc và ô chọn nổi trên nền ở cả trạng thái bật và tắt', () => {
  for (const id of themeIds) {
    assert.ok(contrast(token(id, '--ctl-on'), base100(id)) >= CONTROL_MIN, `${id}: trạng thái bật`);
    assert.ok(contrast(token(id, '--ctl-off'), base100(id)) >= CONTROL_MIN, `${id}: trạng thái tắt`);
  }
});

test('nút ghost hover đậm hơn trạng thái thường và nút hover khác màu gốc', () => {
  for (const id of themeIds) {
    assert.ok(percent(token(id, '--btn-ghost-hover')) - percent(token(id, '--btn-ghost')) >= 10, `${id}: ghost hover`);
    assert.notEqual(token(id, '--btn-solid-hover'), token(id, '--btn-solid'), `${id}: nút chính hover`);
  }
});

test('rule dùng chung chỉ đọc token, không có màu cố định theo phần tử', () => {
  const css = read('./index.css');
  for (const name of ['--ctl-on', '--ctl-off', '--btn-solid', '--btn-ghost', '--btn-disabled']) assert.ok(css.includes(`var(${name}`), name);
  assert.match(css, /@import "\.\/theme-templates\.css"/);
});

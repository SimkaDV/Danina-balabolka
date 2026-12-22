// Только для Node: иконки PNG нужного размера и с рисунком на месте
// (однажды в файл попал только угол картинки, и на iPhone иконка была белой).
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { group, test, assert } from './runner.js';

const file = (path) => fileURLToPath(new URL('../' + path, import.meta.url));

/** Прочитать PNG (8 бит, RGB или RGBA, без чересстрочности) → размер и цвет точки. */
function readPng(path) {
  const buf = readFileSync(file(path));
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const channels = { 2: 3, 6: 4 }[buf[25]];
  if (buf[24] !== 8 || !channels || buf[28]) throw new Error('неподдерживаемый PNG: ' + path);
  const idat = [];
  for (let p = 8; p < buf.length;) {
    const len = buf.readUInt32BE(p);
    if (buf.toString('latin1', p + 4, p + 8) === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    p += len + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const type = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x;
      const a = x >= channels ? px[i - channels] : 0;
      const b = y ? px[i - stride] : 0;
      const c = y && x >= channels ? px[i - stride - channels] : 0;
      const pa = Math.abs(b - c);
      const pb = Math.abs(a - c);
      const pc = Math.abs(a + b - 2 * c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      px[i] = raw[y * (stride + 1) + 1 + x] + [0, a, b, (a + b) >> 1, paeth][type];
    }
  }
  /** Цвет точки, координаты — доли размера. */
  const at = (fx, fy) => {
    const i = Math.floor(fy * height) * stride + Math.floor(fx * width) * channels;
    return [...px.subarray(i, i + 3)];
  };
  return { width, height, at };
}

const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 24); // мелкие размеры сглажены
const GREEN = [142, 173, 100];
const INK = [28, 42, 20];
const YELLOW = [242, 201, 76];

group('иконки', () => {
  for (const size of [32, 48, 180, 192, 512]) {
    test(`logo-${size}.png: размер и рисунок целиком`, () => {
      const { width, height, at } = readPng(`icons/logo-${size}.png`);
      assert.deepEqual([width, height], [size, size]);
      const points = { 'фон справа внизу': [0.88, 0.85, GREEN], 'фон слева': [0.1, 0.5, GREEN], 'низ Б': [0.45, 0.727, INK], 'стойка Б': [0.336, 0.62, INK], 'луч': [0.82, 0.47, YELLOW] };
      for (const [name, [x, y, color]] of Object.entries(points)) assert.ok(near(at(x, y), color), `${name}: ${at(x, y)}`);
    });
  }
  test('старые имена отдают ту же картинку (их просит страница из кэша)', () => {
    for (const [old, now] of [['apple-touch-icon', 'logo-180'], ['icon-192', 'logo-192'], ['icon-512', 'logo-512']]) {
      assert.ok(readFileSync(file(`icons/${old}.png`)).equals(readFileSync(file(`icons/${now}.png`))), old);
    }
  });
  test('все иконки из index.html и манифеста существуют', () => {
    const html = readFileSync(file('index.html'), 'utf8');
    const manifest = JSON.parse(readFileSync(file('manifest.webmanifest'), 'utf8'));
    const paths = [...html.matchAll(/icons\/[\w.-]+/g)].map((m) => m[0]).concat(manifest.icons.map((i) => i.src));
    assert.ok(paths.length >= 7);
    for (const p of paths) assert.ok(readFileSync(file(p)).length > 0, p);
  });
});

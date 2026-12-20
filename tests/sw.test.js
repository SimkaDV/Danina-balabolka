// Только для Node: список файлов, которые service worker кладёт в кэш, должен совпадать
// с файлами приложения — иначе забытый файл тихо сломает работу без сети.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { group, test, assert } from './runner.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [relative(ROOT, p).split(sep).join('/')];
  });
}

function appFilesFromSw() {
  const src = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  const block = src.split('// APP_FILES:start')[1]?.split('// APP_FILES:end')[0] || '';
  return [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

group('sw: файлы для работы без сети', () => {
  test('в кэше все файлы js/, css/, icons/ и ничего лишнего', () => {
    const expected = ['./', 'index.html', 'manifest.webmanifest',
      ...['css', 'icons', 'js'].flatMap((d) => walk(join(ROOT, d)))].sort();
    const listed = appFilesFromSw().sort();
    const missing = expected.filter((f) => !listed.includes(f));
    const extra = listed.filter((f) => !expected.includes(f));
    assert.deepEqual({ missing, extra }, { missing: [], extra: [] });
  });
  test('все стили и скрипты из index.html есть в кэше', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const local = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1])
      .filter((u) => !/^https?:/.test(u));
    const listed = appFilesFromSw();
    for (const u of local) assert.ok(listed.includes(u), u);
  });
});

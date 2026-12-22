import { group, test, assert } from './runner.js';
import { APP_VERSION, CHANGELOG } from '../js/version.js';

const parts = (v) => v.split('.').map(Number);

group('version: история версий', () => {
  test('текущая версия – верхняя запись, первая – 1.0.0', () => {
    assert.equal(APP_VERSION, CHANGELOG[0].version);
    assert.equal(CHANGELOG.at(-1).version, '1.0.0');
  });
  test('у каждой записи номер, дата, заголовок и изменения', () => {
    for (const r of CHANGELOG) {
      assert.ok(/^\d+\.\d+\.\d+$/.test(r.version), r.version);
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(r.date) && !Number.isNaN(Date.parse(r.date)), r.date);
      assert.ok(r.title.trim(), r.version);
      assert.ok(r.changes.length > 0 && r.changes.every((c) => c.trim()), r.version);
    }
  });
  test('номера идут по порядку, без пропусков и повторов', () => {
    for (let i = 0; i < CHANGELOG.length - 1; i += 1) {
      const [a, b, c] = parts(CHANGELOG[i + 1].version);
      const allowed = [`${a}.${b}.${c + 1}`, `${a}.${b + 1}.0`, `${a + 1}.0.0`];
      assert.ok(allowed.includes(CHANGELOG[i].version), `${CHANGELOG[i + 1].version} → ${CHANGELOG[i].version}`);
      assert.ok(CHANGELOG[i].date >= CHANGELOG[i + 1].date, CHANGELOG[i].version);
    }
  });
});

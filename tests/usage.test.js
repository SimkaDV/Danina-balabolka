import { group, test, assert } from './runner.js';
import {
  emptyUsage, normalizeUsage, addOpen, addSeconds, addGame, addImport, addError, cleanErrorText, mergeUsage, countStatuses, VIA,
} from '../js/usage.js';
import { getUsage, updateUsage, USAGE_KEY } from '../js/store.js';
import { makeBackup, parseBackup } from '../js/backup.js';
import { createWord } from '../js/model.js';

const D1 = new Date(2026, 11, 22, 10, 0);
const D2 = new Date(2026, 11, 23, 10, 0);
const mk = (word, extra = {}) => ({ ...createWord({ word, translations: 'п', lang: 'en' }, D1), ...extra });

group('usage: счётчики', () => {
  test('заходы, время и игры копятся по дням', () => {
    let u = emptyUsage(D1);
    u = addOpen(u, [], D1);
    u = addOpen(u, [], D1);
    u = addSeconds(u, 15, D1);
    u = addSeconds(u, 15, D1);
    u = addGame(u, 'started', D1);
    u = addGame(u, 'finished', D2);
    assert.equal(u.days['2026-12-22'].opens, 2);
    assert.equal(u.days['2026-12-22'].seconds, 30);
    assert.equal(u.days['2026-12-22'].started, 1);
    assert.equal(u.days['2026-12-23'].finished, 1);
  });
  test('снимок статусов — от первого захода за день', () => {
    let u = addOpen(emptyUsage(D1), [mk('dog')], D1);
    u = addOpen(u, [mk('dog', { status: 'learned' })], D1);
    assert.equal(u.days['2026-12-22'].words.en.new, 1);
    assert.equal(u.days['2026-12-22'].words.en.learned, 0);
    u = addOpen(u, [mk('dog', { status: 'learned' })], D2);
    assert.equal(u.days['2026-12-23'].words.en.learned, 1);
  });
  test('статусы и трудные — по языкам', () => {
    const c = countStatuses([mk('a'), mk('b', { status: 'review', hard: true }), mk('c', { lang: 'zh' })]);
    assert.deepEqual(c, {
      en: { new: 1, learning: 0, review: 1, learned: 0, hard: 1 },
      zh: { new: 1, learning: 0, review: 0, learned: 0, hard: 0 },
    });
  });
  test('хранится не больше 400 дней — остаются последние', () => {
    let u = emptyUsage(D1);
    for (let i = 0; i < 405; i += 1) u = addOpen(u, [], new Date(2026, 0, 1 + i, 12));
    const keys = Object.keys(u.days);
    assert.equal(keys.length, 400);
    assert.equal(keys[0], '2026-01-06');
  });
});

group('usage: ошибки', () => {
  test('цитаты из данных вырезаются', () => {
    assert.equal(cleanErrorText('Unexpected token \'d\', "dog ; собака" is not valid JSON'), 'Unexpected token \'d\', "…" is not valid JSON');
    assert.equal(cleanErrorText('bad "оборванная цитата'), 'bad "…"');
  });
  test('повтор той же ошибки — счётчик, другой экран — отдельно', () => {
    let u = emptyUsage(D1);
    u = addError(u, { text: 'TypeError: x', screen: '/game' }, D1);
    u = addError(u, { text: 'TypeError: x', screen: '/game' }, D2);
    u = addError(u, { text: 'TypeError: x', screen: '/dict' }, D2);
    assert.equal(u.errors.length, 2);
    assert.equal(u.errors[0].count, 2);
    assert.equal(u.errors[0].at, D2.toISOString());
  });
  test('хранятся последние 20', () => {
    let u = emptyUsage(D1);
    for (let i = 0; i < 25; i += 1) u = addError(u, { text: `e${i}` }, D1);
    assert.equal(u.errors.length, 20);
    assert.equal(u.errors[19].text, 'e24');
  });
});

group('usage: хранение и бэкап', () => {
  const sample = () => {
    let u = addOpen(emptyUsage(D1), [mk('dog')], D1);
    u = addImport(u, { lang: 'en', via: VIA.PASTE, recognized: 10, skipped: 2, added: 8, updated: 2 }, D1);
    return addError(u, { text: 'oops', screen: '/' }, D1);
  };
  test('мусор вместо данных → пустая статистика', () => {
    for (const raw of [null, 5, [], { days: 3, imports: {}, errors: 'x' }]) {
      const u = normalizeUsage(raw, D1);
      assert.deepEqual(u, emptyUsage(D1));
    }
    assert.deepEqual(normalizeUsage({ days: { bad: { opens: 1 }, '2026-12-22': { opens: -4 } } }, D1).days['2026-12-22'].opens, 0);
  });
  test('свой же бэкап не удваивает счётчики', () => {
    assert.deepEqual(mergeUsage(sample(), sample()), sample());
  });
  test('при объединении берутся дни из обоих и более раннее начало', () => {
    const m = mergeUsage(addOpen(emptyUsage(D2), [], D2), sample());
    assert.deepEqual(Object.keys(m.days).sort(), ['2026-12-22', '2026-12-23']);
    assert.equal(m.startedAt, D1.toISOString());
    assert.equal(m.imports.length, 1);
  });
  test('статистика переживает бэкап и разбор файла', () => {
    const state = { version: 3, words: [mk('dog')], settings: {}, meta: {} };
    const p = parseBackup(JSON.stringify(makeBackup(state, null, D1, [], sample())));
    assert.deepEqual(p.usage, sample());
    assert.equal(parseBackup(JSON.stringify(makeBackup(state, null, D1))).usage, null, 'старый бэкап');
  });
  test('store: запись, чтение, битые данные', () => {
    const saved = localStorage.getItem(USAGE_KEY);
    try {
      localStorage.removeItem(USAGE_KEY);
      updateUsage((u) => addOpen(u, [], D1));
      assert.equal(getUsage().days['2026-12-22'].opens, 1);
      localStorage.setItem(USAGE_KEY, '{битое');
      assert.deepEqual(getUsage().days, {});
    } finally {
      if (saved == null) localStorage.removeItem(USAGE_KEY); else localStorage.setItem(USAGE_KEY, saved);
    }
  });
});

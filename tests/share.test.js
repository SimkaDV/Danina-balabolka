import { group, test, assert } from './runner.js';
import { createWord } from '../js/model.js';
import { parseBackup, LIST_FORMAT } from '../js/backup.js';
import {
  pickShareWords, shareListMeta, shareFileName, shareMessage, buildShare,
} from '../js/share.js';

const NOW = new Date(2026, 11, 21, 12, 0);
const mk = (id, word, cats, lang = 'en', extra = {}) =>
  ({ ...createWord({ id, word, translations: 'перевод ' + word, categories: cats, lang }, NOW), ...extra });

const words = [
  mk('a', 'apple', 'Еда'),
  mk('b', 'bread', 'Еда, Магазин'),
  mk('c', 'house', 'Дом'),
  mk('d', 'perro', 'Животные', 'es'),
  mk('e', 'plain', ''),
];
const ids = (list) => list.map((w) => w.id);

group('share: какие слова уходят', () => {
  test('язык и категории; без категорий — все слова языка', () => {
    assert.deepEqual(ids(pickShareWords(words, { lang: 'en' })), ['a', 'b', 'c', 'e']);
    assert.deepEqual(ids(pickShareWords(words, { lang: 'en', categories: ['Еда'] })), ['a', 'b']);
    assert.deepEqual(ids(pickShareWords(words, { lang: 'en', categories: ['Магазин', 'Дом'] })), ['b', 'c']);
  });
  test('снятые галочки не уходят (Set или массив)', () => {
    assert.deepEqual(ids(pickShareWords(words, { lang: 'en', categories: ['Еда'], excluded: new Set(['a']) })), ['b']);
    assert.deepEqual(ids(pickShareWords(words, { lang: 'en', excluded: ['a', 'c'] })), ['b', 'e']);
  });
});

group('share: listId', () => {
  test('свои слова — новый словарь, версия 1', () => {
    assert.deepEqual(shareListMeta(words.slice(0, 2), () => 'NEW'), { listId: 'NEW', listVersion: 1 });
  });
  test('все слова из одного списка — его id и наибольшая версия', () => {
    const ws = [mk('x', 'x', '', 'en', { source: { listId: 'L', version: 1 } }), mk('y', 'y', '', 'en', { source: { listId: 'L', version: 2 } })];
    assert.deepEqual(shareListMeta(ws, () => 'NEW'), { listId: 'L', listVersion: 2 });
  });
  test('слова из разных списков или вперемешку со своими — новый словарь', () => {
    const ws = [mk('x', 'x', '', 'en', { source: { listId: 'L', version: 1 } }), mk('y', 'y', '')];
    assert.deepEqual(shareListMeta(ws, () => 'NEW'), { listId: 'NEW', listVersion: 1 });
  });
});

group('share: имя файла', () => {
  test('язык, одна категория, дата', () => {
    assert.equal(shareFileName({ lang: 'en', categories: ['Еда'] }, NOW), 'balabolka-en-Еда-2026-12-21.json');
  });
  test('несколько категорий — без категории; .txt; запрещённые символы убраны', () => {
    assert.equal(shareFileName({ lang: 'en', categories: ['a', 'b'] }, NOW, 'txt'), 'balabolka-en-2026-12-21.txt');
    assert.equal(shareFileName({ lang: 'de', categories: ['Unit 2: Haus/Dom?'] }, NOW), 'balabolka-de-Unit-2-HausDom-2026-12-21.json');
  });
});

group('share: приписка', () => {
  test('одна категория, язык, число слов, как добавить, ссылка', () => {
    const m = shareMessage({ count: 42, langs: ['en'], categories: ['Еда'], url: 'https://x.github.io/b/' });
    assert.equal(m.split('\n')[0], 'Лови слова для Балаболки: английский, категория «Еда» — 42 слова.');
    assert.ok(m.includes('Настройки → «Загрузить файл»'));
    assert.equal(m.split('\n').pop(), 'https://x.github.io/b/');
  });
  test('две и пять категорий; без ссылки', () => {
    assert.ok(shareMessage({ count: 1, langs: ['es'], categories: ['А', 'Б'] }).startsWith('Лови слова для Балаболки: испанский, категории «А» и «Б» — 1 слово.'));
    assert.ok(shareMessage({ count: 5, langs: ['en'], categories: ['1', '2', '3', '4', '5'] })
      .includes('категории «1», «2», «3» и ещё 2 — 5 слов.'));
    assert.equal(shareMessage({ count: 2, langs: ['en'] }).split('\n').length, 2);
  });
});

group('share: файл', () => {
  test('buildShare: список для обмена без прогресса, читается как список', () => {
    const ws = [...words];
    ws[0] = { ...ws[0], status: 'learned', streak: 3 };
    const b = buildShare(ws, { lang: 'en', categories: ['Еда'], excluded: ['b'] }, NOW, () => 'ID1');
    assert.equal(b.count, 1);
    assert.equal(b.list.format, LIST_FORMAT);
    assert.equal(b.list.listId, 'ID1');
    assert.equal(b.list.words[0].streak, undefined);
    assert.equal(b.name, 'balabolka-en-Еда-2026-12-21.json');
    const p = parseBackup(b.json);
    assert.ok(p.ok);
    assert.equal(p.kind, 'list');
    assert.equal(p.total, 1);
    assert.deepEqual(p.source, { listId: 'ID1', version: 1 });
  });
});

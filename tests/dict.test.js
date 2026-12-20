import { group, test, assert } from './runner.js';
import { createWord, STATUS } from '../js/model.js';
import { WHICH } from '../js/srs.js';
import {
  foldText, matchesQuery, filterDictionary, sortWords, SORT, listLangs, listCategories,
  plural, countLabel, daysAgo, relativeDay, formatDate, applyEdit, removeWords, mergeTombstones,
} from '../js/dict.js';

const NOW = new Date(2026, 11, 17, 12, 0);
const day = (n) => new Date(2026, 11, 17 + n, 10, 0).toISOString();

function make(fields, extra = {}) {
  return { ...createWord(fields, NOW), ...extra };
}

const words = [
  make({ id: 'a', word: 'apple', translations: 'яблоко', categories: 'Еда', lang: 'en', addedAt: day(-3) }),
  make({ id: 'b', word: 'House', translations: 'дом, здание', categories: 'Дом, Unit 2', lang: 'en', addedAt: day(-2) },
    { status: STATUS.REVIEW, hard: true, totalWrong: 3, lastReviewedAt: day(-1) }),
  make({ id: 'c', word: 'canción', translations: 'песня', categories: 'Unidad 3', lang: 'es', addedAt: day(-1) },
    { status: STATUS.LEARNING, streak: 1, lastCorrectAt: day(-2), lastReviewedAt: day(-2) }),
  make({ id: 'd', word: 'ёлка', translations: 'fir tree', categories: '', lang: 'en', addedAt: day(-1) },
    { status: STATUS.LEARNED, streak: 3, lastCorrectAt: day(0), lastReviewedAt: day(0) }),
  make({ id: 'e', word: 'año', translations: 'год', categories: 'Unidad 3', lang: 'es', addedAt: day(0) }),
];
const ids = (list) => list.map((w) => w.id);

group('dict: поиск', () => {
  test('foldText: регистр, ё/е, пробелы, ударения латиницы', () => {
    assert.equal(foldText('  CanCIÓN  Año '), 'cancion ano');
    assert.equal(foldText('Ёлка'), 'елка');
  });
  test('foldText не трогает «й»', () => {
    assert.equal(foldText('Мой'), 'мой');
  });
  test('ищет по слову без учёта регистра', () => {
    assert.ok(matchesQuery(words[1], 'hOuS'));
  });
  test('ищет по любому переводу', () => {
    assert.ok(matchesQuery(words[1], 'здан'));
    assert.ok(matchesQuery(words[1], 'дом'));
    assert.notOk(matchesQuery(words[1], 'яблоко'));
  });
  test('ё/е: «елка» находит «ёлка»', () => {
    assert.ok(matchesQuery(words[3], 'елка'));
    assert.ok(matchesQuery(words[3], 'ЁЛ'));
  });
  test('испанский без ударений', () => {
    assert.ok(matchesQuery(words[2], 'cancion'));
    assert.ok(matchesQuery(words[4], 'ano'));
  });
  test('пустой запрос подходит всем', () => {
    assert.ok(matchesQuery(words[0], '   '));
  });
  test('поиск видит правку слова (кэш не залипает)', () => {
    const w = make({ word: 'cat', translations: 'кот' });
    assert.ok(matchesQuery(w, 'кот'));
    w.translations = ['кошка'];
    assert.notOk(matchesQuery(w, 'кот'));
    assert.ok(matchesQuery(w, 'кошк'));
  });
});

group('dict: фильтры', () => {
  test('без фильтров — все, сначала новые', () => {
    assert.deepEqual(ids(filterDictionary(words, {}, NOW)), ['e', 'c', 'd', 'b', 'a']);
  });
  test('язык', () => {
    assert.deepEqual(ids(filterDictionary(words, { lang: 'es' }, NOW)), ['e', 'c']);
  });
  test('статусы', () => {
    assert.deepEqual(ids(filterDictionary(words, { which: WHICH.NEW }, NOW)), ['e', 'a']);
    assert.deepEqual(ids(filterDictionary(words, { which: WHICH.REVIEW }, NOW)), ['b']);
    assert.deepEqual(ids(filterDictionary(words, { which: WHICH.LEARNING }, NOW)), ['c']);
    assert.deepEqual(ids(filterDictionary(words, { which: WHICH.LEARNED }, NOW)), ['d']);
  });
  test('трудные', () => {
    assert.deepEqual(ids(filterDictionary(words, { which: WHICH.HARD }, NOW)), ['b']);
  });
  test('пора повторить: «Повторить» и «Учу» с прошедшим интервалом', () => {
    // c: серия 1, верный 2 дня назад → интервал 1 день прошёл; d: выучено сегодня — не пора
    assert.deepEqual(ids(filterDictionary(words, { which: WHICH.DUE }, NOW)), ['c', 'b']);
  });
  test('категории: хотя бы одна из выбранных', () => {
    assert.deepEqual(ids(filterDictionary(words, { categories: ['Еда', 'Дом'] }, NOW)), ['b', 'a']);
  });
  test('всё вместе с поиском', () => {
    assert.deepEqual(ids(filterDictionary(words, { lang: 'es', categories: ['Unidad 3'], query: 'песн' }, NOW)), ['c']);
  });
  test('исходный массив не меняется', () => {
    const before = ids(words);
    filterDictionary(words, { sort: SORT.ALPHA }, NOW);
    assert.deepEqual(ids(words), before);
  });
});

group('dict: сортировка', () => {
  test('сначала старые; при равной дате — исходный порядок', () => {
    assert.deepEqual(ids(sortWords(words, SORT.OLDEST)), ['a', 'b', 'c', 'd', 'e']);
  });
  test('по алфавиту без учёта регистра и ударений; кириллица раньше латиницы (русская сортировка)', () => {
    assert.deepEqual(ids(sortWords(words, SORT.ALPHA)), ['d', 'e', 'a', 'c', 'b']);
  });
});

group('dict: языки и категории', () => {
  test('listLangs по числу слов', () => {
    assert.deepEqual(listLangs(words), [{ code: 'en', count: 3 }, { code: 'es', count: 2 }]);
  });
  test('listCategories по алфавиту (кириллица первой), с учётом языка', () => {
    assert.deepEqual(listCategories(words).map((c) => c.name), ['Дом', 'Еда', 'Unidad 3', 'Unit 2']);
    assert.deepEqual(listCategories(words, 'es'), [{ name: 'Unidad 3', count: 2 }]);
  });
});

group('dict: подписи', () => {
  test('plural', () => {
    const f = ['слово', 'слова', 'слов'];
    assert.equal(plural(1, f), 'слово');
    assert.equal(plural(3, f), 'слова');
    assert.equal(plural(11, f), 'слов');
    assert.equal(plural(22, f), 'слова');
    assert.equal(plural(25, f), 'слов');
  });
  test('countLabel', () => {
    assert.equal(countLabel(142, 142), '142 слова');
    assert.equal(countLabel(12, 142), 'Найдено 12 из 142');
  });
  test('daysAgo и relativeDay', () => {
    assert.equal(daysAgo(day(-1), NOW), 1);
    assert.equal(relativeDay(day(0), NOW), 'сегодня');
    assert.equal(relativeDay(day(-1), NOW), 'вчера');
    assert.equal(relativeDay(day(-5), NOW), '5 дней назад');
    assert.equal(relativeDay(day(1), NOW), 'завтра');
    assert.equal(relativeDay(day(3), NOW), 'через 3 дня');
    assert.equal(relativeDay(new Date(2026, 0, 5), NOW), '05.01.2026');
    assert.equal(relativeDay(null, NOW), '');
  });
  test('formatDate', () => {
    assert.equal(formatDate(new Date(2026, 2, 9)), '09.03.2026');
  });
});

group('dict: правка слова', () => {
  test('меняет поля, прогресс не трогает', () => {
    const r = applyEdit(words, 'b', {
      word: '  house ', translations: 'дом,  жилище, дом', transcription: '[haʊs]', categories: 'Дом', example: ' My house. ',
    });
    assert.ok(r.ok);
    assert.equal(r.word.word, 'house');
    assert.deepEqual(r.word.translations, ['дом', 'жилище']);
    assert.deepEqual(r.word.categories, ['Дом']);
    assert.equal(r.word.example, 'My house.');
    assert.equal(r.word.status, STATUS.REVIEW);
    assert.equal(r.word.totalWrong, 3);
    assert.equal(r.word.hard, true);
    assert.equal(words[1].word, 'House', 'исходное слово не меняется');
  });
  test('пустое слово или перевод — ошибка', () => {
    assert.equal(applyEdit(words, 'a', { word: ' ', translations: 'x' }).field, 'word');
    assert.equal(applyEdit(words, 'a', { word: 'apple', translations: ' , ' }).field, 'translations');
  });
  test('нельзя сделать дубль другого слова того же языка', () => {
    const r = applyEdit(words, 'a', { word: 'HOUSE', translations: 'дом' });
    assert.notOk(r.ok);
    assert.equal(r.field, 'word');
  });
  test('то же слово в другом языке — можно', () => {
    assert.ok(applyEdit(words, 'e', { word: 'house', translations: 'дом' }).ok);
  });
  test('неизвестный id', () => {
    assert.notOk(applyEdit(words, 'zzz', { word: 'a', translations: 'b' }).ok);
  });
});

group('dict: надгробия и updatedAt', () => {
  const T0 = new Date('2026-12-01T10:00:00.000Z');
  const T1 = new Date('2026-12-02T10:00:00.000Z');
  test('removeWords: слова уходят, остаются надгробия', () => {
    const words = [createWord({ id: 'a', word: 'a', translations: 'а' }, T0), createWord({ id: 'b', word: 'b', translations: 'б' }, T0)];
    const r = removeWords(words, [], ['a'], T1);
    assert.deepEqual(r.words.map((w) => w.id), ['b']);
    assert.deepEqual(r.tombstones, [{ id: 'a', deletedAt: T1.toISOString() }]);
    assert.equal(r.removed, 1);
    assert.equal(words.length, 2, 'исходный массив не меняется');
  });
  test('removeWords: неизвестный id — ничего не удаляется', () => {
    const words = [createWord({ id: 'a', word: 'a', translations: 'а' }, T0)];
    const r = removeWords(words, [{ id: 'z', deletedAt: T0.toISOString() }], ['nope'], T1);
    assert.equal(r.words.length, 1);
    assert.equal(r.tombstones.length, 1);
  });
  test('mergeTombstones: при повторе — более поздняя дата', () => {
    const r = mergeTombstones([{ id: 'a', deletedAt: T1.toISOString() }], [{ id: 'a', deletedAt: T0.toISOString() }]);
    assert.deepEqual(r, [{ id: 'a', deletedAt: T1.toISOString() }]);
  });
  test('applyEdit обновляет updatedAt', () => {
    const words = [createWord({ id: 'a', word: 'dog', translations: 'собака' }, T0)];
    assert.equal(words[0].updatedAt, T0.toISOString());
    const r = applyEdit(words, 'a', { word: 'dog', translations: 'пёс' }, T1);
    assert.equal(r.word.updatedAt, T1.toISOString());
  });
});

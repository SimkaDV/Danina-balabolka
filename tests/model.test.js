import { group, test, assert } from './runner.js';
import {
  STATUS, cleanText, normalizeText, dupKey, wordKey, splitList, parseTranslations,
  mergeLists, createWord, normalizeWord,
} from '../js/model.js';

const NOW = new Date(2026, 0, 10, 12, 0);

group('model: нормализация', () => {
  test('cleanText сжимает пробелы и обрезает края', () => {
    assert.equal(cleanText('  big   red\t house \n'), 'big red house');
    assert.equal(cleanText(null), '');
  });
  test('normalizeText: регистр, ё/е, пробелы', () => {
    assert.equal(normalizeText('  Ёлка   ЗЕЛЁНАЯ '), 'елка зеленая');
    assert.equal(normalizeText('HoUsE'), 'house');
  });
  test('ключ дубля: слово + язык', () => {
    assert.equal(dupKey(' House ', 'en'), dupKey('house', 'EN'));
    assert.ok(dupKey('casa', 'es') !== dupKey('casa', 'en'), 'разные языки — не дубли');
    assert.equal(dupKey('Ёж', 'en'), dupKey('еж', 'en'));
  });
  test('ключ дубля для объекта слова', () => {
    const w = createWord({ word: 'Take  off', lang: 'en' }, NOW);
    assert.equal(wordKey(w), dupKey('take off', 'en'));
  });
});

group('model: переводы и категории', () => {
  test('разбор переводов через запятую', () => {
    assert.deepEqual(parseTranslations('дом, здание ,  жильё'), ['дом', 'здание', 'жильё']);
  });
  test('пустые части и повторы выкидываются', () => {
    assert.deepEqual(parseTranslations('дом,, Дом , ,ДОМ,жилье,жильё'), ['дом', 'жилье']);
  });
  test('пустая строка → пустой массив', () => {
    assert.deepEqual(parseTranslations(''), []);
    assert.deepEqual(parseTranslations(undefined), []);
  });
  test('массив на входе тоже чистится', () => {
    assert.deepEqual(splitList([' a ', 'b', 'A']), ['a', 'b']);
  });
  test('mergeLists объединяет категории без повторов', () => {
    assert.deepEqual(mergeLists(['Еда', 'Дом'], ['дом', 'Глаголы']), ['Еда', 'Дом', 'Глаголы']);
  });
});

group('model: фабрика слова', () => {
  test('все поля по умолчанию', () => {
    const w = createWord({
      word: ' apple ', translations: 'яблоко, яблоня', transcription: '[ˈæp.əl]',
      categories: 'Еда, Фрукты', example: 'An apple a day.', lang: 'EN',
    }, NOW);
    assert.ok(typeof w.id === 'string' && w.id.length > 0, 'есть id');
    assert.equal(w.word, 'apple');
    assert.deepEqual(w.translations, ['яблоко', 'яблоня']);
    assert.equal(w.transcription, '[ˈæp.əl]');
    assert.deepEqual(w.categories, ['Еда', 'Фрукты']);
    assert.equal(w.example, 'An apple a day.');
    assert.equal(w.lang, 'en');
    assert.equal(w.status, STATUS.NEW);
    assert.equal(w.hard, false);
    assert.equal(w.addedAt, NOW.toISOString());
    assert.equal(w.lastReviewedAt, null);
    assert.equal(w.lastCorrectAt, null);
    assert.equal(w.streakDay, null);
    assert.equal(w.streak, 0);
    assert.equal(w.totalCorrect, 0);
    assert.equal(w.totalWrong, 0);
  });
  test('id уникальны', () => {
    assert.ok(createWord({ word: 'a' }).id !== createWord({ word: 'a' }).id);
  });
  test('normalizeWord заполняет недостающие поля и не теряет существующие', () => {
    const w = normalizeWord({
      id: 'x1', word: 'casa', translation: 'дом', lang: 'es',
      status: 'learning', streak: 2, totalWrong: '1', addedAt: '2025-05-01T10:00:00.000Z',
    }, NOW);
    assert.equal(w.id, 'x1');
    assert.deepEqual(w.translations, ['дом']);
    assert.equal(w.status, 'learning');
    assert.equal(w.streak, 2);
    assert.equal(w.totalWrong, 1);
    assert.equal(w.totalCorrect, 0);
    assert.equal(w.hard, false);
    assert.deepEqual(w.categories, []);
    assert.equal(w.addedAt, '2025-05-01T10:00:00.000Z');
  });
  test('normalizeWord чинит неизвестный статус и мусор в счётчиках', () => {
    const w = normalizeWord({ word: 'x', status: 'weird', streak: -3, totalCorrect: 'abc' }, NOW);
    assert.equal(w.status, STATUS.NEW);
    assert.equal(w.streak, 0);
    assert.equal(w.totalCorrect, 0);
  });
});

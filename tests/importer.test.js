import { group, test, assert } from './runner.js';
import {
  splitFields, parseLine, parseText, decodeBytes, isSupportedFile, isJsonFile,
  previewImport, mergeImport, pluralWords, IMPORT_PROMPT,
} from '../js/importer.js';
import { createWord } from '../js/model.js';

const NOW = new Date(2026, 0, 10, 12, 0);

group('importer: строка', () => {
  test('полная строка из пяти полей', () => {
    assert.deepEqual(parseLine('bailar ; танцевать ; [baiˈlar] ; Música, Глаголы ; Vamos a bailar.'), {
      word: 'bailar',
      translations: ['танцевать'],
      transcription: '[baiˈlar]',
      categories: ['Música', 'Глаголы'],
      example: 'Vamos a bailar.',
    });
  });
  test('несколько переводов через запятую', () => {
    assert.deepEqual(parseLine('house;дом, здание ,жильё').translations, ['дом', 'здание', 'жильё']);
  });
  test('пустые поля и только слово + перевод', () => {
    const it = parseLine('dog ; собака ;  ;  ; ');
    assert.equal(it.transcription, '');
    assert.deepEqual(it.categories, []);
    assert.equal(it.example, '');
    assert.equal(parseLine('cat;кошка').word, 'cat');
  });
  test('лишние поля после пятого игнорируются', () => {
    const it = parseLine('a;б;в;г;д;е;ж');
    assert.equal(it.example, 'д');
  });
  test('без слова или без перевода — не слово', () => {
    assert.equal(parseLine(' ; перевод'), null);
    assert.equal(parseLine('word ;  ; [w]'), null);
    assert.equal(parseLine('просто текст без разделителя'), null);
  });
  test('нумерация и маркеры списка срезаются', () => {
    assert.equal(parseLine('1. apple ; яблоко').word, 'apple');
    assert.equal(parseLine('12) apple ; яблоко').word, 'apple');
    assert.equal(parseLine('- apple ; яблоко').word, 'apple');
  });
  test('строка-заголовок пропускается', () => {
    assert.equal(parseLine('слово;перевод;транскрипция;категории;пример'), null);
    assert.equal(parseLine('Word ; Translation'), null);
  });
  test('табуляция как запасной разделитель', () => {
    assert.deepEqual(parseLine('cat\tкошка\t[kæt]').translations, ['кошка']);
  });
});

group('importer: CSV-кавычки', () => {
  test('поле в кавычках может содержать «;»', () => {
    assert.deepEqual(splitFields('"a;b";c'), ['a;b', 'c']);
  });
  test('удвоенная кавычка внутри поля', () => {
    assert.deepEqual(splitFields('"say ""hi""";сказать'), ['say "hi"', 'сказать']);
  });
  test('кавычка в середине поля — обычный символ', () => {
    const it = parseLine('hi ; привет ; ; ; He said "hi" to me');
    assert.equal(it.example, 'He said "hi" to me');
  });
  test('незакрытая кавычка не ломает строку', () => {
    const it = parseLine('"oops ; ой');
    assert.equal(it.word, '"oops');
    assert.deepEqual(it.translations, ['ой']);
  });
  test('строка из CSV целиком в кавычках', () => {
    const it = parseLine('"apple";"яблоко, яблоня";"[ˈæpəl]";"Еда";"An apple a day; keeps doctor away"');
    assert.deepEqual(it.translations, ['яблоко', 'яблоня']);
    assert.equal(it.example, 'An apple a day; keeps doctor away');
  });
});

group('importer: текст', () => {
  test('BOM, \\r\\n, пустые строки и мусор считаются', () => {
    const text = '﻿cat;кошка\r\n\r\nмусор\r\ndog;собака\r\n```\r\n';
    const r = parseText(text);
    assert.deepEqual(r.items.map((i) => i.word), ['cat', 'dog']);
    assert.equal(r.empty, 1);
    assert.equal(r.skipped, 2);
    assert.equal(r.lines, 4);
  });
  test('старый Mac \\r тоже разделяет строки', () => {
    assert.equal(parseText('a;б\rc;д').items.length, 2);
  });
  test('повтор внутри текста склеивается', () => {
    const r = parseText('Cat;кошка;;Животные\ncat;кот, кошка;[kæt];Дом');
    assert.equal(r.items.length, 1);
    assert.equal(r.repeats, 1);
    assert.deepEqual(r.items[0].translations, ['кот', 'кошка']);
    assert.deepEqual(r.items[0].categories, ['Животные', 'Дом']);
    assert.equal(r.items[0].transcription, '[kæt]');
  });
  test('пустой текст', () => {
    const r = parseText('');
    assert.deepEqual(r.items, []);
    assert.equal(r.skipped, 0);
    assert.equal(r.empty, 0);
  });
});

group('importer: файлы', () => {
  test('UTF-8 с BOM', () => {
    const bytes = new Uint8Array([0xEF, 0xBB, 0xBF, ...new TextEncoder().encode('кот;cat')]);
    assert.equal(decodeBytes(bytes), 'кот;cat');
  });
  test('windows-1251 (CSV из русского Excel)', () => {
    // «дом» в cp1251: e4 ee ec
    const bytes = new Uint8Array([0x68, 0x6F, 0x75, 0x73, 0x65, 0x3B, 0xE4, 0xEE, 0xEC]);
    assert.equal(decodeBytes(bytes.buffer), 'house;дом');
  });
  test('только .txt, .csv и .json', () => {
    assert.ok(isSupportedFile('words.TXT'));
    assert.ok(isSupportedFile('list.csv'));
    assert.ok(isSupportedFile('balabolka-backup-2026-12-22.json'));
    assert.notOk(isSupportedFile('list.xlsx'));
  });
  test('файл выгрузки узнаём по имени и по содержимому (.txt с Android)', () => {
    assert.ok(isJsonFile('list.JSON', ''));
    assert.ok(isJsonFile('list.txt', '\uFEFF \n{"format":"balabolka-list"}'));
    assert.notOk(isJsonFile('words.txt', 'house ; дом'));
    assert.notOk(isJsonFile('words.csv', '[a] ; б'));
  });
});

group('importer: превью и слияние', () => {
  const existing = () => {
    const w = createWord({ word: 'Canción', translations: 'песня', categories: 'Música', lang: 'es' }, NOW);
    Object.assign(w, { status: 'learning', streak: 2, totalCorrect: 5, totalWrong: 1, lastCorrectAt: NOW.toISOString() });
    return [w, createWord({ word: 'song', translations: 'песня', lang: 'en' }, NOW)];
  };
  const items = parseText('canción ; песня, напев ; [kanˈθjon] ; Música, Песни\nbailar ; танцевать\nsong ; песня').items;

  test('превью учитывает язык', () => {
    assert.deepEqual(previewImport(existing(), items, 'es'), { recognized: 3, fresh: 2, dups: 1 });
    assert.deepEqual(previewImport(existing(), items, 'en'), { recognized: 3, fresh: 2, dups: 1 });
    assert.deepEqual(previewImport([], items, 'es'), { recognized: 3, fresh: 3, dups: 0 });
  });
  test('дубль: перевод обновлён, категории добавлены, прогресс не тронут', () => {
    const before = existing();
    const { words, added, updated } = mergeImport(before, items, { lang: 'es', category: 'Unidad 3', now: NOW });
    assert.equal(added, 2);
    assert.equal(updated, 1);
    assert.equal(words.length, 4);
    const c = words.find((w) => w.word === 'Canción');
    assert.equal(c.id, before[0].id);
    assert.deepEqual(c.translations, ['песня', 'напев']);
    assert.deepEqual(c.categories, ['Música', 'Песни', 'Unidad 3']);
    assert.equal(c.transcription, '[kanˈθjon]', 'пустая транскрипция дополнена');
    assert.equal(c.status, 'learning');
    assert.equal(c.streak, 2);
    assert.equal(c.totalCorrect, 5);
    assert.equal(c.totalWrong, 1);
    assert.equal(c.lastCorrectAt, NOW.toISOString());
  });
  test('исходный массив и слова не меняются', () => {
    const before = existing();
    const snapshot = JSON.stringify(before);
    mergeImport(before, items, { lang: 'es', category: 'X', now: NOW });
    assert.equal(JSON.stringify(before), snapshot);
  });
  test('новые слова: язык, статус «Новое», общая категория', () => {
    const { words } = mergeImport([], items, { lang: 'es', category: 'Unidad 3', now: NOW });
    const b = words.find((w) => w.word === 'bailar');
    assert.equal(b.lang, 'es');
    assert.equal(b.status, 'new');
    assert.deepEqual(b.categories, ['Unidad 3']);
    assert.equal(b.addedAt, NOW.toISOString());
  });
  test('тот же текст в другом языке — новые слова, не дубли', () => {
    const { added, updated } = mergeImport(existing(), items, { lang: 'en', now: NOW });
    assert.equal(added, 2);
    assert.equal(updated, 1); // song
  });
  test('повторный импорт того же списка ничего не добавляет', () => {
    const first = mergeImport([], items, { lang: 'es', now: NOW }).words;
    const second = mergeImport(first, items, { lang: 'es', now: NOW });
    assert.equal(second.added, 0);
    assert.equal(second.updated, 3);
    assert.equal(second.words.length, 3);
  });
  test('существующая транскрипция и пример не затираются', () => {
    const w = createWord({ word: 'dog', translations: 'собака', transcription: '[dɒg]', example: 'Old.', lang: 'en' }, NOW);
    const { words } = mergeImport([w], parseText('dog;пёс;[dog];;New.').items, { lang: 'en' });
    assert.equal(words[0].transcription, '[dɒg]');
    assert.equal(words[0].example, 'Old.');
    assert.deepEqual(words[0].translations, ['пёс']);
  });
});

group('importer: тексты', () => {
  test('склонение «слово»', () => {
    assert.equal(pluralWords(1), '1 слово');
    assert.equal(pluralWords(3), '3 слова');
    assert.equal(pluralWords(11), '11 слов');
    assert.equal(pluralWords(21), '21 слово');
    assert.equal(pluralWords(24), '24 слова');
    assert.equal(pluralWords(112), '112 слов');
  });
  test('пример строки из промпта разбирается парсером', () => {
    const line = IMPORT_PROMPT.split('\n').find((l) => l.startsWith('apple'));
    const it = parseLine(line);
    assert.equal(it.word, 'apple');
    assert.deepEqual(it.categories, ['Еда']);
  });
});

group('importer: updatedAt', () => {
  test('дубль при импорте получает updatedAt = now, новое слово — дату добавления', () => {
    const T0 = new Date('2026-12-01T10:00:00.000Z');
    const T1 = new Date('2026-12-05T10:00:00.000Z');
    const old = createWord({ word: 'dog', translations: 'собака', lang: 'en' }, T0);
    const r = mergeImport([old], [
      { word: 'dog', translations: ['пёс'], categories: [], transcription: '', example: '' },
      { word: 'cat', translations: ['кошка'], categories: [], transcription: '', example: '' },
    ], { lang: 'en', now: T1 });
    assert.equal(r.words[0].updatedAt, T1.toISOString());
    assert.equal(r.words[1].updatedAt, T1.toISOString());
    assert.equal(old.updatedAt, T0.toISOString(), 'исходное слово не меняется');
  });
});

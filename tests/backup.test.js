import { group, test, assert } from './runner.js';
import { createWord, STATUS } from '../js/model.js';
import { SCHEMA_VERSION } from '../js/store.js';
import { resetProgress } from '../js/srs.js';
import { splitForRemoval } from '../js/dict.js';
import {
  BACKUP_FORMAT, LIST_FORMAT, backupFileName, makeBackup, makeShareList, parseBackup,
  mergeBackupWords, applyBackupToState, applyListToWords, backupReminder, daysSince,
} from '../js/backup.js';

const NOW = new Date(2026, 11, 18, 12, 0);
const daysAgo = (n) => new Date(2026, 11, 18 - n, 10, 0).toISOString();

const mk = (word, extra = {}, lang = 'en') => ({ ...createWord({ word, translations: 'перевод ' + word, lang, categories: extra.cats || '' }, NOW), ...extra });

const state = (words = [], settings = {}, meta = {}) => ({
  version: SCHEMA_VERSION,
  words,
  settings: { newPerGame: 10, backupReminderDays: 7, ...settings },
  meta: { createdAt: daysAgo(30), lastBackupAt: null, ...meta },
});

group('backup: создание', () => {
  test('имя файла — balabolka-backup-ГГГГ-ММ-ДД.json по местной дате', () => {
    assert.equal(backupFileName(NOW), 'balabolka-backup-2026-12-18.json');
  });
  test('в бэкапе формат, версия, дата, тема, слова с прогрессом и настройки; meta нет', () => {
    const w = mk('dog', { status: STATUS.LEARNED, streak: 3 });
    const b = makeBackup(state([w], { newPerGame: 5 }, { lastBackupAt: daysAgo(1) }), 'classic', NOW);
    assert.equal(b.format, BACKUP_FORMAT);
    assert.equal(b.version, SCHEMA_VERSION);
    assert.equal(b.exportedAt, NOW.toISOString());
    assert.equal(b.theme, 'classic');
    assert.equal(b.words[0].streak, 3);
    assert.equal(b.settings.newPerGame, 5);
    assert.equal(b.meta, undefined);
  });
  test('бэкап → JSON → разбор возвращает те же слова и тему', () => {
    const words = [mk('dog', { status: STATUS.LEARNING, streak: 1, lastReviewedAt: daysAgo(1) }), mk('perro', {}, 'es')];
    const p = parseBackup(JSON.stringify(makeBackup(state(words), 'forest', NOW)));
    assert.ok(p.ok);
    assert.equal(p.kind, 'backup');
    assert.equal(p.theme, 'forest');
    assert.deepEqual(p.words, words);
    assert.equal(p.skipped, 0);
  });
});

group('backup: разбор файла', () => {
  test('битый JSON → понятная ошибка', () => {
    const p = parseBackup('{"format": "balabolka-backup", "words": [');
    assert.notOk(p.ok);
    assert.ok(/повреждён/.test(p.error));
  });
  test('чужой JSON → ошибка', () => {
    assert.notOk(parseBackup('{"hello": 1}').ok);
    assert.notOk(parseBackup('[1,2,3]').ok);
    assert.notOk(parseBackup('"строка"').ok);
  });
  test('нет списка слов → ошибка', () => {
    assert.notOk(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 2 })).ok);
  });
  test('бэкап из более новой версии не принимается', () => {
    const p = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: SCHEMA_VERSION + 1, words: [] }));
    assert.notOk(p.ok);
    assert.ok(/новой версии/.test(p.error));
  });
  test('все слова битые → ошибка; часть битых — пропускаются', () => {
    assert.notOk(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 2, words: [{ foo: 1 }, { word: 'x' }] })).ok);
    const p = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 2, words: [{ word: 'dog', translations: ['собака'], lang: 'en' }, { word: '' }, null] }));
    assert.ok(p.ok);
    assert.equal(p.words.length, 1);
    assert.equal(p.skipped, 2);
  });
  test('старая версия схемы (1) мигрирует: строки → массивы, недостающие поля', () => {
    const p = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 1, words: [{ id: 'a', word: 'dog', translations: 'собака, пёс', lang: 'en', categories: 'Животные' }] }));
    assert.ok(p.ok);
    const w = p.words[0];
    assert.equal(w.id, 'a');
    assert.deepEqual(w.translations, ['собака', 'пёс']);
    assert.deepEqual(w.categories, ['Животные']);
    assert.equal(w.status, STATUS.NEW);
    assert.equal(w.streak, 0);
  });
  test('«сырое» состояние из localStorage тоже принимается как бэкап', () => {
    const p = parseBackup(JSON.stringify(state([mk('dog')])));
    assert.ok(p.ok);
    assert.equal(p.kind, 'backup');
    assert.equal(p.theme, null);
  });
  test('без поля theme или с неизвестной темой → theme: null', () => {
    const base = { format: BACKUP_FORMAT, version: 2, words: [mk('dog')] };
    assert.equal(parseBackup(JSON.stringify(base)).theme, null);
    assert.equal(parseBackup(JSON.stringify({ ...base, theme: 'neon' })).theme, null);
    assert.equal(parseBackup(JSON.stringify({ ...base, theme: 'classic' })).theme, 'classic');
  });
  test('BOM в начале файла не мешает', () => {
    assert.ok(parseBackup('﻿' + JSON.stringify({ format: BACKUP_FORMAT, version: 2, words: [] })).ok);
  });
  test('настройки: берутся только известные поля', () => {
    const p = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 2, words: [], settings: { newPerGame: 20, backupReminderDays: 14, evil: 1, game: { mode: 'input' } } }));
    assert.equal(p.settings.newPerGame, 20);
    assert.equal(p.settings.backupReminderDays, 14);
    assert.equal(p.settings.evil, undefined);
    assert.deepEqual(p.settings.game, { mode: 'input' });
  });
  test('список для обмена → kind list, группы по языкам', () => {
    const list = makeShareList([mk('dog', { status: STATUS.LEARNED, streak: 4 }), mk('perro', {}, 'es'), mk('cat')], NOW);
    assert.equal(list.format, LIST_FORMAT);
    assert.equal(list.words[0].streak, undefined, 'без прогресса');
    const p = parseBackup(JSON.stringify(list));
    assert.ok(p.ok);
    assert.equal(p.kind, 'list');
    assert.equal(p.total, 3);
    assert.deepEqual(p.groups.map((g) => [g.lang, g.items.length]), [['en', 2], ['es', 1]]);
  });
});

group('backup: «Объединить»', () => {
  test('новые слова добавляются', () => {
    const r = mergeBackupWords([mk('dog')], [mk('cat')]);
    assert.equal(r.words.length, 2);
    assert.equal(r.added, 1);
  });
  test('совпадающее слово: берётся вариант с более свежей датой повторения, id свой, категории объединяются', () => {
    const cur = mk('Dog', { id: 'mine', cats: 'Животные', status: STATUS.LEARNING, streak: 1, lastReviewedAt: daysAgo(5) });
    const inc = mk('dog', { id: 'theirs', cats: 'Дом', status: STATUS.LEARNED, streak: 3, lastReviewedAt: daysAgo(1) });
    const r = mergeBackupWords([cur], [inc]);
    assert.equal(r.words.length, 1);
    assert.equal(r.updated, 1);
    const w = r.words[0];
    assert.equal(w.id, 'mine');
    assert.equal(w.status, STATUS.LEARNED);
    assert.equal(w.streak, 3);
    assert.deepEqual(w.categories, ['Животные', 'Дом']);
  });
  test('свой вариант свежее — остаётся свой прогресс, категории всё равно объединяются', () => {
    const cur = mk('dog', { cats: 'А', status: STATUS.LEARNED, lastReviewedAt: daysAgo(1) });
    const inc = mk('dog', { cats: 'Б', status: STATUS.REVIEW, lastReviewedAt: daysAgo(3) });
    const r = mergeBackupWords([cur], [inc]);
    assert.equal(r.kept, 1);
    assert.equal(r.words[0].status, STATUS.LEARNED);
    assert.deepEqual(r.words[0].categories, ['А', 'Б']);
  });
  test('без дат повторения у обоих — остаётся своё; с датой лучше, чем без', () => {
    assert.equal(mergeBackupWords([mk('dog', { example: 'мой' })], [mk('dog', { example: 'чужой' })]).words[0].example, 'мой');
    assert.equal(mergeBackupWords([mk('dog')], [mk('dog', { status: STATUS.LEARNING, lastReviewedAt: daysAgo(2) })]).words[0].status, STATUS.LEARNING);
  });
  test('то же слово в другом языке — не дубль', () => {
    assert.equal(mergeBackupWords([mk('no', {}, 'en')], [mk('no', {}, 'es')]).words.length, 2);
  });
  test('merge: настройки свои, слова объединены', () => {
    const p = parseBackup(JSON.stringify(makeBackup(state([mk('cat')], { newPerGame: 30 }), null, NOW)));
    const { state: next, stats } = applyBackupToState(state([mk('dog')], { newPerGame: 5 }), p, 'merge');
    assert.equal(next.words.length, 2);
    assert.equal(next.settings.newPerGame, 5);
    assert.equal(stats.added, 1);
  });
  test('replace: слова и настройки из файла, meta своя', () => {
    const p = parseBackup(JSON.stringify(makeBackup(state([mk('cat')], { newPerGame: 30 }), null, NOW)));
    const cur = state([mk('dog'), mk('fox')], { newPerGame: 5 }, { lastBackupAt: daysAgo(2) });
    const { state: next, stats } = applyBackupToState(cur, p, 'replace');
    assert.deepEqual(next.words.map((w) => w.word), ['cat']);
    assert.equal(next.settings.newPerGame, 30);
    assert.equal(next.meta.lastBackupAt, daysAgo(2));
    assert.equal(stats.removed, 2);
  });
  test('исходное состояние не меняется', () => {
    const cur = state([mk('dog')]);
    const copy = JSON.parse(JSON.stringify(cur));
    applyBackupToState(cur, parseBackup(JSON.stringify(makeBackup(state([mk('dog', { lastReviewedAt: daysAgo(1) }), mk('cat')]), null, NOW))), 'merge');
    assert.deepEqual(cur, copy);
  });
  test('список для обмена — как импорт: новые слова «Новые», у дублей перевод обновлён, прогресс цел', () => {
    const cur = [mk('dog', { status: STATUS.LEARNED, streak: 3, translations: ['пёс'] })];
    const p = parseBackup(JSON.stringify({ format: LIST_FORMAT, version: 1, words: [
      { word: 'dog', translations: ['собака'], categories: ['Животные'], lang: 'en' },
      { word: 'gato', translations: ['кошка'], lang: 'es' },
    ] }));
    const r = applyListToWords(cur, p, NOW);
    assert.equal(r.added, 1);
    assert.equal(r.updated, 1);
    const dog = r.words.find((w) => w.word === 'dog');
    assert.equal(dog.status, STATUS.LEARNED);
    assert.deepEqual(dog.translations, ['собака']);
    assert.equal(r.words.find((w) => w.word === 'gato').status, STATUS.NEW);
  });
});

group('backup: файлы времён «Зубрилки»', () => {
  test('метки форматов — balabolka-*', () => {
    assert.equal(BACKUP_FORMAT, 'balabolka-backup');
    assert.equal(LIST_FORMAT, 'balabolka-list');
  });
  test('старый бэкап zubrilka-backup принимается', () => {
    const p = parseBackup(JSON.stringify({ format: 'zubrilka-backup', version: 2, words: [{ word: 'dog', translations: ['собака'], lang: 'en' }] }));
    assert.ok(p.ok);
    assert.equal(p.kind, 'backup');
    assert.equal(p.words.length, 1);
  });
  test('старый список zubrilka-list принимается', () => {
    const p = parseBackup(JSON.stringify({ format: 'zubrilka-list', version: 1, words: [{ word: 'gato', translations: ['кошка'], lang: 'es' }] }));
    assert.ok(p.ok);
    assert.equal(p.kind, 'list');
  });
});

group('backup: напоминание', () => {
  test('daysSince: календарные дни', () => {
    assert.equal(daysSince(daysAgo(0), NOW), 0);
    assert.equal(daysSince(daysAgo(7), NOW), 7);
    assert.equal(daysSince(null, NOW), null);
  });
  test('нет слов — не напоминаем', () => {
    assert.notOk(backupReminder(state([], {}, { lastBackupAt: daysAgo(100) }), NOW).show);
  });
  test('бэкап 7+ дней назад — напоминаем; 6 дней — нет', () => {
    assert.ok(backupReminder(state([mk('dog')], {}, { lastBackupAt: daysAgo(7) }), NOW).show);
    assert.equal(backupReminder(state([mk('dog')], {}, { lastBackupAt: daysAgo(9) }), NOW).days, 9);
    assert.notOk(backupReminder(state([mk('dog')], {}, { lastBackupAt: daysAgo(6) }), NOW).show);
  });
  test('частота настраивается; 0 — не напоминать', () => {
    assert.notOk(backupReminder(state([mk('dog')], { backupReminderDays: 14 }, { lastBackupAt: daysAgo(10) }), NOW).show);
    assert.ok(backupReminder(state([mk('dog')], { backupReminderDays: 3 }, { lastBackupAt: daysAgo(3) }), NOW).show);
    assert.notOk(backupReminder(state([mk('dog')], { backupReminderDays: 0 }, { lastBackupAt: daysAgo(300) }), NOW).show);
  });
  test('бэкапа не было — отсчёт от самого раннего слова', () => {
    const fresh = { ...mk('dog'), addedAt: daysAgo(2) };
    const old = { ...mk('cat'), addedAt: daysAgo(8) };
    assert.notOk(backupReminder(state([fresh]), NOW).show);
    const r = backupReminder(state([fresh, old]), NOW);
    assert.ok(r.show);
    assert.ok(r.never);
  });
  test('«Позже» прячет напоминание на день', () => {
    assert.notOk(backupReminder(state([mk('dog')], {}, { lastBackupAt: daysAgo(9), backupReminderSnoozedAt: daysAgo(0) }), NOW).show);
    assert.ok(backupReminder(state([mk('dog')], {}, { lastBackupAt: daysAgo(9), backupReminderSnoozedAt: daysAgo(1) }), NOW).show);
  });
});

group('сброс прогресса и удаление слов', () => {
  test('resetProgress: снова «Новое», счётчики и даты с нуля, слово и категории остаются', () => {
    const w = mk('dog', { cats: 'Животные', status: STATUS.LEARNED, hard: true, streak: 3, streakDay: '2026-12-17', totalCorrect: 5, totalWrong: 4, lastReviewedAt: daysAgo(1), lastCorrectAt: daysAgo(1) });
    const r = resetProgress(w);
    assert.equal(r.status, STATUS.NEW);
    assert.equal(r.hard, false);
    assert.equal(r.streak, 0);
    assert.equal(r.totalCorrect, 0);
    assert.equal(r.totalWrong, 0);
    assert.equal(r.lastReviewedAt, null);
    assert.equal(r.lastCorrectAt, null);
    assert.equal(r.streakDay, null);
    assert.equal(r.word, 'dog');
    assert.deepEqual(r.categories, ['Животные']);
    assert.equal(r.addedAt, w.addedAt);
    assert.equal(w.status, STATUS.LEARNED, 'исходное не меняется');
  });
  test('splitForRemoval: все / по языку / по категории / язык и категория', () => {
    const words = [mk('dog', { cats: 'Животные' }), mk('bread', { cats: 'Еда' }), mk('perro', { cats: 'Животные' }, 'es')];
    assert.equal(splitForRemoval(words).removed.length, 3);
    assert.deepEqual(splitForRemoval(words, { lang: 'es' }).removed.map((w) => w.word), ['perro']);
    assert.deepEqual(splitForRemoval(words, { category: 'Животные' }).removed.map((w) => w.word), ['dog', 'perro']);
    const r = splitForRemoval(words, { lang: 'en', category: 'Животные' });
    assert.deepEqual(r.removed.map((w) => w.word), ['dog']);
    assert.deepEqual(r.keep.map((w) => w.word), ['bread', 'perro']);
  });
});

group('backup: схема 3 (updatedAt, надгробия)', () => {
  const grave = (id, at = daysAgo(2)) => ({ id, deletedAt: at });
  test('надгробия входят в бэкап и читаются обратно', () => {
    const s = { ...state([mk('dog')]), tombstones: [grave('gone')] };
    const b = makeBackup(s, null, NOW);
    assert.deepEqual(b.tombstones, [grave('gone')]);
    const p = parseBackup(JSON.stringify(b));
    assert.deepEqual(p.tombstones, [grave('gone')]);
  });
  test('бэкап без надгробий (схема 2) → пустой список, слова получают updatedAt', () => {
    const p = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 2, words: [{ id: 'a', word: 'dog', translations: ['собака'], lang: 'en', addedAt: daysAgo(3) }] }));
    assert.ok(p.ok);
    assert.deepEqual(p.tombstones, []);
    assert.equal(p.words[0].updatedAt, daysAgo(3));
    assert.equal(p.words[0].source, null);
  });
  test('бэкап новее приложения не принимается', () => {
    const p = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: SCHEMA_VERSION + 1, words: [] }));
    assert.notOk(p.ok);
  });
  test('при равной дате повторения решает более свежий updatedAt', () => {
    const cur = mk('dog', { id: 'mine', lastReviewedAt: daysAgo(2), updatedAt: daysAgo(2), example: 'old' });
    const inc = mk('dog', { id: 'theirs', lastReviewedAt: daysAgo(2), updatedAt: daysAgo(1), example: 'new' });
    const r = mergeBackupWords([cur], [inc], NOW);
    assert.equal(r.words[0].example, 'new');
    assert.equal(r.words[0].id, 'mine');
    assert.equal(r.updated, 1);
    assert.equal(r.words[0].updatedAt, NOW.toISOString(), 'изменилось — updatedAt = now');
    assert.equal(r.idMap.get('theirs'), 'mine');
  });
  test('ничего не изменилось — updatedAt свой', () => {
    const cur = mk('dog', { lastReviewedAt: daysAgo(1), updatedAt: daysAgo(1) });
    const inc = mk('dog', { lastReviewedAt: daysAgo(3), updatedAt: daysAgo(3) });
    const r = mergeBackupWords([cur], [inc], NOW);
    assert.equal(r.words[0].updatedAt, daysAgo(1));
  });
  test('«Заменить всё»: слова, которых нет в файле, получают надгробия', () => {
    const keep = mk('dog', { id: 'k' });
    const drop = mk('cat', { id: 'd' });
    const s = { ...state([keep, drop]), tombstones: [grave('old')] };
    const parsed = { words: [keep], tombstones: [grave('file')], settings: {} };
    const r = applyBackupToState(s, parsed, 'replace', NOW);
    const ids = r.state.tombstones.map((t) => t.id).sort();
    assert.deepEqual(ids, ['d', 'file', 'old']);
    assert.equal(r.state.tombstones.find((t) => t.id === 'd').deletedAt, NOW.toISOString());
  });
  test('«Объединить»: надгробия из файла добавляются, но слово, удалённое здесь, возвращается', () => {
    const s = { ...state([]), tombstones: [grave('x')] };
    const parsed = { words: [mk('dog', { id: 'x' })], tombstones: [grave('y')], settings: {} };
    const r = applyBackupToState(s, parsed, 'merge', NOW);
    assert.equal(r.state.words.length, 1);
    assert.deepEqual(r.state.tombstones.map((t) => t.id).sort(), ['x', 'y']);
  });
});

group('backup: список для обмена как словарь (listId)', () => {
  test('makeShareList: listId и listVersion, версия формата 2', () => {
    const l = makeShareList([mk('dog')], NOW, { listId: 'L1', listVersion: 3 });
    assert.equal(l.version, 2);
    assert.equal(l.listId, 'L1');
    assert.equal(l.listVersion, 3);
    const auto = makeShareList([mk('dog')], NOW);
    assert.ok(typeof auto.listId === 'string' && auto.listId.length > 5);
    assert.equal(auto.listVersion, 1);
    assert.equal(auto.words[0].source, undefined, 'source в список не попадает');
  });
  test('новые слова из списка запоминают source', () => {
    const p = parseBackup(JSON.stringify(makeShareList([mk('dog'), mk('perro', {}, 'es')], NOW, { listId: 'L1', listVersion: 2 })));
    assert.deepEqual(p.source, { listId: 'L1', version: 2 });
    const r = applyListToWords([], p, NOW);
    assert.equal(r.added, 2);
    assert.deepEqual(r.words.map((w) => w.source), [{ listId: 'L1', version: 2 }, { listId: 'L1', version: 2 }]);
  });
  test('обновление словаря: у слова из того же списка версия растёт, дублей нет; чужие слова не трогаем', () => {
    const v1 = applyListToWords([mk('cat')], parseBackup(JSON.stringify(makeShareList([mk('dog')], NOW, { listId: 'L1', listVersion: 1 }))), NOW).words;
    const v2 = applyListToWords(v1, parseBackup(JSON.stringify(makeShareList([mk('dog'), mk('cat')], NOW, { listId: 'L1', listVersion: 2 }))), NOW);
    assert.equal(v2.words.length, 2);
    assert.equal(v2.added, 0);
    const byWord = Object.fromEntries(v2.words.map((w) => [w.word, w.source]));
    assert.deepEqual(byWord.dog, { listId: 'L1', version: 2 });
    assert.equal(byWord.cat, null, 'своё слово не становится словом из списка');
  });
  test('список версии 1 без listId: source = null', () => {
    const p = parseBackup(JSON.stringify({ format: LIST_FORMAT, version: 1, words: [{ word: 'dog', translations: ['собака'], lang: 'en' }] }));
    assert.ok(p.ok);
    assert.equal(p.source, null);
    assert.equal(applyListToWords([], p, NOW).words[0].source, null);
  });
});

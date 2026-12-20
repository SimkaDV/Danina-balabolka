// Общие правила языков этапа 1: апострофы, артикли, варианты через «/», normalize,
// extraAnswers, «ввод недоступен», промпт импорта по языку, поиск по правилам языка.
// Правила конкретного языка — в tests/langs/<code>.test.js.
import { group, test, assert } from './runner.js';
import { createWord, dupKey } from '../js/model.js';
import { DIR } from '../js/game/options.js';
import {
  CHECK, COMMON_HINTS, checkAnswer, normalizeAnswer, splitArticle, wordVariants,
} from '../js/game/check.js';
import { createSession, MODE, DIRECTION } from '../js/game/session.js';
import { defineLang, getLang, stripLatinDiacritics } from '../js/langs.js';
import { buildImportPrompt, IMPORT_PROMPT } from '../js/importer.js';
import { matchesQuery } from '../js/dict.js';

const NOW = new Date(2026, 11, 17, 12, 0);
const mk = (word, translations, lang = 'en', extra = {}) => createWord({ id: word, word, translations, lang, ...extra }, NOW);
const FROM = DIR.FROM_RU;
const base = { name: 'Тест', short: 'TT', to: 'на тест', write: 'Напиши', speech: 'tt' };
const check = (input, word, lang) => checkAnswer(input, word, FROM, lang);

group('ввод: апострофы', () => {
  test('любой апостроф — это \', пробелы вокруг не важны', () => {
    assert.equal(normalizeAnswer('Don’t'), "don't");
    assert.equal(normalizeAnswer("l ’ ami"), "l'ami");
    assert.equal(normalizeAnswer('it`s'), "it's");
    assert.equal(check('don’t', mk("don't", 'не')).result, CHECK.CORRECT);
    assert.equal(check("l' ami", mk("l'ami", 'друг', 'xx')).result, CHECK.CORRECT);
  });
  test('пропущенный апостроф или пробел вместо него — почти верно', () => {
    const r = check('dont', mk("don't", 'не'));
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'apostrophe');
    assert.equal(r.matched, "don't");
    assert.equal(check('l ami', mk("l'ami", 'друг', 'xx')).marks, 'apostrophe');
    assert.ok(COMMON_HINTS.apostrophe.includes('апостроф'));
  });
  test('дубли при импорте: don’t и don\'t — одно слово', () => {
    assert.equal(dupKey('Don’t', 'en'), dupKey("don't", 'en'));
  });
  test('ИН → РУ апострофы по-русски не трогаем', () => {
    assert.equal(checkAnswer('не', mk("don't", 'не'), DIR.TO_RU).result, CHECK.CORRECT);
  });
});

group('ввод: артикли', () => {
  const de = defineLang({ ...base, code: 'tt', articles: ['der ', 'die ', 'das '], fold: stripLatinDiacritics });
  const fr = defineLang({ ...base, code: 'tf', articles: ['le ', 'la ', 'les ', "l'"] });
  const ar = defineLang({ ...base, code: 'ta', articles: ['ال'], articleMissing: 'correct' });
  test('splitArticle', () => {
    assert.deepEqual(splitArticle('der hund', de.articles), { article: 'der', rest: 'hund' });
    assert.deepEqual(splitArticle("l'ami", fr.articles), { article: "l'", rest: 'ami' });
    assert.deepEqual(splitArticle('derby', de.articles), { article: '', rest: 'derby' });
    assert.deepEqual(splitArticle('der', de.articles), { article: '', rest: 'der' });
  });
  test('с артиклем — верно; без артикля — почти верно', () => {
    const w = mk('der Hund', 'собака', 'tt');
    assert.equal(check('der hund', w, de).result, CHECK.CORRECT);
    const r = check('Hund', w, de);
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'article');
    assert.equal(check("ami", mk("l'ami", 'друг', 'tf'), fr).marks, 'article');
  });
  test('без артикля и без умлаута — тоже почти верно (подпись про артикль)', () => {
    assert.equal(check('bar', mk('der Bär', 'медведь', 'tt'), de).marks, 'article');
  });
  test('другой артикль — неверно, даже если похоже на опечатку', () => {
    assert.equal(check('die Hund', mk('der Hund', 'собака', 'tt'), de).result, CHECK.WRONG);
    assert.equal(check('la livre', mk('le livre', 'книга', 'tf'), fr).result, CHECK.WRONG);
  });
  test('лишний артикль у слова без артикля — верно', () => {
    assert.equal(check('das Haus', mk('Haus', 'дом', 'tt'), de).result, CHECK.CORRECT);
  });
  test('articleMissing: correct — без артикля верно', () => {
    assert.equal(check('كتاب', mk('الكتاب', 'книга', 'ta'), ar).result, CHECK.CORRECT);
  });
});

group('ввод: варианты через «/», normalize, extraAnswers', () => {
  test('варианты написания через «/»', () => {
    assert.deepEqual(wordVariants('colour / color'), ['colour', 'color']);
    const w = mk('colour / color', 'цвет');
    assert.equal(check('color', w).result, CHECK.CORRECT);
    assert.equal(check('colour', w).result, CHECK.CORRECT);
    assert.equal(check('colour / color', w).result, CHECK.WRONG);
    assert.equal(check('colr', w).result, CHECK.TYPO);
  });
  test('normalize языка — точный ответ (например, без огласовок)', () => {
    const ar = defineLang({ ...base, code: 'ta', normalize: (s) => s.replace(/[\u064B-\u0652]/g, '') });
    const w = mk('كِتَاب', 'книга', 'ta');
    assert.equal(check('كتاب', w, ar).result, CHECK.CORRECT);
    assert.equal(check('كِتَاب', w, ar).result, CHECK.CORRECT);
  });
  test('extraAnswers: засчитываем и другую запись (пиньинь)', () => {
    const zh = defineLang({
      ...base, code: 'tz', typoMinLength: null, fold: stripLatinDiacritics,
      extraAnswers: (w) => (w.transcription ? [w.transcription] : []),
    });
    const w = mk('你好', 'привет', 'tz', { transcription: 'nǐ hǎo' });
    assert.equal(check('你好', w, zh).result, CHECK.CORRECT);
    assert.equal(check('nǐ hǎo', w, zh).result, CHECK.CORRECT);
    assert.equal(check('ni hao', w, zh).result, CHECK.ACCENT);
    assert.equal(check('ni ha', w, zh).result, CHECK.WRONG, 'опечаток нет');
  });
});

group('игра: язык, на котором писать нельзя', () => {
  const ar = getLang('ar');
  test('заготовка ar: input false и пояснение', () => {
    assert.equal(ar.input, false);
    assert.ok(ar.inputNote.length > 0);
  });
  test('ввод РУ → AR и микс превращаются в AR → РУ, перевернуть нельзя', () => {
    const words = [mk('كتاب', 'книга', 'ar'), mk('قلم', 'ручка', 'ar'), mk('house', 'дом', 'en')];
    const s = createSession(words, { mode: MODE.INPUT, direction: DIRECTION.FROM_RU, rng: () => 0 });
    assert.equal(s.current().dir, DIR.TO_RU);
    assert.notOk(s.canFlip());
    s.flip();
    assert.equal(s.current().dir, DIR.TO_RU);
    const mix = createSession(words, { mode: MODE.INPUT, direction: DIRECTION.MIX, rng: () => 0.9 });
    assert.equal(mix.current().dir, DIR.TO_RU);
  });
  test('в «выборе из 4» и у других языков направление не трогаем', () => {
    const words = [mk('كتاب', 'книга', 'ar'), mk('قلم', 'ручка', 'ar')];
    const c = createSession(words, { mode: MODE.CHOICE, direction: DIRECTION.FROM_RU });
    assert.equal(c.current().dir, DIR.FROM_RU);
    assert.ok(c.canFlip());
    const en = createSession([mk('house', 'дом')], { mode: MODE.INPUT, direction: DIRECTION.FROM_RU });
    assert.equal(en.current().dir, DIR.FROM_RU);
    assert.ok(en.canFlip());
  });
});

group('импорт: промпт по языку', () => {
  test('английский — как раньше: IPA и пример с apple', () => {
    assert.equal(IMPORT_PROMPT, buildImportPrompt('en'));
    assert.ok(IMPORT_PROMPT.includes('по IPA'));
    assert.ok(IMPORT_PROMPT.includes('apple ; яблоко'));
    assert.ok(IMPORT_PROMPT.includes('Язык слов — английский.'));
  });
  test('свой пример, своя транскрипция, обязательность', () => {
    const es = buildImportPrompt('es');
    assert.ok(es.includes('manzana'));
    assert.ok(es.includes('Язык слов — испанский.'));
    const zh = buildImportPrompt('zh');
    assert.ok(zh.includes('транскрипция — пиньинь, обязательно'));
    assert.notOk(zh.includes('по IPA'));
  });
  test('неизвестный язык — без строки о языке, пример английский', () => {
    const xx = buildImportPrompt('xx');
    assert.notOk(xx.includes('Язык слов'));
    assert.ok(xx.includes('apple ; яблоко'));
  });
});

group('словарь: поиск по правилам языка и транскрипции', () => {
  test('без ударений и по транскрипции', () => {
    const w = mk('canción', 'песня', 'es', { transcription: '[kanˈθjon]' });
    assert.ok(matchesQuery(w, 'cancion'));
    assert.ok(matchesQuery(w, 'песн'));
    assert.ok(matchesQuery(w, 'kan'));
    assert.notOk(matchesQuery(w, 'дом'));
  });
});

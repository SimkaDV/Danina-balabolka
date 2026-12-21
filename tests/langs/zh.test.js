// Правила языка «zh»: запись js/langs/zh.js. Ввод иероглифами и пиньинем (тоны знаками или
// цифрами, без пробелов; без тонов — почти верно), без опечаток, промпт, подсказка языка.
import { group, test, assert } from '../runner.js';
import {
  getLang, validateLang, LANG_CODES, detectScript, langAttrs, transcriptionLabel,
} from '../../js/langs.js';
import { normalizePinyin, stripTones, pinyinAnswers } from '../../js/langs/zh.js';
import { createWord } from '../../js/model.js';
import { DIR } from '../../js/game/options.js';
import { CHECK, checkAnswer } from '../../js/game/check.js';
import { buildImportPrompt, parseLine } from '../../js/importer.js';
import { matchesQuery, filterDictionary } from '../../js/dict.js';

const NOW = new Date(2026, 11, 20, 12, 0);
const mk = (word, translations, transcription, extra = {}) => createWord({
  id: word, word, translations, lang: 'zh', transcription, ...extra,
}, NOW);
const nihao = mk('你好', 'привет', 'nǐ hǎo');
const xuesheng = mk('学生', 'студент', 'xuéshēng');
const lv = mk('绿', 'зелёный', 'lǜ');
const xian = mk('西安', 'Сиань', "Xī'ān");
const ru = (input, w = nihao) => checkAnswer(input, w, DIR.FROM_RU);

group('язык zh: запись в реестре', () => {
  const zh = getLang('zh');
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(zh), []);
  });
  test('включён и виден в интерфейсе', () => {
    assert.ok(zh.enabled);
    assert.ok(LANG_CODES.includes('zh'));
  });
  test('упрощённые иероглифы, голос zh-CN, пиньинь обязателен, без опечаток', () => {
    assert.equal(zh.speech, 'zh-CN');
    assert.deepEqual(langAttrs('zh'), { lang: 'zh-Hans', dir: 'ltr' });
    assert.ok(zh.transcription.required);
    assert.equal(transcriptionLabel('zh'), 'Пиньинь');
    assert.equal(zh.typoMinLength, null);
    assert.ok(zh.input);
    assert.equal(zh.font.family, 'Noto Sans SC');
  });
});

group('язык zh: normalize и fold пиньиня', () => {
  test('цифры тонов → знаки, по правилам расстановки', () => {
    assert.equal(normalizePinyin('ni3 hao3'), 'nǐhǎo');
    assert.equal(normalizePinyin('xue2sheng1'), 'xuéshēng');
    assert.equal(normalizePinyin('zhuo1'), 'zhuō');
    assert.equal(normalizePinyin('gui4'), 'guì', 'ui → знак на i');
    assert.equal(normalizePinyin('liu2'), 'liú', 'iu → знак на u');
    assert.equal(normalizePinyin('shou3'), 'shǒu', 'ou → знак на o');
    assert.equal(normalizePinyin('ma5'), 'ma', 'лёгкий тон — без знака');
    assert.equal(normalizePinyin('ma0'), 'ma');
  });
  test('ü: v, u: и сам ü', () => {
    assert.equal(normalizePinyin('lv4'), 'lǜ');
    assert.equal(normalizePinyin('lu:4'), 'lǜ');
    assert.equal(normalizePinyin('lǜ'), 'lǜ');
  });
  test('пробелы и слоговый апостроф не важны', () => {
    assert.equal(normalizePinyin("xī'ān"), 'xīān');
    assert.equal(normalizePinyin('xi1 an1'), 'xīān');
    assert.equal(normalizePinyin('nǐ  hǎo'), normalizePinyin('nǐhǎo'));
  });
  test('иероглифы не меняются, китайская пунктуация по краям срезается', () => {
    assert.equal(normalizePinyin('你好'), '你好');
    assert.equal(normalizePinyin('你 好'), '你好');
    assert.equal(normalizePinyin('你好。'), '你好');
    assert.equal(normalizePinyin('「学生」'), '学生');
  });
  test('fold убирает тоны и не ломает иероглифы', () => {
    assert.equal(stripTones('nǐhǎo'), 'nihao');
    assert.equal(stripTones('lǜ'), 'lu');
    assert.equal(stripTones('你好'), '你好');
    assert.equal(stripTones('绿色'), '绿色');
  });
  test('extraAnswers: пиньинь из транскрипции, скобки срезаются', () => {
    assert.deepEqual(pinyinAnswers(nihao), ['nǐ hǎo']);
    assert.deepEqual(pinyinAnswers({ transcription: '[nǐ hǎo]' }), ['nǐ hǎo']);
    assert.deepEqual(pinyinAnswers({ transcription: '' }), []);
    assert.deepEqual(pinyinAnswers({}), []);
  });
});

group('язык zh: ввод РУ → ZH', () => {
  test('иероглифы — верно, точно', () => {
    assert.equal(ru('你好').result, CHECK.CORRECT);
    assert.equal(ru('你好！').result, CHECK.CORRECT);
    assert.equal(ru('你').result, CHECK.WRONG);
    assert.equal(ru('您好').result, CHECK.WRONG, 'другой иероглиф — не опечатка');
  });
  test('пиньинь со знаками тонов — верно', () => {
    const r = ru('nǐ hǎo');
    assert.equal(r.result, CHECK.CORRECT);
    assert.equal(r.matched, 'nǐ hǎo');
    assert.equal(r.expected, '你好');
    assert.equal(ru('Nǐ Hǎo').result, CHECK.CORRECT);
    assert.equal(ru('xuéshēng', xuesheng).result, CHECK.CORRECT);
  });
  test('пиньинь с цифрами — верно', () => {
    assert.equal(ru('ni3 hao3').result, CHECK.CORRECT);
    assert.equal(ru('ni3hao3').result, CHECK.CORRECT);
    assert.equal(ru('xue2 sheng1', xuesheng).result, CHECK.CORRECT);
    assert.equal(ru('lv4', lv).result, CHECK.CORRECT);
  });
  test('пробелы и апостроф не важны', () => {
    assert.equal(ru('nǐhǎo').result, CHECK.CORRECT);
    assert.equal(ru('xué shēng', xuesheng).result, CHECK.CORRECT);
    assert.equal(ru('xi1an1', xian).result, CHECK.CORRECT);
    assert.equal(ru("Xī'ān", xian).result, CHECK.CORRECT);
  });
  test('без тонов — почти верно, подпись «правильно с тонами»', () => {
    for (const a of ['ni hao', 'nihao', 'NI HAO']) {
      const r = ru(a);
      assert.equal(r.result, CHECK.ACCENT, a);
      assert.equal(r.matched, 'nǐ hǎo');
      assert.equal(r.marks, 'tones');
    }
    assert.equal(ru('lu', lv).result, CHECK.ACCENT, 'ü без точек — тоже почти верно');
    assert.equal(getLang('zh').foldHints.tones, 'правильно с тонами');
  });
  test('другой тон — почти верно, своя подпись', () => {
    const r = ru('ni2 hao3');
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'tone');
    assert.ok(getLang('zh').foldHints.tone.includes('тон'));
  });
  test('чужой пиньинь — неверно', () => {
    assert.equal(ru('wǒ').result, CHECK.WRONG);
    assert.equal(ru('xuesheng').result, CHECK.WRONG);
    assert.equal(ru('ni').result, CHECK.WRONG);
  });
  test('опечаток нет', () => {
    assert.equal(ru('ni ha').result, CHECK.WRONG);
    assert.equal(ru('nǐ hǎoo').result, CHECK.WRONG);
    assert.equal(ru('xueshen', xuesheng).result, CHECK.WRONG);
    assert.equal(ru('学', xuesheng).result, CHECK.WRONG);
  });
  test('без пиньиня в слове — только иероглифы', () => {
    const w = mk('谢谢', 'спасибо', '');
    assert.equal(ru('谢谢', w).result, CHECK.CORRECT);
    assert.equal(ru('xiexie', w).result, CHECK.WRONG);
  });
  test('ZH → РУ — по-русски, как обычно', () => {
    assert.equal(checkAnswer('привет', nihao, DIR.TO_RU).result, CHECK.CORRECT);
    assert.equal(checkAnswer('nihao', nihao, DIR.TO_RU).result, CHECK.WRONG);
  });
});

group('язык zh: импорт и словарь', () => {
  const prompt = buildImportPrompt('zh');
  test('промпт: язык, пиньинь со знаками тонов обязателен, пример на китайском', () => {
    assert.ok(prompt.includes('Язык слов — китайский.'));
    assert.ok(prompt.includes('транскрипция — пиньинь, обязательно'));
    assert.ok(prompt.includes('знаками тонов'));
    assert.ok(prompt.includes('упрощёнными иероглифами'));
    assert.ok(prompt.includes('你好 ; привет'));
    assert.notOk(prompt.includes('apple'));
    assert.notOk(prompt.includes('по IPA'));
  });
  test('пример из промпта разбирается импортом', () => {
    const item = parseLine(getLang('zh').promptExample);
    assert.equal(item.word, '你好');
    assert.equal(item.transcription, 'nǐ hǎo');
    assert.deepEqual(item.translations, ['привет', 'здравствуйте']);
  });
  test('detectScript: иероглифы → китайский', () => {
    assert.equal(detectScript(['你好', '学生', '老师']), 'zh');
    assert.equal(detectScript(['你好', 'apple', '学生']), 'zh');
    assert.equal(detectScript(['apple', 'house', '学生']), null);
    assert.equal(detectScript(['apple', 'canción']), null);
  });
  test('поиск в словаре: по иероглифам, пиньиню с тонами и без, переводу', () => {
    assert.ok(matchesQuery(nihao, '你'));
    assert.ok(matchesQuery(nihao, 'nǐ hǎo'));
    assert.ok(matchesQuery(nihao, 'ni hao'));
    assert.ok(matchesQuery(nihao, 'hao'));
    assert.ok(matchesQuery(nihao, 'прив'));
    assert.notOk(matchesQuery(nihao, 'xue'));
  });
  test('поиск по пиньиню: пробелы, цифры тонов и v не важны', () => {
    const gcs = mk('工程师', 'инженер', 'gōngchéngshī');
    for (const q of ['nihao', 'ni3hao3', 'nǐhǎo', 'NI HAO']) assert.ok(matchesQuery(nihao, q), q);
    assert.ok(matchesQuery(gcs, 'gong cheng'));
    assert.ok(matchesQuery(lv, 'lv'));
    assert.ok(matchesQuery(xian, 'xian'));
    const words = [nihao, gcs, lv, xuesheng];
    const found = (query) => filterDictionary(words, { query }, NOW).map((w) => w.word);
    assert.deepEqual(found('gong cheng'), ['工程师']);
    assert.deepEqual(found('ni3 hao3'), ['你好']);
    assert.deepEqual(found('lv'), ['绿']);
    assert.deepEqual(found('студ'), ['学生']);
  });
});

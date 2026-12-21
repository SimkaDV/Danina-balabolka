// Правила языка «en»: запись js/langs/en.js — проверка ввода (верно / почти верно / опечатка /
// неверно), артикли и «to», апострофы, варианты написания через «/», промпт импорта.
import { group, test, assert } from '../runner.js';
import { getLang, validateLang } from '../../js/langs.js';
import { createWord } from '../../js/model.js';
import { DIR } from '../../js/game/options.js';
import { CHECK, checkAnswer, COMMON_HINTS } from '../../js/game/check.js';
import { buildImportPrompt } from '../../js/importer.js';

const NOW = new Date(2026, 11, 20, 12, 0);
const mk = (word, translations) => createWord({ id: word, word, translations, lang: 'en' }, NOW);
const fromRu = (input, w) => checkAnswer(input, w, DIR.FROM_RU);
const res = (input, w) => fromRu(input, w).result;

const go = mk('go', 'идти, ехать');
const dog = mk('dog', 'собака');
const apple = mk('apple', 'яблоко');
const umbrella = mk('umbrella', 'зонт');
const dont = mk("don't", 'не (делать)');
const itsWord = mk("it's", 'это');
const colour = mk('colour / color', 'цвет');
const travel = mk('travelling / traveling', 'путешествие');
const toBe = mk('to be', 'быть');
const lookFor = mk('look for', 'искать');

group('язык en: запись в реестре', () => {
  const l = getLang('en');
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(l), []);
  });
  test('включён, голос en-US, без спецсимволов и мягкого сравнения', () => {
    assert.ok(l.enabled);
    assert.equal(l.speech, 'en-US');
    assert.equal(l.htmlLang, 'en');
    assert.equal(l.dir, 'ltr');
    assert.deepEqual([...l.keys], []);
    assert.equal(l.fold, null);
    assert.equal(l.typoMinLength, 5);
    assert.ok(l.input);
  });
  test('артикли и «to» необязательны', () => {
    assert.deepEqual([...l.articles], ['to ', 'the ', 'a ', 'an ']);
    assert.equal(l.articleMissing, 'correct');
  });
});

group('язык en: ввод РУ → EN', () => {
  test('верно: регистр, пробелы, пунктуация по краям', () => {
    assert.equal(res('dog', dog), CHECK.CORRECT);
    assert.equal(res('  DOG! ', dog), CHECK.CORRECT);
    assert.equal(res('look  for', lookFor), CHECK.CORRECT);
  });
  test('опечатка в 1 букву при длине > 4 — засчитано с подсказкой', () => {
    assert.equal(res('umbrela', umbrella), CHECK.TYPO);
    assert.equal(res('aplpe', apple), CHECK.TYPO, 'перестановка');
    assert.equal(res('dgo', dog), CHECK.WRONG, 'короткое слово — без опечаток');
    assert.equal(res('Umbrela!', umbrella), CHECK.TYPO);
  });
  test('неверно', () => {
    assert.equal(res('cat', dog), CHECK.WRONG);
    assert.equal(res('umbella x', umbrella), CHECK.WRONG);
    assert.equal(res('', dog), CHECK.WRONG);
  });
  test('ИН → РУ: любой перевод, пояснение в скобках необязательно', () => {
    assert.equal(checkAnswer('ехать', go, DIR.TO_RU).result, CHECK.CORRECT);
    assert.equal(checkAnswer('не', dont, DIR.TO_RU).result, CHECK.CORRECT);
    assert.equal(checkAnswer('собак', dog, DIR.TO_RU).result, CHECK.TYPO, 'опечатка по-русски');
    assert.equal(checkAnswer('кошка', dog, DIR.TO_RU).result, CHECK.WRONG);
  });
});

group('язык en: артикли и «to»', () => {
  test('лишний «to» у глагола и артикль у существительного — верно', () => {
    assert.equal(res('to go', go), CHECK.CORRECT);
    assert.equal(res('the dog', dog), CHECK.CORRECT);
    assert.equal(res('a dog', dog), CHECK.CORRECT);
    assert.equal(res('an apple', apple), CHECK.CORRECT);
    assert.equal(res('An Umbrella', umbrella), CHECK.CORRECT);
    assert.equal(fromRu('to go', go).marks, undefined, 'без подсказки');
  });
  test('слово сохранено с «to» — ответ без него тоже верно', () => {
    assert.equal(res('to be', toBe), CHECK.CORRECT);
    assert.equal(res('be', toBe), CHECK.CORRECT);
    assert.equal(fromRu('be', toBe).marks, undefined);
  });
  test('артикль не спасает неверное слово', () => {
    assert.equal(res('the cat', dog), CHECK.WRONG);
    assert.equal(res('to come', go), CHECK.WRONG);
  });
  test('слова, начинающиеся на a / to / the, не режутся', () => {
    const today = mk('today', 'сегодня');
    const another = mk('another', 'другой');
    assert.equal(res('today', today), CHECK.CORRECT);
    assert.equal(res('day', today), CHECK.WRONG);
    assert.equal(res('other', another), CHECK.WRONG);
  });
});

group('язык en: апострофы', () => {
  test('любой вид апострофа и пробелы вокруг — верно', () => {
    assert.equal(res("don't", dont), CHECK.CORRECT);
    assert.equal(res('don’t', dont), CHECK.CORRECT);
    assert.equal(res('don‘t', dont), CHECK.CORRECT);
    assert.equal(res('donʼt', dont), CHECK.CORRECT);
    assert.equal(res("don ' t", dont), CHECK.CORRECT);
    assert.equal(res('It’s', itsWord), CHECK.CORRECT);
  });
  test('без апострофа — почти верно, с подсказкой', () => {
    const r = fromRu('dont', dont);
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'apostrophe');
    assert.equal(r.matched, "don't");
    assert.equal(fromRu('its', itsWord).marks, 'apostrophe');
    assert.equal(fromRu('don t', dont).marks, 'apostrophe', 'пробел вместо апострофа');
    assert.ok(COMMON_HINTS.apostrophe.includes('апостроф'));
  });
});

group('язык en: британское / американское через «/»', () => {
  test('любой вариант — верно', () => {
    assert.equal(res('colour', colour), CHECK.CORRECT);
    assert.equal(res('Color', colour), CHECK.CORRECT);
    assert.equal(res('traveling', travel), CHECK.CORRECT);
    assert.equal(res('travelling', travel), CHECK.CORRECT);
  });
  test('опечатка и артикль — к любому варианту', () => {
    assert.equal(res('colr', colour), CHECK.TYPO);
    assert.equal(res('the color', colour), CHECK.CORRECT);
    assert.equal(fromRu('colr', colour).matched, 'color');
  });
  test('оба варианта сразу или чужое слово — неверно', () => {
    assert.equal(res('colour / color', colour), CHECK.WRONG);
    assert.equal(res('flavour', colour), CHECK.WRONG);
  });
  test('показываем оба написания', () => {
    assert.equal(fromRu('flavour', colour).expected, 'colour / color');
  });
});

group('язык en: промпт импорта', () => {
  const p = buildImportPrompt('en');
  test('пример с IPA и подсказки про «to», артикли и «/»', () => {
    assert.ok(p.includes(getLang('en').promptExample));
    assert.ok(p.includes('apple ; яблоко ; [ˈæpəl]'));
    assert.ok(p.includes('по IPA'));
    assert.ok(p.includes('Язык слов — английский.'));
    assert.ok(p.includes('без «to»'));
    assert.ok(p.includes('без артикля'));
    assert.ok(p.includes('colour / color'));
  });
  test('каждая подсказка — отдельное правило списка', () => {
    for (const line of getLang('en').promptHint.split('\n')) assert.ok(p.includes(`- ${line}\n`), line);
  });
});

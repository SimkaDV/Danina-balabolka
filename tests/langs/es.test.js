// Правила языка «es»: запись js/langs/es.js — проверка ввода (верно / почти верно / опечатка /
// неверно), ударения и ñ / ü, артикли el / la / los / las / un / una, «/», промпт импорта.
import { group, test, assert } from '../runner.js';
import { getLang, validateLang, stripSpanish } from '../../js/langs.js';
import { createWord } from '../../js/model.js';
import { DIR } from '../../js/game/options.js';
import { CHECK, checkAnswer, COMMON_HINTS } from '../../js/game/check.js';
import { buildImportPrompt } from '../../js/importer.js';

const NOW = new Date(2026, 11, 20, 12, 0);
const mk = (word, translations) => createWord({ id: word, word, translations, lang: 'es' }, NOW);
const fromRu = (input, w) => checkAnswer(input, w, DIR.FROM_RU);
const res = (input, w) => fromRu(input, w).result;

const casa = mk('la casa', 'дом');
const libro = mk('el libro', 'книга');
const cancion = mk('la canción', 'песня');
const nino = mk('el niño', 'ребёнок');
const zapatos = mk('los zapatos', 'ботинки');
const hablar = mk('hablar', 'говорить');
const que = mk('¿Qué tal?', 'как дела');
const papa = mk('la papa / la patata', 'картофель');
const agua = mk('el agua', 'вода');

group('язык es: запись в реестре', () => {
  const l = getLang('es');
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(l), []);
  });
  test('включён, голос es-ES, кнопки с ¿ ¡, мягкое сравнение без ударений', () => {
    assert.ok(l.enabled);
    assert.equal(l.speech, 'es-ES');
    assert.deepEqual([...l.keys], ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡']);
    assert.equal(l.fold, stripSpanish);
    assert.equal(l.foldHints.stress, 'правильно с ударением');
    assert.equal(l.typoMinLength, 5);
  });
  test('артикли: без артикля — почти верно', () => {
    assert.deepEqual([...l.articles], ['el ', 'la ', 'los ', 'las ', 'un ', 'una ']);
    assert.equal(l.articleMissing, 'almost');
  });
});

group('язык es: ввод РУ → ES', () => {
  test('верно: регистр, пробелы, ¿ ¡ и знаки по краям', () => {
    assert.equal(res('la casa', casa), CHECK.CORRECT);
    assert.equal(res('  La  Casa ', casa), CHECK.CORRECT);
    assert.equal(res('qué tal', que), CHECK.CORRECT);
    assert.equal(res('¿Qué tal?', que), CHECK.CORRECT);
    assert.equal(res('hablar', hablar), CHECK.CORRECT);
  });
  test('без ударений и ñ / ü — почти верно, с подписью', () => {
    const r = fromRu('la cancion', cancion);
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'stress');
    assert.equal(fromRu('el nino', nino).marks, 'letters');
    assert.equal(res('que tal', que), CHECK.ACCENT);
  });
  test('опечатка в 1 букву при длине > 4 — засчитано', () => {
    assert.equal(res('la csaa', casa), CHECK.TYPO);
    assert.equal(res('hablra', hablar), CHECK.TYPO);
    assert.equal(res('el lbro', libro), CHECK.TYPO);
  });
  test('неверно', () => {
    assert.equal(res('la cosa x', casa), CHECK.WRONG);
    assert.equal(res('comer', hablar), CHECK.WRONG);
  });
  test('ИН → РУ: ответ по-русски', () => {
    assert.equal(checkAnswer('дом', casa, DIR.TO_RU).result, CHECK.CORRECT);
    assert.equal(checkAnswer('ручка', libro, DIR.TO_RU).result, CHECK.WRONG);
  });
});

group('язык es: артикли', () => {
  test('без артикля — почти верно, с подсказкой «с артиклем»', () => {
    for (const [input, w] of [['casa', casa], ['libro', libro], ['zapatos', zapatos], ['agua', agua]]) {
      const r = fromRu(input, w);
      assert.equal(r.result, CHECK.ACCENT, input);
      assert.equal(r.marks, 'article', input);
    }
    assert.ok(COMMON_HINTS.article.includes('артикл'));
  });
  test('без артикля и без ударения — всё равно почти верно', () => {
    assert.equal(res('cancion', cancion), CHECK.ACCENT);
    assert.equal(res('nino', nino), CHECK.ACCENT);
  });
  test('другой артикль — ошибка, даже без опечатки в слове', () => {
    assert.equal(res('el casa', casa), CHECK.WRONG);
    assert.equal(res('la libro', libro), CHECK.WRONG);
    assert.equal(res('las zapatos', zapatos), CHECK.WRONG);
    assert.equal(res('una casa', casa), CHECK.WRONG);
    assert.equal(res('el cancion', cancion), CHECK.WRONG);
    assert.equal(res('la agua', agua), CHECK.WRONG, 'el agua — женский род, но артикль el');
  });
  test('лишний артикль у слова без артикля — верно', () => {
    assert.equal(res('el hablar', hablar), CHECK.CORRECT);
  });
  test('слова, начинающиеся на el / la / un, не режутся', () => {
    const leche = mk('la leche', 'молоко');
    const lana = mk('la lana', 'шерсть');
    assert.equal(res('leche', leche), CHECK.ACCENT);
    assert.equal(res('la lana', lana), CHECK.CORRECT);
    assert.equal(res('lana', lana), CHECK.ACCENT);
    assert.equal(res('ana', lana), CHECK.WRONG);
  });
});

group('язык es: варианты через «/» и апострофы', () => {
  test('любой вариант, артикль — к любому варианту', () => {
    assert.equal(res('la papa', papa), CHECK.CORRECT);
    assert.equal(res('la patata', papa), CHECK.CORRECT);
    assert.equal(res('patata', papa), CHECK.ACCENT);
    assert.equal(res('el patata', papa), CHECK.WRONG);
  });
  test('апострофы общим правилом: вид апострофа не важен', () => {
    const w = mk("d'Artagnan", 'Д’Артаньян');
    assert.equal(res('d’artagnan', w), CHECK.CORRECT);
    assert.equal(fromRu('dartagnan', w).marks, 'apostrophe');
  });
});

group('язык es: промпт импорта', () => {
  const p = buildImportPrompt('es');
  test('пример с артиклем и подсказка про артикли', () => {
    const l = getLang('es');
    assert.ok(p.includes(l.promptExample));
    assert.ok(l.promptExample.startsWith('la manzana ; яблоко'));
    assert.ok(p.includes(`- ${l.promptHint}\n`));
    assert.ok(p.includes('с определённым артиклем'));
    assert.ok(p.includes('Язык слов — испанский.'));
    assert.ok(p.includes('по IPA'));
  });
});

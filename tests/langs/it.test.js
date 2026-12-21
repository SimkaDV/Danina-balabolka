// Правила языка «it»: запись js/langs/it.js — проверка ввода (верно / почти верно / опечатка /
// неверно), ударения, апострофы, артикли, промпт импорта, поиск в словаре.
import { group, test, assert } from '../runner.js';
import { getLang, validateLang, isKnownLang, LANG_CODES } from '../../js/langs.js';
import { italianMissedMarks } from '../../js/langs/it.js';
import { createWord } from '../../js/model.js';
import { DIR } from '../../js/game/options.js';
import { checkAnswer, CHECK } from '../../js/game/check.js';
import { buildImportPrompt, parseText } from '../../js/importer.js';
import { filterDictionary } from '../../js/dict.js';

const it = getLang('it');
const w = (word, translation = 'перевод') => createWord({ word, translation, lang: 'it' });
const ru = (input, word) => checkAnswer(input, w(word), DIR.FROM_RU);

group('язык it: запись в реестре', () => {
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(it), []);
  });
  test('язык включён и виден в интерфейсе', () => {
    assert.ok(it.enabled);
    assert.ok(isKnownLang('it'));
    assert.ok(LANG_CODES.includes('it'));
  });
  test('голос it-IT, кнопки спецсимволов', () => {
    assert.equal(it.speech, 'it-IT');
    assert.deepEqual([...it.keys], ['à', 'è', 'é', 'ì', 'ò', 'ù']);
  });
});

group('язык it: верно', () => {
  test('точный ответ, регистр и пробелы не важны', () => {
    assert.equal(ru('la città', 'la città').result, CHECK.CORRECT);
    assert.equal(ru('  La Città ', 'la città').result, CHECK.CORRECT);
  });
  test('апостроф любого вида и пробел вокруг него', () => {
    assert.equal(ru('l’amico', "l'amico").result, CHECK.CORRECT);
    assert.equal(ru("l' amico", "l'amico").result, CHECK.CORRECT);
    assert.equal(ru('un`idea', "un'idea").result, CHECK.CORRECT);
    assert.equal(ru("dell'acqua", "dell'acqua").result, CHECK.CORRECT);
  });
  test('ИН → РУ: любой из переводов', () => {
    const word = w('il libro', 'книга, книжка');
    assert.equal(checkAnswer('книжка', word, DIR.TO_RU).result, CHECK.CORRECT);
  });
  test('лишний артикль при слове без артикля — верно', () => {
    assert.equal(ru('il parlare', 'parlare').result, CHECK.CORRECT);
  });
});

group('язык it: почти верно', () => {
  test('без ударения — подсказка «с ударением»', () => {
    const r = ru('la citta', 'la città');
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'stress');
    assert.equal(r.expected, 'la città');
    assert.equal(it.foldHints.stress, 'правильно с ударением');
    assert.equal(ru('perche', 'perché').result, CHECK.ACCENT);
    assert.equal(ru('universita', "l'università").result, CHECK.ACCENT);
  });
  test('другой знак ударения (è вместо é) — почти верно', () => {
    const r = ru('perchè', 'perché');
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'accentKind');
  });
  test('italianMissedMarks', () => {
    assert.equal(italianMissedMarks('città', 'citta'), 'stress');
    assert.equal(italianMissedMarks('perché', 'perchè'), 'accentKind');
  });
  test('без артикля — почти верно с подсказкой', () => {
    for (const [ans, word] of [
      ['libro', 'il libro'], ['studente', 'lo studente'], ['casa', 'la casa'],
      ['giorni', 'i giorni'], ['occhi', 'gli occhi'], ['mani', 'le mani'],
      ['amico', "l'amico"], ['cane', 'un cane'], ['zaino', 'uno zaino'],
      ['ragazza', 'una ragazza'], ['idea', "un'idea"],
    ]) {
      const r = ru(ans, word);
      assert.equal(r.result, CHECK.ACCENT, `${ans} → ${word}`);
      assert.equal(r.marks, 'article', `${ans} → ${word}`);
    }
  });
  test('без артикля и без ударения — почти верно', () => {
    assert.equal(ru('citta', 'la città').result, CHECK.ACCENT);
  });
  test('пропущенный апостроф или пробел вместо него — почти верно', () => {
    for (const [ans, word] of [['lamico', "l'amico"], ['l amico', "l'amico"], ['unidea', "un'idea"], ['dellacqua', "dell'acqua"]]) {
      const r = ru(ans, word);
      assert.equal(r.result, CHECK.ACCENT, ans);
      assert.equal(r.marks, 'apostrophe', ans);
    }
  });
});

group('язык it: опечатка', () => {
  test('одна буква в длинном слове — засчитано с подсказкой', () => {
    assert.equal(ru('il ragazo', 'il ragazzo').result, CHECK.TYPO);
    assert.equal(ru('la finesrta', 'la finestra').result, CHECK.TYPO);
  });
  test('короткое слово — опечатка не засчитывается', () => {
    assert.equal(ru('bene', 'bena').result, CHECK.WRONG);
  });
});

group('язык it: неверно', () => {
  test('другой артикль — ошибка, даже если слово верное', () => {
    assert.equal(ru('la libro', 'il libro').result, CHECK.WRONG);
    assert.equal(ru('il studente', 'lo studente').result, CHECK.WRONG);
    assert.equal(ru('i occhi', 'gli occhi').result, CHECK.WRONG);
    assert.equal(ru('il amico', "l'amico").result, CHECK.WRONG);
    assert.equal(ru("l'idea", "un'idea").result, CHECK.WRONG);
    assert.equal(ru('un ragazza', 'una ragazza').result, CHECK.WRONG);
  });
  test('другой артикль без ударения — тоже ошибка', () => {
    assert.equal(ru('il citta', 'la città').result, CHECK.WRONG);
  });
  test('другое слово', () => {
    assert.equal(ru('il gatto', 'il cane').result, CHECK.WRONG);
    assert.equal(ru('', 'il cane').result, CHECK.WRONG);
  });
});

group('язык it: промпт импорта', () => {
  const p = buildImportPrompt('it');
  test('язык, артикли, ударения, пример на итальянском с IPA', () => {
    assert.ok(p.includes('Язык слов — итальянский.'));
    assert.ok(p.includes('с определённым артиклем'));
    assert.ok(p.includes("l'acqua"));
    assert.ok(p.includes('città'));
    assert.ok(p.includes(it.promptExample));
    assert.ok(/\[[^\]]*ˈ[^\]]*\]/.test(it.promptExample), 'IPA в квадратных скобках');
  });
  test('пример строки разбирается импортом', () => {
    const [row] = parseText(it.promptExample).items;
    assert.equal(row.word, 'la mela');
    assert.deepEqual(row.translations, ['яблоко']);
    assert.equal(row.transcription, '[la ˈmeːla]');
  });
});

const find = (words, query) => filterDictionary(words, { query });

group('язык it: поиск в словаре', () => {
  test('без ударений и без артикля находит слово', () => {
    const words = [w('la città', 'город'), w('perché', 'почему'), w("l'amico", 'друг')];
    assert.deepEqual(find(words, 'citta').map((x) => x.word), ['la città']);
    assert.deepEqual(find(words, 'perche').map((x) => x.word), ['perché']);
    assert.deepEqual(find(words, 'amico').map((x) => x.word), ["l'amico"]);
  });
});

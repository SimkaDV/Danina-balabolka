// Правила языка «fr»: запись js/langs/fr.js — проверка ввода (верно / почти верно / опечатка /
// неверно), диакритика и œ, апострофы, артикли, промпт импорта, поиск в словаре.
import { group, test, assert } from '../runner.js';
import { getLang, validateLang, LANG_CODES, langName } from '../../js/langs.js';
import { foldFrench, frenchMissedMarks } from '../../js/langs/fr.js';
import { checkAnswer, CHECK } from '../../js/game/check.js';
import { DIR } from '../../js/game/options.js';
import { buildImportPrompt } from '../../js/importer.js';
import { matchesQuery } from '../../js/dict.js';

const fr = (word, translations = ['перевод']) => ({ word, translations, lang: 'fr' });
const fromRu = (input, word) => checkAnswer(input, fr(word), DIR.FROM_RU);

group('язык fr: запись в реестре', () => {
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(getLang('fr')), []);
  });
  test('язык включён и виден в интерфейсе', () => {
    assert.ok(getLang('fr').enabled);
    assert.ok(LANG_CODES.includes('fr'));
    assert.equal(langName('fr'), 'Французский');
  });
  test('голос fr-FR, 14 кнопок спецсимволов', () => {
    const l = getLang('fr');
    assert.equal(l.speech, 'fr-FR');
    assert.deepEqual([...l.keys], ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'î', 'ï', 'ô', 'ù', 'û', 'ü', 'œ']);
  });
});

group('язык fr: foldFrench и frenchMissedMarks', () => {
  test('снимает знаки и раскрывает лигатуры', () => {
    assert.equal(foldFrench('élève'), 'eleve');
    assert.equal(foldFrench('garçon'), 'garcon');
    assert.equal(foldFrench('forêt'), 'foret');
    assert.equal(foldFrench('naïf'), 'naif');
    assert.equal(foldFrench('cœur'), 'coeur');
    assert.equal(foldFrench('Œuvre'), 'OEuvre');
    assert.equal(foldFrench('ex æquo'), 'ex aequo');
  });
  test('кириллицу не трогает', () => {
    assert.equal(foldFrench('ёжик й'), 'ёжик й');
  });
  test('что пропущено: знаки / œ / и то и другое', () => {
    assert.equal(frenchMissedMarks('élève', 'eleve'), 'marks');
    assert.equal(frenchMissedMarks('cœur', 'coeur'), 'ligature');
    assert.equal(frenchMissedMarks('sœur aînée', 'soeur ainee'), 'both');
  });
});

group('язык fr: верно', () => {
  test('точный ответ, регистр и пробелы не важны', () => {
    assert.equal(fromRu('la maison', 'la maison').result, CHECK.CORRECT);
    assert.equal(fromRu('  La  Maison ', 'la maison').result, CHECK.CORRECT);
  });
  test('со знаками и œ', () => {
    assert.equal(fromRu("l'élève", "l'élève").result, CHECK.CORRECT);
    assert.equal(fromRu('le cœur', 'le cœur').result, CHECK.CORRECT);
  });
  test('любой вид апострофа и пробелы вокруг него', () => {
    assert.equal(fromRu('l’ami', "l'ami").result, CHECK.CORRECT);
    assert.equal(fromRu("l' ami", "l'ami").result, CHECK.CORRECT);
    assert.equal(fromRu('c’est', "c'est").result, CHECK.CORRECT);
    assert.equal(fromRu("j'ai", "j'ai").result, CHECK.CORRECT);
    assert.equal(fromRu("qu'est-ce que", "qu'est-ce que").result, CHECK.CORRECT);
  });
  test('ИН → РУ: любой из переводов', () => {
    const w = fr('le bureau', ['офис', 'письменный стол']);
    assert.equal(checkAnswer('письменный стол', w, DIR.TO_RU).result, CHECK.CORRECT);
  });
  test('лишний артикль у слова без артикля — верно', () => {
    assert.equal(fromRu('le manger', 'manger').result, CHECK.CORRECT);
  });
});

group('язык fr: почти верно', () => {
  test('без диакритики — accent, подпись «со знаками»', () => {
    const r = fromRu("l'eleve", "l'élève");
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'marks');
    assert.equal(r.expected, "l'élève");
    assert.equal(getLang('fr').foldHints.marks, 'правильно со знаками');
  });
  test('не тот знак (è вместо é) — тоже почти верно', () => {
    assert.equal(fromRu('la fenètre', 'la fenêtre').result, CHECK.ACCENT);
  });
  test('ç без седили', () => {
    assert.equal(fromRu('le garcon', 'le garçon').result, CHECK.ACCENT);
  });
  test('oe вместо œ — accent с marks ligature', () => {
    const r = fromRu('le coeur', 'le cœur');
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'ligature');
    assert.equal(getLang('fr').foldHints.ligature, 'правильно с œ');
  });
  test('œ и знаки сразу — both, подпись по умолчанию', () => {
    const r = fromRu('la soeur ainee', 'la sœur aînée');
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'both');
  });
  test('без артикля — accent с marks article', () => {
    for (const [ans, word] of [['maison', 'la maison'], ['livre', 'le livre'], ['enfants', 'les enfants'],
      ['pomme', 'une pomme'], ['ami', "l'ami"], ['élève', "l'élève"]]) {
      const r = fromRu(ans, word);
      assert.equal(r.result, CHECK.ACCENT, `${ans} → ${word}`);
      assert.equal(r.marks, 'article', `${ans} → ${word}`);
    }
  });
  test('без артикля и без знаков — тоже почти верно (артикль)', () => {
    assert.equal(fromRu('eleve', "l'élève").result, CHECK.ACCENT);
  });
  test('пропущен апостроф — accent с marks apostrophe', () => {
    for (const [ans, word] of [['lami', "l'ami"], ['l ami', "l'ami"], ['cest', "c'est"], ['jai', "j'ai"]]) {
      const r = fromRu(ans, word);
      assert.equal(r.result, CHECK.ACCENT, `${ans} → ${word}`);
      assert.equal(r.marks, 'apostrophe', `${ans} → ${word}`);
    }
  });
});

group('язык fr: опечатка', () => {
  test('одна буква в слове от 5 букв — typo', () => {
    assert.equal(fromRu('la maisn', 'la maison').result, CHECK.TYPO);
    assert.equal(fromRu('travaillr', 'travailler').result, CHECK.TYPO);
  });
  test('опечатка плюс пропущенный знак — всё равно typo', () => {
    assert.equal(fromRu('ecrre', 'écrire').result, CHECK.TYPO);
  });
  test('короткое слово — опечатка не засчитывается', () => {
    assert.equal(fromRu('mar', 'mer').result, CHECK.WRONG);
  });
});

group('язык fr: неверно', () => {
  test('другой артикль — ошибка, не опечатка', () => {
    for (const [ans, word] of [['le maison', 'la maison'], ['la livre', 'le livre'], ['une livre', 'un livre'],
      ['le ami', "l'ami"], ['la eleve', "l'élève"], ['des enfant', 'les enfants']]) {
      assert.equal(fromRu(ans, word).result, CHECK.WRONG, `${ans} → ${word}`);
    }
  });
  test('другое слово', () => {
    assert.equal(fromRu('la voiture', 'la maison').result, CHECK.WRONG);
  });
  test('пустой ответ', () => {
    assert.equal(fromRu('  ', 'la maison').result, CHECK.WRONG);
  });
});

group('язык fr: промпт импорта', () => {
  const p = buildImportPrompt('fr');
  test('язык и IPA', () => {
    assert.ok(p.includes('Язык слов — французский.'));
    assert.ok(p.includes('по IPA'));
  });
  test('существительные — с артиклем', () => {
    assert.ok(p.includes('существительные — с определённым артиклем'));
    assert.ok(p.includes("l'école"));
  });
  test('пример строки на французском, 5 полей', () => {
    const line = getLang('fr').promptExample;
    assert.ok(p.includes(line));
    assert.equal(line.split(';').length, 5);
    assert.ok(line.startsWith('la pomme'));
  });
});

group('язык fr: поиск в словаре', () => {
  test('без диакритики и с oe находит слово', () => {
    assert.ok(matchesQuery(fr("l'élève", ['ученик']), 'eleve'));
    assert.ok(matchesQuery(fr('le cœur', ['сердце']), 'coeur'));
    assert.ok(matchesQuery(fr('le garçon', ['мальчик']), 'garcon'));
  });
});

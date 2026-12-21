// Правила языка «de»: запись js/langs/de.js — проверка ввода (верно / почти верно / опечатка /
// неверно), умлауты и ß, артикли, поиск в словаре, промпт импорта.
import { group, test, assert } from '../runner.js';
import { getLang, validateLang, LANG_CODES, langName } from '../../js/langs.js';
import { foldGerman, germanMissedMarks } from '../../js/langs/de.js';
import { createWord } from '../../js/model.js';
import { DIR } from '../../js/game/options.js';
import { CHECK, checkAnswer } from '../../js/game/check.js';
import { matchesQuery, filterDictionary } from '../../js/dict.js';
import { buildImportPrompt } from '../../js/importer.js';

const NOW = new Date(2026, 11, 20, 12, 0);
const mk = (word, translations) => createWord({ id: word, word, translations, lang: 'de' }, NOW);
const de = (input, word) => checkAnswer(input, word, DIR.FROM_RU);
const res = (input, word) => de(input, word).result;
const hint = (marks) => getLang('de').foldHints[marks];

const maedchen = mk('das Mädchen', 'девочка');
const strasse = mk('die Straße', 'улица');
const fuss = mk('der Fuß', 'нога, ступня');
const gruessen = mk('grüßen', 'приветствовать');
const schoen = mk('schön', 'красивый');
const feuer = mk('das Feuer', 'огонь');
const aktuell = mk('aktuell', 'актуальный');
const hund = mk('der Hund', 'собака');
const zeitung = mk('die Zeitung', 'газета');
const einKind = mk('ein Kind', 'ребёнок');

group('язык de: запись в реестре', () => {
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(getLang('de')), []);
  });
  test('язык включён и виден в интерфейсе', () => {
    assert.ok(getLang('de').enabled);
    assert.ok(LANG_CODES.includes('de'));
    assert.equal(langName('de'), 'Немецкий');
  });
  test('голос de-DE, кнопки ä ö ü ß, артикли', () => {
    const l = getLang('de');
    assert.equal(l.speech, 'de-DE');
    assert.deepEqual([...l.keys], ['ä', 'ö', 'ü', 'ß']);
    assert.deepEqual([...l.articles], ['der ', 'die ', 'das ', 'ein ', 'eine ']);
  });
});

group('язык de: fold — умлауты, ae/oe/ue, ß/ss', () => {
  test('Mädchen, Maedchen и Madchen сводятся к одному', () => {
    const f = foldGerman('mädchen');
    assert.equal(foldGerman('maedchen'), f);
    assert.equal(foldGerman('madchen'), f);
  });
  test('ö/oe/o и ü/ue/u', () => {
    assert.equal(foldGerman('schön'), foldGerman('schoen'));
    assert.equal(foldGerman('schön'), foldGerman('schon'));
    assert.equal(foldGerman('grüßen'), foldGerman('gruessen'));
    assert.equal(foldGerman('grüßen'), foldGerman('grussen'));
  });
  test('ß и ss — одно и то же, заглавная ẞ тоже', () => {
    assert.equal(foldGerman('straße'), 'strasse');
    assert.equal(foldGerman('STRAẞE'), 'strasse');
  });
  test('кириллицу не трогает', () => {
    assert.equal(foldGerman('ёлка'), 'ёлка');
  });
  test('что пропущено: умлаут, ß, оба, ничего', () => {
    assert.equal(germanMissedMarks('mädchen', 'madchen'), 'umlaut');
    assert.equal(germanMissedMarks('mädchen', 'maedchen'), 'umlaut');
    assert.equal(germanMissedMarks('straße', 'strasse'), 'eszett');
    assert.equal(germanMissedMarks('grüßen', 'gruessen'), 'both');
    assert.equal(germanMissedMarks('feuer', 'feur'), 'default');
  });
  test('подписи', () => {
    assert.equal(hint('umlaut'), 'правильно с умлаутом');
    assert.equal(hint('eszett'), 'правильно с ß');
  });
});

group('язык de: верно', () => {
  test('с артиклем, регистр не важен', () => {
    assert.equal(res('das Mädchen', maedchen), CHECK.CORRECT);
    assert.equal(res('DAS MÄDCHEN', maedchen), CHECK.CORRECT);
    assert.equal(res('der hund', hund), CHECK.CORRECT);
    assert.equal(res('die Straße', strasse), CHECK.CORRECT);
  });
  test('неопределённый артикль', () => {
    assert.equal(res('ein Kind', einKind), CHECK.CORRECT);
  });
  test('слово без артикля и с настоящим ue — верно', () => {
    assert.equal(res('aktuell', aktuell), CHECK.CORRECT);
    assert.equal(res('das Feuer', feuer), CHECK.CORRECT);
    assert.equal(res('schön', schoen), CHECK.CORRECT);
  });
});

group('язык de: почти верно', () => {
  test('без умлаута', () => {
    const r = de('das Madchen', maedchen);
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'umlaut');
    assert.equal(r.expected, 'das Mädchen');
    assert.equal(res('schon', schoen), CHECK.ACCENT);
  });
  test('ae / oe / ue вместо умлаута', () => {
    const r = de('das Maedchen', maedchen);
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'umlaut');
    assert.equal(de('schoen', schoen).marks, 'umlaut');
  });
  test('ss вместо ß', () => {
    const r = de('die Strasse', strasse);
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'eszett');
    assert.equal(de('der Fuss', fuss).marks, 'eszett');
  });
  test('ue и ss сразу', () => {
    const r = de('gruessen', gruessen);
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'both');
  });
  test('без артикля', () => {
    const r = de('Hund', hund);
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.marks, 'article');
    assert.equal(res('Kind', einKind), CHECK.ACCENT);
  });
  test('без артикля и без умлаута', () => {
    assert.equal(res('Madchen', maedchen), CHECK.ACCENT);
    assert.equal(res('Maedchen', maedchen), CHECK.ACCENT);
    assert.equal(res('Strasse', strasse), CHECK.ACCENT);
  });
});

group('язык de: опечатка', () => {
  test('одна буква при длине > 4', () => {
    assert.equal(res('die Zietung', zeitung), CHECK.TYPO);
    assert.equal(res('die Zeitnug', zeitung), CHECK.TYPO);
  });
  test('опечатка поверх ss вместо ß', () => {
    assert.equal(res('die Strase', strasse), CHECK.TYPO);
  });
  test('короткое слово — без опечаток', () => {
    assert.equal(res('gat', mk('gut', 'хороший')), CHECK.WRONG);
  });
});

group('язык de: неверно', () => {
  test('другой артикль', () => {
    assert.equal(res('die Hund', hund), CHECK.WRONG);
    assert.equal(res('der Mädchen', maedchen), CHECK.WRONG);
    assert.equal(res('der Straße', strasse), CHECK.WRONG);
  });
  test('другой артикль и без умлаута', () => {
    assert.equal(res('die Madchen', maedchen), CHECK.WRONG);
  });
  test('другое слово', () => {
    assert.equal(res('die Katze', hund), CHECK.WRONG);
  });
  test('ответ по-русски сравнивается без немецких правил', () => {
    assert.equal(checkAnswer('девочка', maedchen, DIR.TO_RU).result, CHECK.CORRECT);
  });
});

group('язык de: поиск в словаре', () => {
  test('без умлаутов, с ae и ss находит слово', () => {
    assert.ok(matchesQuery(maedchen, 'madchen'));
    assert.ok(matchesQuery(maedchen, 'Maedchen'));
    assert.ok(matchesQuery(strasse, 'strasse'));
    assert.ok(matchesQuery(gruessen, 'grussen'));
    assert.notOk(matchesQuery(hund, 'katze'));
  });
  test('фильтр словаря применяет те же правила к запросу (maedchen, schluessel)', () => {
    const words = [maedchen, strasse, gruessen, hund];
    const found = (q) => filterDictionary(words, { query: q }, NOW).map((w) => w.word);
    assert.deepEqual(found('maedchen'), ['das Mädchen']);
    assert.deepEqual(found('Madchen'), ['das Mädchen']);
    assert.deepEqual(found('strasse'), ['die Straße']);
    assert.deepEqual(found('gruessen'), ['grüßen']);
    assert.deepEqual(found('собака'), ['der Hund']);
  });
});

group('язык de: промпт импорта', () => {
  test('под немецкий: язык, артикль, без мн. числа, пример с IPA', () => {
    const p = buildImportPrompt('de');
    assert.ok(p.includes('Язык слов — немецкий.'));
    assert.ok(p.includes('der / die / das'));
    assert.ok(p.includes('без формы множественного числа'));
    assert.ok(p.includes('der Apfel ; яблоко ; [ˈapfl̩] ;'));
  });
  test('пример промпта сам проходит проверку: слово с артиклем', () => {
    const word = getLang('de').promptExample.split(';')[0].trim();
    assert.equal(res('Apfel', mk(word, 'яблоко')), CHECK.ACCENT);
  });
});

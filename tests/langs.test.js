import { group, test, assert } from './runner.js';
import { LANG_REGISTRY, LANG_CODES, getLang, langName, isKnownLang, stripSpanish } from '../js/langs.js';
import { LANGS, createWord } from '../js/model.js';
import { SPEECH_LANG, pickVoice } from '../js/speech.js';
import { checkAnswer, CHECK } from '../js/game/check.js';
import { DIR } from '../js/game/options.js';

const FIELDS = ['code', 'name', 'short', 'to', 'write', 'speech', 'dir', 'keys', 'fold', 'foldKind',
  'foldMarks', 'foldHints', 'typoMinLength', 'input', 'transcription', 'promptHint', 'font'];

group('langs: реестр', () => {
  test('пока два языка: en и es', () => {
    assert.deepEqual([...LANG_CODES], ['en', 'es']);
  });
  test('у каждой записи все поля, code совпадает с ключом', () => {
    for (const [code, l] of Object.entries(LANG_REGISTRY)) {
      for (const f of FIELDS) assert.ok(f in l, `${code}.${f}`);
      assert.equal(l.code, code);
      assert.ok(l.dir === 'ltr' || l.dir === 'rtl', `${code}.dir`);
      assert.ok(Array.isArray(l.keys), `${code}.keys`);
      assert.ok(typeof l.foldHints.default === 'string', `${code}.foldHints.default`);
    }
  });
  test('значения en/es совпадают с прежними константами', () => {
    assert.deepEqual(LANGS, { en: 'Английский', es: 'Испанский' });
    assert.deepEqual(SPEECH_LANG, { en: 'en-US', es: 'es-ES' });
    assert.equal(getLang('en').short, 'EN');
    assert.equal(getLang('es').write, 'Напиши по-испански');
    assert.equal(getLang('en').to, 'на английский');
    assert.deepEqual([...getLang('es').keys], ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡']);
    assert.deepEqual([...getLang('en').keys], []);
    assert.equal(getLang('en').fold, null);
    assert.equal(getLang('es').fold, stripSpanish);
    assert.equal(getLang('en').typoMinLength, 5);
    assert.equal(getLang('es').typoMinLength, 5);
  });
  test('неизвестный код — безопасная запись по умолчанию', () => {
    assert.notOk(isKnownLang('fr'));
    const fr = getLang('FR');
    assert.equal(fr.code, 'fr');
    assert.equal(fr.short, 'FR');
    assert.equal(fr.write, null);
    assert.equal(fr.fold, null);
    assert.equal(langName('fr'), 'fr');
    assert.equal(langName('es'), 'Испанский');
    assert.equal(getLang('fr'), getLang('fr'), 'одна и та же запись');
  });
});

group('langs: проверка ввода и озвучка через реестр', () => {
  const NOW = new Date(2026, 11, 17, 12, 0);
  const mk = (word, tr, lang) => createWord({ word, translations: tr, lang }, NOW);
  test('ударения прощаются только у языков с fold', () => {
    assert.equal(checkAnswer('cancion', mk('canción', 'песня', 'es'), DIR.FROM_RU).result, CHECK.ACCENT);
    assert.equal(checkAnswer('cafe', mk('café', 'кафе', 'en'), DIR.FROM_RU).result, CHECK.WRONG);
    assert.equal(checkAnswer('cafe', mk('café', 'кафе', 'fr'), DIR.FROM_RU).result, CHECK.WRONG);
  });
  test('у неизвестного языка опечатки как у en', () => {
    assert.equal(checkAnswer('maisn', mk('maison', 'дом', 'xx'), DIR.FROM_RU).result, CHECK.TYPO);
  });
  test('голос для неизвестного языка ищется по самому коду', () => {
    const list = [{ lang: 'fr-FR', localService: true }, { lang: 'en-US' }];
    assert.equal(pickVoice('fr', list), list[0]);
    assert.equal(pickVoice('en', list), list[1]);
  });
});

import { group, test, assert } from './runner.js';
import {
  LANG_REGISTRY, LANG_CODES, ALL_LANGS, LANG_FIELDS, getLang, langName, isKnownLang, stripSpanish,
  validateLang, defineLang, langAttrs, canTypeLang, detectScript, transcriptionLabel,
} from '../js/langs.js';
import { LANGS, createWord } from '../js/model.js';
import { SPEECH_LANG, pickVoice, voiceStatus, noVoiceMessage } from '../js/speech.js';
import { checkAnswer, CHECK } from '../js/game/check.js';
import { DIR } from '../js/game/options.js';


group('langs: реестр', () => {
  test('включены en и es; заготовки семи языков инженерки — в ALL_LANGS', () => {
    assert.ok(LANG_CODES.includes('en') && LANG_CODES.includes('es'));
    assert.deepEqual(Object.keys(ALL_LANGS), ['en', 'es', 'it', 'fr', 'de', 'zh', 'ar']);
    assert.deepEqual([...LANG_CODES], Object.keys(ALL_LANGS).filter((c) => ALL_LANGS[c].enabled));
    assert.deepEqual(Object.keys(LANG_REGISTRY), [...LANG_CODES]);
  });
  test('у каждой записи (и заготовки) все поля и нет ошибок контракта, code совпадает с ключом', () => {
    for (const [code, l] of Object.entries(ALL_LANGS)) {
      for (const f of LANG_FIELDS) assert.ok(f in l, `${code}.${f}`);
      assert.equal(l.code, code);
      assert.deepEqual(validateLang(l), [], code);
    }
  });
  test('defineLang: умолчания и неизменяемость', () => {
    const l = defineLang({ code: 'XX', name: 'Икс', short: 'XX', to: 'на икс', write: 'Напиши', speech: 'xx' });
    assert.equal(l.code, 'xx');
    assert.equal(l.htmlLang, 'xx');
    assert.equal(l.dir, 'ltr');
    assert.equal(l.typoMinLength, 5);
    assert.equal(l.input, true);
    assert.equal(l.articleMissing, 'almost');
    assert.equal(l.transcription.label, 'IPA');
    assert.ok(Object.isFrozen(l) && Object.isFrozen(l.keys) && Object.isFrozen(l.foldHints));
    const bad = validateLang(defineLang({ code: 'yy', dir: 'up', input: false, font: { family: 'X', css: 'https://evil.example/x.css' } }));
    assert.ok(bad.some((b) => b.startsWith('name')));
    assert.ok(bad.some((b) => b.startsWith('dir')));
    assert.ok(bad.some((b) => b.startsWith('inputNote')));
    assert.ok(bad.some((b) => b.startsWith('font')));
  });
  test('langAttrs, canTypeLang, transcriptionLabel', () => {
    assert.deepEqual(langAttrs('ru'), { lang: 'ru', dir: 'ltr' });
    assert.deepEqual(langAttrs('es'), { lang: 'es', dir: 'ltr' });
    assert.deepEqual(langAttrs('ar'), { lang: 'ar', dir: 'rtl' });
    assert.equal(langAttrs('zh').lang, 'zh-Hans');
    assert.equal(canTypeLang('en'), true);
    assert.equal(canTypeLang('ar'), false);
    assert.equal(canTypeLang('xx'), true);
    assert.equal(transcriptionLabel('en'), 'Транскрипция');
    assert.equal(transcriptionLabel('zh'), 'Пиньинь');
  });
  test('detectScript: только включённые языки с полем script', () => {
    assert.equal(detectScript(['apple', 'house']), null);
    assert.equal(detectScript([]), null);
    // заготовки zh/ar выключены — не угадываем, пока язык не готов
    if (!isKnownLang('zh')) assert.equal(detectScript(['你好', '谢谢']), null);
    else assert.equal(detectScript(['你好', '谢谢', 'ok']), 'zh');
  });
  test('значения en/es совпадают с прежними константами', () => {
    assert.equal(LANGS.en, 'Английский');
    assert.equal(LANGS.es, 'Испанский');
    assert.equal(SPEECH_LANG.en, 'en-US');
    assert.equal(SPEECH_LANG.es, 'es-ES');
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
    assert.notOk(isKnownLang('xx'));
    const xx = getLang('XX');
    assert.equal(xx.code, 'xx');
    assert.equal(xx.short, 'XX');
    assert.equal(xx.write, null);
    assert.equal(xx.fold, null);
    assert.equal(xx.enabled, false);
    assert.equal(langName('xx'), 'xx');
    assert.equal(langName('es'), 'Испанский');
    assert.equal(getLang('xx'), getLang('xx'), 'одна и та же запись');
    assert.deepEqual(validateLang(xx), []);
  });
});

group('langs: проверка ввода и озвучка через реестр', () => {
  const NOW = new Date(2026, 11, 17, 12, 0);
  const mk = (word, tr, lang) => createWord({ word, translations: tr, lang }, NOW);
  test('ударения прощаются только у языков с fold', () => {
    assert.equal(checkAnswer('cancion', mk('canción', 'песня', 'es'), DIR.FROM_RU).result, CHECK.ACCENT);
    assert.equal(checkAnswer('cafe', mk('café', 'кафе', 'en'), DIR.FROM_RU).result, CHECK.WRONG);
    assert.equal(checkAnswer('cafe', mk('café', 'кафе', 'xx'), DIR.FROM_RU).result, CHECK.WRONG);
  });
  test('у неизвестного языка опечатки как у en', () => {
    assert.equal(checkAnswer('maisn', mk('maison', 'дом', 'xx'), DIR.FROM_RU).result, CHECK.TYPO);
  });
  test('голос для неизвестного языка ищется по самому коду', () => {
    const list = [{ lang: 'fr-FR', localService: true }, { lang: 'en-US' }];
    assert.equal(pickVoice('fr', list), list[0]);
    assert.equal(pickVoice('en', list), list[1]);
  });
  test('voiceStatus: есть голос / нет / список ещё не загружен', () => {
    const list = [{ lang: 'en-GB' }];
    assert.equal(voiceStatus('en', list, true), 'ok');
    assert.equal(voiceStatus('zh', list, true), 'none');
    assert.equal(voiceStatus('zh', [], true), 'unknown');
    assert.equal(voiceStatus('en', list, false), 'none', 'без поддержки озвучки');
    assert.ok(noVoiceMessage('zh').includes('«Китайский»'));
  });
});

// Правила языка «de»: запись js/langs/de.js. Дописывает чат этапа 1 по этому языку:
// проверка ввода (верно / почти верно / опечатка / неверно), апострофы, артикли, промпт.
import { group, test, assert } from '../runner.js';
import { getLang, validateLang } from '../../js/langs.js';

group('язык de: запись в реестре', () => {
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(getLang('de')), []);
  });
});

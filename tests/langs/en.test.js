// Правила языка «en»: запись js/langs/en.js. Дописывает чат этапа 1 по этому языку:
// проверка ввода (верно / почти верно / опечатка / неверно), апострофы, артикли, промпт.
import { group, test, assert } from '../runner.js';
import { getLang, validateLang } from '../../js/langs.js';

group('язык en: запись в реестре', () => {
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(getLang('en')), []);
  });
});

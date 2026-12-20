// Правила языка «zh»: запись js/langs/zh.js. Дописывает чат этапа 1 по этому языку:
// проверка ввода (верно / почти верно / опечатка / неверно), апострофы, артикли, промпт.
import { group, test, assert } from '../runner.js';
import { getLang, validateLang } from '../../js/langs.js';

group('язык zh: запись в реестре', () => {
  test('запись без ошибок контракта', () => {
    assert.deepEqual(validateLang(getLang('zh')), []);
  });
});

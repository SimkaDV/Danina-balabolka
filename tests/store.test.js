import { group, test, assert } from './runner.js';
import { migrate, SCHEMA_VERSION } from '../js/store.js';

group('store: миграции', () => {
  test('версия схемы — 2', () => {
    assert.equal(SCHEMA_VERSION, 2);
  });
  test('1 → 2: слова получают полную модель', () => {
    const s = migrate({ version: 1, words: [{ id: 'a', word: 'dog', translations: 'собака, пёс', lang: 'en' }] });
    assert.equal(s.version, 2);
    const w = s.words[0];
    assert.equal(w.id, 'a');
    assert.deepEqual(w.translations, ['собака', 'пёс']);
    assert.equal(w.status, 'new');
    assert.equal(w.streakDay, null);
    assert.equal(w.totalWrong, 0);
  });
  test('пустое / битое состояние → пустая схема текущей версии', () => {
    const s = migrate(null);
    assert.equal(s.version, SCHEMA_VERSION);
    assert.deepEqual(s.words, []);
  });
  test('данные текущей версии не меняются', () => {
    const word = { id: 'b', word: 'cat', status: 'learned', streak: 4 };
    const s = migrate({ version: 2, words: [word] });
    assert.deepEqual(s.words[0], word);
  });
});

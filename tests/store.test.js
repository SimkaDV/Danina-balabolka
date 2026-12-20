import { group, test, assert } from './runner.js';
import { migrate, load, SCHEMA_VERSION } from '../js/store.js';
import { getTheme, setTheme, THEME_KEY, LEGACY_THEME_KEY } from '../js/theme.js';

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

/** Выполнить fn на чистом localStorage по этим ключам, потом вернуть как было. */
function withKeys(keys, fn) {
  const saved = keys.map((k) => [k, localStorage.getItem(k)]);
  try {
    keys.forEach((k) => localStorage.removeItem(k));
    fn();
  } finally {
    saved.forEach(([k, v]) => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v)));
  }
}

group('store: перенос данных «Зубрилки»', () => {
  test('слова из zubrilka:v1 переезжают в balabolka:v1', () => {
    withKeys(['zubrilka:v1', 'balabolka:v1'], () => {
      localStorage.setItem('zubrilka:v1', JSON.stringify({ version: 2, words: [{ id: 'a', word: 'dog' }], settings: {}, meta: {} }));
      const s = load();
      assert.equal(s.words.length, 1);
      assert.equal(s.words[0].word, 'dog');
      assert.ok(localStorage.getItem('balabolka:v1'));
      assert.equal(localStorage.getItem('zubrilka:v1'), null);
    });
  });
  test('если новый ключ уже есть, старый не трогаем', () => {
    withKeys(['zubrilka:v1', 'balabolka:v1'], () => {
      localStorage.setItem('zubrilka:v1', JSON.stringify({ version: 2, words: [{ id: 'a', word: 'old' }] }));
      localStorage.setItem('balabolka:v1', JSON.stringify({ version: 2, words: [{ id: 'b', word: 'new' }] }));
      const s = load();
      assert.equal(s.words[0].word, 'new');
      assert.ok(localStorage.getItem('zubrilka:v1'));
    });
  });
  test('тема из zubrilka.theme читается и переезжает при выборе', () => {
    withKeys([THEME_KEY, LEGACY_THEME_KEY], () => {
      localStorage.setItem(LEGACY_THEME_KEY, 'classic');
      assert.equal(getTheme(), 'classic');
      const before = document.documentElement.dataset.theme;
      setTheme('classic');
      if (before) document.documentElement.dataset.theme = before;
      assert.equal(localStorage.getItem(THEME_KEY), 'classic');
      assert.equal(localStorage.getItem(LEGACY_THEME_KEY), null);
    });
  });
});

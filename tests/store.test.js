import { group, test, assert } from './runner.js';
import { migrate, load, SCHEMA_VERSION } from '../js/store.js';
import { getTheme, setTheme, THEME_KEY, LEGACY_THEME_KEY } from '../js/theme.js';

group('store: миграции', () => {
  test('версия схемы — 3', () => {
    assert.equal(SCHEMA_VERSION, 3);
  });
  test('1 → 3: слова получают полную модель', () => {
    const s = migrate({ version: 1, words: [{ id: 'a', word: 'dog', translations: 'собака, пёс', lang: 'en' }] });
    assert.equal(s.version, 3);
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
    const s = migrate({ version: 3, words: [word] });
    assert.deepEqual(s.words[0], word);
  });
  test('2 → 3: updatedAt = последний ответ или дата добавления, source = null, надгробия', () => {
    const s = migrate({
      version: 2,
      words: [
        { id: 'a', word: 'dog', translations: ['собака'], lang: 'en', addedAt: '2026-01-01T10:00:00.000Z', lastReviewedAt: '2026-03-05T10:00:00.000Z', status: 'learning', streak: 1 },
        { id: 'b', word: 'cat', translations: ['кошка'], lang: 'en', addedAt: '2026-02-01T10:00:00.000Z' },
      ],
      settings: { newPerGame: 20 },
      meta: { lastBackupAt: '2026-03-01T00:00:00.000Z' },
    });
    assert.equal(s.version, 3);
    assert.equal(s.words[0].updatedAt, '2026-03-05T10:00:00.000Z');
    assert.equal(s.words[1].updatedAt, '2026-02-01T10:00:00.000Z');
    assert.equal(s.words[0].source, null);
    assert.equal(s.words[0].status, 'learning', 'прогресс не теряется');
    assert.equal(s.words[0].streak, 1);
    assert.deepEqual(s.tombstones, []);
    assert.equal(s.settings.newPerGame, 20);
    assert.equal(s.meta.lastBackupAt, '2026-03-01T00:00:00.000Z');
    assert.ok(typeof s.meta.deviceId === 'string' && s.meta.deviceId.length > 5, 'deviceId');
  });
  test('deviceId не меняется при повторной миграции', () => {
    const a = migrate({ version: 2, words: [] });
    const b = migrate(JSON.parse(JSON.stringify(a)));
    assert.equal(b.meta.deviceId, a.meta.deviceId);
  });
  test('битые надгробия отбрасываются, повторы склеиваются', () => {
    const s = migrate({ version: 3, words: [], tombstones: [
      { id: 'x', deletedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'x', deletedAt: '2026-02-01T00:00:00.000Z' },
      { id: '', deletedAt: '2026-02-01T00:00:00.000Z' },
      { id: 'y' },
      null,
    ] });
    assert.deepEqual(s.tombstones, [{ id: 'x', deletedAt: '2026-02-01T00:00:00.000Z' }]);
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

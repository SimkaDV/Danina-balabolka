import { group, test, assert } from './runner.js';
import {
  migrate, load, init, SCHEMA_VERSION, update, getState, subscribe, watchOtherTabs, getCorrupt, clearCorrupt,
} from '../js/store.js';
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

const KEY = 'balabolka:v1';
const raw = (words) => JSON.stringify({ version: 3, words, tombstones: [], settings: {}, meta: { deviceId: 'd1' } });
const quiet = (fn) => {
  const orig = console.error;
  console.error = () => {};
  try { return fn(); } finally { console.error = orig; }
};

group('store: несколько вкладок', () => {
  test('update() не затирает то, что записала другая вкладка', () => {
    withKeys([KEY], () => {
      localStorage.setItem(KEY, raw([{ id: 'a', word: 'dog' }]));
      load();
      // другая вкладка добавила слово
      localStorage.setItem(KEY, raw([{ id: 'a', word: 'dog' }, { id: 'b', word: 'cat' }]));
      update((s) => { s.words.push({ id: 'c', word: 'cow' }); });
      const saved = JSON.parse(localStorage.getItem(KEY));
      assert.deepEqual(saved.words.map((w) => w.id), ['a', 'b', 'c']);
    });
  });
  test('своя запись не перечитывается зря', () => {
    withKeys([KEY], () => {
      localStorage.setItem(KEY, raw([{ id: 'a', word: 'dog' }]));
      const s1 = load();
      update((s) => { s.settings.newPerGame = 15; });
      update(() => {});
      assert.equal(getState(), s1, 'тот же объект состояния');
    });
  });
  test('событие storage: состояние обновляется, подписчики и store:external срабатывают', () => {
    withKeys([KEY], () => {
      localStorage.setItem(KEY, raw([{ id: 'a', word: 'dog' }]));
      load();
      const stop = watchOtherTabs();
      let notified = 0;
      let external = 0;
      const unsub = subscribe(() => { notified += 1; });
      const onExt = () => { external += 1; };
      window.addEventListener('store:external', onExt);
      try {
        localStorage.setItem(KEY, raw([{ id: 'a', word: 'dog' }, { id: 'b', word: 'cat' }]));
        window.dispatchEvent(Object.assign(new Event('storage'), { key: KEY, storageArea: localStorage }));
        assert.equal(getState().words.length, 2);
        assert.equal(notified, 1);
        assert.equal(external, 1);
        // чужой ключ — ничего
        window.dispatchEvent(Object.assign(new Event('storage'), { key: 'other', storageArea: localStorage }));
        assert.equal(external, 1);
      } finally {
        stop();
        unsub();
        window.removeEventListener('store:external', onExt);
      }
    });
  });
  test('нечитаемая запись другой вкладки — остаёмся со своими данными', () => {
    withKeys([KEY], () => {
      localStorage.setItem(KEY, raw([{ id: 'a', word: 'dog' }]));
      load();
      localStorage.setItem(KEY, '{оборвано');
      quiet(() => update((s) => { s.settings.newPerGame = 7; }));
      const saved = JSON.parse(localStorage.getItem(KEY));
      assert.equal(saved.words.length, 1);
      assert.equal(saved.settings.newPerGame, 7);
    });
  });
});

group('store: повреждённые данные', () => {
  test('нечитаемые данные → пустой словарь, копия доступна через getCorrupt', () => {
    withKeys([KEY, 'balabolka:corrupt', 'zubrilka:corrupt', 'balabolka:journal-corrupt'], () => {
      localStorage.setItem(KEY, '{"version":3,"words":[{"id":"a"');
      const s = quiet(() => load());
      assert.deepEqual(s.words, []);
      const c = getCorrupt();
      assert.equal(c.length, 1);
      assert.equal(c[0].kind, 'state');
      assert.equal(c[0].raw, '{"version":3,"words":[{"id":"a"');
      assert.ok(c[0].bytes > 0);
      clearCorrupt();
      assert.deepEqual(getCorrupt(), []);
    });
  });
  test('старый ключ zubrilka:corrupt тоже находится', () => {
    withKeys(['balabolka:corrupt', 'zubrilka:corrupt', 'balabolka:journal-corrupt'], () => {
      localStorage.setItem('zubrilka:corrupt', 'старое');
      assert.equal(getCorrupt()[0].raw, 'старое');
      clearCorrupt();
      assert.equal(localStorage.getItem('zubrilka:corrupt'), null);
    });
  });
});

group('store: подготовка к асинхронному хранилищу', () => {
  test('init() возвращает Promise с состоянием', async () => {
    const p = init();
    assert.ok(p instanceof Promise);
    const s = await p;
    assert.equal(s, getState());
  });
});

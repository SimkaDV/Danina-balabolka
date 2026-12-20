import { group, test, assert } from './runner.js';
import { createWord } from '../js/model.js';
import {
  makeEntry, normalizeEntry, encodeEntry, decodeEntry, encodeJournal, decodeJournal, mergeJournals,
} from '../js/journal.js';
import { createSession, MODE, DIRECTION } from '../js/game/session.js';
import { appendJournal, getJournal, replaceJournal, JOURNAL_KEY } from '../js/store.js';
import { DIR } from '../js/game/options.js';
import { makeBackup, parseBackup, applyBackupToState, BACKUP_FORMAT } from '../js/backup.js';

const NOW = new Date('2026-12-18T09:00:00.000Z');
const at = (min) => new Date(NOW.getTime() + min * 60000);
const e = (min, wordId = 'a', extra = {}) => makeEntry({ at: at(min), wordId, lang: 'en', dir: 'to-ru', mode: 'choice', result: 'correct', ...extra });

group('journal: записи', () => {
  test('makeEntry: все поля, битое → null', () => {
    assert.deepEqual(e(0), { at: NOW.toISOString(), wordId: 'a', lang: 'en', dir: 'to-ru', mode: 'choice', result: 'correct', first: true });
    assert.equal(makeEntry({ at: NOW, wordId: '', lang: 'en', dir: 'to-ru', mode: 'choice', result: 'correct' }), null);
    assert.equal(makeEntry({ at: NOW, wordId: 'a', lang: 'en', dir: 'up', mode: 'choice', result: 'correct' }), null);
    assert.equal(makeEntry({ at: 'не дата', wordId: 'a', lang: 'en', dir: 'to-ru', mode: 'choice', result: 'correct' }), null);
    assert.equal(normalizeEntry(null), null);
  });
  test('кортеж туда и обратно без потерь', () => {
    for (const result of ['correct', 'typo', 'accent', 'wrong', 'skip']) {
      const x = e(1, 'w1', { dir: 'from-ru', mode: 'input', result, first: false, lang: 'es' });
      assert.deepEqual(decodeEntry(encodeEntry(x)), x, result);
    }
    assert.equal(decodeEntry(['мусор']), null);
  });
  test('decodeJournal пропускает битые записи, на чужой формат — ошибка', () => {
    const data = encodeJournal([e(0), e(1)]);
    data.items.push([1, 2, 3]);
    assert.equal(decodeJournal(data).length, 2);
    assert.throws(() => decodeJournal({ foo: 1 }));
  });
  test('mergeJournals: без повторов, по времени, с переводом id', () => {
    const r = mergeJournals([e(2), e(0)], [e(0), e(1, 'theirs')], new Map([['theirs', 'mine']]));
    assert.deepEqual(r.map((x) => x.wordId), ['a', 'mine', 'a']);
    assert.equal(r.length, 3);
  });
});

group('journal: игра пишет каждую попытку', () => {
  const words = () => [
    createWord({ id: 'h', word: 'house', translations: 'дом', lang: 'en' }, NOW),
    createWord({ id: 'c', word: 'canción', translations: 'песня', lang: 'es' }, NOW),
  ];
  test('ввод: typo / accent / wrong / skip и повтор с first: false', () => {
    const log = [];
    const s = createSession(words(), {
      mode: MODE.INPUT, direction: DIRECTION.FROM_RU, rng: () => 0, now: () => NOW, onAnswer: (x) => log.push(x),
    });
    s.submit('huose'); s.next();
    s.submit('cancion'); s.next();
    assert.deepEqual(log.map((x) => x.result), ['typo', 'accent']);
    assert.deepEqual(log[1], { at: NOW.toISOString(), wordId: 'c', lang: 'es', dir: 'from-ru', mode: 'input', result: 'accent', first: true });
  });
  test('ошибка и «Не знаю»: повтор слова тоже пишется, first: false', () => {
    const log = [];
    const s = createSession(words(), {
      mode: MODE.INPUT, direction: DIRECTION.TO_RU, rng: () => 0, now: () => NOW, onAnswer: (x) => log.push(x),
    });
    s.dontKnow(); s.next();          // house → skip, вернётся
    s.submit('совсем не то'); s.next(); // canción → wrong
    while (!s.isFinished()) {
      const card = s.current();
      s.submit(card.word.translations[0]);
      s.next();
    }
    assert.deepEqual(log.map((x) => [x.wordId, x.result, x.first]), [
      ['h', 'skip', true], ['c', 'wrong', true], ['h', 'correct', false], ['c', 'correct', false],
    ]);
  });
  test('выбор из 4: correct / wrong', () => {
    const log = [];
    const pool = [...words(), createWord({ id: 'x', word: 'cat', translations: 'кошка', lang: 'en' }, NOW)];
    const s = createSession(pool.slice(0, 1), { mode: MODE.CHOICE, direction: DIRECTION.TO_RU, pool, rng: () => 0.3, now: () => NOW, onAnswer: (x) => log.push(x) });
    const opts = s.current().options;
    s.choose(opts.findIndex((o) => !o.correct));
    assert.equal(log[0].result, 'wrong');
    assert.equal(log[0].mode, 'choice');
    assert.equal(log[0].dir, DIR.TO_RU);
  });
  test('ошибка в onAnswer не ломает игру', () => {
    const s = createSession(words(), { mode: MODE.INPUT, direction: DIRECTION.TO_RU, onAnswer: () => { throw new Error('нет места'); } });
    const orig = console.error;
    console.error = () => {};
    try { assert.ok(s.submit('дом')); } finally { console.error = orig; }
  });
});

group('journal: хранение и бэкап', () => {
  function withJournal(fn) {
    const saved = localStorage.getItem(JOURNAL_KEY);
    try {
      localStorage.removeItem(JOURNAL_KEY);
      fn();
    } finally {
      if (saved == null) localStorage.removeItem(JOURNAL_KEY); else localStorage.setItem(JOURNAL_KEY, saved);
    }
  }
  test('appendJournal пишет в отдельный ключ компактно, getJournal читает', () => {
    withJournal(() => {
      replaceJournal([]);
      assert.ok(appendJournal(e(0)));
      assert.ok(appendJournal(e(1, 'b')));
      assert.notOk(appendJournal({ wordId: '' }));
      assert.deepEqual(getJournal().map((x) => x.wordId), ['a', 'b']);
      const raw = JSON.parse(localStorage.getItem(JOURNAL_KEY));
      assert.equal(raw.version, 1);
      assert.ok(Array.isArray(raw.items[0]));
    });
  });
  test('запись другой вкладки не затирается', () => {
    withJournal(() => {
      replaceJournal([e(0)]);
      getJournal();
      // другая вкладка дописала своё
      localStorage.setItem(JOURNAL_KEY, JSON.stringify(encodeJournal([e(0), e(1, 'other')])));
      appendJournal(e(2, 'mine'));
      assert.deepEqual(getJournal().map((x) => x.wordId), ['a', 'other', 'mine']);
    });
  });
  test('повреждённый журнал → пустой, копия отложена', () => {
    withJournal(() => {
      localStorage.setItem(JOURNAL_KEY, '{оборвано');
      const orig = console.error;
      console.error = () => {};
      try { assert.deepEqual(getJournal(), []); } finally { console.error = orig; }
      assert.equal(localStorage.getItem('balabolka:journal-corrupt'), '{оборвано');
      localStorage.removeItem('balabolka:journal-corrupt');
    });
  });
  test('журнал входит в бэкап и читается обратно', () => {
    const w = createWord({ id: 'a', word: 'dog', translations: 'собака' }, NOW);
    const b = makeBackup({ version: 3, words: [w], tombstones: [], settings: {} }, null, NOW, [e(0), e(1)]);
    assert.equal(b.journal.length, 2);
    const p = parseBackup(JSON.stringify(b));
    assert.deepEqual(p.journal, [e(0), e(1)]);
  });
  test('старый бэкап без журнала → пустой журнал; битые записи пропускаются', () => {
    const p = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 3, words: [{ word: 'dog', translations: ['собака'] }], journal: [{ x: 1 }, e(0)] }));
    assert.deepEqual(p.journal, [e(0)]);
    const old = parseBackup(JSON.stringify({ format: BACKUP_FORMAT, version: 2, words: [{ word: 'dog', translations: ['собака'] }] }));
    assert.deepEqual(old.journal, []);
  });
  test('«Объединить»: журналы склеиваются, id совпавших слов переводятся; «Заменить всё» — журнал из файла', () => {
    const mine = createWord({ id: 'mine', word: 'dog', translations: 'собака' }, NOW);
    const theirs = createWord({ id: 'theirs', word: 'dog', translations: 'собака' }, NOW);
    const state = { version: 3, words: [mine], tombstones: [], settings: {}, meta: {} };
    const parsed = { words: [theirs], tombstones: [], journal: [e(1, 'theirs'), e(0, 'mine')], settings: {} };
    const merged = applyBackupToState(state, parsed, 'merge', NOW, [e(0, 'mine')]);
    assert.deepEqual(merged.journal.map((x) => x.wordId), ['mine', 'mine']);
    assert.equal(merged.journal.length, 2);
    const replaced = applyBackupToState(state, parsed, 'replace', NOW, [e(5, 'mine')]);
    assert.deepEqual(replaced.journal.map((x) => x.wordId), ['theirs', 'mine']);
  });
});

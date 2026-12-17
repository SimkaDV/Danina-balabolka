import { group, test, assert } from './runner.js';
import { createWord, STATUS, normalizeText } from '../js/model.js';
import { RESULT, WHICH } from '../js/srs.js';
import { DIR, buildOptions, shuffle, promptText, answerText } from '../js/game/options.js';
import { createSession, selectWords, gameSize, DIRECTION, limitNew, WHICH_TODAY } from '../js/game/session.js';

const NOW = new Date(2026, 11, 17, 12, 0);

/** Детерминированный генератор случайных чисел (mulberry32). */
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** rng, который всегда возвращает одно число. */
const fixed = (x) => () => x;

const mk = (id, word, translations, categories = '', lang = 'en', extra = {}) =>
  ({ ...createWord({ id, word, translations, categories, lang }, NOW), ...extra });

const pool = [
  mk('dog', 'dog', 'собака', 'Животные'),
  mk('cat', 'cat', 'кошка', 'Животные'),
  mk('cow', 'cow', 'корова', 'Животные'),
  mk('fox', 'fox', 'лиса', 'Животные'),
  mk('bread', 'bread', 'хлеб', 'Еда'),
  mk('milk', 'milk', 'молоко', 'Еда'),
  mk('apple', 'apple', 'яблоко', 'Еда'),
  mk('house', 'house', 'дом, здание', 'Дом'),
  mk('home', 'home', 'дом', 'Дом'),
  mk('perro', 'perro', 'собака', 'Animales', 'es'),
  mk('gato', 'gato', 'кошка', 'Animales', 'es'),
];
const byId = (id) => pool.find((w) => w.id === id);

group('options: варианты', () => {
  test('4 варианта, ровно один верный, без дублей по тексту', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const opts = buildOptions(byId('dog'), pool, DIR.TO_RU, { rng: seeded(seed) });
      assert.equal(opts.length, 4);
      assert.equal(opts.filter((o) => o.correct).length, 1);
      assert.equal(new Set(opts.map((o) => normalizeText(o.text))).size, 4, 'дубли');
      assert.equal(opts.find((o) => o.correct).text, 'собака');
    }
  });
  test('неправильные — сначала из той же категории', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const opts = buildOptions(byId('dog'), pool, DIR.TO_RU, { rng: seeded(seed) });
      const ids = opts.filter((o) => !o.correct).map((o) => o.id).sort();
      assert.deepEqual(ids, ['cat', 'cow', 'fox']);
    }
  });
  test('не хватает в категории — добираем из того же языка, другой язык не берём', () => {
    const opts = buildOptions(byId('bread'), pool, DIR.TO_RU, { rng: seeded(3) });
    const wrong = opts.filter((o) => !o.correct).map((o) => byId(o.id));
    assert.equal(wrong.length, 3);
    assert.ok(wrong.filter((w) => w.categories.includes('Еда')).length === 2, 'обе «Еда» на месте');
    assert.ok(wrong.every((w) => w.lang === 'en'), 'только английские');
  });
  test('ИН → РУ: варианты — полный перевод; РУ → ИН — слово', () => {
    const toRu = buildOptions(byId('house'), pool, DIR.TO_RU, { rng: seeded(1) });
    assert.equal(toRu.find((o) => o.correct).text, 'дом, здание');
    const fromRu = buildOptions(byId('house'), pool, DIR.FROM_RU, { rng: seeded(1) });
    assert.equal(fromRu.find((o) => o.correct).text, 'house');
    assert.equal(promptText(byId('house'), DIR.FROM_RU), 'дом, здание');
    assert.equal(answerText(byId('house'), DIR.TO_RU), 'дом, здание');
  });
  test('синоним с общим переводом в варианты не попадает', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const opts = buildOptions(byId('house'), pool, DIR.FROM_RU, { rng: seeded(seed) });
      assert.notOk(opts.some((o) => o.id === 'home'), '«home» тоже «дом»');
    }
  });
  test('одинаковый текст у разных слов — без дублей', () => {
    const p = [mk('a', 'big', 'большой', 'X'), mk('b', 'large', 'большой', 'X'), mk('c', 'huge', 'огромный', 'X'), mk('t', 'small', 'маленький', 'X')];
    const opts = buildOptions(p[3], p, DIR.TO_RU, { rng: seeded(2) });
    assert.equal(opts.length, 3, 'большой — один раз');
    assert.equal(new Set(opts.map((o) => o.text)).size, 3);
  });
  test('слов меньше 4 — сколько есть', () => {
    const p = [mk('a', 'one', 'один'), mk('b', 'two', 'два')];
    assert.equal(buildOptions(p[0], p, DIR.TO_RU).length, 2);
    assert.equal(buildOptions(p[0], [p[0]], DIR.TO_RU).length, 1);
  });
  test('верный вариант встречается на разных местах', () => {
    const places = new Set();
    for (let seed = 1; seed <= 40; seed += 1) {
      places.add(buildOptions(byId('dog'), pool, DIR.TO_RU, { rng: seeded(seed) }).findIndex((o) => o.correct));
    }
    assert.equal(places.size, 4);
  });
  test('shuffle не меняет исходный массив', () => {
    const a = [1, 2, 3, 4, 5];
    const b = shuffle(a, seeded(7));
    assert.deepEqual(a, [1, 2, 3, 4, 5]);
    assert.deepEqual([...b].sort(), [1, 2, 3, 4, 5]);
  });
});

/** Сессия на N словах «w0…wN-1»; commit складывает сохранённые слова. */
function makeSession(n, opts = {}) {
  const words = Array.from({ length: n }, (_, i) => mk(`w${i}`, `word${i}`, `слово${i}`, 'Тест'));
  const saved = [];
  const s = createSession(words, { now: () => NOW, commit: (w) => saved.push(w), rng: seeded(5), ...opts });
  return { s, words, saved };
}
const correctIndex = (s) => s.current().options.findIndex((o) => o.correct);
const wrongIndex = (s) => s.current().options.findIndex((o) => !o.correct);

group('session: очередь', () => {
  test('слова идут по порядку, next() до ответа — ошибка', () => {
    const { s } = makeSession(3);
    assert.equal(s.current().word.id, 'w0');
    assert.throws(() => s.next());
    s.choose(correctIndex(s));
    assert.equal(s.next().word.id, 'w1');
  });
  test('все верно — игра заканчивается после последнего слова', () => {
    const { s } = makeSession(3);
    for (let i = 0; i < 3; i += 1) { s.choose(correctIndex(s)); s.next(); }
    assert.ok(s.isFinished());
    assert.equal(s.current(), null);
    assert.deepEqual(s.progress(), { done: 3, total: 3 });
  });
  test('повторный ответ на ту же карточку ничего не меняет', () => {
    const { s, saved } = makeSession(3);
    const a = s.choose(wrongIndex(s));
    const b = s.choose(correctIndex(s));
    assert.equal(a, b);
    assert.equal(saved.length, 1);
    assert.equal(s.upcoming().filter((id) => id === 'w0').length, 2, 'вернули один раз');
  });
});

group('session: возврат ошибки через 3–4 карточки', () => {
  test('ошибка: слово возвращается после 3 карточек (rng → 3)', () => {
    const { s } = makeSession(8, { rng: fixed(0.1) });
    const res = s.choose(wrongIndex(s));
    assert.equal(res.returnsIn, 3);
    assert.deepEqual(s.upcoming().slice(0, 6), ['w0', 'w1', 'w2', 'w3', 'w0', 'w4']);
  });
  test('ошибка: слово возвращается после 4 карточек (rng → 4)', () => {
    const { s } = makeSession(8, { rng: fixed(0.9) });
    const res = s.dontKnow();
    assert.equal(res.returnsIn, 4);
    assert.deepEqual(s.upcoming().slice(0, 7), ['w0', 'w1', 'w2', 'w3', 'w4', 'w0', 'w5']);
  });
  test('случайный rng: всегда 3 или 4 карточки между', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const { s } = makeSession(10, { rng: seeded(seed) });
      s.choose(correctIndex(s)); s.next();
      s.choose(wrongIndex(s));
      const up = s.upcoming();
      const gap = up.indexOf('w1', 1) - 1;
      assert.ok(gap === 3 || gap === 4, `между — ${gap}`);
    }
  });
  test('в конце игры слово возвращается последним', () => {
    const { s } = makeSession(2, { rng: fixed(0.9) });
    s.choose(correctIndex(s)); s.next();
    const res = s.choose(wrongIndex(s));
    assert.equal(res.returnsIn, 0);
    assert.deepEqual(s.upcoming(), ['w1', 'w1']);
    assert.ok(s.next().repeat, 'повтор помечен');
  });
  test('повтор с ошибкой снова возвращается; игра кончается после верного', () => {
    const { s } = makeSession(2);
    s.choose(correctIndex(s)); s.next();
    s.choose(wrongIndex(s)); s.next();
    s.choose(wrongIndex(s)); s.next();
    assert.notOk(s.isFinished());
    s.choose(correctIndex(s)); s.next();
    assert.ok(s.isFinished());
  });
  test('повтор идёт в том же направлении', () => {
    const { s } = makeSession(5, { direction: DIRECTION.MIX, rng: seeded(11) });
    const dir = s.current().dir;
    s.dontKnow();
    let card = s.next();
    while (!card.repeat) { s.choose(correctIndex(s)); card = s.next(); }
    assert.equal(card.dir, dir);
  });
});

group('session: счёт и прогресс слов', () => {
  test('счёт по первой попытке; повтор на прогресс не влияет', () => {
    const { s, saved } = makeSession(4, { rng: fixed(0.1) });
    s.choose(wrongIndex(s)); s.next();       // w0 — ошибка
    s.dontKnow(); s.next();                  // w1 — не знаю
    s.choose(correctIndex(s)); s.next();     // w2
    s.choose(correctIndex(s)); s.next();     // w3
    while (!s.isFinished()) { s.choose(correctIndex(s)); s.next(); } // повторы w0, w1
    const r = s.summary();
    assert.equal(r.total, 4);
    assert.equal(r.correct, 2);
    assert.equal(r.wrong, 2);
    assert.equal(saved.length, 4, 'commit — только на первой попытке');
    const w0 = saved.find((w) => w.id === 'w0');
    assert.equal(w0.status, STATUS.REVIEW);
    assert.equal(w0.totalWrong, 1);
    assert.equal(w0.totalCorrect, 0, 'верный повтор не засчитан');
    assert.deepEqual(r.mistakes.map((m) => [m.word.id, m.result]), [['w0', RESULT.WRONG], ['w1', RESULT.DONT_KNOW]]);
    assert.equal(r.toReview.length, 2);
    assert.ok(r.finished);
  });
  test('верный ответ: новое → учу, прогресс сохраняется', () => {
    const { s, saved } = makeSession(1);
    const res = s.choose(correctIndex(s));
    assert.ok(res.correct && res.first);
    assert.equal(saved[0].status, STATUS.LEARNING);
    assert.equal(saved[0].streak, 1);
    assert.equal(saved[0].lastCorrectAt, NOW.toISOString());
  });
  test('итоги: стало выучено и стало трудным', () => {
    const yesterday = new Date(2026, 11, 16, 12).toISOString();
    const words = [
      mk('a', 'alpha', 'альфа', '', 'en', { status: STATUS.LEARNING, streak: 2, streakDay: '2026-12-16', lastCorrectAt: yesterday, totalCorrect: 2 }),
      mk('b', 'beta', 'бета', '', 'en', { status: STATUS.REVIEW, totalWrong: 2, lastReviewedAt: yesterday }),
      mk('c', 'gamma', 'гамма'),
    ];
    const s = createSession(words, { now: () => NOW, rng: fixed(0.1) });
    s.choose(correctIndex(s)); s.next();
    s.choose(wrongIndex(s)); s.next();
    const r = s.summary();
    assert.deepEqual(r.learned.map((w) => w.id), ['a']);
    assert.equal(r.learned[0].status, STATUS.LEARNED);
    assert.deepEqual(r.becameHard.map((w) => w.id), ['b']);
    assert.equal(r.toReview.length, 0, 'b уже был в «Повторить»');
    assert.equal(r.answered, 2);
    assert.notOk(r.finished);
  });
  test('прогресс-бар: слово засчитывается только после верного ответа', () => {
    const { s } = makeSession(3, { rng: fixed(0.1) });
    s.choose(wrongIndex(s)); s.next();
    assert.deepEqual(s.progress(), { done: 0, total: 3 });
    s.choose(correctIndex(s)); s.next();
    assert.deepEqual(s.progress(), { done: 1, total: 3 });
  });
  test('исходные слова не меняются', () => {
    const { s, words } = makeSession(2);
    const copy = JSON.parse(JSON.stringify(words));
    s.dontKnow();
    assert.deepEqual(words, copy);
  });
});

group('session: направление', () => {
  test('РУ → ИН: вопрос — перевод, варианты — слова', () => {
    const s = createSession([byId('dog')], { direction: DIRECTION.FROM_RU, pool, rng: seeded(1) });
    const c = s.current();
    assert.equal(c.prompt, 'собака');
    assert.equal(c.options.find((o) => o.correct).text, 'dog');
  });
  test('микс даёт оба направления', () => {
    const words = Array.from({ length: 30 }, (_, i) => mk(`m${i}`, `w${i}`, `с${i}`));
    const s = createSession(words, { direction: DIRECTION.MIX, rng: seeded(9) });
    const dirs = new Set();
    while (!s.isFinished()) { dirs.add(s.current().dir); s.choose(correctIndex(s)); s.next(); }
    assert.deepEqual([...dirs].sort(), [DIR.FROM_RU, DIR.TO_RU].sort());
  });
  test('flip меняет направление до ответа и не меняет после', () => {
    const s = createSession(pool.slice(0, 4), { direction: DIRECTION.TO_RU, rng: seeded(1) });
    assert.equal(s.flip().dir, DIR.FROM_RU);
    assert.equal(s.current().options.find((o) => o.correct).text, 'dog');
    s.choose(0);
    assert.equal(s.flip().dir, DIR.FROM_RU);
  });
});

group('session: подбор слов', () => {
  test('gameSize: число, все, своё', () => {
    assert.equal(gameSize(25, { count: 10 }), 10);
    assert.equal(gameSize(5, { count: 20 }), 5);
    assert.equal(gameSize(25, { count: 'all' }), 25);
    assert.equal(gameSize(25, { count: 'custom', customCount: 7 }), 7);
    assert.equal(gameSize(0, { count: 10 }), 0);
  });
  test('selectWords фильтрует как srs.filterWords и режет по количеству', () => {
    const words = [...pool, mk('lrn', 'learned', 'выучено', 'Еда', 'en', { status: STATUS.LEARNED })];
    const r = selectWords(words, { lang: 'en', which: WHICH.NEW, categories: ['Еда'], count: 2 }, NOW, seeded(1));
    assert.equal(r.matched, 3);
    assert.equal(r.picked.length, 2);
    assert.ok(r.picked.every((w) => w.lang === 'en' && w.status === STATUS.NEW && w.categories.includes('Еда')));
  });
  test('limitNew: не больше N новых, остальные слова не трогаются', () => {
    const words = [mk('n1', 'a', 'а'), mk('o1', 'b', 'б', '', 'en', { status: STATUS.LEARNING }), mk('n2', 'c', 'в'), mk('n3', 'd', 'г'), mk('o2', 'e', 'д', '', 'en', { status: STATUS.REVIEW })];
    assert.deepEqual(limitNew(words, 1).map((w) => w.id), ['n1', 'o1', 'o2']);
    assert.deepEqual(limitNew(words, 0).map((w) => w.id), ['o1', 'o2']);
    assert.equal(limitNew(words, undefined).length, 5, 'без лимита');
  });
  const mixedWords = () => {
    const out = [];
    for (let i = 0; i < 30; i += 1) out.push(mk(`n${i}`, `new${i}`, `новое${i}`));
    for (let i = 0; i < 5; i += 1) out.push(mk(`r${i}`, `rev${i}`, `повт${i}`, '', 'en', { status: STATUS.REVIEW, lastReviewedAt: '2026-12-10T10:00:00.000Z' }));
    for (let i = 0; i < 4; i += 1) out.push(mk(`l${i}`, `lrn${i}`, `учу${i}`, '', 'en', { status: STATUS.LEARNING, streak: 1, lastCorrectAt: NOW.toISOString(), lastReviewedAt: NOW.toISOString() }));
    return out;
  };
  test('смешанная выборка «Все»: новых не больше newPerGame', () => {
    const r = selectWords(mixedWords(), { lang: 'en', which: WHICH.ALL, count: 'all', newPerGame: 10 }, NOW, seeded(2));
    assert.equal(r.matched, 39);
    assert.equal(r.available, 19);
    assert.equal(r.picked.filter((w) => w.status === STATUS.NEW).length, 10);
    assert.equal(r.picked.length, 19);
  });
  test('«Новые» — не смешанная выборка: лимит не действует', () => {
    const r = selectWords(mixedWords(), { lang: 'en', which: WHICH.NEW, count: 'all', newPerGame: 10 }, NOW, seeded(2));
    assert.equal(r.picked.length, 30);
  });
  test('«На сегодня»: всё, что пора повторить, + не больше N новых', () => {
    const r = selectWords(mixedWords(), { lang: 'en', which: WHICH_TODAY, count: 'all', newPerGame: 3 }, NOW, seeded(5));
    assert.equal(r.matched, 35, 'учу с верным ответом сегодня — ещё не пора');
    assert.equal(r.picked.length, 8);
    assert.equal(r.picked.filter((w) => w.status === STATUS.REVIEW).length, 5);
  });
  test('новые в смешанной выборке — случайные, не всегда первые', () => {
    const firsts = new Set();
    for (let seed = 1; seed <= 10; seed += 1) {
      const r = selectWords(mixedWords(), { lang: 'en', which: WHICH.ALL, count: 'all', newPerGame: 1 }, NOW, seeded(seed));
      firsts.add(r.picked.find((w) => w.status === STATUS.NEW).id);
    }
    assert.ok(firsts.size > 1);
  });
});

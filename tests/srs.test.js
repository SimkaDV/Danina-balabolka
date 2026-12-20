import { group, test, assert } from './runner.js';
import { createWord, STATUS } from '../js/model.js';
import {
  applyAnswer, answerEffects, nextDueAt, isDue, intervalDays, dayKey, startOfDay,
  filterWords, matchesWhich, RESULT, INTERVALS, resetProgress,
} from '../js/srs.js';

const { CORRECT, WRONG, DONT_KNOW } = RESULT;

/** Местная дата: d(2026, 1, 10, 12) — 10 января 2026, 12:00. Месяц с 1. */
const d = (y, m, day, h = 12, min = 0) => new Date(y, m - 1, day, h, min);
const fresh = (extra = {}) => ({ ...createWord({ word: 'dog', translations: 'собака', lang: 'en' }, d(2026, 1, 1)), ...extra });

/** Прогнать серию ответов: [[result, date], ...] */
const play = (w, steps) => steps.reduce((acc, [r, at]) => applyAnswer(acc, r, at), w);

group('srs: первый ответ', () => {
  test('новое → учу после верного', () => {
    const w = applyAnswer(fresh(), CORRECT, d(2026, 1, 10));
    assert.equal(w.status, STATUS.LEARNING);
    assert.equal(w.streak, 1);
    assert.equal(w.totalCorrect, 1);
    assert.equal(w.streakDay, '2026-01-10');
    assert.equal(w.lastCorrectAt, d(2026, 1, 10).toISOString());
    assert.equal(w.lastReviewedAt, d(2026, 1, 10).toISOString());
  });
  test('новое → повторить после ошибки', () => {
    const w = applyAnswer(fresh(), WRONG, d(2026, 1, 10));
    assert.equal(w.status, STATUS.REVIEW);
    assert.equal(w.streak, 0);
    assert.equal(w.totalWrong, 1);
    assert.equal(w.lastCorrectAt, null);
    assert.equal(w.lastReviewedAt, d(2026, 1, 10).toISOString());
  });
  test('новое → повторить после «Не знаю»', () => {
    const w = applyAnswer(fresh(), DONT_KNOW, d(2026, 1, 10));
    assert.equal(w.status, STATUS.REVIEW);
    assert.equal(w.totalWrong, 1);
  });
  test('исходное слово не меняется', () => {
    const w0 = fresh();
    const copy = JSON.parse(JSON.stringify(w0));
    applyAnswer(w0, CORRECT, d(2026, 1, 10));
    applyAnswer(w0, WRONG, d(2026, 1, 10));
    assert.deepEqual(w0, copy);
  });
  test('неизвестный результат — ошибка', () => {
    assert.throws(() => applyAnswer(fresh(), 'maybe', d(2026, 1, 10)));
  });
});

group('srs: 3 верных подряд в разные дни', () => {
  test('3 верных в 3 разных дня → выучено', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10)], [CORRECT, d(2026, 1, 11)], [CORRECT, d(2026, 1, 12)]]);
    assert.equal(w.streak, 3);
    assert.equal(w.status, STATUS.LEARNED);
  });
  test('после 2 верных — ещё «учу»', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10)], [CORRECT, d(2026, 1, 11)]]);
    assert.equal(w.streak, 2);
    assert.equal(w.status, STATUS.LEARNING);
  });
  test('второй верный в тот же день серию не увеличивает', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10, 9)], [CORRECT, d(2026, 1, 10, 21)]]);
    assert.equal(w.streak, 1);
    assert.equal(w.totalCorrect, 2, 'всего верных считается');
    assert.equal(w.lastCorrectAt, d(2026, 1, 10, 21).toISOString(), 'дата последнего верного обновляется');
  });
  test('второй верный в тот же день серию не сбрасывает', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10)], [CORRECT, d(2026, 1, 11, 8)], [CORRECT, d(2026, 1, 11, 22)]]);
    assert.equal(w.streak, 2);
    assert.equal(w.status, STATUS.LEARNING);
  });
  test('3 верных в один день → серия 1, не выучено', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10, 9)], [CORRECT, d(2026, 1, 10, 10)], [CORRECT, d(2026, 1, 10, 11)]]);
    assert.equal(w.streak, 1);
    assert.equal(w.status, STATUS.LEARNING);
  });
  test('23:59 и 00:01 следующего дня — разные дни', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10, 23, 59)], [CORRECT, d(2026, 1, 11, 0, 1)]]);
    assert.equal(w.streak, 2);
  });
  test('00:00 и 23:59 одного дня — один день', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10, 0, 0)], [CORRECT, d(2026, 1, 10, 23, 59)]]);
    assert.equal(w.streak, 1);
  });
  test('31 декабря и 1 января — разные дни', () => {
    const w = play(fresh(), [[CORRECT, d(2025, 12, 31, 23)], [CORRECT, d(2026, 1, 1, 1)]]);
    assert.equal(w.streak, 2);
  });
  test('пропуск дней не мешает серии (дни не обязаны идти подряд)', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 1)], [CORRECT, d(2026, 1, 5)], [CORRECT, d(2026, 2, 20)]]);
    assert.equal(w.status, STATUS.LEARNED);
  });
});

group('srs: ошибки и «Не знаю»', () => {
  test('ошибка сбрасывает серию в 0 и ставит «повторить»', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10)], [CORRECT, d(2026, 1, 11)], [WRONG, d(2026, 1, 12)]]);
    assert.equal(w.streak, 0);
    assert.equal(w.streakDay, null);
    assert.equal(w.status, STATUS.REVIEW);
  });
  test('«Не знаю» действует как ошибка', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10)], [DONT_KNOW, d(2026, 1, 11)]]);
    assert.equal(w.streak, 0);
    assert.equal(w.status, STATUS.REVIEW);
    assert.equal(w.totalWrong, 1);
  });
  test('после ошибки верный в тот же день начинает новую серию', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10, 9)], [WRONG, d(2026, 1, 10, 10)], [CORRECT, d(2026, 1, 10, 11)]]);
    assert.equal(w.streak, 1);
    assert.equal(w.status, STATUS.LEARNING);
  });
  test('после ошибки нужно снова 3 верных в разные дни', () => {
    const w = play(fresh(), [
      [CORRECT, d(2026, 1, 10)], [CORRECT, d(2026, 1, 11)], [WRONG, d(2026, 1, 12)],
      [CORRECT, d(2026, 1, 13)], [CORRECT, d(2026, 1, 14)],
    ]);
    assert.equal(w.status, STATUS.LEARNING);
    const w2 = applyAnswer(w, CORRECT, d(2026, 1, 15));
    assert.equal(w2.status, STATUS.LEARNED);
  });
  test('«повторить» → «учу» после верного ответа', () => {
    const w = play(fresh(), [[WRONG, d(2026, 1, 10)], [CORRECT, d(2026, 1, 11)]]);
    assert.equal(w.status, STATUS.LEARNING);
  });
  test('выучено + ошибка → повторить, серия 0', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 1)], [CORRECT, d(2026, 1, 2)], [CORRECT, d(2026, 1, 3)], [WRONG, d(2026, 1, 20)]]);
    assert.equal(w.status, STATUS.REVIEW);
    assert.equal(w.streak, 0);
  });
  test('выучено + верный → остаётся выучено, серия растёт', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 1)], [CORRECT, d(2026, 1, 2)], [CORRECT, d(2026, 1, 3)], [CORRECT, d(2026, 1, 10)]]);
    assert.equal(w.status, STATUS.LEARNED);
    assert.equal(w.streak, 4);
  });
});

group('srs: метка «трудное»', () => {
  test('2 ошибки — ещё не трудное', () => {
    const w = play(fresh(), [[WRONG, d(2026, 1, 10)], [WRONG, d(2026, 1, 11)]]);
    assert.equal(w.hard, false);
  });
  test('3-я ошибка всего → трудное', () => {
    const w = play(fresh(), [[WRONG, d(2026, 1, 10)], [WRONG, d(2026, 1, 11)], [WRONG, d(2026, 1, 12)]]);
    assert.equal(w.hard, true);
  });
  test('ошибки считаются всего, а не подряд; «Не знаю» тоже', () => {
    const w = play(fresh(), [
      [WRONG, d(2026, 1, 10)], [CORRECT, d(2026, 1, 11)], [DONT_KNOW, d(2026, 1, 12)],
      [CORRECT, d(2026, 1, 13)], [WRONG, d(2026, 1, 14)],
    ]);
    assert.equal(w.totalWrong, 3);
    assert.equal(w.hard, true);
  });
  test('переход в «выучено» снимает трудное', () => {
    const hard = play(fresh(), [[WRONG, d(2026, 1, 1)], [WRONG, d(2026, 1, 2)], [WRONG, d(2026, 1, 3)]]);
    assert.equal(hard.hard, true);
    const w = play(hard, [[CORRECT, d(2026, 1, 4)], [CORRECT, d(2026, 1, 5)]]);
    assert.equal(w.hard, true, 'до «выучено» метка остаётся');
    const learned = applyAnswer(w, CORRECT, d(2026, 1, 6));
    assert.equal(learned.status, STATUS.LEARNED);
    assert.equal(learned.hard, false);
  });
  test('answerEffects: стало выучено / в повторить / трудным', () => {
    const a = play(fresh(), [[CORRECT, d(2026, 1, 1)], [CORRECT, d(2026, 1, 2)]]);
    const b = applyAnswer(a, CORRECT, d(2026, 1, 3));
    assert.deepEqual(answerEffects(a, b), { becameLearned: true, becameReview: false, becameHard: false });
    const c = play(fresh(), [[WRONG, d(2026, 1, 1)], [CORRECT, d(2026, 1, 2)], [WRONG, d(2026, 1, 3)]]);
    const e = applyAnswer(c, WRONG, d(2026, 1, 4));
    assert.deepEqual(answerEffects(c, e), { becameLearned: false, becameReview: false, becameHard: true });
    const f = applyAnswer(b, WRONG, d(2026, 1, 5));
    assert.equal(answerEffects(b, f).becameReview, true);
  });
});

group('srs: «пора повторить»', () => {
  test('интервалы 1 / 3 / 7 / 14 / 30, дальше 30', () => {
    assert.deepEqual(INTERVALS, [1, 3, 7, 14, 30]);
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 12].map(intervalDays), [0, 1, 3, 7, 14, 30, 30, 30]);
  });
  test('новое слово: не «пора повторить»', () => {
    assert.equal(nextDueAt(fresh()), null);
    assert.equal(isDue(fresh(), d(2030, 1, 1)), false);
  });
  test('серия 1 → пора со следующего дня', () => {
    const w = applyAnswer(fresh(), CORRECT, d(2026, 1, 10, 15));
    assert.deepEqual(nextDueAt(w), d(2026, 1, 11, 0, 0));
    assert.equal(isDue(w, d(2026, 1, 10, 23, 59)), false);
    assert.equal(isDue(w, d(2026, 1, 11, 0, 0)), true);
  });
  test('верный в 23:59 → пора уже с 00:00 (считаем по календарным дням)', () => {
    const w = applyAnswer(fresh(), CORRECT, d(2026, 1, 10, 23, 59));
    assert.equal(isDue(w, d(2026, 1, 11, 0, 0)), true);
  });
  test('серия 2 → через 3 дня', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10)], [CORRECT, d(2026, 1, 11)]]);
    assert.deepEqual(nextDueAt(w), d(2026, 1, 14, 0, 0));
    assert.equal(isDue(w, d(2026, 1, 13, 23, 59)), false);
    assert.equal(isDue(w, d(2026, 1, 14, 0, 0)), true);
  });
  test('серия 3 → 7 дней, 4 → 14, 5 → 30, 6 → 30', () => {
    let w = play(fresh(), [[CORRECT, d(2026, 1, 1)], [CORRECT, d(2026, 1, 2)], [CORRECT, d(2026, 1, 3)]]);
    assert.deepEqual(nextDueAt(w), d(2026, 1, 10, 0, 0));
    w = applyAnswer(w, CORRECT, d(2026, 1, 10));
    assert.deepEqual(nextDueAt(w), d(2026, 1, 24, 0, 0));
    w = applyAnswer(w, CORRECT, d(2026, 1, 24));
    assert.deepEqual(nextDueAt(w), d(2026, 2, 23, 0, 0));
    w = applyAnswer(w, CORRECT, d(2026, 2, 23));
    assert.deepEqual(nextDueAt(w), d(2026, 3, 25, 0, 0));
  });
  test('отсчёт от последнего верного (повтор в тот же день сдвигает только время)', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10, 9)], [CORRECT, d(2026, 1, 10, 22)]]);
    assert.deepEqual(nextDueAt(w), d(2026, 1, 11, 0, 0));
  });
  test('после ошибки (серия 0) — пора сразу', () => {
    const w = play(fresh(), [[CORRECT, d(2026, 1, 10)], [WRONG, d(2026, 1, 11, 10)]]);
    assert.equal(isDue(w, d(2026, 1, 11, 10, 0)), true);
  });
  test('переход через месяц и год', () => {
    const w = applyAnswer(fresh(), CORRECT, d(2026, 12, 31, 20));
    assert.deepEqual(nextDueAt(w), d(2027, 1, 1, 0, 0));
  });
  test('startOfDay и dayKey в местном времени', () => {
    assert.equal(dayKey(d(2026, 3, 5, 0, 0)), '2026-03-05');
    const s = startOfDay(d(2026, 3, 28, 12), 1);
    assert.equal(s.getDate(), 29);
    assert.equal(s.getHours(), 0, 'полночь даже при переходе на летнее время');
  });
});

group('srs: фильтр слов для игры', () => {
  const NOW = d(2026, 2, 1);
  const words = [
    fresh({ id: 'n1', lang: 'en', categories: ['Еда'] }),
    fresh({ id: 'n2', lang: 'es', categories: ['Дом'] }),
    fresh({ id: 'l1', lang: 'en', categories: ['Еда', 'Глаголы'], status: 'learning', streak: 1, lastCorrectAt: d(2026, 1, 31).toISOString(), lastReviewedAt: d(2026, 1, 31).toISOString() }),
    fresh({ id: 'l2', lang: 'en', categories: ['Глаголы'], status: 'learning', streak: 1, lastCorrectAt: d(2026, 2, 1).toISOString(), lastReviewedAt: d(2026, 2, 1).toISOString() }),
    fresh({ id: 'r1', lang: 'en', categories: ['Дом'], status: 'review', hard: true, totalWrong: 3, lastReviewedAt: d(2026, 1, 30).toISOString() }),
    fresh({ id: 'd1', lang: 'es', categories: [], status: 'learned', streak: 3, lastCorrectAt: d(2026, 1, 20).toISOString(), lastReviewedAt: d(2026, 1, 20).toISOString() }),
  ];
  const ids = (list) => list.map((w) => w.id);

  test('новые', () => assert.deepEqual(ids(filterWords(words, { which: 'new' }, NOW)), ['n1', 'n2']));
  test('учу', () => assert.deepEqual(ids(filterWords(words, { which: 'learning' }, NOW)), ['l1', 'l2']));
  test('повторить', () => assert.deepEqual(ids(filterWords(words, { which: 'review' }, NOW)), ['r1']));
  test('выученные', () => assert.deepEqual(ids(filterWords(words, { which: 'learned' }, NOW)), ['d1']));
  test('трудные', () => assert.deepEqual(ids(filterWords(words, { which: 'hard' }, NOW)), ['r1']));
  test('все', () => assert.equal(filterWords(words, { which: 'all' }, NOW).length, words.length));
  test('без параметров — все', () => assert.equal(filterWords(words, undefined, NOW).length, words.length));
  test('пора повторить', () => assert.deepEqual(ids(filterWords(words, { which: 'due' }, NOW)), ['l1', 'r1', 'd1']));
  test('по языку', () => assert.deepEqual(ids(filterWords(words, { lang: 'es' }, NOW)), ['n2', 'd1']));
  test('по категориям (хотя бы одна)', () => {
    assert.deepEqual(ids(filterWords(words, { categories: ['Еда'] }, NOW)), ['n1', 'l1']);
    assert.deepEqual(ids(filterWords(words, { categories: ['Еда', 'Дом'] }, NOW)), ['n1', 'n2', 'l1', 'r1']);
  });
  test('пустой список категорий — все категории', () => {
    assert.equal(filterWords(words, { categories: [] }, NOW).length, words.length);
  });
  test('комбинация: язык + статус + категория', () => {
    assert.deepEqual(ids(filterWords(words, { lang: 'en', which: 'learning', categories: ['Глаголы'] }, NOW)), ['l1', 'l2']);
    assert.deepEqual(ids(filterWords(words, { lang: 'en', which: 'due', categories: ['Глаголы'] }, NOW)), ['l1']);
  });
  test('неизвестный фильтр — ошибка', () => {
    assert.throws(() => matchesWhich(words[0], 'bogus', NOW));
  });
});

group('srs: updatedAt', () => {
  const T0 = new Date('2026-12-01T10:00:00.000Z');
  const T1 = new Date('2026-12-02T10:00:00.000Z');
  test('новое слово: updatedAt = дата добавления', () => {
    assert.equal(createWord({ word: 'x', translations: 'y' }, T0).updatedAt, T0.toISOString());
  });
  test('ответ любого типа обновляет updatedAt', () => {
    const w = createWord({ word: 'x', translations: 'y' }, T0);
    for (const r of [RESULT.CORRECT, RESULT.WRONG, RESULT.DONT_KNOW]) {
      assert.equal(applyAnswer(w, r, T1).updatedAt, T1.toISOString(), r);
    }
  });
  test('resetProgress обновляет updatedAt', () => {
    const w = createWord({ word: 'x', translations: 'y' }, T0);
    assert.equal(resetProgress(w, T1).updatedAt, T1.toISOString());
  });
});

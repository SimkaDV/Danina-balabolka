import { group, test, assert } from './runner.js';
import { createWord, STATUS } from '../js/model.js';
import { RESULT, WHICH } from '../js/srs.js';
import { DIR } from '../js/game/options.js';
import { createSession, MODE, DIRECTION } from '../js/game/session.js';
import {
  makeResults, isValidResults, scoreNote, retryPlan, againPlan, RESULTS_VERSION,
} from '../js/game/results.js';

const NOW = new Date(2026, 11, 17, 12, 0);
const YESTERDAY = new Date(2026, 11, 16, 12).toISOString();
const fixed = (x) => () => x;

const mk = (id, word, translations, extra = {}) =>
  ({ ...createWord({ id, word, translations, categories: 'Тест', lang: 'en' }, NOW), ...extra });

const correctIndex = (s) => s.current().options.findIndex((o) => o.correct);
const wrongIndex = (s) => s.current().options.findIndex((o) => !o.correct);

/** Словарь игры: a — выучится, b — станет трудным, c, d — новые. */
function dictionary() {
  return [
    mk('a', 'alpha', 'альфа', { status: STATUS.LEARNING, streak: 2, streakDay: '2026-12-16', lastCorrectAt: YESTERDAY, totalCorrect: 2 }),
    mk('b', 'beta', 'бета', { status: STATUS.LEARNING, totalWrong: 2, streak: 1, streakDay: '2026-12-16', lastCorrectAt: YESTERDAY }),
    mk('c', 'gamma', 'гамма'),
    mk('d', 'delta', 'дельта, треугольник'),
  ];
}

const SETTINGS = { mode: MODE.CHOICE, direction: DIRECTION.TO_RU, lang: 'en', which: WHICH.ALL, categories: [], count: 'all', customCount: 15 };

/** Сыграть до конца: answers — по словам первой попытки ('ok' | 'wrong' | 'dk' | строка ввода). */
function play(words, answers, { mode = MODE.CHOICE, direction = DIRECTION.TO_RU } = {}) {
  const saved = new Map();
  const s = createSession(words, { mode, direction, now: () => NOW, rng: fixed(0.1), commit: (w) => saved.set(w.id, w) });
  const seen = new Set();
  while (!s.isFinished()) {
    const card = s.current();
    const id = card.word.id;
    const a = seen.has(id) ? 'ok' : answers[id];
    seen.add(id);
    if (a === 'dk') s.dontKnow();
    else if (mode === MODE.INPUT) s.submit(a === 'ok' ? card.answer.split(',')[0] : a);
    else s.choose(a === 'ok' ? correctIndex(s) : wrongIndex(s));
    s.next();
  }
  return { s, saved };
}

group('results: подсчёт итогов', () => {
  test('счёт по первой попытке и изменения статусов', () => {
    const { s } = play(dictionary(), { a: 'ok', b: 'wrong', c: 'dk', d: 'ok' });
    const r = makeResults(s.summary(), { settings: SETTINGS, now: NOW });
    assert.equal(r.v, RESULTS_VERSION);
    assert.equal(r.total, 4);
    assert.equal(r.correct, 2, 'повторы ошибок в счёт не идут');
    assert.equal(r.wrong, 2);
    assert.deepEqual(r.learned, ['a']);
    assert.deepEqual(r.toReview, ['b', 'c']);
    assert.deepEqual(r.becameHard, ['b']);
    assert.equal(r.mode, MODE.CHOICE);
    assert.equal(r.direction, DIRECTION.TO_RU);
    assert.deepEqual(r.settings, SETTINGS);
  });
  test('ошибки: снимок слова, правильный ответ, что выбрал игрок', () => {
    const { s } = play(dictionary(), { a: 'ok', b: 'wrong', c: 'dk', d: 'ok' });
    const r = makeResults(s.summary(), { settings: SETTINGS, now: NOW });
    assert.deepEqual(r.mistakes.map((m) => [m.id, m.result]), [['b', RESULT.WRONG], ['c', RESULT.DONT_KNOW]]);
    const b = r.mistakes[0];
    assert.equal(b.word, 'beta');
    assert.equal(b.answer, 'бета');
    assert.equal(b.status, STATUS.REVIEW, 'статус после ответа');
    assert.ok(b.hard, 'стало трудным');
    assert.equal(b.dir, DIR.TO_RU);
    assert.equal(typeof b.given, 'string');
    assert.ok(b.given && b.given !== 'бета', 'выбранный неверный вариант');
    assert.equal(r.mistakes[1].given, null, '«Не знаю» — без ответа');
  });
  test('режим ввода: в ошибке — введённый текст; РУ → ИН — правильный ответ на языке', () => {
    const { s } = play(dictionary(), { a: 'ok', b: 'bettta', c: 'ok', d: 'dk' }, { mode: MODE.INPUT, direction: DIRECTION.FROM_RU });
    const r = makeResults(s.summary(), { settings: { ...SETTINGS, mode: MODE.INPUT, direction: DIRECTION.FROM_RU }, now: NOW });
    assert.equal(r.mode, MODE.INPUT);
    assert.equal(r.correct, 2);
    assert.deepEqual(r.mistakes.map((m) => [m.id, m.given, m.answer]), [['b', 'bettta', 'beta'], ['d', null, 'delta']]);
  });
  test('без ошибок: пустой список, все верные', () => {
    const { s } = play(dictionary(), { a: 'ok', b: 'ok', c: 'ok', d: 'ok' });
    const r = makeResults(s.summary(), { settings: SETTINGS, now: NOW });
    assert.equal(r.correct, 4);
    assert.equal(r.mistakes.length, 0);
    assert.deepEqual(r.toReview, []);
    assert.equal(retryPlan(r, dictionary()), null, 'кнопки «Повторить ошибки» нет');
    assert.equal(scoreNote(r.correct, r.total), 'Без единой ошибки!');
  });
  test('итоги переживают JSON (sessionStorage)', () => {
    const { s } = play(dictionary(), { a: 'ok', b: 'wrong', c: 'dk', d: 'ok' });
    const r = makeResults(s.summary(), { settings: SETTINGS, now: NOW });
    const back = JSON.parse(JSON.stringify(r));
    assert.deepEqual(back, r);
    assert.ok(isValidResults(back));
  });
  test('isValidResults отсеивает пустое, битое и старый формат', () => {
    assert.notOk(isValidResults(null));
    assert.notOk(isValidResults({}));
    assert.notOk(isValidResults({ total: 3, correct: 1, mistakes: [], learned: [], toReview: [], becameHard: [] }), 'без версии');
    assert.notOk(isValidResults({ v: RESULTS_VERSION, total: 3, correct: 1 }));
  });
  test('фраза к счёту', () => {
    assert.equal(scoreNote(10, 10), 'Без единой ошибки!');
    assert.equal(scoreNote(9, 10), 'Отличный результат');
    assert.equal(scoreNote(5, 10), 'Хорошо, ошибки — повторим');
    assert.equal(scoreNote(1, 10), 'Есть над чем поработать');
    assert.equal(scoreNote(0, 10), 'Ничего, со второго раза пойдёт');
    assert.equal(scoreNote(0, 0), 'Игра окончена');
  });
});

group('results: «Повторить ошибки» и «Ещё раз»', () => {
  test('повтор — только слова с ошибками, тот же режим и направление', () => {
    const { s, saved } = play(dictionary(), { a: 'ok', b: 'wrong', c: 'dk', d: 'ok' }, { direction: DIRECTION.MIX });
    const r = makeResults(s.summary(), { settings: { ...SETTINGS, direction: DIRECTION.MIX }, now: NOW });
    const words = dictionary().map((w) => saved.get(w.id) || w);
    const plan = retryPlan(r, words);
    assert.deepEqual(plan.words.map((w) => w.id), ['b', 'c']);
    assert.equal(plan.mode, MODE.CHOICE);
    assert.equal(plan.direction, DIRECTION.MIX);
    assert.equal(plan.words[0], words[1], 'слово берётся из словаря, с текущим прогрессом');
    assert.deepEqual(plan.settings, r.settings, 'настройки для «Ещё раз» переходят в повтор');
  });
  test('повтор в режиме ввода остаётся вводом', () => {
    const { s } = play(dictionary(), { a: 'wrong', b: 'ok', c: 'ok', d: 'ok' }, { mode: MODE.INPUT, direction: DIRECTION.FROM_RU });
    const r = makeResults(s.summary(), { settings: null, now: NOW });
    const plan = retryPlan(r, dictionary());
    assert.equal(plan.mode, MODE.INPUT);
    assert.equal(plan.direction, DIRECTION.FROM_RU);
    assert.deepEqual(plan.words.map((w) => w.id), ['a']);
    const retry = createSession(plan.words, { mode: plan.mode, direction: plan.direction, now: () => NOW });
    assert.equal(retry.current().word.id, 'a');
    assert.equal(retry.current().dir, DIR.FROM_RU);
    assert.deepEqual(retry.current().options, [], 'вариантов нет — это ввод');
  });
  test('удалённые слова в повтор не попадают; всё удалено — повтора нет', () => {
    const { s } = play(dictionary(), { a: 'ok', b: 'wrong', c: 'dk', d: 'ok' });
    const r = makeResults(s.summary(), { settings: SETTINGS, now: NOW });
    const withoutB = dictionary().filter((w) => w.id !== 'b');
    assert.deepEqual(retryPlan(r, withoutB).words.map((w) => w.id), ['c']);
    assert.equal(retryPlan(r, dictionary().filter((w) => w.id === 'a')), null);
  });
  test('«Ещё раз» — по тем же настройкам игры', () => {
    const { s } = play(dictionary(), { a: 'ok', b: 'ok', c: 'ok', d: 'ok' });
    const settings = { ...SETTINGS, which: WHICH.NEW, count: 10 };
    const r = makeResults(s.summary(), { settings, now: NOW });
    const words = [...dictionary(), mk('e', 'epsilon', 'эпсилон')];
    words[2] = { ...words[2], status: STATUS.LEARNING }; // c уже сыграно
    words[3] = { ...words[3], status: STATUS.LEARNING };
    const plan = againPlan(r, words, NOW, fixed(0.3));
    assert.deepEqual(plan.words.map((w) => w.id), ['e'], 'новые — это те, что ещё не играли');
    assert.equal(plan.mode, MODE.CHOICE);
    assert.deepEqual(plan.settings, settings);
    assert.equal(againPlan(r, dictionary().slice(0, 2), NOW), null, 'слов под настройки нет');
    assert.equal(againPlan({ ...r, settings: null }, words, NOW), null);
  });
});

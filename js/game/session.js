// Игровая сессия: подбор слов, очередь карточек, ответы, возврат ошибок, итоги.
// Без DOM и localStorage: сохранение прогресса — через колбэк `commit(word)`.
//
// Правила:
// - Счёт — по первой попытке. Прогресс слова (srs.applyAnswer) меняется только на первой попытке.
// - Ошибка или «Не знаю» возвращает слово в эту же игру через 3–4 карточки;
//   повтор внутри игры на прогресс не влияет. Слово возвращается, пока не ответишь верно.
// - Игра заканчивается, когда на каждое слово дан верный ответ (с первой попытки или на повторе).
// - Оба режима — одна сессия: «выбор из 4» отвечает через choose(), «ввод» — через submit().
//   Ввод с опечаткой или без ударений (check.js: typo / accent) для статусов — верный ответ.

import { RESULT, WHICH, applyAnswer, answerEffects, filterWords, isDue } from '../srs.js';
import { STATUS } from '../model.js';
import { DIR, buildOptions, promptText, answerText, shuffle } from './options.js';
import { checkAnswer, isAccepted } from './check.js';
import { makeEntry, JOURNAL_RESULT } from '../journal.js';
import { canTypeLang } from '../langs.js';

export const MODE = Object.freeze({ CHOICE: 'choice', INPUT: 'input' });

/** Направление в настройке игры: два фиксированных и микс (случайно для каждой карточки). */
export const DIRECTION = Object.freeze({ TO_RU: DIR.TO_RU, FROM_RU: DIR.FROM_RU, MIX: 'mix' });

/** Через сколько карточек возвращается ошибка: 3 или 4. */
export const RETURN_GAP = Object.freeze([3, 4]);

/** Настройки игры по умолчанию. count: число или 'all'. */
export const DEFAULT_GAME_SETTINGS = Object.freeze({
  mode: MODE.CHOICE,
  direction: DIRECTION.TO_RU,
  lang: '',
  which: WHICH.DUE,
  categories: [],
  count: 10,
  customCount: 15,
});

/** Сколько слов будет в игре: count — число, 'all' или 'custom' (тогда берём customCount). */
export function gameSize(available, { count, customCount } = {}) {
  if (count === 'all') return available;
  const n = count === 'custom' ? Number(customCount) : Number(count);
  if (!Number.isFinite(n) || n < 1) return Math.min(available, 1);
  return Math.min(available, Math.floor(n));
}

/**
 * «На сегодня» — смешанная выборка для главной: всё, что пора повторить, плюс новые слова.
 * Не входит в srs.WHICH (в настройке игры и словаре такого фильтра нет), понимается selectWords.
 */
export const WHICH_TODAY = 'today';

/** В каких выборках бывают и новые, и старые слова — там новых не больше settings.newPerGame. */
const MIXED = new Set([WHICH.ALL, WHICH_TODAY]);

/**
 * Оставить в списке не больше `limit` новых слов (первые по порядку), остальные слова не трогать.
 * limit не число или < 0 — без ограничения.
 */
export function limitNew(words, limit) {
  const n = Number(limit);
  if (limit == null || limit === '' || !Number.isFinite(n) || n < 0) return words.slice();
  let left = Math.floor(n);
  return words.filter((w) => {
    if (w.status !== STATUS.NEW) return true;
    if (left <= 0) return false;
    left -= 1;
    return true;
  });
}

/** Слова под фильтр: srs.filterWords или «на сегодня» (пора повторить + новые). */
function matchWords(words, { lang, which, categories }, now) {
  if (which !== WHICH_TODAY) return filterWords(words, { lang, which, categories }, now);
  return filterWords(words, { lang, categories }, now)
    .filter((w) => w.status === STATUS.NEW || isDue(w, now));
}

/**
 * Подобрать слова для игры по настройкам: фильтр — srs.filterWords, порядок — случайный.
 * В смешанной выборке (which «все» или «на сегодня») новых не больше settings.newPerGame:
 * новые выбираются случайно, остальные слова — все подходящие.
 * Возвращает { matched, available, picked }: сколько подходит под фильтр, сколько можно взять
 * с учётом лимита новых и какие слова пойдут в игру.
 */
export function selectWords(words, settings, now = new Date(), rng = Math.random) {
  const matched = matchWords(words, settings, now);
  const mixed = shuffle(matched, rng);
  const pool = MIXED.has(settings.which) ? limitNew(mixed, settings.newPerGame) : mixed;
  const picked = pool.slice(0, gameSize(pool.length, settings));
  return { matched: matched.length, available: pool.length, picked };
}

/** Результат для журнала: «Не знаю» → skip; в режиме ввода — точный итог проверки (typo, accent…). */
function journalResult(result, check) {
  if (result === RESULT.DONT_KNOW) return JOURNAL_RESULT.SKIP;
  if (check?.result && Object.values(JOURNAL_RESULT).includes(check.result)) return check.result;
  return result === RESULT.CORRECT ? JOURNAL_RESULT.CORRECT : JOURNAL_RESULT.WRONG;
}

/**
 * Создать сессию.
 *   createSession(words, { mode, direction, pool, commit, rng, now })
 * - mode: MODE.CHOICE (варианты строятся для карточек) или MODE.INPUT (вариантов нет)
 * - words: слова этой игры (в нужном порядке)
 * - pool: из чего брать неправильные варианты (по умолчанию — words)
 * - commit(word): сохранить обновлённое слово (вызывается после первой попытки)
 * - onAnswer(entry): запись в журнал ответов на КАЖДУЮ попытку, включая повторы
 *   (формат — journal.js: { at, wordId, lang, dir, mode, result, first })
 * - now(): текущее время (для тестов)
 */
export function createSession(words, {
  mode = MODE.CHOICE,
  direction = DIRECTION.TO_RU,
  pool = words,
  commit = () => {},
  onAnswer = () => {},
  rng = Math.random,
  now = () => new Date(),
} = {}) {
  const byId = new Map(words.map((w) => [w.id, w]));
  // Ввод на языке, где писать нельзя (langs.js → input: false), — только ИН → РУ.
  const typeLocked = (w) => mode === MODE.INPUT && !canTypeLang(w.lang);
  const pickDir = (w) => {
    const d = direction === DIRECTION.MIX ? (rng() < 0.5 ? DIR.TO_RU : DIR.FROM_RU) : direction;
    return typeLocked(w) ? DIR.TO_RU : d;
  };

  /** Очередь карточек: { id, dir, repeat, options?, answered? } */
  const queue = words.map((w) => ({ id: w.id, dir: pickDir(w), repeat: false }));
  let pos = 0;

  const firstResult = new Map(); // id → RESULT первой попытки
  const cleared = new Set();     // на слово дан верный ответ
  const effects = { learned: [], toReview: [], hard: [] };
  const mistakes = [];           // [{ id, result }] в порядке ошибок

  function current() {
    const entry = queue[pos];
    if (!entry) return null;
    const word = byId.get(entry.id);
    if (mode === MODE.CHOICE && !entry.options) entry.options = buildOptions(word, pool, entry.dir, { rng });
    return {
      word,
      dir: entry.dir,
      repeat: entry.repeat,
      prompt: promptText(word, entry.dir),
      answer: answerText(word, entry.dir),
      options: entry.options || [],
      answered: entry.answered || null,
    };
  }

  /** Можно ли поменять направление текущей карточки (нельзя писать на языке слова). */
  function canFlip() {
    const entry = queue[pos];
    return Boolean(entry) && !typeLocked(byId.get(entry.id));
  }

  /** Поменять направление текущей карточки (до ответа). */
  function flip() {
    const entry = queue[pos];
    if (!entry || entry.answered || !canFlip()) return current();
    entry.dir = entry.dir === DIR.TO_RU ? DIR.FROM_RU : DIR.TO_RU;
    entry.options = null;
    return current();
  }

  /**
   * Ответить на текущую карточку: RESULT.CORRECT | WRONG | DONT_KNOW.
   * Повторный вызов до next() ничего не меняет и возвращает тот же ответ.
   * Возвращает { result, correct, first, returnsIn, word }:
   *   first — первая попытка (идёт в счёт и в прогресс), returnsIn — через сколько карточек слово вернётся.
   */
  function answer(result, extra = {}) {
    const entry = queue[pos];
    if (!entry) throw new Error('session.answer: игра закончена');
    if (entry.answered) return entry.answered;
    if (!Object.values(RESULT).includes(result)) throw new Error(`session.answer: неизвестный результат «${result}»`);

    const id = entry.id;
    const correct = result === RESULT.CORRECT;
    const first = !firstResult.has(id);
    const at = now();

    if (first) {
      firstResult.set(id, result);
      const before = byId.get(id);
      const after = applyAnswer(before, result, at);
      byId.set(id, after);
      commit(after);
      const fx = answerEffects(before, after);
      if (fx.becameLearned) effects.learned.push(id);
      if (fx.becameReview) effects.toReview.push(id);
      if (fx.becameHard) effects.hard.push(id);
      if (!correct) {
        mistakes.push({ id, result, dir: entry.dir, input: extra.input ?? null, chosen: extra.chosenText ?? null });
      }
    }

    let returnsIn = null;
    if (correct) {
      cleared.add(id);
    } else {
      const gap = RETURN_GAP[Math.floor(rng() * RETURN_GAP.length)];
      const at = Math.min(pos + 1 + gap, queue.length);
      queue.splice(at, 0, { id, dir: entry.dir, repeat: true });
      returnsIn = at - pos - 1;
    }

    entry.answered = { result, correct, first, returnsIn, word: byId.get(id), ...extra };
    const logged = makeEntry({
      at,
      wordId: id,
      lang: byId.get(id).lang,
      dir: entry.dir,
      mode,
      result: journalResult(result, extra.check),
      first,
    });
    if (logged) {
      try { onAnswer(logged); } catch (err) { console.error('[session] журнал ответов', err); }
    }
    return entry.answered;
  }

  /** Выбрать вариант по индексу (режим «выбор из 4»). */
  function choose(index) {
    const entry = queue[pos];
    const card = current();
    if (!card) throw new Error('session.choose: игра закончена');
    if (entry.answered) return entry.answered;
    const opt = card.options[index];
    if (!opt) throw new Error(`session.choose: нет варианта ${index}`);
    return answer(opt.correct ? RESULT.CORRECT : RESULT.WRONG, { chosen: index, chosenText: opt.text });
  }

  /**
   * Ввести ответ (режим «ввод»). Пустой ввод не считается ответом — вернёт null.
   * В ответе есть check: { result: correct|typo|accent|wrong, expected, matched } и input.
   */
  function submit(input) {
    const entry = queue[pos];
    const card = current();
    if (!card) throw new Error('session.submit: игра закончена');
    if (entry.answered) return entry.answered;
    if (!String(input ?? '').trim()) return null;
    const check = checkAnswer(input, card.word, card.dir);
    return answer(isAccepted(check.result) ? RESULT.CORRECT : RESULT.WRONG, { check, input: String(input) });
  }

  /** «Не знаю». */
  function dontKnow() {
    return answer(RESULT.DONT_KNOW);
  }

  /** Перейти к следующей карточке. Возвращает её или null, если игра закончена. */
  function next() {
    if (queue[pos] && !queue[pos].answered) throw new Error('session.next: сначала ответь на карточку');
    pos += 1;
    return current();
  }

  const isFinished = () => pos >= queue.length;

  /** Прогресс: сколько слов уже «закрыто» верным ответом из общего числа. */
  const progress = () => ({ done: cleared.size, total: words.length });

  /** Данные для экрана итогов. */
  function summary() {
    const list = (ids) => ids.map((id) => byId.get(id));
    let correctFirst = 0;
    for (const r of firstResult.values()) if (r === RESULT.CORRECT) correctFirst += 1;
    return {
      total: words.length,
      answered: firstResult.size,
      correct: correctFirst,
      wrong: firstResult.size - correctFirst,
      mode,
      direction,
      learned: list(effects.learned),
      toReview: list(effects.toReview),
      becameHard: list(effects.hard),
      // input — что ввёл игрок (режим ввода), chosen — текст выбранного варианта (режим выбора)
      mistakes: mistakes.map(({ id, result, dir, input, chosen }) => ({ word: byId.get(id), result, dir, input, chosen })),
      finished: isFinished(),
    };
  }

  return {
    mode, current, flip, canFlip, answer, choose, submit, dontKnow, next, isFinished, progress, summary,
    /** Для тестов и отладки: id карточек, начиная с текущей. */
    upcoming: () => queue.slice(pos).map((e) => e.id),
    get position() { return pos; },
  };
}

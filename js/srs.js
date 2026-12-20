// Статусы, «пора повторить», интервалы, метка «трудное».
// Чистые функции без DOM. Текущее время всегда передаётся параметром `now`.
//
// «День» — календарный день в местном времени устройства.

import { STATUS } from './model.js';

export const RESULT = Object.freeze({
  CORRECT: 'correct',
  WRONG: 'wrong',
  DONT_KNOW: 'dontknow',
});

/** Сколько верных подряд (в разные дни) нужно для «Выучено». */
export const LEARNED_STREAK = 3;
/** С какого числа ошибок всего ставится метка «трудное». */
export const HARD_THRESHOLD = 3;
/** Интервал повторения в днях по длине серии: 1 → 1, 2 → 3, 3 → 7, 4 → 14, 5+ → 30. */
export const INTERVALS = Object.freeze([1, 3, 7, 14, 30]);

const pad = (n) => String(n).padStart(2, '0');

function toDate(d) {
  return d instanceof Date ? d : new Date(d);
}

/** Ключ календарного дня в местном времени: 'YYYY-MM-DD'. */
export function dayKey(d) {
  const x = toDate(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

/** Начало местного дня `d` плюс `n` дней (устойчиво к переходу на летнее время). */
export function startOfDay(d, n = 0) {
  const x = toDate(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate() + n);
}

/** Интервал в днях для длины серии (0 → 0: повторить сразу). */
export function intervalDays(streak) {
  if (!streak || streak < 1) return 0;
  return INTERVALS[Math.min(streak, INTERVALS.length) - 1];
}

/**
 * Применить ответ к слову. Возвращает НОВЫЙ объект слова, исходный не меняется.
 *   result: 'correct' | 'wrong' | 'dontknow'
 *
 * Правила:
 * - Верный ответ: серия +1, но не чаще раза в календарный день
 *   (второй верный в тот же день серию не увеличивает и не сбрасывает).
 *   Серия ≥ 3 → «Выучено», метка «трудное» снимается. Иначе → «Учу».
 * - Ошибка или «Не знаю»: серия = 0, статус «Повторить», ошибок всего +1;
 *   при 3+ ошибках всего ставится «трудное».
 */
export function applyAnswer(word, result, now = new Date()) {
  if (!Object.values(RESULT).includes(result)) {
    throw new Error(`applyAnswer: неизвестный результат «${result}»`);
  }
  const at = toDate(now);
  const iso = at.toISOString();
  const w = { ...word, lastReviewedAt: iso, updatedAt: iso };

  if (result === RESULT.CORRECT) {
    const today = dayKey(at);
    w.totalCorrect = (w.totalCorrect || 0) + 1;
    w.lastCorrectAt = iso;
    if (w.streakDay !== today) {
      w.streak = (w.streak || 0) + 1;
      w.streakDay = today;
    }
    if (w.streak >= LEARNED_STREAK) {
      w.status = STATUS.LEARNED;
      w.hard = false;
    } else if (w.status !== STATUS.LEARNED) {
      w.status = STATUS.LEARNING;
    }
    return w;
  }

  // wrong / dontknow
  w.totalWrong = (w.totalWrong || 0) + 1;
  w.streak = 0;
  w.streakDay = null;
  w.status = STATUS.REVIEW;
  if (w.totalWrong >= HARD_THRESHOLD) w.hard = true;
  return w;
}

/**
 * Что изменилось после ответа — для экрана итогов.
 * { becameLearned, becameReview, becameHard }
 */
export function answerEffects(before, after) {
  return {
    becameLearned: before.status !== STATUS.LEARNED && after.status === STATUS.LEARNED,
    becameReview: before.status !== STATUS.REVIEW && after.status === STATUS.REVIEW,
    becameHard: !before.hard && after.hard,
  };
}

/**
 * Когда слово пора повторить (Date) — начало дня «день последнего верного + интервал».
 * - Новое слово (ещё не было в игре) → null: его не повторяют, а учат.
 * - Серия 0 после ошибки → дата последнего ответа (то есть уже пора).
 */
export function nextDueAt(word) {
  if (!word || word.status === STATUS.NEW) return null;
  if (!word.streak || !word.lastCorrectAt) {
    return word.lastReviewedAt ? toDate(word.lastReviewedAt) : null;
  }
  return startOfDay(word.lastCorrectAt, intervalDays(word.streak));
}

/** Пора ли повторить слово в момент `now`. */
export function isDue(word, now = new Date()) {
  const due = nextDueAt(word);
  if (!due) return word?.status === STATUS.REVIEW; // «Повторить» без дат — всегда пора
  return toDate(now).getTime() >= due.getTime();
}

/** Какие слова брать в игру / выгрузку. */
export const WHICH = Object.freeze({
  NEW: 'new',
  REVIEW: 'review',
  LEARNING: 'learning',
  LEARNED: 'learned',
  ALL: 'all',
  HARD: 'hard',
  DUE: 'due',
});

export const WHICH_LABELS = Object.freeze({
  new: 'Новые',
  review: 'Повторить',
  learning: 'Учу',
  learned: 'Выученные',
  all: 'Все',
  hard: 'Трудные',
  due: 'Пора повторить',
});

/** Подходит ли слово под выбор «какие слова». */
export function matchesWhich(word, which, now = new Date()) {
  switch (which) {
    case WHICH.NEW: return word.status === STATUS.NEW;
    case WHICH.REVIEW: return word.status === STATUS.REVIEW;
    case WHICH.LEARNING: return word.status === STATUS.LEARNING;
    case WHICH.LEARNED: return word.status === STATUS.LEARNED;
    case WHICH.HARD: return Boolean(word.hard);
    case WHICH.DUE: return isDue(word, now);
    case WHICH.ALL:
    case undefined:
    case null:
      return true;
    default:
      throw new Error(`matchesWhich: неизвестный фильтр «${which}»`);
  }
}

/**
 * Фильтр слов для настройки игры и выгрузки.
 *   filterWords(words, { lang, which, categories }, now)
 * - lang: код языка или пусто — все языки
 * - which: см. WHICH (по умолчанию 'all')
 * - categories: массив категорий; слово подходит, если есть хотя бы одна из них.
 *   Пустой массив / не задано — все категории.
 */
export function filterWords(words, { lang, which = WHICH.ALL, categories } = {}, now = new Date()) {
  const cats = Array.isArray(categories) && categories.length ? new Set(categories) : null;
  return words.filter((w) => {
    if (lang && w.lang !== lang) return false;
    if (cats && !(w.categories || []).some((c) => cats.has(c))) return false;
    return matchesWhich(w, which, now);
  });
}

/**
 * Сбросить прогресс слова: снова «Новое», без метки «трудное», счётчики и даты повторения — с нуля.
 * Само слово, переводы, категории и дата добавления остаются. Возвращает НОВЫЙ объект.
 */
export function resetProgress(word, now = new Date()) {
  return {
    ...word,
    updatedAt: toDate(now).toISOString(),
    status: STATUS.NEW,
    hard: false,
    lastReviewedAt: null,
    lastCorrectAt: null,
    streakDay: null,
    streak: 0,
    totalCorrect: 0,
    totalWrong: 0,
  };
}

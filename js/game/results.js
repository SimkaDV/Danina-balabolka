// Итоги игры: из summary() сессии — компактный JSON для экрана итогов и sessionStorage,
// фраза к счёту, сборка игр «Повторить ошибки» и «Ещё раз». Без DOM и localStorage.

import { RESULT } from '../srs.js';
import { answerText } from './options.js';
import { MODE, DIRECTION, selectWords } from './session.js';

/** Версия формата итогов в sessionStorage. Другая версия — итоги считаются пустыми. */
export const RESULTS_VERSION = 1;

/** Снимок слова для списка ошибок: хватает, чтобы показать строку, даже если слово удалят. */
function snapshot(w) {
  return {
    id: w.id,
    word: w.word,
    translations: [...(w.translations || [])],
    transcription: w.transcription || '',
    lang: w.lang,
    status: w.status,
    hard: Boolean(w.hard),
  };
}

/**
 * Собрать итоги из summary() сессии.
 *   makeResults(summary, { settings, now })
 * - settings: настройки игры, с которыми её запускали (для «Ещё раз»)
 * Счёт — по первой попытке. Всё в результате сериализуется в JSON.
 */
export function makeResults(summary, { settings = null, now = new Date() } = {}) {
  const ids = (list) => list.map((w) => w.id);
  return {
    v: RESULTS_VERSION,
    finishedAt: now.toISOString(),
    mode: summary.mode || MODE.CHOICE,
    direction: summary.direction || DIRECTION.TO_RU,
    settings: settings ? { ...settings, categories: [...(settings.categories || [])] } : null,
    total: summary.total,
    correct: summary.correct,
    wrong: summary.wrong,
    learned: ids(summary.learned),
    toReview: ids(summary.toReview),
    becameHard: ids(summary.becameHard),
    mistakes: summary.mistakes.map(({ word, result, dir, input, chosen }) => ({
      ...snapshot(word),
      result,
      dir,
      answer: answerText(word, dir),
      // Что ответил игрок: «Не знаю» — null, ввод — введённый текст, выбор — текст варианта
      given: result === RESULT.DONT_KNOW ? null : (input ?? chosen ?? null),
    })),
  };
}

/** Итоги в порядке? (то, что прочитали из sessionStorage, могло быть старым или битым) */
export function isValidResults(r) {
  return Boolean(r) && r.v === RESULTS_VERSION
    && Number.isFinite(r.total) && Number.isFinite(r.correct)
    && Array.isArray(r.mistakes) && Array.isArray(r.learned)
    && Array.isArray(r.toReview) && Array.isArray(r.becameHard);
}

/** Короткая фраза к счёту. */
export function scoreNote(correct, total) {
  if (!total) return 'Игра окончена';
  const p = correct / total;
  if (p === 1) return 'Без единой ошибки!';
  if (p >= 0.8) return 'Отличный результат';
  if (p >= 0.5) return 'Хорошо, ошибки — повторим';
  if (correct > 0) return 'Есть над чем поработать';
  return 'Ничего, со второго раза пойдёт';
}

/**
 * Игра «Повторить ошибки»: слова с ошибками этой игры (как они сейчас в словаре),
 * без удалённых и без повторов, с теми же режимом и направлением.
 * Возвращает { words, mode, direction, settings } или null, если повторять нечего.
 */
export function retryPlan(results, words) {
  if (!results?.mistakes?.length) return null;
  const byId = new Map(words.map((w) => [w.id, w]));
  const seen = new Set();
  const picked = [];
  for (const m of results.mistakes) {
    const w = byId.get(m.id);
    if (!w || seen.has(m.id)) continue;
    seen.add(m.id);
    picked.push(w);
  }
  if (!picked.length) return null;
  return { words: picked, mode: results.mode, direction: results.direction, settings: results.settings };
}

/**
 * Игра «Ещё раз»: новые слова по тем же настройкам (режим, направление, язык, какие, категории, сколько).
 * Возвращает { words, mode, direction, settings } или null, если под настройки слов нет.
 */
export function againPlan(results, words, now = new Date(), rng = Math.random) {
  const s = results?.settings;
  if (!s) return null;
  const { picked } = selectWords(words, s, now, rng);
  if (!picked.length) return null;
  return { words: picked, mode: s.mode, direction: s.direction, settings: s };
}

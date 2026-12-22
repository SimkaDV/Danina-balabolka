// Текущая игра и итоги последней игры — между экранами настройки, игры и итогов.
// Сессия живёт в памяти (перезагрузка страницы возвращает на настройку игры);
// итоги дублируются в sessionStorage, чтобы экран итогов пережил перезагрузку
// и переход в карточку слова.
import { getState, update, appendJournal, updateUsage } from '../store.js';
import { addGame } from '../usage.js';
import { createSession } from './session.js';
import { isValidResults } from './results.js';

const RESULTS_KEY = 'balabolka:last-results';

let session = null;
let sessionSettings = null;
let results = null;

export function setSession(s, settings = null) { session = s; sessionSettings = settings; }
export function getSession() { return session; }
/** Настройки, с которыми запущена текущая игра (для «Ещё раз» на итогах). */
export function getSessionSettings() { return sessionSettings; }
export function clearSession() { session = null; sessionSettings = null; }

/**
 * Запустить игру: { words, mode, direction, settings }.
 * Прогресс слов сохраняется в store после первой попытки. Неправильные варианты — из всего словаря.
 */
export function startGame({ words, mode, direction, settings = null }) {
  const s = createSession(words, {
    mode,
    direction,
    pool: getState().words,
    commit: (w) => update((st) => {
      const i = st.words.findIndex((x) => x.id === w.id);
      if (i >= 0) st.words[i] = w;
    }),
    onAnswer: (entry) => appendJournal(entry),
  });
  setSession(s, settings);
  updateUsage((u) => addGame(u, 'started'));
  return s;
}

/** Игра пройдена до конца: запомнить итоги. */
export function setResults(r) {
  updateUsage((u) => addGame(u, 'finished'));
  results = r;
  try { sessionStorage.setItem(RESULTS_KEY, JSON.stringify(r)); } catch { /* нет места */ }
}

export function getResults() {
  if (results) return results;
  try {
    const raw = sessionStorage.getItem(RESULTS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (isValidResults(parsed)) results = parsed;
  } catch { /* повреждено */ }
  return results;
}

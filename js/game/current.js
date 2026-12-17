// Текущая игра и итоги последней игры — между экранами настройки, игры и итогов.
// Сессия живёт в памяти (перезагрузка страницы возвращает на настройку игры);
// итоги дублируются в sessionStorage, чтобы экран итогов пережил перезагрузку.

const RESULTS_KEY = 'zubrilka:last-results';

let session = null;
let results = null;

export function setSession(s) { session = s; }
export function getSession() { return session; }
export function clearSession() { session = null; }

export function setResults(r) {
  results = r;
  try { sessionStorage.setItem(RESULTS_KEY, JSON.stringify(r)); } catch { /* нет места */ }
}

export function getResults() {
  if (results) return results;
  try {
    const raw = sessionStorage.getItem(RESULTS_KEY);
    if (raw) results = JSON.parse(raw);
  } catch { /* повреждено */ }
  return results;
}

// Журнал ответов: запись на каждую попытку в игре (включая повторы ошибок внутри игры).
// Основа будущих стриков, статистики по дням и сравнений в группе. Журнал только дописывается:
// сброс прогресса и удаление слов его не трогают.
// Чистые функции, без DOM и localStorage; хранит журнал store.js (отдельный ключ).
//
// Запись (в памяти и в бэкапе):
//   { at, wordId, lang, dir, mode, result, first }
//   at      — ISO-дата ответа
//   dir     — 'to-ru' | 'from-ru'
//   mode    — 'choice' | 'input'
//   result  — 'correct' | 'typo' | 'accent' | 'wrong' | 'skip' («Не знаю»)
//   first   — первая попытка по слову в этой игре (идёт в счёт и в прогресс)
//
// На диске запись хранится кортежем (так журнал занимает примерно втрое меньше места):
//   [atMs, wordId, lang, dir, mode, result, first]  dir: 't'|'f', mode: 'c'|'i',
//   result: 'c'|'t'|'a'|'w'|'s', first: 1|0

export const JOURNAL_RESULT = Object.freeze({
  CORRECT: 'correct',
  TYPO: 'typo',
  ACCENT: 'accent',
  WRONG: 'wrong',
  SKIP: 'skip',
});

const DIRS = { 'to-ru': 't', 'from-ru': 'f' };
const MODES = { choice: 'c', input: 'i' };
const RESULTS = { correct: 'c', typo: 't', accent: 'a', wrong: 'w', skip: 's' };
const invert = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
const DIRS_BACK = invert(DIRS);
const MODES_BACK = invert(MODES);
const RESULTS_BACK = invert(RESULTS);

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** Собрать запись журнала. Возвращает null, если чего-то не хватает. */
export function makeEntry({ at = new Date(), wordId, lang, dir, mode, result, first = true }) {
  const d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime()) || typeof wordId !== 'string' || !wordId) return null;
  if (!has(DIRS, dir) || !has(MODES, mode) || !has(RESULTS, result)) return null;
  return {
    at: d.toISOString(),
    wordId,
    lang: String(lang ?? '').toLowerCase(),
    dir,
    mode,
    result,
    first: Boolean(first),
  };
}

/** Привести запись из файла / старой версии к формату; битая → null. */
export function normalizeEntry(e) {
  if (!e || typeof e !== 'object') return null;
  return makeEntry(e);
}

/** Запись → кортеж для хранения. */
export function encodeEntry(e) {
  return [new Date(e.at).getTime(), e.wordId, e.lang, DIRS[e.dir], MODES[e.mode], RESULTS[e.result], e.first ? 1 : 0];
}

/** Кортеж → запись; битый → null. */
export function decodeEntry(t) {
  if (!Array.isArray(t) || t.length < 6) return null;
  return makeEntry({
    at: new Date(t[0]),
    wordId: t[1],
    lang: t[2],
    dir: DIRS_BACK[t[3]],
    mode: MODES_BACK[t[4]],
    result: RESULTS_BACK[t[5]],
    first: t[6] !== 0,
  });
}

/** Хранимый вид журнала: { version: 1, items: [кортежи] }. */
export function encodeJournal(entries) {
  return { version: 1, items: entries.map(encodeEntry) };
}

/** Разобрать хранимый вид; битые записи пропускаются. Не объект — ошибка (вызывающий решает, что делать). */
export function decodeJournal(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.items)) throw new Error('journal: неизвестный формат');
  return data.items.map(decodeEntry).filter(Boolean);
}

const entryKey = (e) => `${e.at}|${e.wordId}`;

/**
 * Объединить журналы без повторов (повтор — тот же момент и то же слово), по времени.
 * idMap: Map(id слова в b → id здесь) — для слов из бэкапа, совпавших с нашими под другим id.
 */
export function mergeJournals(a = [], b = [], idMap = null) {
  const seen = new Set();
  const out = [];
  const add = (e) => {
    const k = entryKey(e);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(e);
  };
  a.forEach(add);
  for (const e of b) add(idMap?.has(e.wordId) ? { ...e, wordId: idMap.get(e.wordId) } : e);
  return out.sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));
}

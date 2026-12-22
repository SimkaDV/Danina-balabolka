// Как пользуются приложением: заходы, время, игры, импорт, ошибки — для сервисной выгрузки
// (js/report.js). Никуда не отправляется: лежит в localStorage, уходит только в файле отчёта,
// который человек отправляет сам. Чистые функции; хранит данные store.js (отдельный ключ).
//
// Формат:
//   { version: 1, startedAt,
//     days: { 'YYYY-MM-DD': { opens, seconds, started, finished, words } },
//       words — сколько слов в каждом статусе при первом заходе в этот день:
//               { en: { new, learning, review, learned, hard } }
//     imports: [{ at, lang, via, recognized, skipped, added, updated }],
//       via — 'paste' (ответ нейросети) | 'file' (.txt/.csv) | 'list' (список для обмена);
//       added и updated по нулям — вставили текст, но слова так и не добавили
//     errors: [{ at, screen, text, count }] }

import { dayKey } from './srs.js';
import { STATUS } from './model.js';

export const USAGE_VERSION = 1;
export const VIA = Object.freeze({ PASTE: 'paste', FILE: 'file', LIST: 'list' });

const MAX_DAYS = 400;
const MAX_IMPORTS = 200;
const MAX_ERRORS = 20;
const MAX_ERROR_TEXT = 300;

const COUNTERS = ['opens', 'seconds', 'started', 'finished'];
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const count = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : 0);
const iso = (v) => {
  const d = new Date(v ?? NaN);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export function emptyUsage(now = new Date()) {
  return { version: USAGE_VERSION, startedAt: now.toISOString(), days: {}, imports: [], errors: [] };
}

const emptyDay = () => ({ opens: 0, seconds: 0, started: 0, finished: 0, words: null });

/** Сколько слов в каждом статусе, по языкам. */
export function countStatuses(words) {
  const out = {};
  for (const w of words) {
    const c = (out[w.lang] ??= { new: 0, learning: 0, review: 0, learned: 0, hard: 0 });
    if (Object.values(STATUS).includes(w.status)) c[w.status] += 1;
    if (w.hard) c.hard += 1;
  }
  return out;
}

/** Оставить только последние MAX_DAYS дней. */
function trimDays(days) {
  const keys = Object.keys(days).sort();
  return Object.fromEntries(keys.slice(-MAX_DAYS).map((k) => [k, days[k]]));
}

/** Привести данные из хранилища или файла к формату; непонятное отбрасывается. */
export function normalizeUsage(raw, now = new Date()) {
  const out = emptyUsage(now);
  if (!isObj(raw)) return out;
  out.startedAt = iso(raw.startedAt) ?? out.startedAt;
  for (const [key, d] of Object.entries(isObj(raw.days) ? raw.days : {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !isObj(d)) continue;
    const day = emptyDay();
    for (const c of COUNTERS) day[c] = count(d[c]);
    day.words = isObj(d.words) ? d.words : null;
    out.days[key] = day;
  }
  out.days = trimDays(out.days);
  out.imports = (Array.isArray(raw.imports) ? raw.imports : [])
    .filter((x) => isObj(x) && iso(x.at)).slice(-MAX_IMPORTS);
  out.errors = (Array.isArray(raw.errors) ? raw.errors : [])
    .filter((x) => isObj(x) && iso(x.at) && typeof x.text === 'string').slice(-MAX_ERRORS);
  return out;
}

function patchDay(usage, now, fn) {
  const key = dayKey(now);
  const day = { ...emptyDay(), ...usage.days[key] };
  fn(day);
  return { ...usage, days: trimDays({ ...usage.days, [key]: day }) };
}

/** Заход в приложение. При первом за день запоминаем, сколько слов в каких статусах. */
export function addOpen(usage, words, now = new Date()) {
  return patchDay(usage, now, (d) => {
    d.opens += 1;
    d.words ??= countStatuses(words);
  });
}

/** Время за экраном, в секундах. */
export function addSeconds(usage, seconds, now = new Date()) {
  return patchDay(usage, now, (d) => { d.seconds += count(seconds); });
}

/** Игра: kind — 'started' | 'finished'. */
export function addGame(usage, kind, now = new Date()) {
  return patchDay(usage, now, (d) => { d[kind] += 1; });
}

/** Импорт: числа и язык, без самих слов. */
export function addImport(usage, { lang, via, recognized = 0, skipped = 0, added = 0, updated = 0 }, now = new Date()) {
  const entry = { at: now.toISOString(), lang, via, recognized, skipped, added, updated };
  return { ...usage, imports: [...usage.imports, entry].slice(-MAX_IMPORTS) };
}

/**
 * Текст ошибки без содержимого словаря: браузер цитирует разбираемый текст в двойных кавычках
 * (Unexpected token 'д', "дом ; …" is not valid JSON) — такие цитаты вырезаем.
 */
export function cleanErrorText(text) {
  return String(text ?? '').replace(/"[^"]*"?/g, '"…"').replace(/\s+/g, ' ').trim().slice(0, MAX_ERROR_TEXT);
}

/** Ошибка приложения. Та же ошибка на том же экране — не новая запись, а счётчик. */
export function addError(usage, { text, screen = '' }, now = new Date()) {
  const clean = cleanErrorText(text);
  if (!clean) return usage;
  const same = usage.errors.find((e) => e.text === clean && e.screen === screen);
  const entry = { at: now.toISOString(), screen, text: clean, count: (same?.count || 0) + 1 };
  return { ...usage, errors: [...usage.errors.filter((e) => e !== same), entry].slice(-MAX_ERRORS) };
}

/**
 * Объединить с данными из бэкапа. По одному дню берём большее, а не сумму: свой же бэкап,
 * загруженный повторно, не должен удвоить счётчики.
 */
export function mergeUsage(a, b) {
  const days = { ...a.days };
  for (const [key, d] of Object.entries(b.days)) {
    const own = days[key];
    if (!own) { days[key] = d; continue; }
    const day = { ...own, words: own.words ?? d.words };
    for (const c of COUNTERS) day[c] = Math.max(own[c], d[c]);
    days[key] = day;
  }
  const join = (x, y, keyOf, max) => [...new Map([...y, ...x].map((e) => [keyOf(e), e])).values()]
    .sort((p, q) => (p.at < q.at ? -1 : p.at > q.at ? 1 : 0)).slice(-max);
  return {
    version: USAGE_VERSION,
    startedAt: a.startedAt < b.startedAt ? a.startedAt : b.startedAt,
    days: trimDays(days),
    imports: join(a.imports, b.imports, (e) => `${e.at}|${e.lang}`, MAX_IMPORTS),
    errors: join(a.errors, b.errors, (e) => `${e.screen}|${e.text}`, MAX_ERRORS),
  };
}

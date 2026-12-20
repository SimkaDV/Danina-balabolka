// Модель слова: создание, нормализация строк, ключ дубля, разбор переводов.
// Чистые функции, без DOM и localStorage.

import { LANG_REGISTRY, APOSTROPHES } from './langs.js';

/** Статусы слова. «Трудное» — не статус, а отдельная метка `hard`. */
export const STATUS = Object.freeze({
  NEW: 'new',           // Новое — ещё не было в игре
  LEARNING: 'learning', // Учу — отвечал, но не закрепил
  REVIEW: 'review',     // Повторить — ошибка или «Не знаю»
  LEARNED: 'learned',   // Выучено — 3 верных подряд в разные дни
});

export const STATUS_LABELS = Object.freeze({
  new: 'Новое',
  learning: 'Учу',
  review: 'Повторить',
  learned: 'Выучено',
});

/** Названия языков { code: 'Английский' } — из реестра js/langs.js. */
export const LANGS = Object.freeze(Object.fromEntries(
  Object.values(LANG_REGISTRY).map((l) => [l.code, l.name]),
));

/** Сжать пробелы и обрезать края; регистр и буквы не трогаем (для отображения). */
export function cleanText(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Нормализация для сравнения: регистр, ё/е, лишние пробелы, вид апострофа (’ → ').
 * «  Ёлка   ЗЕЛЁНАЯ » → «елка зеленая», «Don’t» → «don't»
 */
export function normalizeText(s) {
  return cleanText(s).toLowerCase().replace(/ё/g, 'е').replace(APOSTROPHES, "'");
}

/** Ключ дубля: то же слово в том же языке без учёта регистра, ё/е и пробелов. */
export function dupKey(word, lang) {
  return `${String(lang ?? '').toLowerCase()}|${normalizeText(word)}`;
}

/** Ключ дубля для готового объекта слова. */
export function wordKey(w) {
  return dupKey(w.word, w.lang);
}

/**
 * Разбить строку списка через запятую, почистить пробелы,
 * выкинуть пустые и повторы (повтор — по normalizeText). Порядок сохраняется.
 */
export function splitList(input) {
  const parts = Array.isArray(input) ? input : String(input ?? '').split(',');
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    const v = cleanText(p);
    if (!v) continue;
    const k = normalizeText(v);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

/** Переводы: «дом, здание ,  жильё» → ['дом', 'здание', 'жильё'] */
export const parseTranslations = splitList;

/** Категории: тот же разбор, что и для переводов. */
export const parseCategories = splitList;

/** Объединить списки без повторов (для категорий при дубле). */
export function mergeLists(a = [], b = []) {
  return splitList([...a, ...b]);
}

/** Уникальный id (UUID, если браузер умеет). */
export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function toIso(d) {
  if (d == null) return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Создать слово. Поля переводов и категорий принимают строку через запятую или массив.
 * Даты храним строками ISO (их удобно класть в JSON).
 */
export function createWord(fields = {}, now = new Date()) {
  return {
    id: fields.id || newId(),
    word: cleanText(fields.word),
    translations: splitList(fields.translations ?? fields.translation ?? ''),
    transcription: cleanText(fields.transcription),
    categories: splitList(fields.categories ?? ''),
    example: cleanText(fields.example),
    lang: String(fields.lang ?? 'en').toLowerCase(),
    status: STATUS.NEW,
    hard: false,
    addedAt: toIso(fields.addedAt) ?? toIso(now),
    lastReviewedAt: null,  // последний ответ любого типа
    lastCorrectAt: null,   // последний верный ответ — от него считаем «пора повторить»
    streakDay: null,       // 'YYYY-MM-DD' (местное время) последнего верного, засчитанного в серию
    streak: 0,             // верных подряд (не больше одного в день)
    totalCorrect: 0,
    totalWrong: 0,         // ошибки и «Не знаю»
    updatedAt: toIso(fields.updatedAt) ?? toIso(fields.addedAt) ?? toIso(now), // любая правка или ответ
    source: normalizeSource(fields.source), // откуда пришло: { listId, version } или null
  };
}

/** Источник слова: { listId: строка, version: целое ≥ 1 } или null. */
export function normalizeSource(src) {
  if (!src || typeof src !== 'object' || typeof src.listId !== 'string' || !src.listId) return null;
  const v = Number(src.version);
  return { listId: src.listId, version: Number.isInteger(v) && v > 0 ? v : 1 };
}

/** Отметить, что слово изменилось: НОВЫЙ объект с updatedAt = now. */
export function touch(word, now = new Date()) {
  return { ...word, updatedAt: toIso(now) };
}

/**
 * Привести сохранённое слово к текущей схеме: заполнить недостающие поля,
 * починить типы. Существующие значения не теряются.
 */
export function normalizeWord(raw = {}, now = new Date()) {
  const base = createWord(raw, now);
  const w = { ...base, ...raw };
  w.id = raw.id || base.id;
  w.word = base.word;
  w.translations = base.translations;
  w.categories = base.categories;
  w.transcription = base.transcription;
  w.example = base.example;
  w.lang = base.lang;
  if (!Object.values(STATUS).includes(w.status)) w.status = STATUS.NEW;
  w.hard = Boolean(w.hard);
  w.addedAt = base.addedAt;
  w.lastReviewedAt = toIso(w.lastReviewedAt);
  w.lastCorrectAt = toIso(w.lastCorrectAt);
  w.streakDay = typeof w.streakDay === 'string' ? w.streakDay : null;
  // Слова до схемы 3: последнее изменение — последний ответ, иначе дата добавления.
  w.updatedAt = toIso(raw.updatedAt) ?? w.lastReviewedAt ?? w.addedAt;
  w.source = normalizeSource(raw.source);
  for (const k of ['streak', 'totalCorrect', 'totalWrong']) {
    const n = Number(w[k]);
    w[k] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
  return w;
}

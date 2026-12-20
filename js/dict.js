// Словарь: поиск, фильтры, сортировка, подписи. Чистые функции, без DOM и localStorage.
// Текущее время всегда передаётся параметром `now`.

import { normalizeText, cleanText, splitList, dupKey, wordKey, toIso } from './model.js';
import { WHICH, filterWords, startOfDay } from './srs.js';
import { getLang } from './langs.js';

/**
 * Текст для поиска: normalizeText (регистр, ё/е, пробелы) + латинские буквы без ударений,
 * чтобы «cancion» находило «canción». Кириллицу не трогаем: «й» остаётся «й».
 */
export function foldText(s) {
  return normalizeText(s)
    .normalize('NFD')
    .replace(/([a-z])[̀-ͯ]+/g, '$1')
    .normalize('NFC');
}

// Кэш строки поиска на объект слова. При изменении слово заменяется новым объектом
// или его поля меняются — поэтому ключ кэша включает сами поля.
const haystacks = new WeakMap();

/** Слово по правилам его языка (normalize, fold из реестра): арабский — без огласовок и т. п. */
function langFold(s, code) {
  const l = getLang(code);
  let t = foldText(s);
  if (l.normalize) t = l.normalize(t);
  if (l.fold) t = l.fold(t);
  return t;
}

/** Строка, по которой ищем: слово (и по правилам языка), переводы, транскрипция (пиньинь). */
export function searchText(w) {
  const src = `${w.word}\u0001${(w.translations || []).join('\u0001')}\u0001${w.transcription || ''}\u0001${w.lang}`;
  const hit = haystacks.get(w);
  if (hit && hit.src === src) return hit.text;
  const parts = [w.word, langFold(w.word, w.lang), ...(w.translations || []), w.transcription || ''];
  const text = parts.map(foldText).join(' \u0001 ');
  haystacks.set(w, { src, text });
  return text;
}

/** Подходит ли слово под поисковую строку (подстрока в слове, переводе или транскрипции). */
export function matchesQuery(w, query) {
  const q = foldText(query);
  if (!q) return true;
  const text = searchText(w);
  return text.includes(q) || text.includes(langFold(query, w.lang));
}

export const SORT = Object.freeze({
  NEWEST: 'newest',
  OLDEST: 'oldest',
  ALPHA: 'alpha',
});

export const SORT_LABELS = Object.freeze({
  newest: 'Сначала новые',
  oldest: 'Сначала старые',
  alpha: 'По алфавиту',
});

/** Сортировка; исходный массив не меняется. При равенстве сохраняется исходный порядок. */
export function sortWords(words, sort = SORT.NEWEST) {
  const arr = words.map((w, i) => ({ w, i }));
  const byAdded = (a, b) => (a.w.addedAt || '').localeCompare(b.w.addedAt || '');
  let cmp;
  if (sort === SORT.OLDEST) cmp = (a, b) => byAdded(a, b) || a.i - b.i;
  else if (sort === SORT.ALPHA) {
    const coll = new Intl.Collator('ru', { sensitivity: 'base' });
    cmp = (a, b) => coll.compare(a.w.word, b.w.word) || a.i - b.i;
  } else cmp = (a, b) => byAdded(b, a) || a.i - b.i;
  return arr.sort(cmp).map((x) => x.w);
}

/**
 * Фильтр словаря.
 *   filterDictionary(words, { query, lang, which, categories, sort }, now)
 * - query: поиск по слову и переводам (см. matchesQuery)
 * - lang, which, categories — как в srs.filterWords (which: все статусы, «трудные», «пора повторить»)
 * - sort: SORT
 */
export function filterDictionary(words, { query = '', lang = '', which = WHICH.ALL, categories = [], sort = SORT.NEWEST } = {}, now = new Date()) {
  const q = foldText(query);
  const byFilters = filterWords(words, { lang, which, categories }, now);
  // Запрос тоже по правилам языка слова (matchesQuery): «اسئلة» находит «أسئلة», «كِتَاب» — «كتاب»
  const found = q ? byFilters.filter((w) => matchesQuery(w, query)) : byFilters;
  return sortWords(found, sort);
}

/** Языки, которые есть в словаре: [{ code, count }] по убыванию числа слов. */
export function listLangs(words) {
  const counts = new Map();
  for (const w of words) counts.set(w.lang, (counts.get(w.lang) || 0) + 1);
  return [...counts].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

/** Категории слов (с учётом языка, если задан): [{ name, count }] по алфавиту. */
export function listCategories(words, lang = '') {
  const counts = new Map();
  for (const w of words) {
    if (lang && w.lang !== lang) continue;
    for (const c of w.categories || []) counts.set(c, (counts.get(c) || 0) + 1);
  }
  const coll = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => coll.compare(a.name, b.name));
}

/** Склонение: plural(5, ['слово', 'слова', 'слов']) → 'слов'. */
export function plural(n, [one, few, many]) {
  const m10 = Math.abs(n) % 10;
  const m100 = Math.abs(n) % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** Счётчик над списком: «142 слова» или «Найдено 12 из 142». */
export function countLabel(found, total) {
  if (found === total) return `${total} ${plural(total, ['слово', 'слова', 'слов'])}`;
  return `Найдено ${found} из ${total}`;
}

/** Разница в календарных днях между датой и `now` (местное время): сегодня → 0, вчера → 1, завтра → −1. */
export function daysAgo(date, now = new Date()) {
  const a = startOfDay(date).getTime();
  const b = startOfDay(now).getTime();
  return Math.round((b - a) / 86400000);
}

/** «сегодня», «вчера», «3 дня назад», «12.03.2026» (больше месяца назад), «завтра», «через 5 дней». */
export function relativeDay(date, now = new Date()) {
  if (!date) return '';
  const d = daysAgo(date, now);
  if (d === 0) return 'сегодня';
  if (d === 1) return 'вчера';
  if (d === -1) return 'завтра';
  if (d > 1 && d <= 30) return `${d} ${plural(d, ['день', 'дня', 'дней'])} назад`;
  if (d < -1 && d >= -30) return `через ${-d} ${plural(-d, ['день', 'дня', 'дней'])}`;
  return formatDate(date);
}

/** «17.12.2026» */
export function formatDate(date) {
  const x = new Date(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(x.getDate())}.${p(x.getMonth() + 1)}.${x.getFullYear()}`;
}

/**
 * Проверить и применить правку слова из карточки.
 *   applyEdit(words, id, { word, translations, transcription, categories, example })
 * Возвращает { ok: true, word } (новый объект) или { ok: false, error, field }.
 * Переводы и категории — строкой через запятую или массивом. Прогресс не меняется.
 */
export function applyEdit(words, id, fields, now = new Date()) {
  const current = words.find((w) => w.id === id);
  if (!current) return { ok: false, error: 'Слово не найдено', field: null };
  const word = cleanText(fields.word);
  const translations = splitList(fields.translations ?? '');
  if (!word) return { ok: false, error: 'Впиши слово', field: 'word' };
  if (!translations.length) return { ok: false, error: 'Нужен хотя бы один перевод', field: 'translations' };
  const key = dupKey(word, current.lang);
  if (words.some((w) => w.id !== id && wordKey(w) === key)) {
    return { ok: false, error: 'Такое слово уже есть в словаре', field: 'word' };
  }
  return {
    ok: true,
    word: {
      ...current,
      word,
      translations,
      transcription: cleanText(fields.transcription),
      categories: splitList(fields.categories ?? ''),
      example: cleanText(fields.example),
      updatedAt: toIso(now),
    },
  };
}

/**
 * Какие слова удалить: { lang, category } — пусто значит «любой».
 * Без обоих условий — все слова. Возвращает { keep, removed } (исходный массив не меняется).
 */
export function splitForRemoval(words, { lang = '', category = '' } = {}) {
  const keep = [];
  const removed = [];
  for (const w of words) {
    const hit = (!lang || w.lang === lang) && (!category || (w.categories || []).includes(category));
    (hit ? removed : keep).push(w);
  }
  return { keep, removed };
}

/**
 * Удалить слова по id и оставить «надгробия» { id, deletedAt }, чтобы при будущей
 * синхронизации удалённое не воскресало. Исходные массивы не меняются.
 *   removeWords(state.words, state.tombstones, ids, now) → { words, tombstones, removed }
 */
export function removeWords(words, tombstones = [], ids, now = new Date()) {
  const drop = new Set(ids);
  const deletedAt = toIso(now);
  const keep = [];
  const graves = [];
  for (const w of words) {
    if (drop.has(w.id)) graves.push({ id: w.id, deletedAt });
    else keep.push(w);
  }
  return { words: keep, tombstones: mergeTombstones(tombstones, graves), removed: graves.length };
}

/** Объединить надгробия без повторов по id; при повторе остаётся более поздняя дата. */
export function mergeTombstones(a = [], b = []) {
  const byId = new Map();
  for (const t of [...a, ...b]) {
    if (!t || typeof t.id !== 'string' || !t.id) continue;
    const at = toIso(t.deletedAt);
    if (!at) continue;
    const prev = byId.get(t.id);
    if (!prev || prev.deletedAt < at) byId.set(t.id, { id: t.id, deletedAt: at });
  }
  return [...byId.values()];
}

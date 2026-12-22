// Хранилище: всё состояние приложения в одном ключе localStorage.
// Схема: { version, words: [], tombstones: [], settings: {}, meta: { deviceId, lastBackupAt, ... } }
// Формат слова — см. createWord() в model.js. tombstones — «надгробия» удалённых слов
// { id, deletedAt }: нужны будущей синхронизации, чтобы удалённое не воскресало.

import { normalizeWord, newId } from './model.js';
import { mergeTombstones } from './dict.js';
import { encodeJournal, decodeJournal, normalizeEntry } from './journal.js';
import { normalizeUsage } from './usage.js';

const STORAGE_KEY = 'balabolka:v1';
const CORRUPT_KEY = 'balabolka:corrupt';
/** Так назывался ключ копии повреждённых данных до переименования. */
const LEGACY_CORRUPT_KEY = 'zubrilka:corrupt';
/** Журнал ответов — отдельно от слов (только дописывается; первым переедет в IndexedDB). */
export const JOURNAL_KEY = 'balabolka:journal';
const JOURNAL_CORRUPT_KEY = 'balabolka:journal-corrupt';
/** Как пользуются приложением (usage.js) — для сервисной выгрузки. */
export const USAGE_KEY = 'balabolka:usage';
/** Ключ до переименования «Зубрилка» → «Балаболка»: данные оттуда переносятся при первом запуске. */
const LEGACY_STORAGE_KEY = 'zubrilka:v1';

/** Текущая версия схемы. Повышаем при изменении формата и добавляем миграцию. */
export const SCHEMA_VERSION = 3;

export const DEFAULT_SETTINGS = Object.freeze({
  newPerGame: 10,          // новых слов за игру
  backupReminderDays: 7,   // напоминание о бэкапе
});

function emptyState() {
  return {
    version: SCHEMA_VERSION,
    words: [],
    tombstones: [],
    settings: { ...DEFAULT_SETTINGS },
    meta: {
      deviceId: newId(),     // id этого устройства (браузера) — для будущей синхронизации
      createdAt: new Date().toISOString(),
      lastBackupAt: null,
      persistRequested: false,
      persisted: null,
    },
  };
}

/**
 * Миграции: ключ — версия, ИЗ которой мигрируем. Каждая функция получает
 * состояние версии N и возвращает состояние версии N+1.
 * Пример на будущее:
 *   1: (s) => ({ ...s, words: s.words.map((w) => ({ ...w, newField: null })) }),
 */
const MIGRATIONS = {
  // 1 → 2: слова получают полную модель (переводы/категории массивами, счётчики, streakDay).
  1: (s) => ({ ...s, words: (Array.isArray(s.words) ? s.words : []).map((w) => normalizeWord(w)) }),
  // 2 → 3: у слов updatedAt и source, у состояния — надгробия; deviceId добавит normalize().
  2: (s) => ({
    ...s,
    words: (Array.isArray(s.words) ? s.words : []).map((w) => normalizeWord(w)),
    tombstones: Array.isArray(s.tombstones) ? s.tombstones : [],
  }),
};

/** Привести любое сохранённое состояние к текущей версии схемы. */
export function migrate(raw) {
  let state = raw && typeof raw === 'object' ? raw : emptyState();
  let v = Number.isInteger(state.version) ? state.version : 0;

  if (v > SCHEMA_VERSION) {
    // Данные из более новой версии приложения — не портим, работаем как есть.
    console.warn(`[store] версия данных ${v} новее приложения ${SCHEMA_VERSION}`);
    return normalize(state);
  }
  while (v < SCHEMA_VERSION) {
    const step = MIGRATIONS[v];
    if (step) state = step(state);
    v += 1;
    state.version = v;
  }
  return normalize(state);
}

/** Заполнить недостающие поля, не трогая существующие. */
function normalize(state) {
  const base = emptyState();
  return {
    ...state,
    version: state.version ?? SCHEMA_VERSION,
    words: Array.isArray(state.words) ? state.words : [],
    tombstones: mergeTombstones(Array.isArray(state.tombstones) ? state.tombstones : []),
    settings: { ...base.settings, ...(state.settings || {}) },
    meta: { ...base.meta, ...(state.meta || {}), deviceId: state.meta?.deviceId || base.meta.deviceId },
  };
}

let state = null;
let lastRaw = null; // строка, которую мы последней прочитали или записали (чтобы заметить чужую запись)
const listeners = new Set();

/**
 * Точка входа приложения: дождаться загрузки данных. Сейчас данные в localStorage и читаются
 * сразу, но приложение уже ждёт Promise — при переезде на IndexedDB поменяется только
 * этот модуль: init() прочитает базу в память, а getState() / update() останутся
 * синхронными (запись в базу — в фоне). Журнал — через getJournal / appendJournal.
 */
export async function init() {
  return load();
}

/** Загрузить состояние из localStorage (один раз при старте). */
export function load() {
  let raw = null;
  let fromLegacy = false;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw == null) {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      fromLegacy = raw != null;
    }
  } catch (err) {
    console.error('[store] localStorage недоступен', err);
  }

  if (raw == null) {
    state = emptyState();
    save();
    return state;
  }
  if (!fromLegacy) lastRaw = raw;

  try {
    state = migrate(JSON.parse(raw));
  } catch (err) {
    // Повреждённые данные не выбрасываем: откладываем копию, начинаем с пустого.
    console.error('[store] не удалось прочитать данные', err);
    try { localStorage.setItem(CORRUPT_KEY, raw); } catch { /* нет места */ }
    state = emptyState();
  }
  // Старый ключ удаляем, только когда данные надёжно легли под новый.
  if (save() && fromLegacy) {
    try { localStorage.removeItem(LEGACY_STORAGE_KEY); } catch { /* не страшно */ }
  }
  return state;
}

/** Текущее состояние (после load()). */
export function getState() {
  if (!state) load();
  return state;
}

/**
 * Сохранить состояние. Возвращает true при успехе.
 * При ошибке (например, переполнение) шлёт событие 'store:error' на window.
 */
export function save() {
  try {
    const raw = JSON.stringify(state);
    localStorage.setItem(STORAGE_KEY, raw);
    lastRaw = raw;
    return true;
  } catch (err) {
    console.error('[store] ошибка сохранения', err);
    window.dispatchEvent(new CustomEvent('store:error', { detail: err }));
    return false;
  }
}

/**
 * Изменить состояние и сохранить.
 *   update((s) => { s.settings.newPerGame = 20; })
 */
export function update(mutator) {
  syncFromStorage();
  const s = getState();
  mutator(s);
  const ok = save();
  listeners.forEach((fn) => fn(s));
  return ok;
}

/**
 * Несколько вкладок: если другая вкладка успела записать свои данные, перечитать их,
 * чтобы следующее изменение легло поверх, а не затёрло чужое. Возвращает true, если перечитали.
 */
export function syncFromStorage() {
  if (!state) return false;
  let raw;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch { return false; }
  if (raw == null || raw === lastRaw) return false;
  try {
    state = migrate(JSON.parse(raw));
    lastRaw = raw;
    return true;
  } catch (err) {
    // Чужая запись не читается — остаёмся со своими данными (их и сохраним).
    console.error('[store] не удалось прочитать данные другой вкладки', err);
    return false;
  }
}

/**
 * Слушать изменения из других вкладок (событие storage). Подписчики получают новое
 * состояние, на window приходит 'store:external' — экран может перерисоваться.
 * Возвращает функцию отписки.
 */
export function watchOtherTabs() {
  const onStorage = (e) => {
    if (e.storageArea && e.storageArea !== localStorage) return;
    if (e.key !== STORAGE_KEY && e.key !== JOURNAL_KEY && e.key !== null) return;
    const changed = e.key === JOURNAL_KEY || syncFromStorage();
    if (!changed) return;
    if (e.key !== JOURNAL_KEY) listeners.forEach((fn) => fn(state));
    window.dispatchEvent(new CustomEvent('store:external', { detail: { key: e.key } }));
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

// ---------- Повреждённые данные ----------

/**
 * Копии данных, которые не удалось прочитать (пустой массив — их нет).
 * [{ key, raw, kind: 'state' | 'journal', bytes }]
 */
export function getCorrupt() {
  const out = [];
  for (const [key, kind] of [[CORRUPT_KEY, 'state'], [LEGACY_CORRUPT_KEY, 'state'], [JOURNAL_CORRUPT_KEY, 'journal']]) {
    let raw = null;
    try { raw = localStorage.getItem(key); } catch { break; }
    if (raw != null) out.push({ key, raw, kind, bytes: new Blob([raw]).size });
  }
  return out;
}

/** Удалить отложенные копии повреждённых данных. */
export function clearCorrupt() {
  for (const key of [CORRUPT_KEY, LEGACY_CORRUPT_KEY, JOURNAL_CORRUPT_KEY]) {
    try { localStorage.removeItem(key); } catch { /* недоступно */ }
  }
}

/** Подписка на изменения. Возвращает функцию отписки. */
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Заменить всё состояние (загрузка бэкапа «Заменить всё»). */
export function replaceState(next) {
  state = migrate(next);
  const ok = save();
  listeners.forEach((fn) => fn(state));
  return ok;
}

/**
 * Попросить браузер не удалять данные (navigator.storage.persist()).
 * Вызывается один раз — при первом запуске; результат пишется в meta.
 */
export async function requestPersistence() {
  const s = getState();
  if (s.meta.persistRequested) return s.meta.persisted;
  let persisted = null;
  try {
    if (navigator.storage && navigator.storage.persist) {
      persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    }
  } catch (err) {
    console.warn('[store] storage.persist недоступен', err);
  }
  update((st) => {
    st.meta.persistRequested = true;
    st.meta.persisted = persisted;
  });
  return persisted;
}

/** Оценка занятого места (для экрана настроек). */
export async function storageEstimate() {
  const bytes = new Blob([(localStorage.getItem(STORAGE_KEY) || '') + (localStorage.getItem(JOURNAL_KEY) || '')
    + (localStorage.getItem(USAGE_KEY) || '')]).size;
  let quota = null;
  let persisted = null;
  try {
    if (navigator.storage?.estimate) quota = (await navigator.storage.estimate()).quota ?? null;
    if (navigator.storage?.persisted) persisted = await navigator.storage.persisted();
  } catch { /* не поддерживается */ }
  return { bytes, quota, persisted };
}

// ---------- Журнал ответов (формат — journal.js) ----------

let journal = null;       // записи в памяти
let journalRaw = null;    // строка, из которой они прочитаны (чтобы заметить запись другой вкладки)

/** Прочитать журнал из localStorage, если он изменился с прошлого раза. */
function readJournal() {
  let raw = null;
  try { raw = localStorage.getItem(JOURNAL_KEY); } catch { /* недоступно */ }
  if (journal && raw === journalRaw) return journal;
  journalRaw = raw;
  if (raw == null) {
    journal = [];
    return journal;
  }
  try {
    journal = decodeJournal(JSON.parse(raw));
  } catch (err) {
    // Повреждённый журнал не выбрасываем: откладываем копию, начинаем с пустого.
    console.error('[store] не удалось прочитать журнал', err);
    try { localStorage.setItem(JOURNAL_CORRUPT_KEY, raw); } catch { /* нет места */ }
    journal = [];
  }
  return journal;
}

function writeJournal(entries) {
  const raw = JSON.stringify(encodeJournal(entries));
  try {
    localStorage.setItem(JOURNAL_KEY, raw);
    journal = entries;
    journalRaw = raw;
    return true;
  } catch (err) {
    console.error('[store] ошибка сохранения журнала', err);
    window.dispatchEvent(new CustomEvent('store:error', { detail: err }));
    return false;
  }
}

/** Все записи журнала (копия массива, по времени). */
export function getJournal() {
  return readJournal().slice();
}

/** Дописать запись в журнал. Битую запись не пишет. Возвращает true при успехе. */
export function appendJournal(entry) {
  const e = normalizeEntry(entry);
  if (!e) return false;
  return writeJournal([...readJournal(), e]);
}

/** Заменить журнал целиком (загрузка бэкапа). */
export function replaceJournal(entries) {
  return writeJournal((entries || []).map(normalizeEntry).filter(Boolean));
}

// ---------- Как пользуются приложением (формат — usage.js) ----------

/** Данные для сервисной выгрузки. Каждый раз из localStorage: их пишут и другие вкладки. */
export function getUsage() {
  try {
    return normalizeUsage(JSON.parse(localStorage.getItem(USAGE_KEY)));
  } catch {
    return normalizeUsage(null); // не читается — не страшно, начинаем заново
  }
}

/**
 * Изменить: updateUsage((u) => addOpen(u, words)). Это служебные данные, поэтому при сбое
 * молчим: учиться они мешать не должны.
 */
export function updateUsage(fn) {
  try {
    localStorage.setItem(USAGE_KEY, JSON.stringify(fn(getUsage())));
    return true;
  } catch (err) {
    console.warn('[store] не удалось записать статистику', err);
    return false;
  }
}

// Бэкап .json: создание, разбор файла, «Объединить» / «Заменить всё», напоминание о бэкапе.
// Логика — чистые функции без DOM (их покрывают тесты). DOM и store трогают только
// downloadBackup() и applyBackup() внизу файла.
//
// Файл бэкапа:
//   { format: 'balabolka-backup', version, exportedAt, theme, words: [...], tombstones: [...],
//     journal: [{ at, wordId, lang, dir, mode, result, first }], settings: {...},
//     usage: {...} — статистика для сервисной выгрузки, см. usage.js }
// Список для обмена (2-й этап, вкладка «Выгрузка») — слова без прогресса:
//   { format: 'balabolka-list', version: 2, listId, listVersion, exportedAt,
//     words: [{ word, translations, transcription, categories, example, lang }] }
// listId — постоянный id словаря (у обновлений того же словаря он тот же), listVersion — его
// версия (1, 2, …). Слова из списка запоминают source: { listId, version }, чтобы позже
// обновлять словарь группы без дублей. Списки версии 1 (без listId) тоже принимаются.

import { langName } from './langs.js';
import {
  SCHEMA_VERSION, DEFAULT_SETTINGS, migrate, getState, update, getJournal, replaceJournal,
  getUsage, updateUsage,
} from './store.js';
import { normalizeEntry, mergeJournals } from './journal.js';
import { wordKey, mergeLists, normalizeWord, cleanText, splitList, newId, normalizeSource } from './model.js';
import { mergeImport } from './importer.js';
import { normalizeUsage, mergeUsage, addImport, VIA } from './usage.js';
import { THEMES, getTheme, setTheme } from './theme.js';
import { dayKey, startOfDay } from './srs.js';
import { mergeTombstones } from './dict.js';

export const BACKUP_FORMAT = 'balabolka-backup';
export const LIST_FORMAT = 'balabolka-list';
/** Метки файлов, сделанных до переименования «Зубрилка» → «Балаболка»: такие файлы тоже принимаем. */
const LEGACY_BACKUP_FORMAT = 'zubrilka-backup';
const LEGACY_LIST_FORMAT = 'zubrilka-list';
export const LIST_VERSION = 2;

/** Варианты частоты напоминания о бэкапе (дни); 0 — не напоминать. */
export const REMINDER_OPTIONS = Object.freeze([3, 7, 14, 30, 0]);
/** На сколько дней прячется напоминание после «Позже». */
export const SNOOZE_DAYS = 1;

/** Имя файла копии повреждённых данных: balabolka-corrupt-2026-12-18.txt. */
export function corruptFileName(kind = 'state', now = new Date()) {
  return `balabolka-${kind === 'journal' ? 'journal-corrupt' : 'corrupt'}-${dayKey(now)}.txt`;
}

/** Имя файла: balabolka-backup-2026-12-18.json (дата — местная). */
export function backupFileName(now = new Date()) {
  return `balabolka-backup-${dayKey(now)}.json`;
}

/**
 * Собрать бэкап: все слова с прогрессом, надгробия, журнал ответов, настройки, тема.
 * meta (даты бэкапа, persist, deviceId) не входит.
 */
export function makeBackup(state, theme = null, now = new Date(), journal = [], usage = null) {
  const out = {
    format: BACKUP_FORMAT,
    version: state.version ?? SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    words: state.words,
    tombstones: state.tombstones || [],
    journal,
    settings: state.settings,
  };
  if (theme) out.theme = theme;
  if (usage) out.usage = usage;
  return out;
}

/**
 * Список для обмена: слова и категории без прогресса.
 * listId — id словаря (по умолчанию новый), listVersion — его версия (по умолчанию 1).
 */
export function makeShareList(words, now = new Date(), { listId = newId(), listVersion = 1 } = {}) {
  return {
    format: LIST_FORMAT,
    version: LIST_VERSION,
    listId,
    listVersion,
    exportedAt: new Date(now).toISOString(),
    words: words.map((w) => ({
      word: w.word,
      translations: w.translations,
      transcription: w.transcription || '',
      categories: w.categories || [],
      example: w.example || '',
      lang: w.lang,
    })),
  };
}

const fail = (error) => ({ ok: false, error });
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const isTheme = (id) => THEMES.some((t) => t.id === id);

/** Слово из файла годится: есть само слово (строка) и хотя бы один перевод. */
function validWord(w) {
  if (!isObj(w) || typeof w.word !== 'string' || !cleanText(w.word)) return false;
  const tr = w.translations ?? w.translation;
  return splitList(Array.isArray(tr) ? tr : String(tr ?? '')).length > 0;
}

/**
 * Разобрать текст файла. Ничего не меняет.
 * Возвращает:
 *   { ok: true, kind: 'backup', words, tombstones, journal, settings, theme, usage, version, exportedAt, skipped }
 *   { ok: true, kind: 'list', groups: [{ lang, items: [...] }], total, skipped, source }
 *     source — { listId, version } или null (список версии 1)
 *   { ok: false, error } — понятная ошибка для пользователя
 * Бэкап старой версии схемы мигрируется (store.migrate); theme — null, если в файле её нет.
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(String(text ?? '').replace(/^﻿/, ''));
  } catch {
    return fail('Файл повреждён или это не .json — данные не изменены');
  }
  if (!isObj(data)) return fail('В файле нет слов Балаболки — данные не изменены');

  if (data.format === LIST_FORMAT || data.format === LEGACY_LIST_FORMAT) return parseList(data);

  // Бэкап: с меткой формата или «сырое» состояние из localStorage (version + words)
  const looksLikeState = data.format == null && Number.isInteger(data.version) && Array.isArray(data.words);
  if (data.format !== BACKUP_FORMAT && data.format !== LEGACY_BACKUP_FORMAT && !looksLikeState) {
    return fail('Это не бэкап Балаболки — данные не изменены');
  }
  if (!Array.isArray(data.words)) return fail('В бэкапе нет списка слов — данные не изменены');
  if (data.version != null && !Number.isInteger(data.version)) return fail('Непонятная версия бэкапа — данные не изменены');
  if (data.version > SCHEMA_VERSION) {
    return fail('Бэкап сделан в более новой версии Балаболки. Обнови страницу и попробуй снова');
  }

  const good = data.words.filter(validWord);
  const skipped = data.words.length - good.length;
  if (data.words.length && !good.length) return fail('В бэкапе нет ни одного целого слова — данные не изменены');

  let migrated;
  try {
    migrated = migrate({ version: data.version ?? 1, words: good, settings: isObj(data.settings) ? data.settings : {} });
  } catch {
    return fail('Не удалось прочитать бэкап — данные не изменены');
  }
  // Каждое слово приводим к модели (даже если версия схемы текущая)
  const words = dedupe(migrated.words.map((w) => normalizeWord(w)));

  return {
    ok: true,
    kind: 'backup',
    version: data.version ?? 1,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null,
    theme: isTheme(data.theme) ? data.theme : null,
    words,
    tombstones: mergeTombstones(Array.isArray(data.tombstones) ? data.tombstones : []),
    journal: mergeJournals([], (Array.isArray(data.journal) ? data.journal : []).map(normalizeEntry).filter(Boolean)),
    settings: pickSettings(migrated.settings),
    usage: isObj(data.usage) ? normalizeUsage(data.usage) : null,
    skipped,
  };
}

/** Повторы одного слова внутри файла склеиваем так же, как при «Объединить». */
function dedupe(words) {
  return mergeBackupWords([], words).words;
}

/** Настройки из файла: только известные поля с разумными значениями; game — как есть. */
function pickSettings(raw) {
  const s = isObj(raw) ? raw : {};
  const out = {};
  const n = Number(s.newPerGame);
  if (Number.isFinite(n) && n >= 0) out.newPerGame = Math.floor(n);
  const d = Number(s.backupReminderDays);
  if (Number.isFinite(d) && d >= 0) out.backupReminderDays = Math.floor(d);
  if (isObj(s.game)) out.game = s.game;
  return out;
}

function parseList(data) {
  if (!Array.isArray(data.words)) return fail('В списке нет слов — данные не изменены');
  const byLang = new Map();
  let skipped = 0;
  for (const w of data.words) {
    if (!validWord(w)) { skipped += 1; continue; }
    const lang = String(w.lang ?? '').toLowerCase();
    if (!lang) { skipped += 1; continue; }
    if (!byLang.has(lang)) byLang.set(lang, []);
    byLang.get(lang).push({
      word: cleanText(w.word),
      translations: splitList(w.translations ?? w.translation ?? ''),
      transcription: cleanText(w.transcription),
      categories: splitList(w.categories ?? ''),
      example: cleanText(w.example),
    });
  }
  const groups = [...byLang].map(([lang, items]) => ({ lang, items }));
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  if (!total) return fail('В списке нет ни одного целого слова — данные не изменены');
  const source = normalizeSource({ listId: data.listId, version: data.listVersion });
  return { ok: true, kind: 'list', groups, total, skipped, source };
}

const time = (iso) => {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(t) ? -Infinity : t;
};

/**
 * «Объединить»: новые слова добавляются; для совпадающих (тот же ключ model.wordKey)
 * берётся вариант с более свежей датой повторения (lastReviewedAt), категории объединяются.
 * При равных датах повторения решает более свежий updatedAt, при равных и тех — остаётся
 * текущее слово. id остаётся текущий. Если слово изменилось (взят вариант из файла или
 * добавились категории) — updatedAt = now.
 * @returns {{ words, added, updated, kept, idMap }}
 *   updated — у скольких совпавших взят вариант из файла, kept — у скольких остался свой,
 *   idMap — Map(id из файла → id здесь) для совпавших слов с разными id.
 */
export function mergeBackupWords(current, incoming, now = new Date()) {
  const words = current.slice();
  const index = new Map();
  words.forEach((w, i) => index.set(wordKey(w), i));
  let added = 0;
  let updated = 0;
  let kept = 0;
  const idMap = new Map();
  for (const inc of incoming) {
    const key = wordKey(inc);
    if (!index.has(key)) {
      index.set(key, words.length);
      words.push(inc);
      added += 1;
      continue;
    }
    const i = index.get(key);
    const cur = words[i];
    if (inc.id && inc.id !== cur.id) idMap.set(inc.id, cur.id);
    const ti = time(inc.lastReviewedAt);
    const tc = time(cur.lastReviewedAt);
    const fresher = ti > tc || (ti === tc && time(inc.updatedAt) > time(cur.updatedAt));
    const base = fresher ? inc : cur;
    const categories = mergeLists(cur.categories, inc.categories);
    const changed = fresher || categories.length !== (cur.categories || []).length;
    words[i] = { ...base, id: cur.id, categories };
    if (changed) words[i].updatedAt = new Date(now).toISOString();
    if (fresher) updated += 1; else kept += 1;
  }
  return { words, added, updated, kept, idMap };
}

/**
 * Новое состояние после загрузки бэкапа. mode: 'merge' | 'replace'.
 * - replace: слова и настройки из файла (недостающие настройки — по умолчанию); meta остаётся своя.
 *   Слова, которых нет в файле, получают надгробия.
 * - merge: слова объединяются (mergeBackupWords), настройки остаются свои.
 * Надгробия из файла добавляются к своим в обоих режимах. Пока они только хранятся:
 * слово, удалённое здесь, из бэкапа возвращается (их учтёт синхронизация).
 * Журнал: replace — из файла; merge — объединяется со своим (id слов из файла
 * переводятся на id совпавших слов здесь).
 * Возвращает { state, stats, journal }.
 */
export function applyBackupToState(state, parsed, mode, now = new Date(), journal = []) {
  const fileGraves = parsed.tombstones || [];
  const fileJournal = parsed.journal || [];
  if (mode === 'replace') {
    const incomingIds = new Set(parsed.words.map((w) => w.id));
    const deletedAt = new Date(now).toISOString();
    const gone = state.words.filter((w) => !incomingIds.has(w.id)).map((w) => ({ id: w.id, deletedAt }));
    return {
      state: {
        ...state,
        version: SCHEMA_VERSION,
        words: parsed.words.slice(),
        tombstones: mergeTombstones(state.tombstones, [...fileGraves, ...gone])
          .filter((t) => !incomingIds.has(t.id)),
        settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
      },
      stats: { added: parsed.words.length, updated: 0, kept: 0, removed: state.words.length },
      journal: fileJournal.slice(),
    };
  }
  const r = mergeBackupWords(state.words, parsed.words, now);
  return {
    state: { ...state, words: r.words, tombstones: mergeTombstones(state.tombstones, fileGraves) },
    stats: { added: r.added, updated: r.updated, kept: r.kept, removed: 0 },
    journal: mergeJournals(journal, fileJournal, r.idMap),
  };
}

/** Список для обмена: каждая группа языка — через importer.mergeImport (как обычный импорт). */
export function applyListToWords(words, parsed, now = new Date()) {
  let out = words;
  let added = 0;
  let updated = 0;
  for (const g of parsed.groups) {
    const r = mergeImport(out, g.items, { lang: g.lang, now, source: parsed.source || null });
    out = r.words;
    added += r.added;
    updated += r.updated;
  }
  return { words: out, added, updated };
}

/** Языки списка для сообщения: «английский, испанский». */
export function listLangNames(parsed) {
  return parsed.groups.map((g) => langName(g.lang).toLowerCase()).join(', ');
}

/** Сколько полных дней прошло с даты (календарные дни, местное время). null — даты нет. */
export function daysSince(iso, now = new Date()) {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  return Math.round((startOfDay(now).getTime() - startOfDay(t).getTime()) / 86400000);
}

/**
 * Показывать ли напоминание о бэкапе.
 * - Нет слов или частота 0 («не напоминать») — нет.
 * - Отсчёт — от последнего бэкапа, а если его не было — от самого раннего добавленного слова.
 * - После «Позже» (meta.backupReminderSnoozedAt) — прячется на SNOOZE_DAYS.
 * Возвращает { show, days, never } — days: сколько дней без бэкапа, never: бэкапа ещё не было.
 */
export function backupReminder(state, now = new Date()) {
  const every = Number(state.settings?.backupReminderDays ?? DEFAULT_SETTINGS.backupReminderDays);
  const words = state.words || [];
  const last = state.meta?.lastBackupAt || null;
  const never = !last;
  let from = last;
  if (!from && words.length) {
    from = words.reduce((min, w) => (w.addedAt && (!min || w.addedAt < min) ? w.addedAt : min), null);
  }
  const days = daysSince(from, now);
  const snoozed = daysSince(state.meta?.backupReminderSnoozedAt, now);
  const show = words.length > 0 && every > 0 && days != null && days >= every
    && !(snoozed != null && snoozed < SNOOZE_DAYS);
  return { show, days, never };
}

// ---------- С DOM и store ----------

/** Скачать бэкап (Blob + ссылка) и запомнить дату. Возвращает имя файла. */
export function downloadBackup(now = new Date()) {
  const state = getState();
  const data = makeBackup(state, getTheme(), now, getJournal(), getUsage());
  const name = backupFileName(now);
  downloadJson(data, name);
  update((s) => {
    s.meta.lastBackupAt = new Date(now).toISOString();
    s.meta.backupReminderSnoozedAt = null;
  });
  return name;
}

/** Скачать объект как .json. */
export function downloadJson(data, name) {
  downloadText(JSON.stringify(data, null, 2), name, 'application/json');
}

/** Скачать текст файлом (например, копию повреждённых данных — она может не быть JSON). */
export function downloadText(text, name, type = 'text/plain') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Применить разобранный файл к данным. mode: 'merge' | 'replace' (для списка — всегда merge).
 * Тема из бэкапа восстанавливается в обоих режимах; бэкап без theme тему не меняет.
 * Возвращает stats: { kind, added, updated, kept, removed, theme }.
 */
export function applyBackup(parsed, mode) {
  if (parsed.kind === 'list') {
    let stats;
    update((s) => {
      const r = applyListToWords(s.words, parsed);
      s.words = r.words;
      stats = { kind: 'list', added: r.added, updated: r.updated, kept: 0, removed: 0, theme: null };
    });
    updateUsage((u) => addImport(u, {
      lang: parsed.groups.map((g) => g.lang).join(','), via: VIA.LIST, recognized: parsed.total, skipped: parsed.skipped,
      added: stats.added, updated: stats.updated,
    }));
    return stats;
  }
  const { state: next, stats, journal } = applyBackupToState(getState(), parsed, mode, new Date(), getJournal());
  update((s) => {
    s.version = next.version;
    s.words = next.words;
    s.tombstones = next.tombstones;
    s.settings = next.settings;
  });
  replaceJournal(journal);
  // И при «Заменить всё» объединяем: это сведения о том, как пользуются, а не о словах
  if (parsed.usage) updateUsage((u) => mergeUsage(u, parsed.usage));
  if (parsed.theme) setTheme(parsed.theme);
  return { kind: 'backup', ...stats, theme: parsed.theme };
}

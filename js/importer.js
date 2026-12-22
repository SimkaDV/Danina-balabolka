// Импорт слов: разбор строк «слово ; перевод ; транскрипция ; категории ; пример»,
// чтение .txt/.csv, превью «распознано / новых / дублей», слияние с дублями.
// Чистые функции, без DOM и localStorage.

import {
  cleanText, normalizeText, dupKey, wordKey, splitList, mergeLists, createWord, toIso, normalizeSource,
} from './model.js';
import { getLang } from './langs.js';

/**
 * Промпт для нейросети под язык: просит выдать слова строго в нашем формате.
 * Правило транскрипции, пример строки и добавка к правилам — из реестра (langs.js).
 */
export function buildImportPrompt(code = 'en') {
  const l = getLang(code);
  const langLine = l.name && l.name !== l.code ? ` Язык слов — ${l.name.toLowerCase()}.` : '';
  const tr = l.transcription.label === 'IPA'
    ? 'транскрипция — в квадратных скобках, по IPA'
    : `транскрипция — ${l.transcription.label.toLowerCase()}`;
  const rules = [
    'слово — на иностранном языке, в начальной форме',
    'перевод — на русский; несколько значений через запятую',
    l.transcription.required ? `${tr}, обязательно` : tr,
    'категории — одна-две темы на русском через запятую, например: Еда, Глаголы',
    'пример — короткое предложение на иностранном языке с этим словом',
    ...(l.promptHint ? String(l.promptHint).split('\n').filter(Boolean) : []),
    'поля разделяй точкой с запятой «;», внутри полей её не используй',
    'если поле не знаешь, оставь его пустым, но точки с запятой сохрани',
    'без нумерации, заголовков, пояснений, markdown и пустых строк — только сами строки',
  ];
  const example = l.promptExample || getLang('en').promptExample;
  return `Помоги составить список слов для заучивания. Ниже я дам слова, текст, фото или файл на иностранном языке.${langLine} Выпиши из них слова и выражения и выдай их строго в таком формате, по одному слову на строку:

слово ; перевод ; транскрипция ; категории ; пример

Правила:
${rules.map((r) => `- ${r}`).join('\n')}

Пример строки:
${example}

Мои слова:
`;
}

/** Промпт для английского (как было до промптов по языкам). */
export const IMPORT_PROMPT = buildImportPrompt('en');

const FIELD_SEP = ';';

/**
 * Разбить строку на поля по «;» с поддержкой CSV-кавычек:
 * поле, которое начинается с «"», может содержать «;», а «""» внутри — это одна кавычка.
 * Кавычка в середине поля — обычный символ. Незакрытая кавычка — тоже (до конца строки).
 */
export function splitFields(line, sep = FIELD_SEP) {
  const fields = [];
  let i = 0;
  const n = line.length;
  while (true) {
    // пробелы перед полем
    let j = i;
    while (j < n && (line[j] === ' ' || line[j] === '\t') && line[j] !== sep) j += 1;
    let value = '';
    if (line[j] === '"') {
      // поле в кавычках
      let k = j + 1;
      let closed = false;
      let buf = '';
      while (k < n) {
        if (line[k] === '"') {
          if (line[k + 1] === '"') { buf += '"'; k += 2; continue; }
          closed = true;
          k += 1;
          break;
        }
        buf += line[k];
        k += 1;
      }
      if (closed) {
        // хвост после закрывающей кавычки до разделителя добавляем как есть
        const end = line.indexOf(sep, k);
        value = buf + (end === -1 ? line.slice(k) : line.slice(k, end));
        i = end === -1 ? n + 1 : end + 1;
      } else {
        // незакрытая кавычка — читаем поле как обычное
        const end = line.indexOf(sep, i);
        value = end === -1 ? line.slice(i) : line.slice(i, end);
        i = end === -1 ? n + 1 : end + 1;
      }
    } else {
      const end = line.indexOf(sep, i);
      value = end === -1 ? line.slice(i) : line.slice(i, end);
      i = end === -1 ? n + 1 : end + 1;
    }
    fields.push(value);
    if (i > n) break;
  }
  return fields;
}

/** Строка-заголовок таблицы («слово;перевод;…» или «word;translation;…»). */
function isHeader(fields) {
  const a = normalizeText(fields[0]);
  const b = normalizeText(fields[1]);
  return (a === 'слово' || a === 'word') && (b === 'перевод' || b === 'translation');
}

// Нумерация и маркеры списка в начале строки: «1. », «12) », «- », «• », «* »
const LIST_MARKER = /^\s*(?:\d{1,4}[.)]\s+|[-–—•*]\s+)/;

/**
 * Разобрать одну строку. Возвращает поля слова или null, если строка не слово.
 * Обязательны слово и перевод; лишние поля после пятого игнорируются.
 */
export function parseLine(line) {
  let raw = String(line ?? '');
  if (!raw.includes(FIELD_SEP) && raw.includes('\t')) {
    // запасной вариант: таблица, скопированная из Excel/Google Таблиц
    raw = raw.split('\t').join(FIELD_SEP);
  }
  if (!raw.includes(FIELD_SEP)) return null;
  raw = raw.replace(LIST_MARKER, '');
  const f = splitFields(raw);
  const word = cleanText(f[0]);
  const translations = splitList(f[1] ?? '');
  if (!word || translations.length === 0) return null;
  if (isHeader(f)) return null;
  return {
    word,
    translations,
    transcription: cleanText(f[2]),
    categories: splitList(f[3] ?? ''),
    example: cleanText(f[4]),
  };
}

/**
 * Разобрать весь текст (вставка или содержимое файла).
 * Повторы одного слова внутри текста склеиваются: перевод — из последней строки,
 * категории объединяются, пустые поля дополняются.
 * @returns {{ items: object[], lines: number, empty: number, skipped: number, repeats: number }}
 *   lines — непустых строк, empty — пустых, skipped — строк-мусора,
 *   repeats — строк-повторов, склеенных с более ранней.
 */
export function parseText(text) {
  const src = String(text ?? '').replace(/^﻿/, '');
  const rows = src.split(/\r\n|\r|\n/);
  // хвостовой перевод строки не считаем пустой строкой
  if (rows.length && rows[rows.length - 1] === '') rows.pop();

  const items = [];
  const byKey = new Map();
  let empty = 0;
  let skipped = 0;
  let repeats = 0;

  for (const row of rows) {
    if (!row.trim()) { empty += 1; continue; }
    const item = parseLine(row);
    if (!item) { skipped += 1; continue; }
    const key = normalizeText(item.word);
    const prev = byKey.get(key);
    if (prev) {
      repeats += 1;
      prev.translations = item.translations;
      prev.categories = mergeLists(prev.categories, item.categories);
      if (item.transcription) prev.transcription = item.transcription;
      if (item.example) prev.example = item.example;
      continue;
    }
    byKey.set(key, item);
    items.push(item);
  }
  return { items, lines: rows.length - empty, empty, skipped, repeats };
}

/**
 * Превратить байты файла в текст: UTF-8 (с BOM или без), а если это не UTF-8 —
 * windows-1251 (так сохраняет CSV русский Excel).
 * @param {ArrayBuffer|Uint8Array} bytes
 */
export function decodeBytes(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1251').decode(buf);
  }
}

/**
 * Файл выгрузки Балаболки (бэкап или список для обмена), а не строки «слово ; перевод».
 * Смотрим и на содержимое: с Android список приходит как .txt.
 */
export function isJsonFile(name, text) {
  return /\.json$/i.test(String(name ?? '')) || /^\uFEFF?\s*\{/.test(String(text ?? ''));
}

/** Принимаем .txt, .csv и .json. */
export function isSupportedFile(name) {
  return /\.(txt|csv|json)$/i.test(String(name ?? ''));
}

/**
 * Превью: сколько распознано, сколько новых, сколько уже есть в словаре (в этом языке).
 * @param {object[]} existingWords
 * @param {object[]} items — из parseText
 * @param {string} lang
 */
export function previewImport(existingWords, items, lang) {
  const existing = new Set(existingWords.map(wordKey));
  let dups = 0;
  for (const it of items) if (existing.has(dupKey(it.word, lang))) dups += 1;
  return { recognized: items.length, fresh: items.length - dups, dups };
}

/**
 * Слить импорт со словарём. Исходный массив и слова в нём не меняются.
 * Новое слово создаётся через createWord. Для дубля (то же слово в том же языке):
 * перевод заменяется новым, категории добавляются, пустые транскрипция/пример
 * дополняются; статус, счётчики и даты не трогаем.
 * Общая категория (строка, можно несколько через запятую) добавляется ко всем словам импорта.
 * source ({ listId, version } — слова из списка для обмена): новые слова получают его;
 * у дубля из того же списка обновляется версия, слова из других источников не трогаем.
 * @returns {{ words: object[], added: number, updated: number }}
 */
export function mergeImport(existingWords, items, { lang, category = '', now = new Date(), source = null } = {}) {
  const common = splitList(category);
  const src = normalizeSource(source);
  const words = existingWords.slice();
  const index = new Map();
  words.forEach((w, i) => index.set(wordKey(w), i));
  let added = 0;
  let updated = 0;

  for (const it of items) {
    const key = dupKey(it.word, lang);
    const categories = mergeLists(it.categories, common);
    if (index.has(key)) {
      const i = index.get(key);
      const old = words[i];
      words[i] = {
        ...old,
        translations: it.translations.length ? it.translations.slice() : old.translations,
        categories: mergeLists(old.categories, categories),
        transcription: old.transcription || it.transcription || '',
        example: old.example || it.example || '',
        updatedAt: toIso(now),
      };
      if (src && old.source?.listId === src.listId) words[i].source = { ...src };
      updated += 1;
    } else {
      const w = createWord({ ...it, categories, lang, source: src }, now);
      index.set(key, words.length);
      words.push(w);
      added += 1;
    }
  }
  return { words, added, updated };
}

/** «1 слово», «3 слова», «21 слово», «11 слов». */
export function pluralWords(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} слово`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} слова`;
  return `${n} слов`;
}

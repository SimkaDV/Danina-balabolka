// Поделиться словами (вкладка «Выгрузка»): какие слова уходят, файл списка для обмена,
// приписка к сообщению. Чистые функции без DOM — их покрывают тесты (tests/share.test.js).
// Сам список — backup.makeShareList (формат balabolka-list), DOM — js/ui/export.js.

import { langName } from './langs.js';
import { filterWords, dayKey } from './srs.js';
import { plural } from './dict.js';
import { newId } from './model.js';
import { makeShareList } from './backup.js';

/** Сколько категорий называть в приписке, дальше — «и ещё N». */
const MAX_NAMED_CATS = 3;

/**
 * Слова, которые уйдут в файл: язык + категории (пусто — все), минус снятые галочки.
 * excluded — Set или массив id слов, которые не отправляем.
 */
export function pickShareWords(words, { lang = '', categories = [], excluded = [] } = {}) {
  const off = excluded instanceof Set ? excluded : new Set(excluded);
  return filterWords(words, { lang, categories }).filter((w) => !off.has(w.id));
}

/**
 * listId для файла. Если все слова пришли из одного списка (source.listId) — отправляем
 * его же id и версию: у получателя, у которого этот список уже есть, не будет дублей.
 * Иначе — новый словарь, версия 1.
 */
export function shareListMeta(words, makeId = newId) {
  const first = words[0]?.source;
  if (first?.listId && words.every((w) => w.source?.listId === first.listId)) {
    const version = Math.max(...words.map((w) => w.source.version || 1));
    return { listId: first.listId, listVersion: version };
  }
  return { listId: makeId(), listVersion: 1 };
}

/** Убрать из имени файла то, что запрещают файловые системы. */
function safePart(s) {
  return String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40);
}

/**
 * Имя файла: balabolka-en-Еда-2026-12-21.json (категория — только если выбрана одна).
 * ext — 'json' или 'txt' (Android не пускает .json в «Поделиться», тогда шлём .txt).
 */
export function shareFileName({ lang = '', categories = [] } = {}, now = new Date(), ext = 'json') {
  const parts = ['balabolka', lang && safePart(lang)];
  if (categories.length === 1) parts.push(safePart(categories[0]));
  parts.push(dayKey(now));
  return `${parts.filter(Boolean).join('-')}.${ext}`;
}

/** «Еда», «Дом» и ещё 2 */
function catList(categories) {
  const named = categories.slice(0, MAX_NAMED_CATS).map((c) => `«${c}»`);
  const rest = categories.length - named.length;
  const head = rest > 0 ? named.join(', ') : named.slice(0, -1).join(', ');
  if (rest > 0) return `${head} и ещё ${rest}`;
  return head ? `${head} и ${named[named.length - 1]}` : named[0];
}

/**
 * Приписка к сообщению:
 *   Лови слова для Балаболки: английский, категория «Еда» — 42 слова.
 *   Как добавить: Балаболка → Настройки → «Загрузить файл» → выбери этот файл.
 *   https://…
 * langs — коды языков в файле; url — адрес приложения (пусто — без ссылки).
 */
export function shareMessage({ count, langs = [], categories = [], url = '' }) {
  const what = [];
  if (langs.length) what.push(langs.map((c) => langName(c).toLowerCase()).join(', '));
  if (categories.length === 1) what.push(`категория «${categories[0]}»`);
  else if (categories.length > 1) what.push(`категории ${catList(categories)}`);
  const head = `Лови слова для Балаболки${what.length ? ': ' + what.join(', ') : ''}`
    + ` — ${count} ${plural(count, ['слово', 'слова', 'слов'])}.`;
  const lines = [head, 'Как добавить: Балаболка → Настройки → «Загрузить файл» → выбери этот файл.'];
  if (url) lines.push(url);
  return lines.join('\n');
}

/** Языки слов в порядке первого появления. */
export function wordLangs(words) {
  return [...new Set(words.map((w) => w.lang))];
}

/**
 * Всё для отправки: { list, json, name, message, count }.
 * opts: { lang, categories, excluded, url }; makeId — для тестов.
 */
export function buildShare(words, opts = {}, now = new Date(), makeId = newId) {
  const picked = pickShareWords(words, opts);
  const list = makeShareList(picked, now, shareListMeta(picked, makeId));
  return {
    list,
    json: JSON.stringify(list, null, 2),
    name: shareFileName(opts, now),
    count: picked.length,
    message: shareMessage({
      count: picked.length, langs: wordLangs(picked), categories: opts.categories || [], url: opts.url || '',
    }),
  };
}

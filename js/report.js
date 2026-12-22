// Сервисная выгрузка: отчёт тестера для разработчика. Собирается из слов, журнала ответов и
// usage.js. В файле только числа, названия категорий (их можно скрыть), сведения о телефоне
// и ответы на вопросы — без самих слов, переводов и примеров. Чистые функции без DOM;
// экран — js/ui/report.js.

import { countStatuses } from './usage.js';
import { dayKey, isDue } from './srs.js';

export const REPORT_FORMAT = 'balabolka-report';
export const REPORT_VERSION = 1;

/** Имя пользователя Telegram, которому шлют отчёты (без @). Пусто — кнопки «Открыть чат» нет. */
export const REPORT_TELEGRAM = 'danilaS_dev';

const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };

/** Подборки: категория + язык, сколько слов и сколько выучено. */
function categoryStats(words, hideNames) {
  const map = new Map();
  for (const w of words) {
    for (const name of w.categories || []) {
      const key = `${w.lang}|${name}`;
      if (!map.has(key)) map.set(key, { name, lang: w.lang, words: 0, learned: 0, hard: 0 });
      const c = map.get(key);
      c.words += 1;
      if (w.status === 'learned') c.learned += 1;
      if (w.hard) c.hard += 1;
    }
  }
  const list = [...map.values()].sort((a, b) => b.words - a.words);
  return hideNames ? list.map((c, i) => ({ ...c, name: `Категория ${i + 1}` })) : list;
}

/** Слова, пришедшие списками для обмена: по каждому списку — сколько и сколько выучено. */
function listStats(words) {
  const map = new Map();
  for (const w of words) {
    if (!w.source?.listId) continue;
    const key = `${w.source.listId}|${w.lang}`;
    if (!map.has(key)) map.set(key, { listId: w.source.listId, version: w.source.version, lang: w.lang, words: 0, learned: 0 });
    const l = map.get(key);
    l.words += 1;
    if (w.status === 'learned') l.learned += 1;
  }
  return [...map.values()].sort((a, b) => b.words - a.words);
}

function wordStats(words, tombstones, hideNames, now) {
  const byLang = countStatuses(words);
  const addedByDay = {};
  for (const w of words) {
    const c = byLang[w.lang];
    inc(c, 'total');
    c.due ??= 0;
    if (isDue(w, now)) c.due += 1;
    if (w.addedAt) inc((addedByDay[dayKey(w.addedAt)] ??= {}), w.lang);
  }
  return {
    total: words.length,
    deleted: tombstones.length,
    byLang,
    categories: categoryStats(words, hideNames),
    noCategory: words.filter((w) => !w.categories?.length).length,
    lists: listStats(words),
    addedByDay,
  };
}

/** Ответы: по языкам и по дням. firstCorrect / first — точность по первым попыткам. */
function answerStats(journal) {
  const byLang = {};
  const byDay = {};
  for (const e of journal) {
    const l = (byLang[e.lang] ??= { total: 0, first: 0, firstCorrect: 0, results: {}, modes: {}, directions: {} });
    const d = ((byDay[dayKey(e.at)] ??= {})[e.lang] ??= { total: 0, first: 0, firstCorrect: 0 });
    // Опечатка и «почти верно» в игре засчитываются как верный ответ
    const ok = e.result !== 'wrong' && e.result !== 'skip';
    for (const x of [l, d]) {
      x.total += 1;
      if (e.first) {
        x.first += 1;
        if (ok) x.firstCorrect += 1;
      }
    }
    inc(l.results, e.result);
    inc(l.modes, e.mode);
    inc(l.directions, e.dir);
  }
  return { total: journal.length, byLang, byDay };
}

/** Начало периода: первый запуск, но не позже первого ответа и первого слова (данные могли прийти из бэкапа). */
function periodStart(state, journal, usage, now) {
  const dates = [state.meta?.createdAt, usage.startedAt, journal[0]?.at, ...state.words.map((w) => w.addedAt)]
    .filter(Boolean).sort();
  return dates[0] ?? now.toISOString();
}

/**
 * Собрать отчёт.
 *   state, journal, usage — из store.js; device — сведения о телефоне (js/ui/device.js);
 *   feedback — { rating, problems, wishes }; hideNames — не класть названия категорий.
 */
export function makeReport({ state, journal, usage, device = null, feedback = {}, hideNames = false, now = new Date() }) {
  const days = Object.values(usage.days);
  const sum = (k) => days.reduce((n, d) => n + d[k], 0);
  return {
    format: REPORT_FORMAT,
    version: REPORT_VERSION,
    createdAt: now.toISOString(),
    deviceId: state.meta?.deviceId ?? null,
    period: { from: dayKey(periodStart(state, journal, usage, now)), to: dayKey(now) },
    feedback: {
      rating: feedback.rating || null,
      problems: String(feedback.problems ?? '').trim(),
      wishes: String(feedback.wishes ?? '').trim(),
    },
    words: wordStats(state.words, state.tombstones || [], hideNames, now),
    answers: answerStats(journal),
    usage: {
      // Заходы, время и игры считаются только с этой даты (раньше приложение их не записывало)
      since: dayKey(usage.startedAt),
      opens: sum('opens'),
      minutes: Math.round(sum('seconds') / 60),
      activeDays: days.filter((d) => d.opens).length,
      gamesStarted: sum('started'),
      gamesFinished: sum('finished'),
      byDay: usage.days,
      imports: usage.imports,
      errors: usage.errors,
    },
    settings: {
      newPerGame: state.settings?.newPerGame ?? null,
      backupReminderDays: state.settings?.backupReminderDays ?? null,
      lastBackupAt: state.meta?.lastBackupAt ?? null,
    },
    device,
  };
}

/** Имя файла: balabolka-report-1a2b3c4d-2026-12-22.json — разные тестеры не перезапишут друг друга. */
export function reportFileName(report) {
  const id = String(report.deviceId ?? '').replace(/[^\w]/g, '').slice(0, 8);
  return ['balabolka-report', id, report.period.to].filter(Boolean).join('-') + '.json';
}

const ruDay = (key) => key.split('-').reverse().join('.');

/** Сообщение к файлу: только что это и за какой период, остальное — в файле. */
export function reportMessage({ period: { from, to } }) {
  return `Тестовая выгрузка Балаболки за период ${from === to ? ruDay(to) : `${ruDay(from)} – ${ruDay(to)}`}`;
}

/** Ссылка на чат с готовым текстом. Файл в ссылку Telegram вложить нельзя — его прикрепляют отдельно. */
export function telegramLink(text, user = REPORT_TELEGRAM) {
  return user ? `https://t.me/${encodeURIComponent(user)}?text=${encodeURIComponent(text)}` : '';
}

/** Система и браузер по строке User-Agent. Не узнали — пустая строка (сама строка тоже есть в отчёте). */
export function parseUserAgent(ua = '') {
  const find = (rules) => {
    for (const [name, re] of rules) {
      const m = ua.match(re);
      if (m) return [name, (m[1] || '').replace(/_/g, '.')].filter(Boolean).join(' ');
    }
    return '';
  };
  // iPhone сообщает сайтам застывший номер системы (18.7 на iOS 27), а версия Safari – настоящая
  // и совпадает с версией iOS. Берём её, если она новее
  const ios = ua.match(/(?:iPhone|iPad|iPod).*? OS (\d+).*? Version\/([\d.]+)/);
  return {
    os: ios && parseInt(ios[2], 10) > Number(ios[1]) ? `iOS ${ios[2]}` : find([
      ['iOS', /(?:iPhone|iPad|iPod).*? OS ([\d_]+)/], ['Android', /Android ([\d.]+)/],
      ['Windows', /Windows NT ([\d.]+)/], ['macOS', /Mac OS X ([\d_.]+)/], ['Linux', /Linux/],
    ]),
    // Порядок важен: почти все браузеры называют себя ещё и Chrome, и Safari
    browser: find([
      ['Яндекс Браузер', /YaBrowser\/([\d.]+)/], ['Samsung Internet', /SamsungBrowser\/([\d.]+)/],
      ['MIUI Browser', /MiuiBrowser\/([\d.]+)/], ['Opera', /(?:OPR|OPiOS|OPT)\/([\d.]+)/],
      ['Edge', /Edg(?:A|iOS)?\/([\d.]+)/], ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/],
      ['Chrome', /(?:Chrome|CriOS)\/([\d.]+)/], ['Safari', /Version\/([\d.]+).*Safari/],
    ]),
  };
}

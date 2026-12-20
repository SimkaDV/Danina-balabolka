// Реестр языков — единственное место со сведениями о языке: названия, озвучка,
// спецсимволы, правила проверки ввода, промпт импорта, шрифт. Остальной код спрашивает
// язык через getLang(code) и не проверяет lang === '…'.
// Каждый язык — свой файл js/langs/<code>.js (так чаты по языкам не правят один файл);
// здесь — значения по умолчанию, сборка реестра и getLang. Чистый модуль: без DOM.
//
// Запись языка. Обязательные поля:
//   code          — код языка ('en'), он же lang у слова
//   name          — «Английский» (в словаре, на главной, в импорте)
//   short         — «EN» (метка направления «EN → RU»)
//   to            — «на английский» («Переведи на английский»)
//   write         — «Напиши по-английски» (задание в режиме ввода РУ → ИН)
//   speech        — язык голоса speechSynthesis ('en-US'); подходит и другой вариант того же языка
// Необязательные (значение по умолчанию — LANG_DEFAULTS):
//   enabled       — показывать ли язык в интерфейсе (false — заготовка, ещё не готов)
//   htmlLang      — атрибут lang у текста на этом языке ('zh-Hans' — для начертания иероглифов)
//   dir           — 'ltr' | 'rtl' (арабский): карточка, поле ввода, словарь
//   keys          — кнопки спецсимволов под полем ввода
//   normalize     — (s) → s: что считаем ТОЧНЫМ ответом сверх общих правил (например, арабский
//                   без огласовок). Получает уже нормализованную строку (регистр, пробелы…)
//   fold          — мягкое сравнение: строки, равные после fold, — «почти верно» с показом
//                   правильного (result 'accent'); null — такого правила нет
//   foldMarks     — (expected, answer) → что именно пропущено, уходит в check.marks; null — не уточняем
//   foldHints     — подпись к правильному ответу по marks; default — для остальных случаев.
//                   Общие marks 'apostrophe' и 'article' подписаны в game/check.js → COMMON_HINTS
//   articles      — артикли-приставки с разделителем: ['der ', 'die ', "l'", 'ال']
//   articleMissing — ответ без артикля, когда в слове он есть: 'almost' (почти верно) | 'correct'
//   typoMinLength — опечатку в 1 букву засчитываем, если правильный вариант не короче;
//                   null — опечатки не засчитываем (иероглифы)
//   input         — можно ли писать ответ на этом языке (ввод РУ → ИН). false — в режиме «ввод»
//                   только ИН → РУ, RU → ИН — в «Выборе из 4»
//   inputNote     — пояснение в настройке игры, почему писать на этом языке нельзя
//   extraAnswers  — (word) → [строки]: что ещё засчитываем при вводе РУ → ИН (пиньинь); null — ничего
//   transcription — { label, required, placeholder }: подпись поля, обязательна ли в импорте
//   promptExample — пример строки для промпта импорта
//   promptHint    — добавка к правилам промпта импорта
//   font          — { family, css }: запасной шрифт Google Fonts, грузится, только если в словаре
//                   есть слова на этом языке; null — хватает Onest
//   script        — регулярка письменности (/\p{Script=Han}/u): подсказать язык при импорте

import en from './langs/en.js';
import es from './langs/es.js';
import it from './langs/it.js';
import fr from './langs/fr.js';
import de from './langs/de.js';
import zh from './langs/zh.js';
import ar from './langs/ar.js';

export { stripSpanish, spanishMissedMarks } from './langs/es.js';
export { stripLatinDiacritics, APOSTROPHES } from './langs/helpers.js';

/** Порядок показа языков. */
const SOURCES = [en, es, it, fr, de, zh, ar];

export const REQUIRED_FIELDS = Object.freeze(['code', 'name', 'short', 'to', 'write', 'speech']);

export const LANG_DEFAULTS = Object.freeze({
  enabled: true,
  htmlLang: null, // null → code
  dir: 'ltr',
  keys: Object.freeze([]),
  normalize: null,
  fold: null,
  foldMarks: null,
  foldHints: Object.freeze({ default: 'правильно пишется' }),
  articles: Object.freeze([]),
  articleMissing: 'almost',
  typoMinLength: 5,
  input: true,
  inputNote: '',
  extraAnswers: null,
  transcription: Object.freeze({ label: 'IPA', required: false, placeholder: '' }),
  promptExample: '',
  promptHint: '',
  font: null,
  script: null,
});

/** Все поля записи (обязательные и с умолчаниями). */
export const LANG_FIELDS = Object.freeze([...REQUIRED_FIELDS, ...Object.keys(LANG_DEFAULTS)]);

const freezeArr = (a) => Object.freeze([...(a || [])]);

/** Собрать запись языка: значения по умолчанию + поля из файла языка. Неизменяемая. */
export function defineLang(src) {
  const l = { ...LANG_DEFAULTS, ...src };
  l.code = String(l.code ?? '').toLowerCase();
  l.htmlLang = l.htmlLang || l.code;
  l.keys = freezeArr(l.keys);
  l.articles = freezeArr(l.articles);
  l.foldHints = Object.freeze({ ...LANG_DEFAULTS.foldHints, ...src.foldHints });
  l.transcription = Object.freeze({ ...LANG_DEFAULTS.transcription, ...src.transcription });
  l.font = l.font ? Object.freeze({ ...l.font }) : null;
  return Object.freeze(l);
}

/** Проблемы записи языка (пустой массив — всё в порядке). Для тестов. */
export function validateLang(l) {
  const bad = [];
  for (const f of REQUIRED_FIELDS) if (f !== 'write' && !l[f]) bad.push(`${f}: обязательное поле`);
  for (const f of LANG_FIELDS) if (!(f in l)) bad.push(`${f}: нет поля`);
  if (l.dir !== 'ltr' && l.dir !== 'rtl') bad.push('dir: ltr | rtl');
  if (!Array.isArray(l.keys)) bad.push('keys: массив');
  if (!Array.isArray(l.articles)) bad.push('articles: массив');
  if (!['almost', 'correct'].includes(l.articleMissing)) bad.push('articleMissing: almost | correct');
  for (const f of ['normalize', 'fold', 'foldMarks', 'extraAnswers']) {
    if (l[f] !== null && typeof l[f] !== 'function') bad.push(`${f}: функция или null`);
  }
  if (typeof l.foldHints?.default !== 'string') bad.push('foldHints.default: строка');
  if (l.typoMinLength !== null && !(Number.isInteger(l.typoMinLength) && l.typoMinLength > 0)) {
    bad.push('typoMinLength: число > 0 или null');
  }
  if (typeof l.input !== 'boolean') bad.push('input: true | false');
  if (!l.input && !l.inputNote) bad.push('inputNote: нужно пояснение, раз input: false');
  if (typeof l.transcription?.label !== 'string') bad.push('transcription.label: строка');
  if (l.font && !(l.font.family && /^https:\/\/fonts\.googleapis\.com\//.test(l.font.css))) {
    bad.push('font: { family, css } с fonts.googleapis.com');
  }
  if (l.script !== null && !(l.script instanceof RegExp)) bad.push('script: RegExp или null');
  return bad;
}

/** Все записи, включая выключенные заготовки: { code: запись }. */
export const ALL_LANGS = Object.freeze(Object.fromEntries(SOURCES.map((s) => {
  const l = defineLang(s);
  return [l.code, l];
})));

/** Включённые языки — те, что видны в интерфейсе. */
export const LANG_REGISTRY = Object.freeze(Object.fromEntries(
  Object.entries(ALL_LANGS).filter(([, l]) => l.enabled),
));

/** Коды включённых языков в порядке показа. */
export const LANG_CODES = Object.freeze(Object.keys(LANG_REGISTRY));

/** Есть ли язык в реестре и включён ли он. */
export function isKnownLang(code) {
  return Object.prototype.hasOwnProperty.call(LANG_REGISTRY, code);
}

const fallbackCache = new Map();

/**
 * Запись языка. Выключенная заготовка тоже отдаётся (слова на нём могли прийти из чужого
 * списка). Для кода не из реестра — безопасная запись по умолчанию: имя и метка — сам код,
 * без спецсимволов и мягкого сравнения.
 */
export function getLang(code) {
  const c = String(code ?? '').toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ALL_LANGS, c)) return ALL_LANGS[c];
  if (!fallbackCache.has(c)) {
    fallbackCache.set(c, defineLang({
      enabled: false,
      code: c,
      name: c,
      short: c.toUpperCase(),
      to: `на ${c}`,
      write: null,
      speech: c,
    }));
  }
  return fallbackCache.get(c);
}

/** Название языка («Английский»); для неизвестного кода — сам код. */
export function langName(code) {
  return getLang(code).name;
}

/** Атрибуты для текста на языке слова: { lang, dir }. Для 'ru' — русский слева направо. */
export function langAttrs(code) {
  if (code === 'ru') return { lang: 'ru', dir: 'ltr' };
  const l = getLang(code);
  return { lang: l.htmlLang, dir: l.dir };
}

/** Можно ли писать ответ на этом языке (ввод РУ → ИН). */
export function canTypeLang(code) {
  return getLang(code).input !== false;
}

/**
 * Угадать язык текста по письменности (только языки с полем script).
 * Возвращает код, если больше половины слов-строк на этой письменности, иначе null.
 */
export function detectScript(lines) {
  const list = (lines || []).map(String).filter(Boolean);
  if (!list.length) return null;
  for (const l of Object.values(LANG_REGISTRY)) {
    if (!l.script) continue;
    const hits = list.filter((s) => l.script.test(s)).length;
    if (hits * 2 > list.length) return l.code;
  }
  return null;
}

/** Подпись поля транскрипции: «Транскрипция» для IPA, иначе своя («Пиньинь»). */
export function transcriptionLabel(code) {
  const t = getLang(code).transcription;
  return t.label === 'IPA' ? 'Транскрипция' : t.label;
}

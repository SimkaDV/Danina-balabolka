// Реестр языков — единственное место со сведениями о языке: названия, озвучка,
// спецсимволы, правила проверки ввода. Остальной код спрашивает язык через getLang(code).
// Чистый модуль: без DOM и без импортов.
//
// Запись языка:
//   code          — код языка ('en'), он же lang у слова
//   name          — «Английский» (в словаре, на главной, в импорте)
//   short         — «EN» (метка направления «EN → RU»)
//   to            — «на английский» («Переведи на английский»)
//   write         — «Напиши по-английски» (задание в режиме ввода РУ → ИН)
//   speech        — язык голоса speechSynthesis ('en-US')
//   dir           — 'ltr' | 'rtl' (для арабского)
//   keys          — кнопки спецсимволов под полем ввода
//   fold          — мягкое сравнение: строки, равные после fold, — «почти верно» с показом
//                   правильного (result 'accent'); null — такого правила нет
//   foldKind      — как называть то, что прощает fold: 'accent' (ударения), позже умлауты, огласовки…
//   foldMarks     — (expected, answer) → что именно пропущено, уходит в check.marks; null — не уточняем
//   foldHints     — подпись к правильному ответу по marks; default — для остальных случаев
//   typoMinLength — опечатку в 1 букву засчитываем, если правильный вариант не короче;
//                   null — опечатки не засчитываем (иероглифы)
//   input         — доступен ли режим «ввод» РУ → ИН
//   transcription — 'IPA' | 'pinyin' | …: подпись поля и подсказка в промпте
//   promptHint    — добавка к промпту импорта для этого языка
//   font          — запасной шрифт, если в Onest нет знаков; null — не нужен

const SPANISH_MARKS = 'áéíóúüñ';
const SPANISH_PLAIN = 'aeiouun';

/** Убрать испанские диакритики: á é í ó ú ü → a e i o u u, ñ → n. Кириллицу не трогает. */
export function stripSpanish(s) {
  return String(s ?? '').replace(/[áéíóúüñ]/g, (c) => SPANISH_PLAIN[SPANISH_MARKS.indexOf(c)]);
}

/**
 * Какие испанские знаки пропущены (строки равны после stripSpanish):
 * 'stress' — только ударения (á é í ó ú), 'letters' — только буквы ñ / ü, 'both' — и то и другое.
 */
export function spanishMissedMarks(expected, answer) {
  const e = [...String(expected)];
  const a = [...String(answer)];
  let stress = false;
  let letters = false;
  e.forEach((c, i) => {
    if (c === a[i]) return;
    if (c === 'ñ' || c === 'ü') letters = true;
    else if ('áéíóú'.includes(c)) stress = true;
  });
  if (stress && letters) return 'both';
  return letters ? 'letters' : 'stress';
}

const DEFAULT_HINTS = Object.freeze({ default: 'правильно пишется' });

export const LANG_REGISTRY = Object.freeze({
  en: Object.freeze({
    code: 'en',
    name: 'Английский',
    short: 'EN',
    to: 'на английский',
    write: 'Напиши по-английски',
    speech: 'en-US',
    dir: 'ltr',
    keys: Object.freeze([]),
    fold: null,
    foldKind: null,
    foldMarks: null,
    foldHints: DEFAULT_HINTS,
    typoMinLength: 5,
    input: true,
    transcription: 'IPA',
    promptHint: '',
    font: null,
  }),
  es: Object.freeze({
    code: 'es',
    name: 'Испанский',
    short: 'ES',
    to: 'на испанский',
    write: 'Напиши по-испански',
    speech: 'es-ES',
    dir: 'ltr',
    keys: Object.freeze(['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡']),
    fold: stripSpanish,
    foldKind: 'accent',
    foldMarks: spanishMissedMarks,
    foldHints: Object.freeze({ stress: 'правильно с ударением', default: 'правильно пишется' }),
    typoMinLength: 5,
    input: true,
    transcription: 'IPA',
    promptHint: '',
    font: null,
  }),
});

/** Коды языков в порядке показа. */
export const LANG_CODES = Object.freeze(Object.keys(LANG_REGISTRY));

/** Есть ли язык в реестре. */
export function isKnownLang(code) {
  return Object.prototype.hasOwnProperty.call(LANG_REGISTRY, code);
}

const fallbackCache = new Map();

/**
 * Запись языка. Для кода не из реестра (например, слова из чужого списка) — безопасная
 * запись по умолчанию: имя и метка — сам код, без спецсимволов и мягкого сравнения.
 */
export function getLang(code) {
  if (isKnownLang(code)) return LANG_REGISTRY[code];
  const c = String(code ?? '').toLowerCase();
  if (!fallbackCache.has(c)) {
    fallbackCache.set(c, Object.freeze({
      code: c,
      name: c,
      short: c.toUpperCase(),
      to: `на ${c}`,
      write: null,
      speech: c,
      dir: 'ltr',
      keys: Object.freeze([]),
      fold: null,
      foldKind: null,
      foldMarks: null,
      foldHints: DEFAULT_HINTS,
      typoMinLength: 5,
      input: true,
      transcription: 'IPA',
      promptHint: '',
      font: null,
    }));
  }
  return fallbackCache.get(c);
}

/** Название языка («Английский»); для неизвестного кода — сам код. */
export function langName(code) {
  return getLang(code).name;
}

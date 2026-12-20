// Проверка ответа в режиме «ввод». Чистые функции, без DOM.
//
// checkAnswer(input, word, dir) → { result, expected, matched, marks? }
//   result:   'correct' | 'typo' | 'accent' | 'wrong'  ('accent' — «почти верно», засчитано)
//   expected: что показать как правильный ответ (все переводы через запятую или слово)
//   matched:  с каким вариантом совпал ответ (в исходном написании) или null
//   marks:    что именно пропущено при 'accent': 'apostrophe' | 'article' | marks языка (foldMarks)
//
// Правила:
// - Игнорируются регистр, ё/е, лишние и крайние пробелы, пунктуация по краям
//   (в том числе ¿ ¡ в начале и . ! ? в конце). Любой апостроф (’ ‘ ʼ `) — это ',
//   пробелы вокруг апострофа не важны: «l' ami» = «l'ami».
// - ИН → РУ: засчитывается любой из переводов. РУ → ИН: проверяется иностранное слово;
//   варианты написания через «/» («colour / color») — любой из них.
//   Пояснение в скобках необязательно: «брать (с собой)» засчитывает и «брать».
// - Дальше — только для ответа на иностранном языке (РУ → ИН), по записи языка в реестре:
//   normalize — точный ответ (например, без огласовок); extraAnswers — что ещё засчитываем;
//   пропущенный апостроф («dont») — 'accent' с marks 'apostrophe';
//   пропущенный артикль — 'accent' с marks 'article' (или верно, если articleMissing: 'correct');
//   другой артикль («la livre» вместо «le livre») — неверно, опечаткой не считается;
//   fold — 'accent' (у испанского — без ударений, ñ → n).
// - Опечатка: расстояние Дамерау — Левенштейна ≤ 1 и правильный вариант не короче
//   typoMinLength языка (en, es — 5; null — опечаток нет) — 'typo': засчитано с подсказкой.
// Строки сравниваются целиком, поэтому то же годится и для ответов из нескольких слов.

import { DIR } from './options.js';
import { getLang, stripSpanish, spanishMissedMarks, APOSTROPHES } from '../langs.js';

export const CHECK = Object.freeze({
  CORRECT: 'correct',
  TYPO: 'typo',
  ACCENT: 'accent',
  WRONG: 'wrong',
});

/** Порог опечатки по умолчанию (у каждого языка свой — langs.js → typoMinLength). */
export const TYPO_MIN_LENGTH = 5;

/** Засчитано ли как верный ответ (для статусов слова). */
export const isAccepted = (result) => result !== CHECK.WRONG;

// Пунктуация по краям строки: ¿¡ в начале, .!?… в конце, кавычки и скобки вокруг.
const EDGE_PUNCT = /^[\s¿¡.,!?;:…"'«»“”„()\-–—]+|[\s¿¡.,!?;:…"'«»“”„()\-–—]+$/g;

/** Подписи общих marks (у языка можно переопределить в foldHints). */
export const COMMON_HINTS = Object.freeze({
  apostrophe: 'правильно с апострофом',
  article: 'правильно с артиклем',
});

/** Нормализация ответа: регистр, ё/е, апострофы, пробелы, пунктуация по краям. */
export function normalizeAnswer(s) {
  return String(s ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(APOSTROPHES, "'")
    .replace(/\s*'\s*/g, "'")
    .replace(EDGE_PUNCT, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Убрать испанские диакритики — для обратной совместимости; правило живёт в реестре языков. */
export const stripAccents = stripSpanish;

/** Что пропущено в испанском ответе ('stress' | 'letters' | 'both'). См. langs.js. */
export const missedMarks = spanishMissedMarks;

/** Расстояние Дамерау — Левенштейна (оптимальное выравнивание строк). */
export function damerauLevenshtein(a, b) {
  const s = [...a];
  const t = [...b];
  const n = s.length;
  const m = t.length;
  if (!n) return m;
  if (!m) return n;
  const d = Array.from({ length: n + 1 }, (_, i) => {
    const row = new Array(m + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= m; j += 1) d[0][j] = j;
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[n][m];
}

/** Варианты написания слова через «/»: «colour / color» → ['colour', 'color']. */
export function wordVariants(word) {
  return String(word ?? '').split('/').map((x) => x.trim()).filter(Boolean);
}

/**
 * Правильные варианты для направления: [{ text, keys }] — исходное написание и формы для сравнения.
 * РУ → ИН: варианты слова через «/» и extraAnswers языка; формы — после normalize языка.
 */
export function expectedVariants(word, dir, lang = getLang(word.lang)) {
  const foreign = dir === DIR.FROM_RU;
  const norm = foreign && lang.normalize ? (t) => lang.normalize(normalizeAnswer(t)) : normalizeAnswer;
  const list = foreign
    ? [...wordVariants(word.word), ...((lang.extraAnswers && lang.extraAnswers(word)) || [])]
    : word.translations;
  return list.map((text) => {
    const keys = new Set([norm(text)]);
    const noNotes = norm(String(text).replace(/\([^)]*\)/g, ' '));
    if (noNotes) keys.add(noNotes);
    return { text, keys: [...keys].filter(Boolean) };
  }).filter((v) => v.keys.length);
}

/** Текст правильного ответа для показа. */
export function expectedText(word, dir) {
  return dir === DIR.FROM_RU ? word.word : word.translations.join(', ');
}

/** Отделить артикль: { article, rest } (article — '' если его нет). articles — из записи языка. */
export function splitArticle(s, articles) {
  for (const a of articles) {
    // Артикль сравниваем без normalizeAnswer: та срезала бы апостроф в конце («l'»)
    const art = String(a).normalize('NFC').toLowerCase().replace(APOSTROPHES, "'").trim() + (/\s$/.test(a) ? ' ' : '');
    if (art.trim() && s.startsWith(art) && s.length > art.length) {
      return { article: art.trim(), rest: s.slice(art.length).trim() };
    }
  }
  return { article: '', rest: s };
}

const noApostrophe = (s) => s.replace(/['\s]/g, '');

/**
 * Проверить ответ.
 *   checkAnswer('cancion', word, DIR.FROM_RU) → { result: 'accent', expected: 'canción', matched: 'canción' }
 * lang — запись языка (по умолчанию из реестра по word.lang; в тестах можно подставить свою).
 */
export function checkAnswer(input, word, dir, lang = getLang(word.lang)) {
  const expected = expectedText(word, dir);
  const wrong = { result: CHECK.WRONG, expected, matched: null };
  // Правила языка — только для ответа на этом языке (РУ → ИН).
  // Ответ по-русски (ИН → РУ) сравниваем по русским правилам: опечатки с порогом по умолчанию.
  const foreign = dir === DIR.FROM_RU;
  const base = normalizeAnswer(input);
  const answer = foreign && lang.normalize ? lang.normalize(base) : base;
  if (!answer) return wrong;

  const variants = expectedVariants(word, dir, lang);
  const accents = foreign && typeof lang.fold === 'function';
  const fold = accents ? lang.fold : (s) => s;
  const typoMin = foreign ? lang.typoMinLength : TYPO_MIN_LENGTH;
  const hit = (result, v, marks) => (marks
    ? { result, expected, matched: v.text, marks }
    : { result, expected, matched: v.text });

  for (const v of variants) if (v.keys.includes(answer)) return hit(CHECK.CORRECT, v);
  if (!foreign) return typoCheck();

  // Апостроф пропущен или заменён пробелом: «dont» для «don't», «l ami» для «l'ami».
  for (const v of variants) {
    if (v.keys.some((k) => k.includes("'") && noApostrophe(k) === noApostrophe(answer))) {
      return hit(CHECK.ACCENT, v, 'apostrophe');
    }
  }

  // Артикли: пропущен — почти верно (или верно); лишний при слове без артикля — верно;
  // другой артикль — неверно, без опечатки.
  let wrongArticle = false;
  if (lang.articles.length) {
    const ans = splitArticle(answer, lang.articles);
    for (const v of variants) {
      for (const k of v.keys) {
        const exp = splitArticle(k, lang.articles);
        if (exp.article && !ans.article && fold(ans.rest) === fold(exp.rest)) {
          if (lang.articleMissing === 'correct' && ans.rest === exp.rest) return hit(CHECK.CORRECT, v);
          return hit(CHECK.ACCENT, v, 'article');
        }
        if (!exp.article && ans.article && ans.rest === exp.rest) return hit(CHECK.CORRECT, v);
        if (exp.article && ans.article && ans.article !== exp.article
          && fold(ans.rest) === fold(exp.rest)) wrongArticle = true;
      }
    }
  }
  if (wrongArticle) return wrong;

  if (accents) {
    for (const v of variants) {
      const k = v.keys.find((x) => fold(x) === fold(answer));
      if (k) return hit(CHECK.ACCENT, v, lang.foldMarks ? lang.foldMarks(k, answer) : undefined);
    }
  }
  return typoCheck();

  function typoCheck() {
    if (typoMin == null) return wrong;
    for (const v of variants) {
      const ok = v.keys.some((k) => [...k].length >= typoMin
        && damerauLevenshtein(fold(k), fold(answer)) <= 1);
      if (ok) return hit(CHECK.TYPO, v);
    }
    return wrong;
  }
}

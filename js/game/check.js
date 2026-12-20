// Проверка ответа в режиме «ввод». Чистые функции, без DOM.
//
// checkAnswer(input, word, dir) → { result, expected, matched }
//   result:   'correct' | 'typo' | 'accent' | 'wrong'
//   expected: что показать как правильный ответ (все переводы через запятую или слово)
//   matched:  с каким вариантом совпал ответ (в исходном написании) или null
//
// Правила:
// - Игнорируются регистр, ё/е, лишние и крайние пробелы, пунктуация по краям
//   (в том числе ¿ ¡ в начале и . ! ? в конце).
// - ИН → РУ: засчитывается любой из переводов. РУ → ИН: проверяется иностранное слово.
//   Пояснение в скобках необязательно: «брать (с собой)» засчитывает и «брать».
// - Мягкое сравнение языка (langs.js → fold; у испанского — без ударений, ñ → n) — 'accent':
//   засчитано, показываем правильное. Только для ответа на иностранном языке (РУ → ИН).
// - Опечатка: расстояние Дамерау — Левенштейна ≤ 1 и правильный вариант не короче
//   typoMinLength языка (en, es — 5) — 'typo': засчитано с подсказкой правильного написания.
// Строки сравниваются целиком, поэтому то же годится и для ответов из нескольких слов.

import { DIR } from './options.js';
import { getLang, stripSpanish, spanishMissedMarks } from '../langs.js';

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

/** Нормализация ответа: регистр, ё/е, пробелы, пунктуация по краям. */
export function normalizeAnswer(s) {
  return String(s ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ё/g, 'е')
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

/** Правильные варианты для направления: [{ text, keys }] — исходное написание и формы для сравнения. */
export function expectedVariants(word, dir) {
  const list = dir === DIR.FROM_RU ? [word.word] : word.translations;
  return list.map((text) => {
    const keys = new Set([normalizeAnswer(text)]);
    const noNotes = normalizeAnswer(String(text).replace(/\([^)]*\)/g, ' '));
    if (noNotes) keys.add(noNotes);
    return { text, keys: [...keys].filter(Boolean) };
  }).filter((v) => v.keys.length);
}

/** Текст правильного ответа для показа. */
export function expectedText(word, dir) {
  return dir === DIR.FROM_RU ? word.word : word.translations.join(', ');
}

/**
 * Проверить ответ.
 *   checkAnswer('cancion', word, DIR.FROM_RU) → { result: 'accent', expected: 'canción', matched: 'canción' }
 */
export function checkAnswer(input, word, dir) {
  const expected = expectedText(word, dir);
  const answer = normalizeAnswer(input);
  const wrong = { result: CHECK.WRONG, expected, matched: null };
  if (!answer) return wrong;

  const variants = expectedVariants(word, dir);
  // Мягкое сравнение языка — только для ответа на этом языке (РУ → ИН).
  // Ответ по-русски (ИН → РУ) сравниваем по русским правилам: опечатки с порогом по умолчанию.
  const foreign = dir === DIR.FROM_RU;
  const lang = getLang(word.lang);
  const accents = foreign && typeof lang.fold === 'function';
  const fold = accents ? lang.fold : (s) => s;
  const typoMin = foreign ? lang.typoMinLength : TYPO_MIN_LENGTH;
  const hit = (result, v) => ({ result, expected, matched: v.text });

  for (const v of variants) if (v.keys.includes(answer)) return hit(CHECK.CORRECT, v);
  if (accents) {
    for (const v of variants) {
      const k = v.keys.find((x) => fold(x) === fold(answer));
      if (k) {
        const r = hit(CHECK.ACCENT, v);
        return lang.foldMarks ? { ...r, marks: lang.foldMarks(k, answer) } : r;
      }
    }
  }
  if (typoMin == null) return wrong;
  for (const v of variants) {
    const ok = v.keys.some((k) => [...k].length >= typoMin
      && damerauLevenshtein(fold(k), fold(answer)) <= 1);
    if (ok) return hit(CHECK.TYPO, v);
  }
  return wrong;
}

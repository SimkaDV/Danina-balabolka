// Варианты ответа для режима «выбор из 4». Чистые функции, без DOM.
//
// Неправильные варианты: сначала слова из той же категории, потом из того же языка.
// Без дублей по тексту (normalizeText), без синонимов: слово, у которого есть общий
// перевод с загаданным, в варианты не берём — иначе верных ответов было бы два.

import { normalizeText } from '../model.js';

/** Направление карточки. */
export const DIR = Object.freeze({
  TO_RU: 'to-ru',     // ИН → РУ: показываем слово, выбираем перевод
  FROM_RU: 'from-ru', // РУ → ИН: показываем перевод, выбираем слово
});

export const OPTION_COUNT = 4;

/** Что показываем на карточке (вопрос). */
export function promptText(word, dir) {
  return dir === DIR.FROM_RU ? word.translations.join(', ') : word.word;
}

/** Текст варианта ответа: полный перевод (ИН → РУ) или слово (РУ → ИН). */
export function answerText(word, dir) {
  return dir === DIR.FROM_RU ? word.word : word.translations.join(', ');
}

/** Перемешать копию массива (Фишер — Йетс). rng() → [0, 1). */
export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Собрать варианты.
 *   buildOptions(target, pool, dir, { count, rng })
 * - pool: слова, из которых берём неправильные варианты (обычно весь словарь)
 * Возвращает [{ id, text, correct }] в случайном порядке; ровно один correct.
 * Если подходящих слов мало, вариантов будет меньше count.
 */
export function buildOptions(target, pool, dir, { count = OPTION_COUNT, rng = Math.random } = {}) {
  const targetTrans = new Set(target.translations.map(normalizeText));
  const seen = new Set([normalizeText(answerText(target, dir))]);
  const targetCats = new Set(target.categories || []);

  const sameCat = [];
  const sameLang = [];
  for (const w of pool) {
    if (w.id === target.id || w.lang !== target.lang) continue;
    if (normalizeText(w.word) === normalizeText(target.word)) continue;
    if (w.translations.some((t) => targetTrans.has(normalizeText(t)))) continue;
    if ((w.categories || []).some((c) => targetCats.has(c))) sameCat.push(w);
    else sameLang.push(w);
  }

  const distractors = [];
  for (const w of [...shuffle(sameCat, rng), ...shuffle(sameLang, rng)]) {
    if (distractors.length >= count - 1) break;
    const text = answerText(w, dir);
    const key = normalizeText(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    distractors.push({ id: w.id, text, correct: false });
  }

  return shuffle([{ id: target.id, text: answerText(target, dir), correct: true }, ...distractors], rng);
}

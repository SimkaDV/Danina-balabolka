// Немецкий. Поля записи и значения по умолчанию — js/langs.js. Нюансы — docs/ROADMAP.md, этап 1.
//
// «Почти верно» (fold): без умлаутов (Madchen), с заменой ae/oe/ue (Maedchen) и ss вместо ß
// (Strasse). Все три формы сводятся к одной: ä/ae → a, ö/oe → o, ü/ue → u, ß → ss.
// Сравнение мягкое с обеих сторон, поэтому слова с настоящими ae/oe/ue (Feuer, aktuell) не
// ломаются: правильный ответ остаётся верным, а пропуск этой «e» — почти верно, как опечатка.
// Существительные хранятся с артиклем (der Hund): без артикля — почти верно, другой — ошибка.

import { stripLatinDiacritics } from './helpers.js';

/** Немецкое слово без умлаутов и ß: ä/ae → a, ö/oe → o, ü/ue → u, ß → ss (и é → e и т. п.). */
export function foldGerman(s) {
  return stripLatinDiacritics(String(s ?? '').toLowerCase().replace(/ß/g, 'ss'))
    .replace(/([aou])e/g, '$1');
}

/**
 * Что пропущено в немецком ответе (строки равны после foldGerman):
 * 'umlaut' — умлауты (ä ö ü), 'eszett' — ß, 'both' — и то и другое,
 * 'default' — в слове нет ни умлаута, ни ß (например, «Feur» вместо «Feuer»).
 */
export function germanMissedMarks(expected, answer) {
  const e = String(expected).toLowerCase();
  const a = String(answer).toLowerCase();
  const umlaut = [...'äöü'].some((c) => e.split(c).length > a.split(c).length);
  const eszett = e.split('ß').length > a.split('ß').length;
  if (umlaut && eszett) return 'both';
  if (umlaut) return 'umlaut';
  return eszett ? 'eszett' : 'default';
}

export default {
  code: 'de',
  name: 'Немецкий',
  short: 'DE',
  to: 'на немецкий',
  write: 'Напиши по-немецки',
  speech: 'de-DE',
  keys: ['ä', 'ö', 'ü', 'ß'],
  fold: foldGerman,
  foldMarks: germanMissedMarks,
  foldHints: {
    umlaut: 'правильно с умлаутом',
    eszett: 'правильно с ß',
    both: 'правильно с умлаутом и ß',
    default: 'правильно пишется',
  },
  articles: ['der ', 'die ', 'das ', 'ein ', 'eine '],
  promptExample: 'der Apfel ; яблоко ; [ˈapfl̩] ; Еда ; Ich esse jeden Tag einen Apfel (Pl. die Äpfel).',
  promptHint: 'существительные — с определённым артиклем der / die / das и с большой буквы (der Hund), без формы множественного числа в поле слова (её можно дать в примере)\nглаголы — в инфинитиве (gehen), прилагательные — в краткой форме (schön)',
};

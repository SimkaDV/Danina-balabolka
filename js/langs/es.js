// Испанский. Поля записи и значения по умолчанию — js/langs.js.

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

export default {
  code: 'es',
  name: 'Испанский',
  short: 'ES',
  to: 'на испанский',
  write: 'Напиши по-испански',
  speech: 'es-ES',
  keys: ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'],
  fold: stripSpanish,
  foldMarks: spanishMissedMarks,
  foldHints: { stress: 'правильно с ударением', default: 'правильно пишется' },
  promptExample: 'manzana ; яблоко ; [manˈθana] ; Еда ; Como una manzana cada día.',
};

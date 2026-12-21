// Итальянский. Поля записи и значения по умолчанию — js/langs.js. Нюансы — docs/ROADMAP.md, этап 1.
//
// - Ударения (à è é ì ò ù): ответ без них или с другим знаком — «почти верно» с показом правильного.
// - Артикли: слово хранится с артиклем («il libro», «l'amico»). Без артикля — почти верно,
//   другой артикль — ошибка (это делает общий код game/check.js по полю articles).
// - Апострофы (l'amico, un'idea, dell'acqua): любой вид апострофа и пробел вокруг него — общий код.

import { stripLatinDiacritics } from './helpers.js';

const ACCENTED = /[àèéìíòóùú]/;

/**
 * Что не так с ударением (строки равны после stripLatinDiacritics):
 * 'stress' — знака ударения нет («citta» вместо «città»),
 * 'accentKind' — знак есть, но другой («perchè» вместо «perché»).
 */
export function italianMissedMarks(expected, answer) {
  const e = [...String(expected)];
  const a = [...String(answer)];
  let missing = false;
  e.forEach((c, i) => {
    if (c === a[i] || !ACCENTED.test(c)) return;
    if (ACCENTED.test(a[i] ?? '')) return;
    missing = true;
  });
  return missing ? 'stress' : 'accentKind';
}

export default {
  enabled: true,
  code: 'it',
  name: 'Итальянский',
  short: 'IT',
  to: 'на итальянский',
  write: 'Напиши по-итальянски',
  speech: 'it-IT',
  keys: ['à', 'è', 'é', 'ì', 'ò', 'ù'],
  fold: stripLatinDiacritics,
  foldMarks: italianMissedMarks,
  foldHints: {
    stress: 'правильно с ударением',
    accentKind: 'правильно с другим знаком ударения',
    default: 'правильно с ударением',
  },
  // Длинные раньше коротких: «uno » и «una » не путаются с «un », «gli » — с «i ».
  articles: ['il ', 'lo ', 'la ', 'gli ', 'i ', 'le ', "l'", 'uno ', 'una ', 'un ', "un'"],
  articleMissing: 'almost',
  promptExample: 'la mela ; яблоко ; [la ˈmeːla] ; Еда ; Mangio una mela ogni giorno.',
  promptHint: [
    'существительные — с определённым артиклем: il libro, lo studente, la casa, l\'amico, i giorni, gli occhi, le mani',
    'перед гласной артикль — с апострофом без пробела: l\'acqua, l\'idea',
    'ударения пиши как в словаре: città, perché, università',
    'прилагательные — в мужском роде единственного числа, глаголы — в инфинитиве',
  ].join('\n'),
};

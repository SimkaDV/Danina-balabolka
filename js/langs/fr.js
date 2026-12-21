// Французский. Поля записи и значения по умолчанию — js/langs.js.
// Апострофы (l', j', c'est, qu') и артикли разбирает общий код — game/check.js.
import { stripLatinDiacritics } from './helpers.js';

const LIGATURES = { œ: 'oe', Œ: 'OE', æ: 'ae', Æ: 'AE' };
const expandLigatures = (s) => String(s ?? '').replace(/[œŒæÆ]/g, (c) => LIGATURES[c]);

/** Французское «без знаков»: é è ê ë à â ç î ï ô ù û ü ÿ → буква без знака, œ → oe, æ → ae. */
export function foldFrench(s) {
  return stripLatinDiacritics(expandLigatures(s));
}

/**
 * Что пропущено во французском ответе (строки равны после foldFrench):
 * 'ligature' — только œ / æ написаны двумя буквами, 'marks' — только диакритика, 'both' — и то и другое.
 */
export function frenchMissedMarks(expected, answer) {
  const count = (s) => (String(s).match(/[œæ]/gi) || []).length;
  const ligature = count(answer) < count(expected);
  const marks = expandLigatures(expected) !== expandLigatures(answer);
  if (ligature && marks) return 'both';
  return ligature ? 'ligature' : 'marks';
}

export default {
  code: 'fr',
  name: 'Французский',
  short: 'FR',
  to: 'на французский',
  write: 'Напиши по-французски',
  speech: 'fr-FR',
  keys: ['é', 'è', 'ê', 'ë', 'à', 'â', 'ç', 'î', 'ï', 'ô', 'ù', 'û', 'ü', 'œ'],
  fold: foldFrench,
  foldMarks: frenchMissedMarks,
  foldHints: {
    marks: 'правильно со знаками',
    ligature: 'правильно с œ',
    default: 'правильно со знаками',
  },
  articles: ['le ', 'la ', 'les ', "l'", 'un ', 'une ', 'des '],
  articleMissing: 'almost',
  promptHint: 'существительные — с определённым артиклем: le, la, l\' (перед гласной и немой h), les — например: la maison, l\'école, le cœur\n'
    + 'глаголы — в инфинитиве, прилагательные — в мужском роде единственного числа',
  promptExample: 'la pomme ; яблоко ; [la pɔm] ; Еда ; Je mange une pomme chaque jour.',
};

// Общие помощники для записей языков (js/langs/<code>.js). Чистые функции, без DOM.

/** Все варианты апострофа, которые ставят клавиатуры: ’ ‘ ʼ ` ´ ′ → ' */
export const APOSTROPHES = /[’‘ʼ`´′]/g;

/**
 * Убрать диакритику у латинских букв (é → e, ü → u, ç → c, ñ → n).
 * Кириллицу, иероглифы и арабское письмо не трогает: «й» остаётся «й».
 */
export function stripLatinDiacritics(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/([a-zA-Z])[\u0300-\u036f]+/g, '$1')
    .normalize('NFC');
}

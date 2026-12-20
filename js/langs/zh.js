// Китайский (упрощённые иероглифы, путунхуа). Поля записи и значения по умолчанию — js/langs.js.
//
// Ввод РУ → ZH: засчитываем иероглифы (точно) или пиньинь из транскрипции слова (extraAnswers).
// - Пиньинь со знаками тонов (nǐ hǎo) или с цифрами (ni3 hao3) — верно: normalize переводит
//   цифры в знаки; пробелы и слоговый апостроф (xī'ān) не важны; v и u: — это ü.
// - Без тонов (ni hao) — «почти верно» с подписью «правильно с тонами» (fold убирает знаки);
//   с другим тоном (nǐ hào) — тоже «почти верно», подпись «другой тон, правильно».
// - Опечаток нет (typoMinLength: null): в иероглифах «одна буква» — другое слово.
// Иероглифы normalize и fold не трогают. Традиционные иероглифы не поддерживаем.

import { stripLatinDiacritics } from './helpers.js';

// Знаки тонов 1–4 (комбинируемые): ˉ ˊ ˇ ˋ
const TONE_MARKS = ['', '\u0304', '\u0301', '\u030C', '\u0300'];
const TONE_MARK_RE = /[\u0304\u0301\u030C\u0300]/;

/** Поставить знак тона на слог без цифры: a / e, иначе o в «ou», иначе последняя гласная. */
function markSyllable(syl, tone) {
  const mark = TONE_MARKS[tone] || '';
  if (!mark || TONE_MARK_RE.test(syl.normalize('NFD'))) return syl;
  let i = syl.search(/[ae]/);
  if (i < 0) i = syl.indexOf('ou');
  if (i < 0) {
    for (let j = syl.length - 1; j >= 0; j -= 1) {
      if ('iouü'.includes(syl[j])) { i = j; break; }
    }
  }
  if (i < 0) return syl; // m2, ng2 — без гласной: знак не ставим
  return (syl.slice(0, i + 1) + mark + syl.slice(i + 1)).normalize('NFC');
}

/**
 * Пиньинь к одному виду: цифры тонов → знаки (ni3 → nǐ; 5 и 0 — лёгкий тон, без знака),
 * v и u: → ü, без пробелов и слоговых апострофов, без китайской пунктуации по краям.
 * Иероглифы не меняются (кроме пробелов между ними). Получает строку после normalizeAnswer.
 */
export function normalizePinyin(s) {
  return String(s ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/u:/g, 'ü')
    .replace(/v/g, 'ü')
    .replace(/([a-zü\u0300-\u036f\u00c0-\u024f]+)([0-5])/g, (_, syl, d) => markSyllable(syl.normalize('NFC'), Number(d)))
    .replace(/^[\s。，、！？；：「」『』（）【】《》…—·]+|[\s。，、！？；：「」『』（）【】《》…—·]+$/g, '')
    .replace(/[\s']+/g, '')
    .normalize('NFC');
}

/** Пиньинь без тонов (и ü → u) — для «почти верно». Иероглифы не трогает. */
export function stripTones(s) {
  return stripLatinDiacritics(s);
}

/**
 * Что не так в «почти верно»: 'tones' — тонов нет совсем, 'tone' — тоны есть, но не те.
 * (expected — правильный пиньинь, answer — ответ; оба после normalizePinyin.)
 */
export function toneMarks(expected, answer) {
  return TONE_MARK_RE.test(String(answer).normalize('NFD')) ? 'tone' : 'tones';
}

/** Пиньинь из транскрипции слова: без квадратных скобок и слэшей вокруг. */
export function pinyinAnswers(word) {
  const t = String(word?.transcription ?? '').replace(/^[\s[/]+|[\s\]/]+$/g, '').trim();
  return t ? [t] : [];
}

export default {
  code: 'zh',
  name: 'Китайский',
  short: 'ZH',
  to: 'на китайский',
  write: 'Напиши по-китайски или пиньинем',
  speech: 'zh-CN',
  htmlLang: 'zh-Hans',
  keys: ['1', '2', '3', '4', 'ü'],
  normalize: normalizePinyin,
  fold: stripTones,
  foldMarks: toneMarks,
  foldHints: { tones: 'правильно с тонами', tone: 'другой тон, правильно', default: 'правильно с тонами' },
  typoMinLength: null,
  extraAnswers: pinyinAnswers,
  transcription: { label: 'Пиньинь', required: true, placeholder: 'nǐ hǎo' },
  promptExample: '你好 ; привет, здравствуйте ; nǐ hǎo ; Приветствия ; 你好，我是学生。',
  promptHint: [
    'слово — упрощёнными иероглифами (как в КНР), не традиционными',
    'пиньинь — латиницей со знаками тонов (nǐ hǎo, xuéshēng), не цифрами; слоги одного слова пиши слитно или через пробел',
    'пример — тоже упрощёнными иероглифами',
  ].join('\n'),
  font: { family: 'Noto Sans SC', css: 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&display=swap' },
  script: /\p{Script=Han}/u,
};

// Арабский. Заготовка: язык выключен (enabled: false), запись заполняет чат этапа 1 по этому языку.
// Поля записи и значения по умолчанию — js/langs.js. Нюансы языка — docs/ROADMAP.md, этап 1.
export default {
  enabled: false,
  code: 'ar',
  name: 'Арабский',
  short: 'AR',
  to: 'на арабский',
  write: 'Напиши по-арабски',
  speech: 'ar-SA',
  dir: 'rtl',
  input: false,
  inputNote: 'Писать по-арабски здесь нельзя: РУ → AR — только в «Выборе из 4».',
  font: { family: 'Noto Sans Arabic', css: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;500;700&display=swap' },
  script: /\p{Script=Arabic}/u,
};

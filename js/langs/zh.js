// Китайский. Заготовка: язык выключен (enabled: false), запись заполняет чат этапа 1 по этому языку.
// Поля записи и значения по умолчанию — js/langs.js. Нюансы языка — docs/ROADMAP.md, этап 1.
export default {
  enabled: false,
  code: 'zh',
  name: 'Китайский',
  short: 'ZH',
  to: 'на китайский',
  write: 'Напиши по-китайски',
  speech: 'zh-CN',
  htmlLang: 'zh-Hans',
  typoMinLength: null,
  transcription: { label: 'Пиньинь', required: true, placeholder: 'nǐ hǎo' },
  font: { family: 'Noto Sans SC', css: 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&display=swap' },
  script: /\p{Script=Han}/u,
};

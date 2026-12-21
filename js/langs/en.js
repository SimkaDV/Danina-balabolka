// Английский. Поля записи и значения по умолчанию — js/langs.js.
export default {
  code: 'en',
  name: 'Английский',
  short: 'EN',
  to: 'на английский',
  write: 'Напиши по-английски',
  speech: 'en-US',
  // Глаголы храним без «to», существительные — без артикля. Если ученик всё же напишет
  // «to go» или «the dog» — это верно; слово, сохранённое как «to go», засчитывает и «go».
  articles: ['to ', 'the ', 'a ', 'an '],
  articleMissing: 'correct',
  promptHint: [
    'глаголы — без «to» (go, а не to go), существительные — без артикля',
    'британское и американское написание — в одном слове через « / »: colour / color',
  ].join('\n'),
  promptExample: 'apple ; яблоко ; [ˈæpəl] ; Еда ; I eat an apple every day.',
};

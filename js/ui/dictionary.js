import { h, icon } from './dom.js';
import { stubScreen } from './stub.js';

export function render() {
  return stubScreen({
    title: 'Словарь',
    iconName: 'book',
    text: 'Здесь будет список слов с поиском и фильтрами.',
    head: h('div', { class: 'page-head' },
      h('h1', null, 'Словарь'),
      h('a', { class: 'icon-btn icon-btn--accent', href: '#/import', 'aria-label': 'Добавить слова' }, icon('plus', 22, 2.4)),
    ),
    actions: [h('a', { class: 'btn btn--primary btn--sm', href: '#/import' }, 'Импорт слов')],
  });
}

import { h } from './dom.js';
import { stubScreen } from './stub.js';

const dateFmt = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

export function render() {
  const date = dateFmt.format(new Date());
  return stubScreen({
    title: 'Главная',
    iconName: 'home',
    text: 'Здесь будут «Пора повторить», быстрый старт и прогресс по языкам.',
    head: h('div', null,
      h('div', { class: 'home__date' }, date.charAt(0).toUpperCase() + date.slice(1)),
      h('h1', { class: 'home__title' }, 'Сегодня'),
    ),
    actions: [
      h('a', { class: 'btn btn--primary btn--sm', href: '#/game-setup' }, 'Настроить игру'),
      h('a', { class: 'btn btn--outline btn--sm', href: '#/import' }, 'Добавить слова'),
    ],
  });
}

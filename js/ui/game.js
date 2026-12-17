import { h, icon } from './dom.js';
import { stubScreen } from './stub.js';

export const screenClass = 'screen--game';

export function render() {
  return stubScreen({
    title: 'Игра',
    iconName: 'play',
    text: 'Карточки появятся в 5-м этапе. Нижнее меню здесь скрыто.',
    head: h('div', { class: 'game-head' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Выйти из игры' }, icon('close', 22, 2.2)),
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 10, 'aria-valuenow': 0 },
        h('div', { class: 'progress__bar' })),
      h('div', { class: 'game-head__count' }, '0/10'),
    ),
    actions: [h('a', { class: 'btn btn--primary btn--sm', href: '#/results' }, 'К итогам')],
  });
}

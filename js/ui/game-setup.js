import { h } from './dom.js';
import { stubScreen, backHead } from './stub.js';

export function render() {
  return stubScreen({
    title: 'Настройка игры',
    iconName: 'play',
    text: 'Режим, направление, язык, какие слова, категории и сколько.',
    head: backHead('Настройка игры', '#/'),
    actions: [h('a', { class: 'btn btn--primary btn--sm', href: '#/game' }, 'Начать')],
  });
}

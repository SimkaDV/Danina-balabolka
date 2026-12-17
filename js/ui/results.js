import { h } from './dom.js';
import { stubScreen } from './stub.js';

export function render() {
  return stubScreen({
    title: 'Итоги',
    iconName: 'flag',
    text: 'Счёт, новые выученные, ошибки и «Повторить ошибки».',
    actions: [h('a', { class: 'btn btn--primary btn--sm', href: '#/' }, 'На главную')],
  });
}

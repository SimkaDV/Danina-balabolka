// Временная заглушка экрана — заменяется на следующих этапах.
import { h, icon } from './dom.js';

/**
 * @param {{title: string, iconName?: string, text?: string, actions?: Node[], head?: Node}} opts
 */
export function stubScreen({ title, iconName = 'wrench', text = 'Экран появится на следующих этапах.', actions = [], head }) {
  return h('div', { class: 'screen__body' },
    head || h('div', { class: 'page-head' }, h('h1', null, title)),
    h('div', { class: 'empty' },
      h('div', { class: 'empty__icon' }, icon(iconName, 28)),
      h('div', { class: 'empty__title' }, title),
      h('p', null, text),
      actions.length ? h('div', { class: 'chips', style: { justifyContent: 'center' } }, actions) : null,
    ),
  );
}

/** Шапка вложенного экрана со стрелкой «назад». */
export function backHead(title, backHref) {
  return h('div', { class: 'page-head page-head--back' },
    h('a', { class: 'icon-btn', href: backHref, 'aria-label': 'Назад' }, icon('back', 24, 2.2)),
    h('h1', null, title),
  );
}

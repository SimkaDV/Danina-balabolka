import { h, icon, toast, confirmDialog } from './dom.js';
import { THEMES, getTheme, setTheme } from '../theme.js';

/** Мини-экран темы: фон, плашка, карточка, кнопка и меню — в цветах этой темы. */
function themePreview(themeId) {
  return h('div', { class: 'theme-preview', 'data-theme': themeId, 'aria-hidden': 'true' },
    h('div', { class: 'theme-preview__screen' },
      h('div', { class: 'theme-preview__title' }),
      h('div', { class: 'theme-preview__card' },
        h('div', { class: 'theme-preview__line' }),
        h('div', { class: 'theme-preview__btn' }),
      ),
      h('div', { class: 'theme-preview__row' },
        h('div', { class: 'theme-preview__plate' }),
        h('div', { class: 'theme-preview__plate' }),
      ),
    ),
    h('div', { class: 'theme-preview__nav' },
      h('span', { class: 'is-active' }), h('span'), h('span'), h('span'),
    ),
  );
}

function appearanceSection() {
  const cards = [];

  const select = (id) => {
    if (getTheme() === id) return;
    setTheme(id);
    cards.forEach((c) => c.setAttribute('aria-checked', String(c.dataset.value === id)));
  };

  // Стрелки двигают выбор, как в нативной группе радиокнопок.
  const onKey = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = cards.indexOf(e.currentTarget);
    const next = cards[(i + step + cards.length) % cards.length];
    select(next.dataset.value);
    cards.forEach((c) => { c.tabIndex = c === next ? 0 : -1; });
    next.focus();
  };

  const current = getTheme();
  for (const t of THEMES) {
    const checked = t.id === current;
    cards.push(h('button', {
      class: 'theme-card',
      type: 'button',
      role: 'radio',
      'aria-checked': String(checked),
      tabindex: checked ? 0 : -1,
      dataset: { value: t.id },
      onClick: () => select(t.id),
      onKeydown: onKey,
    },
      themePreview(t.id),
      h('span', { class: 'theme-card__caption' },
        h('span', { class: 'theme-card__name' }, t.name),
        h('span', { class: 'theme-card__check' }, icon('check', 14, 3)),
      ),
      h('span', { class: 'theme-card__note' }, t.note),
    ));
  }

  return h('section', { class: 'settings-group' },
    h('h2', { class: 'settings-group__label', id: 'appearance-label' }, 'Оформление'),
    h('div', { class: 'theme-picker', role: 'radiogroup', 'aria-labelledby': 'appearance-label' }, cards),
  );
}

export function render() {
  return h('div', { class: 'screen__body' },
    h('div', { class: 'page-head' }, h('h1', null, 'Настройки')),
    appearanceSection(),
    h('div', { class: 'empty' },
      h('div', { class: 'empty__icon' }, icon('sliders', 28)),
      h('div', { class: 'empty__title' }, 'Скоро здесь'),
      h('p', null, 'Бэкап, хранилище, сброс прогресса и удаление слов.'),
      h('div', { class: 'chips', style: { justifyContent: 'center' } },
        h('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => toast('Это тост') }, 'Тост'),
        h('button', {
          class: 'btn btn--outline btn--sm',
          type: 'button',
          onClick: async () => {
            const ok = await confirmDialog({ title: 'Проверка окна', text: 'Так будет выглядеть подтверждение.', ok: 'Понятно' });
            toast(ok ? 'Подтверждено' : 'Отменено');
          },
        }, 'Окно'),
      ),
    ),
  );
}

// Подсказка «Добавь на главный экран»: только если сайт открыт в браузере, а не как приложение.
// Короткие инструкции для iOS и Android; на Android/Chrome — кнопка «Установить», если браузер
// дал событие beforeinstallprompt. После «Закрыть» подсказка больше не появляется (meta.installHintDismissed).
import { getState, update } from '../store.js';
import { h, icon } from './dom.js';

let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  update((s) => { s.meta.installHintDismissed = true; });
});

/** Открыт ли сайт как установленное приложение. */
export function isStandalone() {
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches
    || window.matchMedia?.('(display-mode: fullscreen)').matches
    || navigator.standalone === true,
  );
}

/** 'ios' | 'android' | 'other' */
export function platform() {
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  return 'other';
}

export function shouldShowInstallHint() {
  return !isStandalone() && !getState().meta.installHintDismissed;
}

function steps(kind) {
  if (kind === 'ios') {
    return h('ol', { class: 'hint__steps' },
      h('li', null, 'Открой сайт в Safari'),
      h('li', null, 'Нажми «Поделиться» ', icon('share', 16, 2.2), ' внизу экрана'),
      h('li', null, 'Выбери «На экран „Домой“» и нажми «Добавить»'),
    );
  }
  if (kind === 'android') {
    return h('ol', { class: 'hint__steps' },
      h('li', null, 'Открой меню браузера ', icon('menu', 16, 2.6), ' справа вверху'),
      h('li', null, 'Выбери «Добавить на главный экран» или «Установить приложение»'),
    );
  }
  return h('p', { class: 'hint__text' }, 'На телефоне: в меню браузера выбери «На экран „Домой“» (iPhone) или «Добавить на главный экран» (Android).');
}

/**
 * Плашка-подсказка. dismissible — с крестиком «больше не показывать» (на главной).
 * Возвращает узел или null, если показывать не нужно.
 */
export function installHint({ dismissible = true, onClose } = {}) {
  if (isStandalone()) return null;
  if (dismissible && getState().meta.installHintDismissed) return null;
  const kind = platform();

  const el = h('section', { class: 'hint', 'aria-labelledby': 'install-hint-title' },
    h('div', { class: 'hint__icon' }, icon('phone', 24)),
    h('div', { class: 'hint__body' },
      h('h2', { class: 'hint__title', id: 'install-hint-title' }, 'Добавь на главный экран'),
      h('p', { class: 'hint__text' }, 'Так Балаболка открывается как приложение и надёжнее хранит прогресс.'),
      steps(kind),
      deferredPrompt ? h('button', {
        class: 'btn btn--primary btn--sm hint__action',
        type: 'button',
        onClick: async () => {
          const p = deferredPrompt;
          deferredPrompt = null;
          p.prompt();
          await p.userChoice.catch(() => null);
          if (isStandalone()) el.remove();
        },
      }, 'Установить') : null,
    ),
    dismissible ? h('button', {
      class: 'icon-btn hint__close',
      type: 'button',
      'aria-label': 'Закрыть подсказку и больше не показывать',
      onClick: () => {
        update((s) => { s.meta.installHintDismissed = true; });
        el.remove();
        onClose?.();
      },
    }, icon('close', 20, 2.2)) : null,
  );
  return el;
}

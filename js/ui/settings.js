import { h, toast, confirmDialog } from './dom.js';
import { stubScreen } from './stub.js';

export function render() {
  return stubScreen({
    title: 'Настройки',
    iconName: 'sliders',
    text: 'Здесь будут бэкап, хранилище, сброс прогресса и удаление слов.',
    actions: [
      h('button', { class: 'btn btn--outline btn--sm', type: 'button', onClick: () => toast('Это тост') }, 'Тост'),
      h('button', {
        class: 'btn btn--outline btn--sm',
        type: 'button',
        onClick: async () => {
          const ok = await confirmDialog({ title: 'Проверка окна', text: 'Так будет выглядеть подтверждение.', ok: 'Понятно' });
          toast(ok ? 'Подтверждено' : 'Отменено');
        },
      }, 'Окно'),
    ],
  });
}

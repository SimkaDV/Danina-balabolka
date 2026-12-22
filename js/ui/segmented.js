// Переключатель из нескольких вариантов в ряд (.segmented) с подсветкой-«каплей», как в нижнем
// меню: при выборе она перетекает к новой кнопке. Движение — CSS (.segmented__drop).
import { h } from './dom.js';

/** Последний показанный переключатель с такой подписью: по нему видно, откуда ехать капле. */
const shown = new Map();

/**
 * segmented({ 'aria-label': 'Режим' }, buttons) → элемент.
 * Выбранная кнопка — та, у которой aria-pressed="true"; меняй атрибут, капля переедет сама.
 * Экран, который после нажатия рисуется заново, тоже получает движение: новый переключатель
 * начинает с места прежнего, если тот ещё на экране. key — если подписи нет или она повторяется.
 */
export function segmented({ key, class: cls, ...attrs }, buttons) {
  const drop = h('span', { class: 'segmented__drop', 'aria-hidden': 'true' });
  const el = h('div', { class: ['segmented segmented--lg', cls], role: 'group', ...attrs }, drop, buttons);
  el.style.setProperty('--seg-n', buttons.length);

  const selected = () => buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
  let index = -1;

  function place(next) {
    if (next === index) return;
    if (next >= 0) {
      el.dataset.dir = next > index ? 'right' : 'left';
      // Выбора не было — капля появляется на месте, а не едет издалека
      if (index < 0) el.classList.add('is-still');
      el.style.setProperty('--seg', next);
      if (index < 0) {
        void drop.offsetWidth; // применить место до включения переходов
        el.classList.remove('is-still');
      }
    }
    el.classList.toggle('has-value', next >= 0);
    index = next;
  }

  const id = key ?? attrs['aria-label'];
  const prev = shown.get(id);
  const from = prev?.el.isConnected && prev.count === buttons.length ? prev.index() : selected();
  shown.set(id, { el, count: buttons.length, index: () => index });
  place(from);
  if (from !== selected()) {
    // Экран вставит переключатель сразу после нас — тогда и поедем
    queueMicrotask(() => {
      void drop.offsetWidth;
      place(selected());
    });
  }

  new MutationObserver(() => place(selected()))
    .observe(el, { subtree: true, attributeFilter: ['aria-pressed'] });
  return el;
}

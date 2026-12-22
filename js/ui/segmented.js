// Переключатель из нескольких вариантов в ряд (.segmented) с подсветкой-«каплей», как в нижнем
// меню: при выборе она перетекает к новой кнопке. Движение — CSS (.segmented__drop).
// Варианты не помещаются в ряд – он прокручивается вбок, у края с продолжением текст тает.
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
  const track = h('div', { class: 'segmented__track' }, drop, buttons);
  const scroller = h('div', { class: 'segmented__scroll' }, track);
  const el = h('div', { class: ['segmented segmented--lg', cls], role: 'group', ...attrs }, scroller);
  el.style.setProperty('--seg-n', buttons.length);

  const selected = () => buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
  let index = -1;

  /** Подкрутить ряд, чтобы выбранный вариант встал посередине. */
  function reveal(behavior) {
    const btn = buttons[selected()];
    if (!btn || scroller.scrollWidth <= scroller.clientWidth) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo({
      left: btn.offsetLeft - (scroller.clientWidth - btn.offsetWidth) / 2,
      behavior: still ? 'auto' : behavior,
    });
  }

  /** С какой стороны есть продолжение – там край тает. */
  function edges() {
    const rest = scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft;
    scroller.classList.toggle('has-before', scroller.scrollLeft > 1);
    scroller.classList.toggle('has-after', rest > 1);
  }
  scroller.addEventListener('scroll', edges, { passive: true });
  const resize = new ResizeObserver(edges);
  resize.observe(scroller);
  resize.observe(track);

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
  const redrawn = Boolean(prev?.el.isConnected && prev.count === buttons.length);
  const from = redrawn ? prev.index() : selected();
  const scrolled = redrawn ? prev.scrollLeft() : 0;
  shown.set(id, { el, count: buttons.length, index: () => index, scrollLeft: () => scroller.scrollLeft });
  place(from);
  // Экран вставит переключатель сразу после нас — тогда и поедем
  queueMicrotask(() => {
    scroller.scrollLeft = scrolled;
    void drop.offsetWidth;
    place(selected());
    reveal(redrawn ? 'smooth' : 'auto');
  });

  new MutationObserver(() => { place(selected()); reveal('smooth'); })
    .observe(el, { subtree: true, attributeFilter: ['aria-pressed'] });
  return el;
}

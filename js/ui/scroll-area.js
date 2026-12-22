// Многострочное поле с бегунком, который виден всегда, когда текст не помещается.
// Свой, а не системный: iPhone показывает полосу только во время прокрутки.
import { h } from './dom.js';

const MIN_THUMB = 24;

/**
 * scrollArea(textarea) → обёртка с полем и бегунком.
 * Поменял textarea.value из кода – позови refresh() у обёртки: события input при этом нет.
 */
export function scrollArea(textarea) {
  const thumb = h('div', { class: 'scroll-area__thumb', 'aria-hidden': 'true', hidden: true });
  const el = h('div', { class: 'scroll-area' }, textarea, thumb);

  /** Сколько можно прокрутить текст и на сколько при этом едет бегунок. */
  function measure() {
    const { clientHeight, scrollHeight } = textarea;
    const inset = parseFloat(getComputedStyle(thumb).top) || 0;
    const track = clientHeight - inset * 2;
    const size = Math.max(MIN_THUMB, track * (clientHeight / scrollHeight));
    return { range: scrollHeight - clientHeight, size, travel: track - size };
  }

  function refresh() {
    thumb.hidden = textarea.scrollHeight - textarea.clientHeight <= 1;
    if (thumb.hidden) return;
    const { range, size, travel } = measure();
    // iPhone при «резинке» выходит за края
    const part = Math.min(1, Math.max(0, textarea.scrollTop / range));
    thumb.style.height = `${size}px`;
    thumb.style.transform = `translateY(${part * travel}px)`;
  }

  textarea.addEventListener('scroll', refresh, { passive: true });
  textarea.addEventListener('input', refresh);
  new ResizeObserver(refresh).observe(textarea);

  // Бегунок можно тянуть
  let grab = null;
  thumb.addEventListener('pointerdown', (e) => {
    e.preventDefault(); // не забирать фокус у поля
    grab = { y: e.clientY, top: textarea.scrollTop };
    thumb.setPointerCapture(e.pointerId);
  });
  thumb.addEventListener('pointermove', (e) => {
    if (!grab) return;
    const { range, travel } = measure();
    if (travel > 0) textarea.scrollTop = grab.top + (e.clientY - grab.y) * (range / travel);
  });
  thumb.addEventListener('lostpointercapture', () => { grab = null; });

  el.refresh = refresh;
  return el;
}

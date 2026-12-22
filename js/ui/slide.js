// Переход между вкладками нижнего меню: экраны листаются вбок, как страницы.
// Содержимое старого экрана переезжает во временный слой поверх, уезжает и удаляется,
// а новый экран — уже настоящий: по нему можно нажимать, не дожидаясь конца движения.

const TIMING = { duration: 380, easing: 'cubic-bezier(.3, .75, .2, 1)' };
/** Экран уже дотащили пальцем часть пути — доезжает быстрее. */
const AFTER_SWIPE = { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' };

let current = null; // { ghost, animations }

/** Убрать недоигранный переход (быстрые нажатия, уход в игру). */
export function stopSlide() {
  if (!current) return;
  const { ghost, animations } = current;
  current = null;
  animations.forEach((a) => a.cancel());
  ghost.remove();
}

/**
 * Забрать старый экран во временный слой. Звать до отрисовки нового экрана.
 * @param {HTMLElement} screenEl
 * @returns {((dir: 1 | -1, from?: number) => void) | null} запуск движения (звать после отрисовки и прокрутки);
 *   dir: 1 — новая вкладка правее; from — где экран остановился после пальца, px. null — двигать не нужно или нельзя.
 */
export function prepareSlide(screenEl) {
  stopSlide();
  if (!screenEl.firstChild || !screenEl.animate) return null;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;

  const scrollY = window.scrollY;
  // При переносе узлов горизонтальная прокрутка (фильтры словаря, переключатели) сбрасывается — запоминаем
  const scrolled = [...screenEl.querySelectorAll('.dict-filters, .segmented__scroll')].map((el) => [el, el.scrollLeft]);

  const old = screenEl.cloneNode(false);
  old.removeAttribute('id');
  old.removeAttribute('tabindex');
  old.append(...screenEl.childNodes);

  const ghost = document.createElement('div');
  ghost.className = 'screen-ghost';
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  ghost.append(old);
  screenEl.after(ghost);
  // Слой прокручен так же, как была страница: прилипшая шапка словаря остаётся на месте
  ghost.scrollTop = scrollY;
  scrolled.forEach(([el, x]) => { el.scrollLeft = x; });

  return (dir, from = 0) => {
    const timing = from ? AFTER_SWIPE : TIMING;
    const width = screenEl.offsetWidth;
    const x = (px) => `translateX(${px}px)`;
    const animations = [
      old.animate({ transform: [x(from), x(-width * dir)] }, { ...timing, fill: 'forwards' }),
      screenEl.animate({ transform: [x(from + width * dir), x(0)] }, timing),
    ];
    const run = { ghost, animations };
    current = run;
    animations[0].onfinish = () => { if (current === run) stopSlide(); };
  };
}

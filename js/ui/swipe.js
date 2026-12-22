// Листание вкладок пальцем: экран едет за пальцем, рядом показывается соседняя вкладка.
// Здесь — жест и движение; что рисовать и куда переходить, решает js/app.js.

/** Полоса у края экрана: там работает свой жест «назад» у iPhone и Android. */
export const EDGE = 24;
/** Сдвиг пальца, после которого понятно, листает он вбок или прокручивает вниз. */
const SLOP = 10;
/** Палец лежит дольше — это выделение текста или меню ссылки, а не листание. */
const HOLD = 500;
const BACK = { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' };

/** Куда ведёт палец: 'x' — листаем, 'y' — прокрутка страницы, null — ещё не ясно. */
export function axisOf(dx, dy) {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (Math.max(x, y) < SLOP) return null;
  return x > y * 1.3 ? 'x' : 'y';
}

/**
 * Отпустили палец: перелистнуть или вернуть? Перелистываем, если протащили больше трети
 * экрана или резко смахнули. Смахнули обратно — передумали, остаёмся.
 * @param {number} dx сдвиг, px
 * @param {number} speed скорость в конце движения, px/мс (знак — направление)
 */
export function shouldSwitch(dx, speed, width) {
  if (!dx) return false;
  const along = speed * Math.sign(dx);
  if (along < -0.2) return false;
  return Math.abs(dx) > width / 3 || (along > 0.35 && Math.abs(dx) > 24);
}

/** Есть ли под пальцем то, что само двигается вбок (фильтры словаря, поле с курсором). */
function hasOwnGesture(target, root) {
  if (target.closest('input[type="range"], textarea') || target === document.activeElement) return true;
  for (let el = target; el && el !== root; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/**
 * @param {HTMLElement} screenEl
 * @param {{
 *   enabled: () => boolean,
 *   preview: (dir: 1 | -1) => HTMLElement | null,
 *   onStart: () => void,
 *   onDrag: (shift: number) => void,
 *   onCancel: () => void,
 *   onSwitch: (dir: 1 | -1, from: number) => void,
 * }} hooks preview — экран соседней вкладки или null, если её нет; onDrag — сдвиг в долях экрана
 *   (1 — целая вкладка вправо); onSwitch — переход, from — где остановился палец, px
 * @returns {{ stop: () => void }} stop — бросить жест (экран сейчас перерисуют)
 */
export function enableSwipe(screenEl, hooks) {
  let touch = null;      // { id, x, y, at } — палец на экране, направление ещё не ясно
  let drag = null;       // { id, x, dx, width, layers, points } — листаем
  let settle = null;     // { animations, layers } — экран возвращается на место
  let blockClick = false;

  const removeLayers = (layers) => layers.forEach((l) => l?.box.remove());

  function stop() {
    touch = null;
    if (drag) removeLayers(drag.layers);
    if (settle) {
      settle.animations.forEach((a) => a.cancel());
      removeLayers(settle.layers);
    }
    drag = null;
    settle = null;
    screenEl.style.transform = '';
  }

  /** Соседний экран рисуем, только когда к нему потянули, и один раз за жест. */
  function layerFor(dir) {
    if (!drag.layers.has(dir)) {
      const el = hooks.preview(dir);
      let layer = null;
      if (el) {
        const box = document.createElement('div');
        box.className = 'screen-ghost';
        box.inert = true;
        box.setAttribute('aria-hidden', 'true');
        box.append(el);
        screenEl.after(box);
        layer = { box, el, dir };
      }
      drag.layers.set(dir, layer);
    }
    return drag.layers.get(dir);
  }

  const place = (el, x) => { el.style.transform = `translateX(${x}px)`; };

  function moveTo(raw) {
    const { width } = drag;
    const dir = raw < 0 ? 1 : -1;
    const layer = raw ? layerFor(dir) : null;
    // Дальше вкладок нет — экран пружинит
    drag.dx = layer ? Math.max(-width, Math.min(width, raw)) : raw * 0.2;
    drag.dir = layer ? dir : 0;
    place(screenEl, drag.dx);
    drag.layers.forEach((l) => { if (l) place(l.el, drag.dx + l.dir * width); });
    hooks.onDrag(layer ? -drag.dx / width : 0);
  }

  function start(e) {
    const { id } = touch;
    stop();
    hooks.onStart();
    blockClick = true;
    drag = { id, x: e.clientX, dx: 0, dir: 0, width: screenEl.offsetWidth, layers: new Map(), points: [] };
    try { screenEl.setPointerCapture(id); } catch { /* палец уже убрали */ }
  }

  function finish(canSwitch) {
    const { dx, dir, width, layers, points } = drag;
    const last = points.at(-1);
    const first = points.find((p) => last.t - p.t <= 100);
    // Палец остановился перед тем, как его убрали, — это не смахивание
    const paused = !last || performance.now() - last.t > 100;
    const speed = paused || last.t === first.t ? 0 : (last.x - first.x) / (last.t - first.t);
    if (canSwitch && dir && shouldSwitch(dx, speed, width)) {
      stop();
      hooks.onSwitch(dir, dx);
      return;
    }
    drag = null;
    hooks.onCancel();
    if (!dx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      removeLayers(layers);
      screenEl.style.transform = '';
      return;
    }
    screenEl.style.transform = '';
    const animations = [screenEl.animate({ transform: [`translateX(${dx}px)`, 'none'] }, BACK)];
    layers.forEach((l) => {
      if (!l) return;
      const away = l.dir * width;
      place(l.el, away);
      animations.push(l.el.animate({ transform: [`translateX(${dx + away}px)`, `translateX(${away}px)`] }, BACK));
    });
    const run = { animations, layers };
    settle = run;
    animations[0].onfinish = () => { if (settle === run) stop(); };
  }

  screenEl.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) { // второй палец — это уже масштаб
      touch = null;
      if (drag) finish(false);
      return;
    }
    blockClick = false;
    touch = null;
    if (e.pointerType === 'mouse' || !hooks.enabled()) return;
    if (e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return;
    if (hasOwnGesture(e.target, screenEl)) return;
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() };
  });

  screenEl.addEventListener('pointermove', (e) => {
    if (touch?.id === e.pointerId) {
      const axis = axisOf(e.clientX - touch.x, e.clientY - touch.y);
      if (!axis) return;
      if (axis === 'y' || performance.now() - touch.at > HOLD) { touch = null; return; }
      start(e);
    }
    if (drag?.id !== e.pointerId) return;
    drag.points.push({ x: e.clientX, t: performance.now() });
    if (drag.points.length > 20) drag.points.shift();
    moveTo(e.clientX - drag.x);
  });

  const end = (e) => {
    if (touch?.id === e.pointerId) touch = null;
    if (drag?.id === e.pointerId) finish(e.type === 'pointerup');
  };
  screenEl.addEventListener('pointerup', end);
  screenEl.addEventListener('pointercancel', end);

  // Начали листать — страница под пальцем уже не прокручивается вниз
  screenEl.addEventListener('touchmove', (e) => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false });

  // Листали, а не нажимали: клик по карточке под пальцем не засчитываем.
  // На window — экран под пальцем мог уже смениться. detail 0 — клик с клавиатуры, его пропускаем
  window.addEventListener('pointerdown', () => { blockClick = false; }, { capture: true });
  window.addEventListener('click', (e) => {
    if (!blockClick || !e.detail) return;
    blockClick = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { capture: true });

  return { stop };
}

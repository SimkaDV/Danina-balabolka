// Заставка с живым лого. Показываем в двух случаях:
// - человек давно не заходил (больше часа) или зашёл впервые — весь круг SEQUENCE;
// - приложение правда долго грузится — пока не загрузится.
// Нажатие или Esc закрывает заставку. С «Уменьшением движения» лого неподвижно
// и показывается только на время долгой загрузки.
// index.html запускает startSplash() раньше app.js, поэтому здесь импортируем только logo.js.
import { createLogo, GLYPHS, LETTERS, VIEW, O_STROKE, RAY_STROKE, SEQUENCE, GAP } from './logo.js';

/** Когда приложение последний раз было на экране (мс). В бэкап не входит. */
export const SEEN_KEY = 'balabolka.seen';
export const AWAY_MS = 60 * 60 * 1000;
/** Сколько ждём загрузку, прежде чем показать заставку. */
const SLOW_MS = 400;
/** Заставка загрузки видна хотя бы столько, чтобы не мигала. */
const MIN_MS = 600;

/** Давно ли не заходили. Нет отметки (первый вход) — тоже «давно». */
export function wasAway(seen, now) {
  const at = Number(seen);
  if (!at) return true;
  return now - at > AWAY_MS;
}

const readSeen = () => {
  try { return localStorage.getItem(SEEN_KEY); } catch { return String(Date.now()); } // без хранилища не показываем каждый раз
};
const markSeen = () => {
  try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch { /* недоступно */ }
};

let ready = false;
/** Загрузилось ли приложение. Экран на месте — тоже да: старый app.js из кэша не зовёт appReady(). */
const isReady = () => ready || !!document.getElementById('screen')?.firstChild;
let current = null;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function logoSvg() {
  const letters = LETTERS.map((id, i) => {
    if (id) return `<path data-letter="${i}" d="${GLYPHS[id]}"/>`;
    if (i === 0) return `<g data-letter="0"><path d="${GLYPHS.bodyB}"/><path data-el="jaw" d="${GLYPHS.jawB}"/></g>`;
    return '';
  }).join('');
  return `<svg class="splash__logo" viewBox="0 ${VIEW.top} ${VIEW.width} ${VIEW.height}" aria-hidden="true">
    <defs><clipPath id="splash-mouth"><path data-el="clip"/></clipPath></defs>
    <path data-el="rayB" class="splash__ray" stroke-width="${RAY_STROKE}"/>
    ${letters}
    <path data-el="mouth" class="splash__mouth"/>
    <g data-el="inside" clip-path="url(#splash-mouth)">
      <ellipse data-el="tongue" class="splash__tongue"/>
      <path data-el="teeth" class="splash__teeth"/>
    </g>
    <path data-el="outline" class="splash__o" stroke-width="${O_STROKE}"/>
    <path data-el="rayO" class="splash__ray" stroke-width="${RAY_STROKE}"/>
  </svg>`;
}

/** Обновить SVG по кадру из logo.js. */
function painter(root) {
  const el = {};
  root.querySelectorAll('[data-el]').forEach((n) => { el[n.dataset.el] = n; });
  const letters = [...root.querySelectorAll('[data-letter]')];
  return (f) => {
    letters.forEach((n) => n.setAttribute('transform', f.letters[n.dataset.letter]));
    el.jaw.setAttribute('transform', f.jaw);
    for (const n of [el.clip, el.mouth, el.outline]) n.setAttribute('d', f.outline);
    el.mouth.setAttribute('opacity', f.mouth);
    el.inside.setAttribute('opacity', f.mouth);
    el.teeth.setAttribute('d', f.teeth);
    el.teeth.setAttribute('opacity', f.teethOpacity);
    for (const [k, v] of Object.entries(f.tongue)) el.tongue.setAttribute(k, v);
    el.rayO.setAttribute('d', f.rayO);
    el.rayO.setAttribute('opacity', f.rayOOpacity);
    el.rayB.setAttribute('d', f.rayB);
    el.rayB.setAttribute('opacity', f.rayBOpacity);
  };
}

/** full — доиграть весь круг; иначе — только пока грузится, закроет appReady(). */
function show({ full }) {
  if (current) return;
  const still = reducedMotion();
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'splash';
  root.setAttribute('aria-label', 'Балаболка. Пропустить заставку');
  root.innerHTML = logoSvg();
  document.body.append(root);
  const app = document.querySelector('.app');
  if (app) app.inert = true;

  const logo = createLogo();
  const paint = painter(root);
  paint(logo.frame());

  let raf = 0;
  let index = 0;
  let pause = 0;
  let last = performance.now();
  const step = (now) => {
    const dt = Math.max(0, Math.min(0.04, (now - last) / 1000));
    last = now;
    if (pause > 0) {
      pause -= dt;
      if (pause <= 0) logo.play(SEQUENCE[index % SEQUENCE.length]);
    } else if (logo.advance(dt)) {
      index += 1;
      if (isReady() && (!full || index >= SEQUENCE.length)) { close(); return; }
      pause = GAP;
    }
    paint(logo.frame());
    raf = requestAnimationFrame(step);
  };

  const onKey = (e) => { if (e.key === 'Escape') skip(); };
  function close() {
    if (current !== api) return;
    current = null;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    if (app) app.inert = false;
    root.classList.add('is-leaving');
    setTimeout(() => root.remove(), 260);
  }
  // Пока приложение не загрузилось, под заставкой пусто — пропускать нечего.
  function skip() { if (isReady()) close(); }
  const api = { close, full, since: performance.now() };
  current = api;
  root.addEventListener('click', skip);
  document.addEventListener('keydown', onKey);
  if (!still) {
    logo.play(SEQUENCE[0]);
    raf = requestAnimationFrame(step);
  }
}

/** Приложение загрузилось и нарисовало экран (зовёт app.js). */
export function appReady() {
  ready = true;
  if (current && !current.full) setTimeout(current.close, Math.max(0, current.since + MIN_MS - performance.now()));
}

/** Запуск из index.html, до загрузки остального приложения. */
export function startSplash() {
  if (wasAway(readSeen(), Date.now()) && !reducedMotion()) show({ full: true });
  else setTimeout(() => { if (!isReady()) show({ full: false }); }, SLOW_MS);
  markSeen();

  // С главного экрана приложение чаще просыпается, чем открывается заново, — это тоже вход.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const away = wasAway(readSeen(), Date.now());
      const playing = document.body.classList.contains('no-tabbar'); // игра и итоги — не перебиваем
      if (away && isReady() && !playing && !document.querySelector('.modal') && !reducedMotion()) show({ full: true });
    }
    markSeen();
  });
  window.addEventListener('pagehide', markSeen);
}

// Точка входа: загрузка данных, hash-роутер, нижнее меню.
import { init, getState, requestPersistence, watchOtherTabs } from './store.js';
import { ensureFontsForWords } from './fonts.js';
import { THEME_KEY, getTheme, applyTheme } from './theme.js';
import { appReady } from './splash.js';
import { watchTouches } from './sounds.js';
import { h, icon, mount, toast } from './ui/dom.js';
import { prepareSlide, stopSlide } from './ui/slide.js';
import { enableSwipe } from './ui/swipe.js';
import { startTracking, trackError } from './ui/track.js';

import * as home from './ui/home.js';
import * as dictionary from './ui/dictionary.js';
import * as wordCard from './ui/word.js';
import * as exportScreen from './ui/export.js';
import * as report from './ui/report.js';
import * as settings from './ui/settings.js';
import * as importScreen from './ui/import.js';
import * as gameSetup from './ui/game-setup.js';
import * as game from './ui/game.js';
import * as results from './ui/results.js';

/**
 * Маршруты. tab — какая вкладка нижнего меню подсвечена;
 * tabbar: false — меню скрыто (игра).
 */
const ROUTES = {
  '/':           { screen: home,         title: 'Главная',         tab: 'home' },
  '/dict':       { screen: dictionary,   title: 'Словарь',         tab: 'dict' },
  '/word':       { screen: wordCard,     title: 'Слово',           tab: 'dict' }, // #/word/<id>
  '/export':     { screen: exportScreen, title: 'Выгрузка',        tab: 'export' },
  '/report':     { screen: report,       title: 'Сервисная выгрузка', tab: 'export' },
  '/settings':   { screen: settings,     title: 'Настройки',       tab: 'settings' },
  '/import':     { screen: importScreen, title: 'Импорт слов',     tab: 'dict' },
  '/game-setup': { screen: gameSetup,    title: 'Настройка игры',  tab: 'home' },
  '/game':       { screen: game,         title: 'Игра',            tabbar: false },
  '/results':    { screen: results,      title: 'Итоги',           tabbar: false },
};

const TABS = [
  { id: 'home',     href: '#/',         label: 'Главная',   icon: 'home' },
  { id: 'dict',     href: '#/dict',     label: 'Словарь',   icon: 'book' },
  { id: 'export',   href: '#/export',   label: 'Выгрузка',  icon: 'download' },
  { id: 'settings', href: '#/settings', label: 'Настройки', icon: 'sliders' },
];

const screenEl = document.getElementById('screen');
const tabbarEl = document.getElementById('tabbar');

/** Разобрать hash: '#/dict?lang=en' → { path: '/dict', params } */
export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [pathPart, query = ''] = raw.split('?');
  const path = '/' + pathPart.replace(/^\/+|\/+$/g, '');
  return { path, params: new URLSearchParams(query) };
}

/** Программная навигация. */
export function navigate(path, { replace = false } = {}) {
  const hash = '#' + path;
  if (replace) {
    history.replaceState(null, '', hash);
    render();
  } else if (location.hash === hash) {
    render();
  } else {
    location.hash = hash;
  }
}

const tabIndex = (id) => TABS.findIndex((t) => t.id === id);

/**
 * Меню создаётся один раз, дальше меняется только активная вкладка — иначе нечему было бы
 * плавно двигаться. Подсветка-«капля» (.tabbar__drop) едет сама: CSS по --tab и data-dir.
 */
function renderTabbar(activeTab) {
  if (!tabbarEl.firstChild) {
    mount(tabbarEl,
      h('span', { class: 'tabbar__drop', 'aria-hidden': 'true' }),
      TABS.map((t) => h('a', { class: 'tabbar__item', href: t.href, dataset: { tab: t.id } }, icon(t.icon), t.label)),
    );
  }
  const index = tabIndex(activeTab);
  const prev = Number(tabbarEl.style.getPropertyValue('--tab') || index);
  if (index !== prev) tabbarEl.dataset.dir = index > prev ? 'right' : 'left';
  tabbarEl.classList.remove('is-dragging', 'is-between');
  tabbarEl.style.setProperty('--tab', index);
  markTab(activeTab);
}

function markTab(activeTab) {
  for (const el of tabbarEl.querySelectorAll('.tabbar__item')) {
    if (el.dataset.tab === activeTab) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
}

let cleanup = null;
let shownTab = null;      // вкладка на экране; null — меню скрыто (игра) или ещё ничего не показано
let swipedBack = false;   // браузер уже сам показал переход (жест «назад» на iPhone)

const screenClass = (route, path) => [
  'screen', route.screen.screenClass, tabAt(path) >= 0 && 'screen--swipe',
].filter(Boolean).join(' ');

/** Номер вкладки, если открыт её главный экран; -1 — вложенный (карточка, импорт) или игра. */
const tabAt = (path) => TABS.findIndex((t) => t.href === '#' + path);

/** Листание вкладок пальцем. Только на главных экранах вкладок: во вложенных может быть недописанное. */
let ready = null; // { [path]: node } — соседние экраны, уже нарисованные во время листания
const swipe = enableSwipe(screenEl, {
  enabled: () => tabAt(parseHash().path) >= 0,
  onStart: stopSlide,
  preview(dir) {
    const tab = TABS[tabAt(parseHash().path) + dir];
    if (!tab) return null;
    const { path, params } = parseHash(tab.href);
    const route = ROUTES[path];
    try {
      const node = route.screen.render({ params, navigate });
      ready = { ...ready, [path]: node };
      return h('div', { class: screenClass(route, path), dataset: { route: path } }, node);
    } catch (err) {
      console.error('[swipe] ошибка экрана', path, err);
      return null; // перелистнуть нельзя, но через меню откроется экран с сообщением
    }
  },
  onDrag(shift) {
    const pos = tabIndex(shownTab) + shift;
    tabbarEl.classList.add('is-dragging');
    tabbarEl.style.setProperty('--tab', pos);
    markTab(TABS[Math.round(pos)].id);
    // Капля между иконками — ни одна не закрашена «под каплю», иначе её не видно на фоне меню
    tabbarEl.classList.toggle('is-between', Math.abs(pos - Math.round(pos)) > 0.25);
  },
  onCancel() {
    ready = null;
    renderTabbar(shownTab);
  },
  onSwitch(dir, from) {
    history.pushState(null, '', TABS[tabIndex(shownTab) + dir].href);
    render({ from });
  },
});

function render({ keepScroll = false, from = 0 } = {}) {
  swipe.stop();
  const prepared = from ? ready : null;
  ready = null;
  const scrollY = window.scrollY;
  const { path, params } = parseHash();
  // Маршрут с параметром в пути: '/word/<id>' → ROUTES['/word'], params.id
  const m = path.match(/^(\/[^/]+)\/(.+)$/);
  const routePath = ROUTES[path] ? path : (m && ROUTES[m[1]] ? m[1] : path);
  if (routePath !== path) params.set('id', decodeURIComponent(m[2]));
  const route = ROUTES[routePath];
  if (!route) {
    navigate('/', { replace: true });
    return;
  }

  if (typeof cleanup === 'function') {
    try { cleanup(); } catch (err) { console.error(err); }
  }
  cleanup = null;

  // Карточка слова, открытая из итогов игры (#/word/<id>?from=results), — тоже без меню
  const fromResults = routePath === '/word' && params.get('from') === 'results';
  const showTabbar = route.tabbar !== false && !fromResults;
  document.body.classList.toggle('no-tabbar', !showTabbar);
  tabbarEl.hidden = !showTabbar;
  if (showTabbar) renderTabbar(route.tab);

  // Другая вкладка меню — экраны листаются вбок; внутри вкладки, в игру и из неё — без движения
  const tab = showTabbar ? route.tab : null;
  const dir = tab && shownTab ? Math.sign(tabIndex(tab) - tabIndex(shownTab)) : 0;
  if (!keepScroll) stopSlide();
  const slide = dir && !swipedBack ? prepareSlide(screenEl) : null;
  shownTab = tab;
  swipedBack = false;

  screenEl.className = screenClass(route, routePath);
  screenEl.dataset.route = routePath;
  document.title = path === '/' ? 'Балаболка' : `${route.title} · Балаболка`;

  // Шрифты для иероглифов и арабского — только если такие слова есть в словаре
  ensureFontsForWords(getState().words);

  const ctx = { params, navigate };
  try {
    const node = prepared?.[path] ?? route.screen.render(ctx);
    mount(screenEl, node);
    cleanup = route.screen.destroy || null;
  } catch (err) {
    console.error('[router] ошибка экрана', path, err);
    trackError(err);
    mount(screenEl, h('div', { class: 'empty' },
      h('div', { class: 'empty__title' }, 'Что-то пошло не так'),
      h('p', null, 'Попробуй вернуться на главную.'),
      h('a', { class: 'btn btn--primary', href: '#/' }, 'На главную'),
    ));
  }
  window.scrollTo(0, keepScroll ? scrollY : 0);
  slide?.(dir, from);
}

/**
 * Экраны, которые можно спокойно перерисовать, когда данные поменялись в другой вкладке.
 * Игру, импорт, итоги и карточку слова (там может быть недописанная правка) не трогаем:
 * их данные подхватятся при следующем переходе.
 */
const REDRAW_ON_EXTERNAL = new Set(['/', '/dict', '/settings', '/game-setup', '/export']);

function onExternalChange() {
  const { path } = parseHash();
  if (!REDRAW_ON_EXTERNAL.has(path)) return;
  if (document.querySelector('.modal')) return; // открыт диалог или шторка — не мешаем
  render({ keepScroll: true });
}

async function start() {
  await init();
  startTracking();
  watchTouches();
  watchOtherTabs();
  window.addEventListener('store:external', onExternalChange);
  // Тему выбрали в другой вкладке — применяем и здесь.
  window.addEventListener('storage', (e) => {
    if (e.key === THEME_KEY) applyTheme(getTheme());
  });
  window.addEventListener('store:error', () => {
    toast('Не удалось сохранить данные: в браузере закончилось место', { type: 'error', duration: 5000 });
  });
  // popstate приходит раньше hashchange
  window.addEventListener('popstate', (e) => { swipedBack = Boolean(e.hasUAVisualTransition); });
  window.addEventListener('hashchange', () => render());
  render();
  appReady();
  // При первом запуске просим браузер не очищать хранилище.
  requestPersistence();
  registerServiceWorker();
}

/** Офлайн: service worker кэширует файлы приложения (sw.js). */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
  navigator.serviceWorker.register('./sw.js').catch((err) => {
    console.warn('[sw] не удалось зарегистрировать', err);
  });
}

start();

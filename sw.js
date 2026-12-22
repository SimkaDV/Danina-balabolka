// Service worker: Балаболка открывается без сети.
//
// - При установке кладёт в кэш все файлы приложения (APP_FILES) и, если получится, шрифт Onest.
// - Файлы приложения и шрифт отдаёт из кэша сразу, а в фоне скачивает свежую версию
//   (stale-while-revalidate): после деплоя новая версия подхватывается при следующем запуске.
// - На localhost сначала сеть, потом кэш — чтобы при разработке не видеть старые файлы.
// - CACHE_VERSION меняем, когда нужно выбросить старый кэш целиком (переименовали
//   или удалили файлы). Новый файл приложения — добавить в APP_FILES (это проверяет тест).

const CACHE_VERSION = 'v2';
const APP_CACHE = `balabolka-app-${CACHE_VERSION}`;
const FONT_CACHE = `balabolka-fonts-${CACHE_VERSION}`;

// APP_FILES:start — список проверяет tests/sw.test.js
const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/base.css',
  'css/components.css',
  'css/screens.css',
  'css/themes.css',
  'css/tokens.css',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/logo-180.png',
  'icons/logo-192.png',
  'icons/logo-32.png',
  'icons/logo-48.png',
  'icons/logo-512.png',
  'icons/logo.svg',
  'js/app.js',
  'js/backup.js',
  'js/dict.js',
  'js/game/check.js',
  'js/game/current.js',
  'js/game/options.js',
  'js/game/results.js',
  'js/game/session.js',
  'js/importer.js',
  'js/journal.js',
  'js/fonts.js',
  'js/langs.js',
  'js/langs/ar.js',
  'js/langs/de.js',
  'js/langs/en.js',
  'js/langs/es.js',
  'js/langs/fr.js',
  'js/langs/helpers.js',
  'js/langs/it.js',
  'js/langs/zh.js',
  'js/logo.js',
  'js/model.js',
  'js/report.js',
  'js/share.js',
  'js/sounds.js',
  'js/speech.js',
  'js/splash.js',
  'js/srs.js',
  'js/store.js',
  'js/theme.js',
  'js/usage.js',
  'js/version.js',
  'js/ui/device.js',
  'js/ui/dictionary.js',
  'js/ui/dom.js',
  'js/ui/export.js',
  'js/ui/game-setup.js',
  'js/ui/game.js',
  'js/ui/home.js',
  'js/ui/import.js',
  'js/ui/install.js',
  'js/ui/load-file.js',
  'js/ui/report.js',
  'js/ui/results.js',
  'js/ui/scroll-area.js',
  'js/ui/segmented.js',
  'js/ui/send.js',
  'js/ui/settings.js',
  'js/ui/slide.js',
  'js/ui/stub.js',
  'js/ui/swipe.js',
  'js/ui/track.js',
  'js/ui/word.js',
];
// APP_FILES:end

const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Onest:wght@400;500;600;700;800&display=swap';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

const scope = new URL(self.registration.scope);
const appUrls = new Set(APP_FILES.map((f) => new URL(f, scope).href));
const indexUrl = new URL('index.html', scope).href;
const isDev = ['localhost', '127.0.0.1', '[::1]'].includes(scope.hostname);

/** Шрифт: CSS и файлы woff2 из него. Без сети — не страшно, докачаются при первом запуске с сетью. */
async function cacheFont() {
  try {
    const cache = await caches.open(FONT_CACHE);
    const res = await fetch(FONT_CSS, { mode: 'cors' });
    if (!res.ok) return;
    const css = await res.clone().text();
    await cache.put(FONT_CSS, res);
    const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
    await Promise.all(urls.map(async (u) => {
      const r = await fetch(u, { mode: 'cors' });
      if (r.ok) await cache.put(u, r);
    }));
  } catch { /* нет сети — шрифт закэшируется позже */ }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    // cache: 'reload' — мимо HTTP-кэша браузера, чтобы не положить устаревший файл.
    await cache.addAll(APP_FILES.map((f) => new Request(new URL(f, scope), { cache: 'reload' })));
    await cacheFont();
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([APP_CACHE, FONT_CACHE]);
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('balabolka-') && !keep.has(n)).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

/** Скачать свежую версию и положить в кэш. Ошибка сети → null. */
async function refresh(cacheName, request, key) {
  try {
    const res = await fetch(request, { cache: 'no-cache' });
    if (res && (res.ok || res.type === 'opaque')) {
      const cache = await caches.open(cacheName);
      await cache.put(key, res.clone());
    }
    return res;
  } catch {
    return null;
  }
}

/** Из кэша сразу, свежая версия — в фоне. Без кэша — из сети. */
async function staleWhileRevalidate(event, cacheName, request, key = request) {
  const cached = await caches.match(key);
  const fresh = refresh(cacheName, request, key);
  if (cached) {
    event.waitUntil(fresh);
    return cached;
  }
  return (await fresh) || Response.error();
}

/** Сначала сеть (для разработки), без сети — кэш. */
async function networkFirst(cacheName, request, key = request) {
  const res = await refresh(cacheName, request, key);
  if (res && res.ok) return res;
  return (await caches.match(key)) || res || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(event, FONT_CACHE, request));
    return;
  }
  if (url.origin !== scope.origin) return;

  // Открытие приложения (любой адрес внутри scope, с хэшем #/… и без) — index.html.
  const isNavigation = request.mode === 'navigate' && url.href.startsWith(scope.href)
    && (url.pathname === scope.pathname || url.href.split(/[?#]/)[0] === indexUrl);
  const clean = url.href.split(/[?#]/)[0];
  if (!isNavigation && !appUrls.has(clean)) return; // тесты и прочее — мимо кэша

  const key = isNavigation ? indexUrl : clean;
  event.respondWith(isDev
    ? networkFirst(APP_CACHE, request, key)
    : staleWhileRevalidate(event, APP_CACHE, request, key));
});

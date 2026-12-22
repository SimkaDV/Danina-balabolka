// Считает заходы, время за экраном и ошибки (для сервисной выгрузки). Логика — js/usage.js.
import { getState, updateUsage } from '../store.js';
import { addOpen, addSeconds, addError } from '../usage.js';

/** Вернулись после такого перерыва — это новый заход. */
const NEW_OPEN_AFTER = 30 * 60 * 1000;
const TICK = 15 * 1000;
/** Экран открыт, но его не трогают дольше — время не считаем. */
const IDLE_AFTER = 60 * 1000;

const visible = () => document.visibilityState === 'visible';
/** Экран без параметров: '#/word/<id>' → '/word'. */
const screenName = () => '/' + (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || '');

/** Запомнить ошибку: сообщение и место в коде. */
export function trackError(err) {
  const message = err?.message ? `${err.name || 'Error'}: ${err.message}` : String(err ?? '');
  const place = String(err?.stack ?? '').match(/([\w-]+\.js):(\d+)/);
  const text = place ? `${message} (${place[1]}:${place[2]})` : message;
  updateUsage((u) => addError(u, { text, screen: screenName() }));
}

export function startTracking() {
  let lastTick = Date.now();
  let lastInput = Date.now();
  let hiddenAt = null;
  let opened = false;

  const open = () => {
    opened = true;
    updateUsage((u) => addOpen(u, getState().words));
  };

  const flush = () => {
    const now = Date.now();
    // Телефон мог усыпить страницу: за один шаг — не больше двух тиков
    const passed = Math.min(now - lastTick, TICK * 2);
    lastTick = now;
    const seconds = Math.round(passed / 1000);
    if (seconds > 0 && now - lastInput < IDLE_AFTER) updateUsage((u) => addSeconds(u, seconds));
  };

  for (const type of ['pointerdown', 'keydown', 'scroll']) {
    window.addEventListener(type, () => { lastInput = Date.now(); }, { passive: true, capture: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (!visible()) {
      flush();
      hiddenAt = Date.now();
      return;
    }
    lastTick = Date.now();
    lastInput = Date.now();
    if (!opened || (hiddenAt && Date.now() - hiddenAt >= NEW_OPEN_AFTER)) open();
    hiddenAt = null;
  });
  setInterval(() => { if (visible()) flush(); }, TICK);

  window.addEventListener('error', (e) => trackError(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => trackError(e.reason));
  window.addEventListener('store:error', (e) => trackError(e.detail));

  if (visible()) open();
}

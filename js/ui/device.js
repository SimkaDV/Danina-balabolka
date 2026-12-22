// Сведения о телефоне и браузере для сервисной выгрузки (js/report.js).
import { parseUserAgent } from '../report.js';
import { storageEstimate } from '../store.js';
import { voiceStatus } from '../speech.js';
import { getTheme } from '../theme.js';
import { APP_VERSION } from '../version.js';
import { isStandalone } from './install.js';

/** Когда выложена версия, которая сейчас открыта: дата index.html от сервера. Не знаем — null. */
function appBuild() {
  const d = new Date(document.lastModified);
  // Без даты от сервера браузер подставляет текущее время
  return Number.isNaN(d.getTime()) || Date.now() - d.getTime() < 5000 ? null : d.toISOString();
}

/** Модель и точная версия системы: отдаёт только Chrome и родственные ему. На iPhone модели нет. */
async function details() {
  try {
    const d = await navigator.userAgentData?.getHighEntropyValues(['model', 'platformVersion']);
    return { model: d?.model || null, osVersion: d?.platformVersion || null };
  } catch {
    return { model: null, osVersion: null };
  }
}

/** langs — языки слов в словаре: по каждому проверяем, есть ли голос. */
export async function deviceInfo(langs) {
  const [more, storage] = await Promise.all([details(), storageEstimate()]);
  return {
    ...parseUserAgent(navigator.userAgent),
    ...more,
    userAgent: navigator.userAgent,
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
    screen: `${window.screen.width}×${window.screen.height}`,
    window: `${window.innerWidth}×${window.innerHeight}`,
    pixelRatio: window.devicePixelRatio,
    installed: isStandalone(),
    insideTelegram: Boolean(window.TelegramWebviewProxy || window.TelegramWebview),
    theme: getTheme(),
    voices: Object.fromEntries(langs.map((l) => [l, voiceStatus(l)])),
    storageBytes: storage.bytes,
    storagePersisted: storage.persisted,
    version: APP_VERSION,
    build: appBuild(),
  };
}

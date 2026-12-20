// Запасные шрифты для языков, знаков которых нет в Onest (иероглифы, арабское письмо).
// Шрифт берётся из реестра (langs.js → font) и подключается с Google Fonts, только если
// в словаре есть слова на этом языке. Google отдаёт шрифт кусками по unicode-range, поэтому
// скачиваются только нужные знаки. Без сети — системный шрифт; sw.js кэширует то, что скачалось.

import { getLang } from './langs.js';

const linked = new Set();
const families = [];

/** Подключить шрифты для языков (коды). Повторный вызов ничего не дублирует. */
export function ensureFonts(codes) {
  if (typeof document === 'undefined' || !document.head) return;
  let changed = false;
  for (const code of new Set(codes)) {
    const font = getLang(code).font;
    if (!font || linked.has(font.css)) continue;
    linked.add(font.css);
    families.push(font.family);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = font.css;
    document.head.append(link);
    changed = true;
  }
  // Запасные шрифты встают в стек после Onest: --font-extra из css/tokens.css
  if (changed) {
    document.documentElement.style.setProperty('--font-extra', `${families.map((f) => `"${f}"`).join(', ')}, system-ui`);
  }
}

/** Подключить шрифты для языков, которые есть в словаре. */
export function ensureFontsForWords(words) {
  ensureFonts((words || []).map((w) => w.lang));
}

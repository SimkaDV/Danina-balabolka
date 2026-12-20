// Темы оформления. Сами цвета — в css/themes.css, здесь только выбор темы.
// Первое применение делает inline-скрипт в <head> index.html (до отрисовки,
// чтобы не мигала чужая тема) — его логика должна совпадать с applyTheme().
// Бэкап (этап 8) сохраняет getTheme() и восстанавливает через setTheme().

export const THEME_KEY = 'balabolka.theme';
/** Ключ до переименования «Зубрилка» → «Балаболка»; читается, пока тему не выберут заново. */
export const LEGACY_THEME_KEY = 'zubrilka.theme';
export const DEFAULT_THEME = 'forest';

/** Доступные темы в порядке показа в настройках. */
export const THEMES = Object.freeze([
  { id: 'forest', name: 'Лес', note: 'Зелёная, основная' },
  { id: 'classic', name: 'Классика', note: 'Светлая с синим' },
]);

const isTheme = (id) => THEMES.some((t) => t.id === id);

/** Текущая сохранённая тема (или тема по умолчанию). */
export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY) ?? localStorage.getItem(LEGACY_THEME_KEY);
    if (isTheme(saved)) return saved;
  } catch { /* localStorage недоступен */ }
  return DEFAULT_THEME;
}

/** Применить тему к странице, не сохраняя: атрибут на <html> и цвет строки состояния. */
export function applyTheme(id) {
  const theme = isTheme(id) ? id : DEFAULT_THEME;
  const root = document.documentElement;
  root.dataset.theme = theme;

  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  // Цвет берём из CSS (--bg), чтобы hex жили только в themes.css.
  meta.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  return theme;
}

/** Выбрать тему: сохранить и сразу применить. Возвращает применённую тему. */
export function setTheme(id) {
  const theme = applyTheme(id);
  try {
    localStorage.setItem(THEME_KEY, theme);
    localStorage.removeItem(LEGACY_THEME_KEY);
  } catch (err) {
    console.warn('[theme] не удалось сохранить тему', err);
  }
  window.dispatchEvent(new CustomEvent('theme:change', { detail: theme }));
  return theme;
}

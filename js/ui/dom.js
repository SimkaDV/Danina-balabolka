// DOM-хелперы: h(), иконки, toast, confirm-модалка.

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'g']);

/**
 * Создать элемент.
 *   h('button', { class: 'btn', onClick: fn, 'aria-label': '…' }, 'Текст', child)
 * attrs: class/className, style (строка или объект), dataset (объект),
 * on* — обработчики, boolean — атрибут-флаг, null/undefined/false — пропуск.
 * children: строки, числа, узлы, массивы; null/false пропускаются.
 */
export function h(tag, attrs, ...children) {
  if (attrs == null || typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs)) {
    if (attrs != null) children.unshift(attrs);
    attrs = {};
  }
  const isSvg = SVG_TAGS.has(tag);
  const el = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);

  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class' || key === 'className') {
      el.setAttribute('class', Array.isArray(value) ? value.filter(Boolean).join(' ') : value);
    } else if (key === 'style' && typeof value === 'object') {
      Object.assign(el.style, value);
    } else if (key === 'dataset') {
      Object.assign(el.dataset, value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'value' && 'value' in el) {
      el.value = value;
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children) {
    if (child == null || child === false || child === true) continue;
    if (Array.isArray(child)) append(el, child);
    else el.append(child instanceof Node ? child : String(child));
  }
}

/** Очистить узел и вставить новое содержимое. */
export function mount(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

// ---------- Иконки (stroke, 24×24) ----------
const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9H15v-6H9v6H3z"/>',
  book: '<path d="M5 4h13v16H7a2 2 0 0 1-2-2z"/><path d="M9 8h6"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4-4"/>',
  speaker: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M12 9v6M9 12h6"/>',
  share: '<path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  menu: '<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>',
  wrench: '<path d="M14 6a4 4 0 0 0 5 5l-8 8a2 2 0 0 1-3-3l8-8a4 4 0 0 0-2-2z"/>',
};

export function icon(name, size = 24, strokeWidth = 2) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', strokeWidth);
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] || '';
  return svg;
}

// ---------- Toast ----------
/**
 * Короткое уведомление внизу экрана.
 * @param {string} text
 * @param {{type?: 'info'|'success'|'error', duration?: number}} [opts]
 */
export function toast(text, { type = 'info', duration = 2600 } = {}) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const el = h('div', { class: ['toast', type !== 'info' && `toast--${type}`], role: type === 'error' ? 'alert' : 'status' }, text);
  host.append(el);
  const remove = () => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 220);
  };
  const timer = setTimeout(remove, duration);
  el.addEventListener('click', () => { clearTimeout(timer); remove(); });
}

// ---------- Confirm-модалка ----------
/**
 * Модальное подтверждение. Возвращает Promise<boolean>.
 * @param {{title: string, text?: string, ok?: string, cancel?: string, danger?: boolean}} opts
 */
export function confirmDialog({ title, text, ok = 'Да', cancel = 'Отмена', danger = false }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const titleId = `modal-title-${Date.now()}`;

    const close = (result) => {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      resolve(result);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close(false);
    };

    const okBtn = h('button', {
      class: ['btn', 'btn--block', danger ? 'btn--danger' : 'btn--primary'],
      type: 'button',
      onClick: () => close(true),
    }, ok);
    const cancelBtn = h('button', { class: 'btn btn--block btn--ghost', type: 'button', onClick: () => close(false) }, cancel);

    const overlay = h('div', {
      class: 'modal',
      onClick: (e) => { if (e.target === overlay) close(false); },
    },
      h('div', { class: 'modal__box', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
        h('div', { class: 'modal__title', id: titleId }, title),
        text && h('p', { class: 'modal__text' }, text),
        h('div', { class: 'modal__actions' }, okBtn, cancelBtn),
      ),
    );

    document.addEventListener('keydown', onKey);
    document.body.append(overlay);
    (danger ? cancelBtn : okBtn).focus();
  });
}

// ---------- Шторка снизу (меню фильтров) ----------
/**
 * Открыть шторку снизу. Закрывается по фону, Esc и через возвращённую функцию.
 * @param {{title: string, body: Node|Node[], footer?: Node|Node[], onClose?: () => void}} opts
 * @returns {() => void} close
 */
export function openSheet({ title, body, footer, onClose }) {
  const prevFocus = document.activeElement;
  const titleId = `sheet-title-${Date.now()}`;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', close);
    overlay.remove();
    if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
    if (onClose) onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };

  const box = h('div', { class: 'modal__box sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' },
    h('div', { class: 'sheet__head' },
      h('div', { class: 'modal__title', id: titleId }, title),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Закрыть', onClick: close }, icon('close', 22, 2.2)),
    ),
    h('div', { class: 'sheet__body' }, body),
    footer ? h('div', { class: 'sheet__foot' }, footer) : null,
  );
  const overlay = h('div', { class: 'modal', onClick: (e) => { if (e.target === overlay) close(); } }, box);

  document.addEventListener('keydown', onKey);
  // Смена экрана (кнопка «назад», переход по ссылке) закрывает шторку
  window.addEventListener('hashchange', close);
  document.body.append(overlay);
  (box.querySelector('[aria-checked="true"], [aria-pressed="true"]') || box).focus();
  return close;
}

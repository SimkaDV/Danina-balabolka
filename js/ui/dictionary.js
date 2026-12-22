// Словарь: поиск, фильтры (язык, статус, категории), сортировка, список слов.
// Логика фильтрации — в js/dict.js. Здесь только DOM.
import { getState } from '../store.js';
import { STATUS_LABELS } from '../model.js';
import { getLang, langAttrs, langName } from '../langs.js';
import { WHICH, WHICH_LABELS, filterWords } from '../srs.js';
import {
  filterDictionary, listLangs, listCategories, countLabel, relativeDay, SORT, SORT_LABELS,
} from '../dict.js';
import { h, icon, openSheet } from './dom.js';

export const screenClass = 'screen--dict';

/** Сколько строк рисуем сразу; дальше — «Показать ещё». */
const PAGE = 100;
const SEARCH_DELAY = 150;

/** Порядок пунктов в меню «Статус». */
const WHICH_ORDER = [WHICH.ALL, WHICH.NEW, WHICH.LEARNING, WHICH.REVIEW, WHICH.LEARNED, WHICH.HARD, WHICH.DUE];

/** Класс плашки по статусу слова. */
export const STATUS_BADGE = Object.freeze({
  new: 'badge--new',
  learning: 'badge--learning',
  review: 'badge--repeat',
  learned: 'badge--learned',
});

/** Состояние экрана живёт между заходами: фильтры и прокрутка сохраняются при переходе в карточку. */
const view = {
  query: '',
  lang: '',
  which: WHICH.ALL,
  categories: [],
  sort: SORT.RECENT,
  limit: PAGE,
  scrollY: 0,
  restore: false,
};

let timer = null;

export function destroy() {
  clearTimeout(timer);
  view.scrollY = window.scrollY;
  view.restore = location.hash.startsWith('#/word/');
}

export function statusBadge(w) {
  return h('span', { class: ['badge', STATUS_BADGE[w.status]] }, STATUS_LABELS[w.status].toLowerCase());
}

function wordRow(w) {
  const meta = [...w.categories, w.lastReviewedAt ? relativeDay(w.lastReviewedAt) : 'ещё не было'];
  return h('li', null,
    h('a', { class: 'dict-row', href: `#/word/${encodeURIComponent(w.id)}` },
      h('div', { class: 'dict-row__main' },
        h('div', { class: 'dict-row__word' },
          h('bdi', langAttrs(w.lang), w.word),
          w.transcription ? h('span', { class: 'dict-row__tr' }, ` ${w.transcription}`) : null,
        ),
        h('div', { class: 'dict-row__trans', lang: 'ru' }, w.translations.join(', ')),
        h('div', { class: 'dict-row__meta' }, meta.join(' · ')),
      ),
      h('div', { class: 'dict-row__badges' },
        statusBadge(w),
        w.hard ? h('span', { class: 'badge badge--hard' }, 'трудное') : null,
      ),
    ),
  );
}

function emptyDictionary() {
  return h('div', { class: 'screen__body' },
    h('div', { class: 'page-head' }, h('h1', null, 'Словарь')),
    h('div', { class: 'empty' },
      h('div', { class: 'empty__icon' }, icon('book', 28)),
      h('div', { class: 'empty__title' }, 'Словарь пока пуст'),
      h('p', null, 'Попроси нейросеть составить список слов по нашему промпту и вставь ответ — слова появятся здесь.'),
      h('a', { class: 'btn btn--primary', href: '#/import' }, icon('plus', 20, 2.4), 'Импорт слов'),
    ),
  );
}

/** Пункт меню-шторки с галочкой. */
function sheetOption(label, count, checked, onClick, role = 'menuitemradio') {
  return h('button', {
    class: 'sheet-option',
    type: 'button',
    role,
    'aria-checked': String(checked),
    onClick,
  },
    h('span', { class: 'sheet-option__label' }, label),
    count != null ? h('span', { class: 'sheet-option__count' }, String(count)) : null,
    h('span', { class: 'sheet-option__check', 'aria-hidden': 'true' }, icon('check', 18, 2.6)),
  );
}

export function render({ params } = {}) {
  const words = getState().words;
  if (!words.length) return emptyDictionary();

  // Переход с главной: #/dict?which=learned&lang=en — открыть словарь с этим фильтром
  const which = params?.get('which');
  if (which && Object.values(WHICH).includes(which)) {
    Object.assign(view, { query: '', which, categories: [], lang: params.get('lang') || '' });
    view.restore = false;
    history.replaceState(null, '', '#/dict');
  }

  const now = new Date();
  const langs = listLangs(words);
  if (view.lang && !langs.some((l) => l.code === view.lang)) view.lang = '';
  pruneCategories();
  // Возврат из карточки слова — сохраняем «Показать ещё» и прокрутку
  const restoring = view.restore;
  view.restore = false;
  if (!restoring) {
    view.limit = PAGE;
    view.scrollY = 0;
  }

  // ---------- Поиск ----------
  const search = h('input', {
    type: 'search',
    placeholder: 'Поиск по слову или переводу',
    'aria-label': 'Поиск по слову или переводу',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'search',
    value: view.query,
  });
  const clearBtn = h('button', { class: 'icon-btn dict-search__clear', type: 'button', 'aria-label': 'Очистить поиск' }, icon('close', 18, 2.4));
  clearBtn.hidden = !view.query;
  search.addEventListener('input', () => {
    clearBtn.hidden = !search.value;
    clearTimeout(timer);
    timer = setTimeout(() => {
      view.query = search.value;
      view.limit = PAGE;
      refresh();
    }, SEARCH_DELAY);
  });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') search.blur(); });
  clearBtn.addEventListener('click', () => {
    clearTimeout(timer);
    search.value = '';
    view.query = '';
    clearBtn.hidden = true;
    view.limit = PAGE;
    refresh();
    search.focus();
  });

  // ---------- Фильтры ----------
  // Больше трёх языков — в ряду фильтров коды (EN, ZH…), чтобы статус и категории были видны
  const shortLangs = langs.length > 3;
  const langChips = langs.length > 1 ? langs.map(({ code }) => {
    const name = langName(code);
    const b = h('button', {
      class: 'chip', type: 'button', 'aria-pressed': 'false', dataset: { lang: code },
      'aria-label': shortLangs ? name : null, title: shortLangs ? name : null,
    }, shortLangs ? getLang(code).short : name);
    b.addEventListener('click', () => {
      view.lang = view.lang === code ? '' : code;
      pruneCategories();
      view.limit = PAGE;
      refresh();
    });
    return b;
  }) : [];
  const statusChip = h('button', { class: 'chip', type: 'button', 'aria-haspopup': 'dialog', onClick: openStatus });
  const catChip = h('button', { class: 'chip', type: 'button', 'aria-haspopup': 'dialog', onClick: openCategories });
  const sortBtn = h('button', { class: 'dict-sort', type: 'button', 'aria-haspopup': 'dialog', onClick: openSort });
  const count = h('span', { class: 'dict-count', 'aria-live': 'polite' });

  // ---------- Список ----------
  const list = h('ul', { class: 'dict-list' });
  const moreBtn = h('button', { class: 'btn btn--white btn--block dict-more', type: 'button' });
  moreBtn.addEventListener('click', () => {
    view.limit += PAGE;
    refresh();
  });
  const nothing = h('div', { class: 'empty dict-nothing' },
    h('div', { class: 'empty__title' }, 'Ничего не нашлось'),
    h('p', null, 'Попробуй другой запрос или сбрось фильтры.'),
    h('button', {
      class: 'btn btn--white btn--sm',
      type: 'button',
      onClick: () => {
        Object.assign(view, { query: '', lang: '', which: WHICH.ALL, categories: [], limit: PAGE });
        search.value = '';
        clearBtn.hidden = true;
        refresh();
      },
    }, 'Сбросить фильтры'),
  );

  function pruneCategories() {
    const avail = new Set(listCategories(words, view.lang).map((c) => c.name));
    view.categories = view.categories.filter((c) => avail.has(c));
  }

  function chipLabel(text) {
    return [text, h('span', { class: 'chip__caret', 'aria-hidden': 'true' }, '▾')];
  }

  function refresh() {
    const found = filterDictionary(words, view, now);

    for (const b of langChips) b.setAttribute('aria-pressed', String(b.dataset.lang === view.lang));
    statusChip.classList.toggle('is-active', view.which !== WHICH.ALL);
    statusChip.replaceChildren(...chipLabel(view.which === WHICH.ALL ? 'Статус' : WHICH_LABELS[view.which]));
    const cats = listCategories(words, view.lang);
    catChip.hidden = cats.length === 0;
    catChip.classList.toggle('is-active', view.categories.length > 0);
    catChip.replaceChildren(...chipLabel(view.categories.length ? `Категории · ${view.categories.length}` : 'Категории'));
    sortBtn.replaceChildren(SORT_LABELS[view.sort], h('span', { 'aria-hidden': 'true' }, ' ▾'));
    count.textContent = countLabel(found.length, words.length);

    const frag = document.createDocumentFragment();
    for (const w of found.slice(0, view.limit)) frag.append(wordRow(w));
    list.replaceChildren(frag);
    list.hidden = found.length === 0;
    nothing.hidden = found.length > 0;

    const rest = found.length - view.limit;
    moreBtn.hidden = rest <= 0;
    moreBtn.textContent = `Показать ещё ${Math.min(rest, PAGE)}`;
  }

  function openStatus() {
    const base = filterWords(words, { lang: view.lang, categories: view.categories }, now);
    let close;
    const opts = WHICH_ORDER.map((which) => sheetOption(
      WHICH_LABELS[which],
      which === WHICH.ALL ? base.length : filterWords(base, { which }, now).length,
      view.which === which,
      () => {
        view.which = which;
        view.limit = PAGE;
        refresh();
        close();
      },
    ));
    close = openSheet({ title: 'Статус', body: h('div', { class: 'sheet-list', role: 'menu' }, opts) });
  }

  function openCategories() {
    const cats = listCategories(words, view.lang);
    const selected = new Set(view.categories);
    const opts = cats.map(({ name, count: n }) => {
      const b = sheetOption(name, n, selected.has(name), () => {
        if (selected.has(name)) selected.delete(name);
        else selected.add(name);
        b.setAttribute('aria-checked', String(selected.has(name)));
        apply();
      }, 'menuitemcheckbox');
      return b;
    });
    function apply() {
      view.categories = cats.map((c) => c.name).filter((c) => selected.has(c));
      view.limit = PAGE;
      refresh();
    }
    let close;
    const reset = h('button', {
      class: 'btn btn--ghost btn--sm',
      type: 'button',
      onClick: () => {
        selected.clear();
        opts.forEach((b) => b.setAttribute('aria-checked', 'false'));
        apply();
      },
    }, 'Сбросить');
    const done = h('button', { class: 'btn btn--primary btn--sm', type: 'button', onClick: () => close() }, 'Готово');
    close = openSheet({
      title: 'Категории',
      body: h('div', { class: 'sheet-list', role: 'menu' }, opts),
      footer: [reset, done],
    });
  }

  function openSort() {
    let close;
    const opts = Object.values(SORT).map((s) => sheetOption(SORT_LABELS[s], null, view.sort === s, () => {
      view.sort = s;
      refresh();
      close();
    }));
    close = openSheet({ title: 'Порядок', body: h('div', { class: 'sheet-list', role: 'menu' }, opts) });
  }

  refresh();

  if (restoring && view.scrollY) {
    const y = view.scrollY;
    // Роутер прокручивает наверх после render() — восстанавливаем после него
    requestAnimationFrame(() => window.scrollTo(0, y));
  }

  return h('div', { class: 'screen__body dict' },
    h('div', { class: 'dict-bar' },
      h('div', { class: 'page-head' },
        h('h1', null, 'Словарь'),
        h('a', { class: 'icon-btn icon-btn--accent', href: '#/import', 'aria-label': 'Добавить слова' }, icon('plus', 22, 2.4)),
      ),
      h('label', { class: 'field field--soft dict-search' }, icon('search', 18, 2), search, clearBtn),
      h('div', { class: 'chips dict-filters', role: 'group', 'aria-label': 'Фильтры' }, langChips, statusChip, catChip),
      h('div', { class: 'dict-summary' }, count, sortBtn),
    ),
    list,
    nothing,
    moreBtn,
  );
}

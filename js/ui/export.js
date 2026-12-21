// Выгрузка (#/export): поделиться словами с одногруппником.
// Язык → категории → галочки по словам → приписка → «Поделиться» (меню системы: Telegram,
// ВКонтакте, WhatsApp…) или «Скачать .json». Логика — js/share.js, файл — список для обмена.
import { getState } from '../store.js';
import { langAttrs, langName } from '../langs.js';
import { listLangs, listCategories, plural, sortWords, SORT } from '../dict.js';
import { downloadText } from '../backup.js';
import { pickShareWords, buildShare } from '../share.js';
import { h, icon, toast } from './dom.js';

export const screenClass = 'screen--export';

/** Сколько строк слов рисуем сразу; дальше — «Показать ещё». */
const PAGE = 60;

/** Выбор живёт между заходами на вкладку и перерисовками из другой вкладки. */
const view = {
  lang: '',
  categories: [],
  excluded: new Set(),
  message: null, // своя приписка; null — собрать автоматически
  limit: PAGE,
};

const words3 = (n) => `${n} ${plural(n, ['слово', 'слова', 'слов'])}`;

/** Адрес приложения для ссылки в приписке; с localhost и file:// ссылка бесполезна — без неё. */
function appUrl() {
  if (!/^https?:$/.test(location.protocol)) return '';
  if (/^(localhost|127\.|\[::1\])|\.(localhost|test)$/.test(location.hostname)) return '';
  return location.origin + location.pathname;
}

/** Привести выбор к тому, что есть в словаре сейчас. */
function syncView(words) {
  const langs = listLangs(words).map((l) => l.code);
  if (!langs.includes(view.lang)) view.lang = langs[0] || '';
  const cats = new Set(listCategories(words, view.lang).map((c) => c.name));
  view.categories = view.categories.filter((c) => cats.has(c));
}

/** Скопировать текст: Clipboard API, а без него — через скрытое поле. */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { class: 'visually-hidden', readonly: true }, text);
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

export function render() {
  const words = getState().words;

  if (!words.length) {
    return h('div', { class: 'screen__body' },
      h('div', { class: 'page-head' }, h('h1', null, 'Выгрузка')),
      h('div', { class: 'empty' },
        h('div', { class: 'empty__icon' }, icon('share', 28)),
        h('div', { class: 'empty__title' }, 'Пока нечем делиться'),
        h('p', null, 'Добавь слова — потом их можно отправить одногруппникам.'),
        h('a', { class: 'btn btn--primary', href: '#/import' }, icon('plus', 20, 2.4), 'Импорт слов'),
      ),
    );
  }

  syncView(words);
  const root = h('div', { class: 'screen__body setup share' });

  /** Поменять выбор; приписка снова собирается автоматически. */
  function set(patch, focusKey) {
    Object.assign(view, patch, { message: null });
    if ('lang' in patch || 'categories' in patch) view.limit = PAGE;
    if ('lang' in patch) syncView(words);
    draw(focusKey);
  }

  const opts = () => ({ lang: view.lang, categories: view.categories, excluded: view.excluded, url: appUrl() });

  const pressBtn = (cls, key, pressed, label, onClick) => h('button', {
    class: cls, type: 'button', 'aria-pressed': String(pressed), 'data-focus': key, onClick,
  }, label);

  function group(id, label, control, extra) {
    return h('section', { class: 'setup-group', 'aria-labelledby': `share-${id}` },
      h('div', { class: 'setup-group__head' },
        h('h2', { class: 'setup-group__label', id: `share-${id}` }, label),
        extra || null,
      ),
      control,
    );
  }

  function draw(focusKey) {
    const langs = listLangs(words);
    const langGroup = group('lang', 'Язык',
      h('div', { class: 'chips', role: 'group', 'aria-label': 'Язык' },
        langs.map(({ code, count }) => pressBtn('chip', `lang-${code}`, view.lang === code,
          [langName(code), h('span', { class: 'chip__count' }, String(count))],
          () => set({ lang: code }, `lang-${code}`))),
      ));

    // Категории: ничего не выбрано — берём все слова языка
    const cats = listCategories(words, view.lang);
    const selected = new Set(view.categories);
    const allCats = cats.length > 0 && cats.every((c) => selected.has(c.name));
    const catGroup = cats.length ? group('cats', 'Категории',
      h('div', { class: 'setup-cats' },
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Категории' },
          cats.map(({ name, count }) => {
            const on = selected.has(name);
            return pressBtn('chip chip--tint chip--check', `cat-${name}`, on,
              [on ? icon('check', 16, 2.6) : null, name, h('span', { class: 'chip__count' }, String(count))],
              () => set({ categories: on ? view.categories.filter((c) => c !== name) : [...view.categories, name] }, `cat-${name}`));
          }),
        ),
        h('p', { class: 'setup-hint' }, view.categories.length
          ? `Выбрано ${view.categories.length} из ${cats.length}`
          : 'Ничего не выбрано — все слова языка'),
      ),
      h('button', {
        class: 'link-btn', type: 'button', 'data-focus': 'cats-all',
        onClick: () => set({ categories: allCats ? [] : cats.map((c) => c.name) }, 'cats-all'),
      }, allCats ? 'Снять все' : 'Выбрать все'),
    ) : null;

    // Слова: все слова под фильтром, галочкой можно убрать лишние
    const pool = sortWords(pickShareWords(words, { lang: view.lang, categories: view.categories }), SORT.ALPHA);
    const share = buildShare(words, opts());
    const allOn = pool.every((w) => !view.excluded.has(w.id));
    const rows = pool.slice(0, view.limit).map((w) => {
      const on = !view.excluded.has(w.id);
      return h('li', null,
        h('label', { class: 'share-word' },
          h('input', {
            type: 'checkbox', checked: on, 'data-focus': `w-${w.id}`,
            onChange: () => {
              const next = new Set(view.excluded);
              if (on) next.add(w.id); else next.delete(w.id);
              set({ excluded: next }, `w-${w.id}`);
            },
          }),
          h('span', { class: 'share-word__main' },
            h('bdi', { class: 'share-word__word', ...langAttrs(w.lang) }, w.word),
            h('span', { class: 'share-word__trans', lang: 'ru' }, w.translations.join(', ')),
          ),
        ),
      );
    });
    const more = pool.length > view.limit
      ? h('button', {
        class: 'btn btn--white btn--block btn--sm', type: 'button', 'data-focus': 'more',
        onClick: () => { view.limit += PAGE; draw('more'); },
      }, `Показать ещё ${Math.min(PAGE, pool.length - view.limit)}`)
      : null;
    const wordsGroup = group('words', `Слова · ${share.count} из ${pool.length}`,
      h('div', { class: 'share-words' }, h('ul', { class: 'share-list' }, rows), more),
      pool.length ? h('button', {
        class: 'link-btn', type: 'button', 'data-focus': 'words-all',
        onClick: () => {
          const next = new Set(view.excluded);
          for (const w of pool) { if (allOn) next.add(w.id); else next.delete(w.id); }
          set({ excluded: next }, 'words-all');
        },
      }, allOn ? 'Снять все' : 'Отметить все') : null,
    );

    const message = view.message ?? share.message;
    const textarea = h('textarea', {
      id: 'share-message', rows: 5, 'data-focus': 'message',
      onInput: (e) => { view.message = e.target.value; },
    }, message);
    const msgGroup = group('msg', 'Приписка к сообщению',
      h('div', { class: 'setup-cats' },
        h('label', { class: 'field field--area' }, textarea),
        h('p', { class: 'setup-hint' }, 'Уйдёт вместе с файлом. Можно поправить.'),
      ),
      h('button', { class: 'link-btn', type: 'button', disabled: !share.count, onClick: doCopy }, 'Копировать'));

    const summary = share.count
      ? `В файле ${words3(share.count)}, без прогресса`
      : 'Ничего не выбрано — отметь слова';

    root.replaceChildren(
      h('div', { class: 'page-head' }, h('h1', null, 'Выгрузка')),
      h('p', { class: 'share__intro' }, 'Выбери слова — Балаболка соберёт файл, который можно сразу отправить в Telegram, ВКонтакте или куда угодно.'),
      h('div', { class: 'setup__groups' }, langGroup, catGroup, wordsGroup, msgGroup),
      h('button', { class: 'btn btn--outline btn--block', type: 'button', disabled: !share.count, onClick: doDownload },
        icon('download', 20, 2.2), 'Скачать .json'),
      h('div', { class: 'setup-foot' },
        h('p', { class: 'setup-foot__note', role: 'status' }, summary),
        h('button', {
          class: 'btn btn--primary btn--block', type: 'button', disabled: !share.count, onClick: doShare,
        }, icon('share', 20, 2.2), 'Поделиться'),
      ),
    );

    if (focusKey) {
      const el = [...root.querySelectorAll('[data-focus]')].find((x) => x.dataset.focus === focusKey);
      el?.focus({ preventScroll: true });
    }
  }

  const currentText = (share) => (view.message ?? share.message);

  /**
   * Меню «Поделиться» системы. Android пускает в него не любые файлы: если .json нельзя —
   * пробуем тот же файл как .txt (Настройки принимают и его). Совсем нельзя — скачиваем
   * файл и копируем приписку. Перед navigator.share нет await: иначе браузер посчитает,
   * что нажатия не было.
   */
  function doShare() {
    const share = buildShare(getState().words, opts());
    if (!share.count) return;
    const text = currentText(share);
    const candidates = [
      new File([share.json], share.name, { type: 'application/json' }),
      new File([share.json], share.name.replace(/\.json$/, '.txt'), { type: 'text/plain' }),
    ];
    const data = candidates.map((f) => ({ files: [f], text })).find((d) => navigator.canShare?.(d));
    if (!data) {
      fallback(share, text);
      return;
    }
    navigator.share(data).catch((err) => {
      if (err?.name === 'AbortError') return; // закрыли меню — ничего не делаем
      fallback(share, text);
    });
  }

  async function fallback(share, text) {
    downloadText(share.json, share.name, 'application/json');
    const copied = await copyText(text);
    toast(copied
      ? 'Файл скачан, приписка скопирована — отправь их в мессенджер'
      : 'Файл скачан — отправь его в мессенджер', { duration: 4000 });
  }

  function doDownload() {
    const share = buildShare(getState().words, opts());
    if (!share.count) return;
    downloadText(share.json, share.name, 'application/json');
    toast(`Скачан ${share.name}`, { type: 'success' });
  }

  async function doCopy() {
    const share = buildShare(getState().words, opts());
    const ok = await copyText(currentText(share));
    toast(ok ? 'Приписка скопирована' : 'Не получилось скопировать', { type: ok ? 'success' : 'error' });
  }

  draw();
  return root;
}

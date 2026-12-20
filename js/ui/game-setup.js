// Настройка игры (#/game-setup): режим, направление, язык, какие слова, категории, сколько.
// Фильтры — srs.filterWords, списки языков и категорий — dict.js. Последние настройки — в settings.game.
import { getState, update } from '../store.js';
import { getLang, canTypeLang, langName } from '../langs.js';
import { WHICH, WHICH_LABELS, filterWords } from '../srs.js';
import { listLangs, listCategories, plural } from '../dict.js';
import {
  MODE, DIRECTION, DEFAULT_GAME_SETTINGS, selectWords,
} from '../game/session.js';
import { startGame } from '../game/current.js';
import { h, icon } from './dom.js';
import { backHead } from './stub.js';

export const screenClass = 'screen--setup';

const WHICH_ORDER = [WHICH.DUE, WHICH.NEW, WHICH.REVIEW, WHICH.LEARNING, WHICH.HARD, WHICH.LEARNED, WHICH.ALL];
/** Направления; в подписи — код выбранного языка: EN → РУ, РУ → ES. */
const directions = (code) => {
  const abbr = (code || 'ИН').toUpperCase();
  return [
    [DIRECTION.TO_RU, `${abbr} → РУ`, 'С иностранного на русский'],
    [DIRECTION.FROM_RU, `РУ → ${abbr}`, 'С русского на иностранный'],
    [DIRECTION.MIX, 'Микс', 'Направление случайно для каждой карточки'],
  ];
};
const MODES = [
  [MODE.CHOICE, 'Выбор из 4', 'Выбрать правильный вариант из четырёх'],
  [MODE.INPUT, 'Ввод слова', 'Написать ответ самому'],
];
const COUNTS = [[10, '10'], [20, '20'], [30, '30'], ['all', 'Все'], ['custom', 'Своё']];
const MAX_CUSTOM = 500;

/** Режим «ввод» на языке, на котором писать нельзя (langs.js → input: false). */
const typeLocked = (s) => s.mode === MODE.INPUT && Boolean(s.lang) && !canTypeLang(s.lang);

/** Направление, с которым пойдёт игра: при typeLocked — только ИН → РУ (выбор игрока не теряем). */
const effectiveDirection = (s) => (typeLocked(s) ? DIRECTION.TO_RU : s.direction);

/** Сохранённые настройки, приведённые к тому, что есть в словаре. */
function loadSettings(words) {
  const saved = getState().settings.game || {};
  const s = { ...DEFAULT_GAME_SETTINGS, ...saved, categories: [...(saved.categories || [])] };
  if (!Object.values(MODE).includes(s.mode)) s.mode = DEFAULT_GAME_SETTINGS.mode;
  if (!Object.values(DIRECTION).includes(s.direction)) s.direction = DEFAULT_GAME_SETTINGS.direction;
  if (!Object.values(WHICH).includes(s.which)) s.which = DEFAULT_GAME_SETTINGS.which;
  if (![10, 20, 30, 'all', 'custom'].includes(s.count)) s.count = DEFAULT_GAME_SETTINGS.count;
  const langs = listLangs(words).map((l) => l.code);
  if (!langs.includes(s.lang)) s.lang = langs[0] || '';
  const cats = new Set(listCategories(words, s.lang).map((c) => c.name));
  s.categories = s.categories.filter((c) => cats.has(c));
  // Первый заход: «Пора повторить», а если повторять нечего — «Новые»
  if (!saved.which && !filterWords(words, { lang: s.lang, which: WHICH.DUE }).length) s.which = WHICH.NEW;
  return s;
}

function saveSettings(s) {
  update((st) => { st.settings.game = { ...s, categories: [...s.categories] }; });
}

function group(label, control, extra) {
  const id = `setup-${label.replace(/\s+/g, '-')}`;
  return h('section', { class: 'setup-group', 'aria-labelledby': id },
    h('div', { class: 'setup-group__head' },
      h('h2', { class: 'setup-group__label', id }, label),
      extra || null,
    ),
    control,
  );
}

export function render({ navigate }) {
  const words = getState().words;

  if (!words.length) {
    return h('div', { class: 'screen__body' },
      backHead('Настройка игры', '#/'),
      h('div', { class: 'empty' },
        h('div', { class: 'empty__icon' }, icon('book', 28)),
        h('div', { class: 'empty__title' }, 'Пока нечего учить'),
        h('p', null, 'Сначала добавь слова — потом можно играть.'),
        h('a', { class: 'btn btn--primary', href: '#/import' }, icon('plus', 20, 2.4), 'Импорт слов'),
      ),
    );
  }

  const s = loadSettings(words);
  const root = h('div', { class: 'screen__body setup' });

  function set(patch, focusKey) {
    Object.assign(s, patch);
    if ('lang' in patch) {
      const cats = new Set(listCategories(words, s.lang).map((c) => c.name));
      s.categories = s.categories.filter((c) => cats.has(c));
    }
    saveSettings(s);
    draw(focusKey);
  }

  /** Кнопка сегмент-контрола или чип; data-focus — чтобы вернуть фокус после перерисовки. */
  const pressBtn = (cls, key, pressed, label, onClick, attrs = {}) => h('button', {
    class: cls, type: 'button', 'aria-pressed': String(pressed), 'data-focus': key, onClick, ...attrs,
  }, label);

  function draw(focusKey) {
    const now = new Date();
    const base = { lang: s.lang, categories: s.categories };
    const newPerGame = getState().settings.newPerGame;
    const sel = selectWords(words, { ...s, newPerGame }, now);
    const matched = sel.matched;
    const inGame = sel.picked.length;
    const limited = sel.available < matched;

    const mode = h('div', { class: 'segmented segmented--lg', role: 'group', 'aria-label': 'Режим' },
      MODES.map(([id, label, title]) => pressBtn('', `mode-${id}`, s.mode === id, label,
        () => set({ mode: id }, `mode-${id}`), { title })),
    );

    // Писать на этом языке нельзя (langs.js → input: false): в режиме «ввод» только ИН → РУ.
    const locked = typeLocked(s);
    const dirNow = effectiveDirection(s);
    const directionSeg = h('div', { class: 'segmented segmented--lg', role: 'group', 'aria-label': 'Направление' },
      directions(s.lang).map(([id, label, title]) => pressBtn('', `dir-${id}`, dirNow === id, label,
        () => set({ direction: id }, `dir-${id}`),
        { title, disabled: locked && id !== DIRECTION.TO_RU, 'aria-describedby': locked ? 'setup-dir-note' : null })),
    );
    const direction = locked
      ? h('div', { class: 'setup-dir' }, directionSeg,
        h('p', { class: 'setup-hint', id: 'setup-dir-note' }, getLang(s.lang).inputNote))
      : directionSeg;

    const langs = listLangs(words);
    const lang = h('div', { class: 'chips', role: 'group', 'aria-label': 'Язык' },
      langs.map(({ code, count }) => pressBtn('chip', `lang-${code}`, s.lang === code,
        [langName(code), h('span', { class: 'chip__count' }, String(count))],
        () => set({ lang: code }, `lang-${code}`))),
    );

    const which = h('div', { class: 'chips', role: 'group', 'aria-label': 'Какие слова' },
      WHICH_ORDER.map((id) => {
        const n = filterWords(words, { ...base, which: id }, now).length;
        return pressBtn('chip', `which-${id}`, s.which === id,
          [WHICH_LABELS[id], h('span', { class: 'chip__count' }, String(n))],
          () => set({ which: id }, `which-${id}`));
      }),
    );

    const cats = listCategories(words, s.lang);
    const selected = new Set(s.categories);
    const allSelected = cats.length > 0 && cats.every((c) => selected.has(c.name));
    const categories = cats.length ? group('Категории',
      h('div', { class: 'setup-cats' },
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Категории' },
          cats.map(({ name, count }) => {
            const on = selected.has(name);
            return pressBtn('chip chip--tint chip--check', `cat-${name}`, on,
              [on ? icon('check', 16, 2.6) : null, name, h('span', { class: 'chip__count' }, String(count))],
              () => {
                const next = on ? s.categories.filter((c) => c !== name) : [...s.categories, name];
                set({ categories: next }, `cat-${name}`);
              });
          }),
        ),
        h('p', { class: 'setup-hint' }, s.categories.length
          ? `Выбрано ${s.categories.length} из ${cats.length}`
          : 'Ничего не выбрано — берём слова из всех категорий'),
      ),
      h('button', {
        class: 'link-btn', type: 'button', 'data-focus': 'cats-all',
        onClick: () => set({ categories: allSelected ? [] : cats.map((c) => c.name) }, 'cats-all'),
      }, allSelected ? 'Снять все' : 'Выбрать все'),
    ) : null;

    const countSeg = h('div', { class: 'segmented segmented--lg', role: 'group', 'aria-label': 'Сколько слов' },
      COUNTS.map(([id, label]) => pressBtn('', `count-${id}`, s.count === id, label,
        () => set({ count: id }, id === 'custom' ? 'custom-input' : `count-${id}`))),
    );
    const custom = s.count === 'custom' ? h('div', { class: 'setup-custom' },
      h('label', { class: 'form-label', for: 'setup-custom' }, 'Своё число'),
      h('div', { class: 'field setup-custom__field' },
        h('input', {
          id: 'setup-custom', type: 'number', inputmode: 'numeric', min: 1, max: MAX_CUSTOM, step: 1,
          value: String(s.customCount), 'data-focus': 'custom-input',
          onChange: (e) => {
            const n = Math.max(1, Math.min(MAX_CUSTOM, Math.floor(Number(e.target.value)) || 1));
            set({ customCount: n }, 'custom-input');
          },
        }),
        h('span', null, plural(Number(s.customCount) || 0, ['слово', 'слова', 'слов'])),
      ),
    ) : null;

    const summary = matched
      ? `Подходит ${matched} ${plural(matched, ['слово', 'слова', 'слов'])}, в игре будет ${inGame}`
        + (limited ? ` (новых не больше ${newPerGame} — см. Настройки)` : '')
      : 'Под эти настройки слов нет — выбери другие';

    root.replaceChildren(
      backHead('Настройка игры', '#/'),
      h('div', { class: 'setup__groups' },
        group('Режим', mode),
        group('Направление', direction),
        group('Язык', lang),
        group('Какие слова', which),
        categories,
        group('Сколько слов', h('div', { class: 'setup-count' }, countSeg, custom)),
      ),
      h('div', { class: 'setup-foot' },
        h('p', { class: 'setup-foot__note', role: 'status' }, summary),
        h('button', { class: 'btn btn--primary btn--block', type: 'button', disabled: !inGame, onClick: start }, 'Начать'),
      ),
    );

    if (focusKey) {
      const el = [...root.querySelectorAll('[data-focus]')].find((x) => x.dataset.focus === focusKey);
      el?.focus({ preventScroll: true });
    }
  }

  function start() {
    const direction = effectiveDirection(s);
    const settings = { ...s, direction, categories: [...s.categories], newPerGame: getState().settings.newPerGame };
    const { picked } = selectWords(getState().words, settings, new Date());
    if (!picked.length) return;
    startGame({ words: picked, mode: s.mode, direction, settings });
    navigate('/game');
  }

  draw();
  return root;
}

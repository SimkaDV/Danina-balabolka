// Главная (#/): «Пора повторить» с запуском игры, быстрый старт, счётчики по статусам,
// прогресс по языкам, напоминание о бэкапе, подсказка «Добавь на главный экран».
import { langName } from '../langs.js';
import { getState, update } from '../store.js';
import { STATUS } from '../model.js';
import { WHICH, filterWords, nextDueAt } from '../srs.js';
import { listLangs, plural, relativeDay } from '../dict.js';
import { MODE, DIRECTION, WHICH_TODAY, DEFAULT_GAME_SETTINGS, selectWords } from '../game/session.js';
import { startGame } from '../game/current.js';
import { backupReminder, downloadBackup } from '../backup.js';
import { playSound } from '../sounds.js';
import { h, icon, mount, toast } from './dom.js';
import { installHint } from './install.js';
import { segmented } from './segmented.js';

export const screenClass = 'screen--home';

const dateFmt = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
const words3 = (n) => plural(n, ['слово', 'слова', 'слов']);

const STATUS_TILES = [
  [WHICH.NEW, 'Новые', 'badge--new'],
  [WHICH.LEARNING, 'Учу', 'badge--learning'],
  [WHICH.REVIEW, 'Повторить', 'badge--repeat'],
  [WHICH.LEARNED, 'Выучено', 'badge--learned'],
  [WHICH.HARD, 'Трудные', 'badge--hard'],
];

function head() {
  const date = dateFmt.format(new Date());
  return h('div', null,
    h('div', { class: 'home__date' }, date.charAt(0).toUpperCase() + date.slice(1)),
    h('h1', { class: 'home__title' }, 'Сегодня'),
  );
}

/** Напоминание о бэкапе (или null). */
function backupCard(rerender) {
  const r = backupReminder(getState());
  if (!r.show) return null;
  const text = r.never
    ? `Ты учишь слова уже ${r.days} ${plural(r.days, ['день', 'дня', 'дней'])}, а бэкапа ещё не было.`
    : `Последний бэкап — ${r.days} ${plural(r.days, ['день', 'дня', 'дней'])} назад.`;
  return h('section', { class: 'notice', 'aria-labelledby': 'backup-notice-title' },
    h('div', { class: 'notice__icon' }, icon('save', 22)),
    h('div', { class: 'notice__body' },
      h('h2', { class: 'notice__title', id: 'backup-notice-title' }, 'Пора сделать бэкап'),
      h('p', { class: 'notice__text' }, text, ' Прогресс хранится только в этом браузере.'),
      h('div', { class: 'notice__actions' },
        h('button', {
          class: 'btn btn--primary btn--sm',
          type: 'button',
          onClick: () => {
            const name = downloadBackup();
            playSound('save');
            toast(`Бэкап сохранён: ${name}`, { type: 'success' });
            rerender();
          },
        }, 'Сделать бэкап'),
        h('button', {
          class: 'btn btn--ghost btn--sm',
          type: 'button',
          onClick: () => {
            update((s) => { s.meta.backupReminderSnoozedAt = new Date().toISOString(); });
            rerender();
          },
        }, 'Позже'),
      ),
    ),
  );
}

/** Пустое состояние: слов ещё нет. */
function welcome() {
  return h('section', { class: 'card card--lg card--accent home-hero', 'aria-labelledby': 'welcome-title' },
    h('h2', { class: 'home-hero__title', id: 'welcome-title' }, 'Начнём с первых слов'),
    h('p', { class: 'home-hero__text' },
      'Скопируй промпт, отдай его нейросети вместе со своим списком или фото учебника — и вставь ответ. Балаболка сама разложит слова по категориям.'),
    h('a', { class: 'btn btn--white btn--block', href: '#/import' }, icon('plus', 20, 2.4), 'Импортировать слова'),
    h('a', { class: 'home-hero__link', href: '#/settings' }, 'Есть бэкап? Загрузи его в Настройках'),
  );
}

/** Язык главной: из настроек игры, если он есть в словаре. */
function currentLang(words) {
  const langs = listLangs(words).map((l) => l.code);
  const saved = getState().settings.game?.lang;
  return langs.includes(saved) ? saved : langs[0];
}

function setLang(lang) {
  update((s) => { s.settings.game = { ...(s.settings.game || {}), lang }; });
}

export function render({ navigate }) {
  const root = h('div', { class: 'screen__body home' });

  function draw() {
    const st = getState();
    const words = st.words;
    if (!words.length) {
      mount(root, head(), backupCard(draw), welcome(), installHint({}));
      return;
    }

    const now = new Date();
    const lang = currentLang(words);
    const langWords = words.filter((w) => w.lang === lang);
    const newPerGame = st.settings.newPerGame;
    const saved = { ...DEFAULT_GAME_SETTINGS, ...(st.settings.game || {}) };
    const mode = Object.values(MODE).includes(saved.mode) ? saved.mode : MODE.CHOICE;
    const direction = Object.values(DIRECTION).includes(saved.direction) ? saved.direction : DIRECTION.TO_RU;

    const due = filterWords(langWords, { which: WHICH.DUE }, now).length;
    const today = selectWords(langWords, { which: WHICH_TODAY, count: 'all', newPerGame }, now);
    const fresh = today.picked.filter((w) => w.status === STATUS.NEW).length;
    const hardCount = langWords.filter((w) => w.hard).length;

    /** Запустить игру по готовым настройкам. */
    const play = (settings) => {
      const s = { ...DEFAULT_GAME_SETTINGS, mode, direction, lang, categories: [], newPerGame, ...settings };
      const { picked } = selectWords(getState().words, s, new Date());
      if (!picked.length) { toast('Под эти условия слов нет'); return; }
      startGame({ words: picked, mode: s.mode, direction: s.direction, settings: s });
      navigate('/game');
    };
    // «Учить» и первые две плитки быстрого старта: слова на сегодня, а если их нет — 10 случайных
    const todayOr10 = (m) => (today.available
      ? play({ which: WHICH_TODAY, count: 'all', mode: m })
      : play({ which: WHICH.ALL, count: 10, mode: m }));

    // ---------- Язык ----------
    const langs = listLangs(words);
    const langSwitch = langs.length > 1 ? segmented({ class: 'home-langs', 'aria-label': 'Язык' },
      langs.map(({ code }) => h('button', {
        type: 'button',
        'aria-pressed': String(code === lang),
        onClick: () => { setLang(code); draw(); },
      }, langName(code))),
    ) : null;

    // ---------- Пора повторить ----------
    let hero;
    if (today.available) {
      hero = h('section', { class: 'card card--lg card--accent home-hero', 'aria-labelledby': 'due-title' },
        h('div', { class: 'home-hero__nums' },
          h('div', null,
            h('h2', { class: 'home-hero__label', id: 'due-title' }, 'Пора повторить'),
            h('div', { class: 'home-hero__big' }, String(due)),
          ),
          h('div', { class: 'home-hero__new' },
            h('div', { class: 'home-hero__label' }, 'Новых'),
            h('span', { class: 'badge badge--highlight home-hero__badge' }, `+${fresh}`),
          ),
        ),
        h('button', { class: 'btn btn--white btn--block', type: 'button', onClick: () => todayOr10(mode) },
          `Учить ${today.available} ${words3(today.available)}`),
        h('a', { class: 'home-hero__link', href: '#/game-setup' }, 'Настроить игру'),
      );
    } else {
      const next = langWords.map(nextDueAt).filter(Boolean).sort((a, b) => a - b)[0];
      hero = h('section', { class: 'card card--lg card--accent home-hero', 'aria-labelledby': 'due-title' },
        h('h2', { class: 'home-hero__title', id: 'due-title' }, 'На сегодня всё повторено'),
        h('p', { class: 'home-hero__text' }, next
          ? `Следующее повторение — ${relativeDay(next, now)}. Новых слов нет — добавь ещё или сыграй в тест.`
          : 'Новых слов нет — добавь ещё или сыграй в тест.'),
        h('a', { class: 'btn btn--white btn--block', href: '#/import' }, icon('plus', 20, 2.4), 'Добавить слова'),
        h('a', { class: 'home-hero__link', href: '#/game-setup' }, 'Настроить игру'),
      );
    }

    // ---------- Быстрый старт ----------
    const tile = (title, sub, onClick, extra = {}) => h('button', {
      class: ['quick', extra.cls], type: 'button', onClick, disabled: extra.disabled,
    }, h('span', { class: 'quick__title' }, title), h('span', { class: 'quick__sub' }, sub));
    const quick = h('section', { class: 'home-section', 'aria-labelledby': 'quick-title' },
      h('h2', { class: 'home-section__title', id: 'quick-title' }, 'Быстрый старт'),
      h('div', { class: 'quick-grid' },
        tile('Выбор ответа', '4 варианта', () => todayOr10(MODE.CHOICE)),
        tile('Написать слово', 'ввод с клавиатуры', () => todayOr10(MODE.INPUT)),
        tile('Трудные', hardCount ? `${hardCount} ${words3(hardCount)}` : 'пока нет', () => play({ which: WHICH.HARD, count: 20 }),
          { cls: 'quick--hard', disabled: !hardCount }),
        tile('Тест на 10', 'случайные слова', () => play({ which: WHICH.ALL, count: 10 })),
      ),
    );

    // ---------- Счётчики по статусам ----------
    const counts = h('section', { class: 'home-section', 'aria-labelledby': 'counts-title' },
      h('h2', { class: 'home-section__title', id: 'counts-title' }, 'Мои слова'),
      h('ul', { class: 'status-tiles' },
        STATUS_TILES.map(([which, label, cls]) => {
          const n = filterWords(langWords, { which }, now).length;
          return h('li', null, h('a', {
            class: ['status-tile', cls],
            href: `#/dict?which=${which}&lang=${encodeURIComponent(lang)}`,
            'aria-label': `${label}: ${n}. Открыть в словаре`,
          }, h('span', { class: 'status-tile__num' }, String(n)), h('span', { class: 'status-tile__label' }, label)));
        }),
      ),
    );

    // ---------- Языки ----------
    const langsSection = h('section', { class: 'home-section', 'aria-labelledby': 'langs-title' },
      h('h2', { class: 'home-section__title', id: 'langs-title' }, 'Языки'),
      langs.map(({ code, count }) => {
        const learned = words.filter((w) => w.lang === code && w.status === STATUS.LEARNED).length;
        const pct = count ? Math.round((learned / count) * 100) : 0;
        return h('div', { class: 'lang-progress' },
          h('div', { class: 'lang-progress__row' },
            h('span', { class: 'lang-progress__name' }, langName(code)),
            h('span', { class: 'lang-progress__count' }, `выучено ${learned} из ${count}`),
          ),
          h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': `${langName(code)}: выучено ${pct}%` },
            h('div', { class: 'progress__bar', style: { width: `${pct}%` } })),
        );
      }),
    );

    mount(root,
      head(),
      backupCard(draw),
      langSwitch,
      hero,
      quick,
      counts,
      langsSection,
      installHint({}),
    );
  }

  draw();
  return root;
}

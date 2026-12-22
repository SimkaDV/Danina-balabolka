// Настройки (#/settings): данные и бэкап, загрузка файла, учёба, оформление, сброс и удаление.
import { langName } from '../langs.js';
import { getState, update, storageEstimate, getCorrupt, clearCorrupt } from '../store.js';
import { resetProgress } from '../srs.js';
import { listLangs, listCategories, splitForRemoval, removeWords, plural, relativeDay, formatDate } from '../dict.js';
import { decodeBytes } from '../importer.js';
import {
  REMINDER_OPTIONS, parseBackup, downloadBackup, downloadText, corruptFileName,
} from '../backup.js';
import { THEMES, getTheme, setTheme } from '../theme.js';
import { playSound, soundsOn, setSounds } from '../sounds.js';
import { APP_VERSION, CHANGELOG } from '../version.js';
import { h, icon, mount, toast, confirmDialog, openSheet } from './dom.js';
import { installHint } from './install.js';
import { confirmAndApply } from './load-file.js';
import { segmented } from './segmented.js';

export const screenClass = 'screen--settings';

const NEW_PER_GAME = [5, 10, 15, 20, 30, 50];
const words3 = (n) => `${n} ${plural(n, ['слово', 'слова', 'слов'])}`;

/** Мини-экран темы: фон, плашка, карточка, кнопка и меню — в цветах этой темы. */
function themePreview(themeId) {
  return h('div', { class: 'theme-preview', 'data-theme': themeId, 'aria-hidden': 'true' },
    h('div', { class: 'theme-preview__screen' },
      h('div', { class: 'theme-preview__title' }),
      h('div', { class: 'theme-preview__card' },
        h('div', { class: 'theme-preview__line' }),
        h('div', { class: 'theme-preview__btn' }),
      ),
      h('div', { class: 'theme-preview__row' },
        h('div', { class: 'theme-preview__plate' }),
        h('div', { class: 'theme-preview__plate' }),
      ),
    ),
    h('div', { class: 'theme-preview__nav' },
      h('span', { class: 'is-active' }), h('span'), h('span'), h('span'),
    ),
  );
}

function appearanceSection() {
  const cards = [];

  const select = (id) => {
    if (getTheme() === id) return;
    setTheme(id);
    cards.forEach((c) => c.setAttribute('aria-checked', String(c.dataset.value === id)));
  };

  // Стрелки двигают выбор, как в нативной группе радиокнопок.
  const onKey = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = cards.indexOf(e.currentTarget);
    const next = cards[(i + step + cards.length) % cards.length];
    select(next.dataset.value);
    cards.forEach((c) => { c.tabIndex = c === next ? 0 : -1; });
    next.focus();
  };

  const current = getTheme();
  for (const t of THEMES) {
    const checked = t.id === current;
    cards.push(h('button', {
      class: 'theme-card',
      type: 'button',
      role: 'radio',
      'aria-checked': String(checked),
      tabindex: checked ? 0 : -1,
      dataset: { value: t.id },
      onClick: () => select(t.id),
      onKeydown: onKey,
    },
      themePreview(t.id),
      h('span', { class: 'theme-card__caption' },
        h('span', { class: 'theme-card__name' }, t.name),
        h('span', { class: 'theme-card__check' }, icon('check', 14, 3)),
      ),
      h('span', { class: 'theme-card__note' }, t.note),
    ));
  }

  return h('section', { class: 'settings-group' },
    h('h2', { class: 'settings-group__label', id: 'appearance-label' }, 'Оформление'),
    h('div', { class: 'theme-picker', role: 'radiogroup', 'aria-labelledby': 'appearance-label' }, cards),
  );
}

function soundsSection() {
  const row = h('button', {
    class: 'switch-row',
    type: 'button',
    role: 'switch',
    'aria-checked': String(soundsOn()),
    'aria-describedby': 'sounds-note',
    onClick: () => {
      const on = !soundsOn();
      setSounds(on);
      row.setAttribute('aria-checked', String(on));
      if (on) playSound('ok');
    },
  },
  h('span', { class: 'switch-row__text' },
    h('span', { class: 'switch-row__label' }, 'Звуки'),
    h('span', { class: 'switch-row__note', id: 'sounds-note' }, 'Игра, итоги, переключатели. Озвучка слов работает отдельно')),
  h('span', { class: 'switch', 'aria-hidden': 'true' }));
  return h('section', { class: 'settings-group', 'aria-labelledby': 'sounds-label' },
    h('h2', { class: 'settings-group__label', id: 'sounds-label' }, 'Звук'),
    row,
  );
}

/** Строка списка настроек: подпись слева, значение справа. */
function infoRow(label, value, valueClass) {
  return h('div', { class: 'set-row' },
    h('span', { class: 'set-row__label' }, label),
    h('span', { class: ['set-row__value', valueClass] }, value),
  );
}

function formatBytes(n) {
  if (n == null) return '—';
  if (n < 1024) return `${n} Б`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0).replace('.', ',')} КБ`;
  if (n < 1024 ** 3) return `${Math.round(n / 1024 / 1024)} МБ`;
  return `${(n / 1024 ** 3).toFixed(1).replace('.', ',')} ГБ`;
}

// ---------- Повреждённые данные ----------
/** Карточка, если при запуске не удалось прочитать данные: их копия отложена — дать скачать. */
function corruptNotice(redraw) {
  const copies = getCorrupt();
  if (!copies.length) return null;
  const onlyJournal = copies.every((c) => c.kind === 'journal');
  const size = formatBytes(copies.reduce((n, c) => n + c.bytes, 0));
  return h('section', { class: 'notice', 'aria-labelledby': 'corrupt-title' },
    h('div', { class: 'notice__icon' }, icon('flag', 22, 2.2)),
    h('div', { class: 'notice__body' },
      h('h2', { class: 'notice__title', id: 'corrupt-title' }, 'Найдена повреждённая копия данных'),
      h('p', { class: 'notice__text' }, onlyJournal
        ? `Не удалось прочитать журнал ответов, поэтому он начат заново. Слова и прогресс в порядке. Старый журнал (${size}) сохранён — скачай его, если хочешь попробовать восстановить.`
        : `При запуске не удалось прочитать сохранённые слова, поэтому Балаболка начала с пустого словаря. Испорченные данные (${size}) сохранены — скачай их файлом: из них можно попробовать что-то восстановить. Если есть бэкап, загрузи его ниже.`),
      h('div', { class: 'notice__actions' },
        h('button', {
          class: 'btn btn--primary btn--sm',
          type: 'button',
          onClick: () => {
            for (const c of copies) downloadText(c.raw, corruptFileName(c.kind));
            toast('Файл с копией скачан', { type: 'success' });
          },
        }, icon('download', 18, 2.2), 'Скачать файл'),
        h('button', {
          class: 'btn btn--ghost btn--sm',
          type: 'button',
          onClick: async () => {
            const ok = await confirmDialog({
              title: 'Удалить копию?',
              text: 'Повреждённая копия удалится насовсем. Сначала лучше скачать её файлом.',
              ok: 'Удалить',
              danger: true,
            });
            if (!ok) return;
            clearCorrupt();
            toast('Копия удалена');
            redraw();
          },
        }, 'Удалить копию'),
      ),
    ),
  );
}

// ---------- Данные ----------
function dataSection(redraw) {
  const st = getState();
  const last = st.meta.lastBackupAt;
  const ageDays = last ? Math.round((new Date().setHours(0, 0, 0, 0) - new Date(last).setHours(0, 0, 0, 0)) / 86400000) : null;
  const every = st.settings.backupReminderDays;
  const stale = !last ? st.words.length > 0 : every > 0 && ageDays >= every;

  const storageValue = h('span', { class: 'set-row__value' }, 'проверяю…');
  const usedValue = h('span', { class: 'set-row__value' }, '…');
  const persistBox = h('div', { class: 'set-note', hidden: true });

  storageEstimate().then(({ bytes, quota, persisted }) => {
    if (persisted === true) {
      storageValue.textContent = 'постоянное ✓';
    } else {
      storageValue.textContent = persisted === false ? 'может очиститься' : 'неизвестно';
      storageValue.classList.add('set-row__value--warn');
      persistBox.hidden = false;
      persistBox.replaceChildren(
        h('p', null, persisted === false
          ? 'Браузер не разрешил постоянное хранение: при нехватке места он может удалить слова. Делай бэкапы или добавь Балаболку на главный экран.'
          : 'Браузер не сообщает, защищены ли данные. Делай бэкапы почаще.'),
        navigator.storage?.persist ? h('button', {
          class: 'btn btn--outline btn--sm',
          type: 'button',
          onClick: async () => {
            let ok = false;
            try { ok = await navigator.storage.persist(); } catch { /* нет поддержки */ }
            update((s) => { s.meta.persisted = ok; });
            toast(ok ? 'Хранилище теперь постоянное' : 'Браузер снова отказал. Помогает установка на главный экран', { type: ok ? 'success' : 'info', duration: 4000 });
            redraw();
          },
        }, 'Попросить ещё раз') : null,
      );
    }
    usedValue.textContent = quota ? `${formatBytes(bytes)} из ${formatBytes(quota)}` : formatBytes(bytes);
  });

  return h('section', { class: 'settings-group', 'aria-labelledby': 'data-label' },
    h('h2', { class: 'settings-group__label', id: 'data-label' }, 'Данные'),
    h('div', { class: 'set-list' },
      infoRow('Последний бэкап', last ? relativeDay(last) : 'не было', stale ? 'set-row__value--warn' : null),
      h('div', { class: 'set-row' }, h('span', { class: 'set-row__label' }, 'Хранилище'), storageValue),
      h('div', { class: 'set-row' }, h('span', { class: 'set-row__label' }, 'Занято'), usedValue),
      infoRow('Слов в словаре', String(st.words.length)),
    ),
    persistBox,
    h('button', {
      class: 'btn btn--primary btn--block',
      type: 'button',
      disabled: !st.words.length,
      onClick: () => {
        const name = downloadBackup();
        playSound('save');
        toast(`Бэкап сохранён: ${name}`, { type: 'success' });
        redraw();
      },
    }, icon('download', 20, 2.2), 'Сделать бэкап'),
    !st.words.length ? h('p', { class: 'set-hint' }, 'Бэкап появится, когда в словаре будут слова.') : null,
  );
}

// ---------- Загрузка файла ----------
const MODE_HINT = {
  merge: 'Объединить: новые слова добавятся, у совпадающих останется более свежий прогресс, категории сложатся.',
  replace: 'Заменить всё: словарь и настройки станут как в файле. Текущие слова пропадут.',
};

function loadSection(redraw) {
  let mode = 'merge';
  const errorBox = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const hint = h('p', { class: 'set-hint' }, MODE_HINT[mode]);

  const segBtns = [['merge', 'Объединить'], ['replace', 'Заменить всё']].map(([id, label]) => h('button', {
    type: 'button',
    'aria-pressed': String(id === mode),
    onClick: () => {
      mode = id;
      segBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
      hint.textContent = MODE_HINT[mode];
    },
    dataset: { mode: id },
  }, label));

  const input = h('input', {
    type: 'file',
    accept: '.json,application/json,.txt,text/plain',
    class: 'visually-hidden',
    id: 'backup-file',
    onChange: async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      errorBox.hidden = true;
      let parsed;
      try {
        parsed = parseBackup(decodeBytes(await file.arrayBuffer()));
      } catch {
        parsed = { ok: false, error: 'Не удалось прочитать файл — данные не изменены' };
      }
      if (!parsed.ok) {
        errorBox.textContent = parsed.error;
        errorBox.hidden = false;
        toast(parsed.error, { type: 'error', duration: 4000 });
        return;
      }
      if (await confirmAndApply(parsed, file.name, mode)) redraw();
    },
  });

  return h('section', { class: 'settings-group', 'aria-labelledby': 'load-label' },
    h('h2', { class: 'settings-group__label', id: 'load-label' }, 'Загрузить файл'),
    h('div', { class: 'set-card' },
      h('p', { class: 'set-card__text' }, 'Бэкап .json или список слов от одногруппника'),
      input,
      h('label', { class: 'file-btn', for: 'backup-file' }, icon('upload', 20, 2.2), 'Выбрать файл .json'),
      segmented({ 'aria-label': 'Как загрузить бэкап' }, segBtns),
      hint,
      errorBox,
    ),
  );
}

// ---------- Учёба ----------
function selectRow(id, label, value, options, onChange) {
  return h('label', { class: 'set-row set-row--select', for: id },
    h('span', { class: 'set-row__label' }, label),
    h('span', { class: 'set-select' },
      h('select', { id, onChange: (e) => onChange(Number(e.target.value)) },
        options.map(([v, text]) => h('option', { value: String(v), selected: v === value }, text))),
      h('span', { class: 'set-select__caret', 'aria-hidden': 'true' }, '▾'),
    ),
  );
}

function studySection() {
  const st = getState();
  const npg = st.settings.newPerGame;
  const npgOptions = NEW_PER_GAME.includes(npg) ? NEW_PER_GAME : [...NEW_PER_GAME, npg].sort((a, b) => a - b);
  const rem = st.settings.backupReminderDays;
  const remOptions = REMINDER_OPTIONS.includes(rem) ? REMINDER_OPTIONS : [...REMINDER_OPTIONS, rem];
  return h('section', { class: 'settings-group', 'aria-labelledby': 'study-label' },
    h('h2', { class: 'settings-group__label', id: 'study-label' }, 'Учёба'),
    h('div', { class: 'set-list' },
      selectRow('set-new', 'Новых слов за игру', npg, npgOptions.map((n) => [n, String(n)]),
        (v) => { update((s) => { s.settings.newPerGame = v; }); toast(`Новых за игру: не больше ${v}`); }),
      selectRow('set-reminder', 'Напоминать о бэкапе', rem,
        remOptions.map((d) => [d, d ? `раз в ${d} ${plural(d, ['день', 'дня', 'дней'])}` : 'никогда']),
        (v) => { update((s) => { s.settings.backupReminderDays = v; }); }),
    ),
    h('p', { class: 'set-hint' }, 'Новые слова добавляются к повторению на главной и в играх «Все слова».'),
  );
}

// ---------- Сброс и удаление ----------
function resetSection(redraw) {
  const st = getState();
  const has = st.words.length > 0;

  const resetBtn = h('button', {
    class: 'btn btn--danger btn--block',
    type: 'button',
    disabled: !has,
    onClick: async () => {
      const ok = await confirmDialog({
        title: 'Сбросить прогресс?',
        text: `Все ${words3(getState().words.length)} снова станут «Новыми»: серии, счётчики и метки «трудное» обнулятся. Слова, переводы и категории останутся. Отменить нельзя — можно сначала сделать бэкап.`,
        ok: 'Сбросить прогресс',
        danger: true,
      });
      if (!ok) return;
      const now = new Date();
      update((s) => { s.words = s.words.map((w) => resetProgress(w, now)); });
      toast('Прогресс сброшен', { type: 'success' });
      redraw();
    },
  }, 'Сбросить прогресс, слова оставить');

  const deleteBtn = h('button', {
    class: 'btn btn--danger btn--block',
    type: 'button',
    disabled: !has,
    onClick: () => openDeleteSheet(redraw),
  }, 'Удалить слова…');

  return h('section', { class: 'settings-group', 'aria-labelledby': 'reset-label' },
    h('h2', { class: 'settings-group__label', id: 'reset-label' }, 'Сброс'),
    resetBtn,
    deleteBtn,
  );
}

function openDeleteSheet(redraw) {
  const words = getState().words;
  const sel = { lang: '', category: '' };
  const body = h('div', { class: 'delete-sheet' });
  const okBtn = h('button', { class: 'btn btn--danger', type: 'button' });
  const cancel = h('button', { class: 'btn btn--ghost', type: 'button' }, 'Отмена');

  const chip = (label, pressed, onClick) => h('button', {
    class: 'chip', type: 'button', 'aria-pressed': String(pressed), onClick,
  }, label);

  function draw() {
    const langs = listLangs(words);
    const cats = listCategories(words, sel.lang);
    if (sel.category && !cats.some((c) => c.name === sel.category)) sel.category = '';
    const n = splitForRemoval(words, sel).removed.length;
    body.replaceChildren(
      h('div', { class: 'setup-group' },
        h('div', { class: 'setup-group__label' }, 'Язык'),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Язык' },
          chip('Все языки', !sel.lang, () => { sel.lang = ''; draw(); }),
          langs.map(({ code, count }) => chip(`${langName(code)} · ${count}`, sel.lang === code, () => { sel.lang = code; draw(); })),
        ),
      ),
      cats.length ? h('div', { class: 'setup-group' },
        h('div', { class: 'setup-group__label' }, 'Категория'),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Категория' },
          chip('Все категории', !sel.category, () => { sel.category = ''; draw(); }),
          cats.map(({ name, count }) => chip(`${name} · ${count}`, sel.category === name, () => { sel.category = name; draw(); })),
        ),
      ) : null,
    );
    okBtn.textContent = n === words.length ? `Удалить все (${n})` : `Удалить (${n})`;
    okBtn.setAttribute('aria-label', `Удалить ${words3(n)}`);
    okBtn.disabled = !n;
  }

  const close = openSheet({ title: 'Удалить слова', body, footer: [cancel, okBtn] });
  cancel.addEventListener('click', close);
  okBtn.addEventListener('click', async () => {
    const { keep, removed } = splitForRemoval(getState().words, sel);
    if (!removed.length) return;
    const what = [sel.lang && langName(sel.lang).toLowerCase(), sel.category && `категория «${sel.category}»`].filter(Boolean).join(', ');
    close();
    const ok = await confirmDialog({
      title: keep.length ? `Удалить ${words3(removed.length)}?` : 'Удалить все слова?',
      text: `${what ? `Отбор: ${what}. ` : ''}Слова удалятся вместе с прогрессом. Отменить нельзя — можно сначала сделать бэкап.`,
      ok: 'Удалить',
      danger: true,
    });
    if (!ok) return;
    update((s) => {
      const r = removeWords(s.words, s.tombstones, removed.map((w) => w.id));
      s.words = r.words;
      s.tombstones = r.tombstones;
    });
    toast(`Удалено: ${words3(removed.length)}`, { type: 'success' });
    redraw();
  });
  draw();
}

// ---------- О приложении ----------
function openChangelog() {
  openSheet({
    title: 'История версий',
    body: h('div', { class: 'changelog' }, CHANGELOG.map((r) => h('section', { class: 'changelog__item' },
      h('div', { class: 'changelog__head' },
        h('h3', { class: 'changelog__version' }, r.version),
        // Полдень – чтобы дата не съехала на день в другом часовом поясе
        h('span', { class: 'changelog__date' }, formatDate(`${r.date}T12:00:00`)),
      ),
      h('p', { class: 'changelog__title' }, r.title),
      h('ul', { class: 'changelog__list' }, r.changes.map((c) => h('li', null, c))),
    ))),
  });
}

function aboutSection() {
  return h('section', { class: 'settings-group', 'aria-labelledby': 'about-label' },
    h('h2', { class: 'settings-group__label', id: 'about-label' }, 'О приложении'),
    h('div', { class: 'set-list' },
      infoRow('Версия', APP_VERSION),
      h('button', { class: 'set-row set-row--link', type: 'button', onClick: openChangelog },
        h('span', { class: 'set-row__label' }, 'История версий'),
        h('span', { class: 'set-row__go', 'aria-hidden': 'true' }, icon('back', 18, 2.2)),
      ),
    ),
  );
}

export function render() {
  const root = h('div', { class: 'screen__body settings' });
  function draw() {
    const y = window.scrollY;
    const hint = installHint({ dismissible: false });
    mount(root, 
      h('div', { class: 'page-head' }, h('h1', null, 'Настройки')),
      corruptNotice(draw),
      dataSection(draw),
      loadSection(draw),
      studySection(),
      appearanceSection(),
      soundsSection(),
      hint,
      resetSection(draw),
      aboutSection(),
    );
    window.scrollTo(0, y);
  }
  draw();
  return root;
}

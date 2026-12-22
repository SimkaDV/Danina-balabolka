// Карточка слова (#/word/<id>): просмотр, прогресс, метка «трудное», правка, удаление, озвучка.
import { getState, update } from '../store.js';
import { getLang, langAttrs, transcriptionLabel, langName } from '../langs.js';
import { LEARNED_STREAK, nextDueAt, isDue } from '../srs.js';
import { applyEdit, removeWords, relativeDay, formatDate } from '../dict.js';
import { h, icon, toast, confirmDialog } from './dom.js';
import { scrollArea } from './scroll-area.js';
import { backHead } from './stub.js';
import { canSpeak, speak, stopSpeech } from '../speech.js';
import { statusBadge } from './dictionary.js';

export const screenClass = 'screen--word';

export function destroy() {
  stopSpeech();
}

function findWord(id) {
  return getState().words.find((w) => w.id === id) || null;
}

/** «12.12.2026 · 5 дней назад» */
function dateWithRelative(date, now) {
  const rel = relativeDay(date, now);
  const abs = formatDate(date);
  return rel === abs ? abs : `${abs} · ${rel}`;
}

function nextReviewText(w, now) {
  if (w.status === 'new') return 'после первой игры';
  if (isDue(w, now)) return 'пора повторить';
  const due = nextDueAt(w);
  return due ? dateWithRelative(due, now) : '—';
}

function stat(label, value) {
  return h('div', { class: 'word-stat' },
    h('dt', null, label),
    h('dd', null, value),
  );
}

function notFound(back) {
  return h('div', { class: 'screen__body' },
    backHead('Слово', back),
    h('div', { class: 'empty' },
      h('div', { class: 'empty__icon' }, icon('book', 28)),
      h('div', { class: 'empty__title' }, 'Слово не найдено'),
      h('p', null, 'Возможно, его удалили.'),
      h('a', { class: 'btn btn--primary btn--sm', href: '#/dict' }, 'В словарь'),
    ),
  );
}

export function render({ params, navigate }) {
  const id = params.get('id');
  // Из итогов игры (#/word/<id>?from=results) «назад» ведёт обратно на итоги
  const back = params.get('from') === 'results' ? '#/results' : '#/dict';
  if (!findWord(id)) return notFound(back);

  const root = h('div', { class: 'screen__body word' });
  let editing = false;

  function draw() {
    const w = findWord(id);
    if (!w) {
      root.replaceWith(notFound(back));
      return;
    }
    root.replaceChildren(...(editing ? editView(w) : cardView(w)));
  }

  // ---------- Просмотр ----------
  function cardView(w) {
    const now = new Date();

    const hero = h('section', { class: 'card card--surface card--lg word-hero', 'aria-labelledby': 'word-title' },
      h('div', { class: 'word-hero__top' },
        h('div', { class: 'word-hero__head' },
          h('h2', { class: 'word-hero__word', id: 'word-title' }, h('bdi', langAttrs(w.lang), w.word)),
          w.transcription ? h('div', { class: 'word-hero__tr' }, w.transcription) : null,
        ),
        canSpeak() ? h('button', {
          class: 'icon-btn icon-btn--soft',
          type: 'button',
          'aria-label': 'Озвучить',
          onClick: () => speak(w.word, w.lang, { onNoVoice: (msg) => toast(msg, { duration: 5000 }) }),
        }, icon('speaker', 22, 2.2)) : null,
      ),
      h('p', { class: 'word-hero__trans' }, w.translations.join(', ')),
      h('div', { class: 'word-hero__badges' },
        statusBadge(w),
        w.hard ? h('span', { class: 'badge badge--hard' }, 'трудное') : null,
        h('span', { class: 'word-hero__lang' }, langName(w.lang)),
      ),
      w.example ? h('p', { class: 'word-hero__example', ...langAttrs(w.lang) }, w.example) : null,
      w.categories.length
        ? h('div', { class: 'word-hero__cats', 'aria-label': 'Категории' }, w.categories.map((c) => h('span', { class: 'tag' }, c)))
        : null,
    );

    const progress = h('section', { class: 'card word-progress', 'aria-labelledby': 'word-progress-title' },
      h('h2', { class: 'card__title', id: 'word-progress-title' }, 'Прогресс'),
      h('dl', { class: 'word-stats' },
        stat('Верных подряд', `${Math.min(w.streak, LEARNED_STREAK)} из ${LEARNED_STREAK}`),
        stat('Всего верных', String(w.totalCorrect)),
        stat('Ошибок', String(w.totalWrong)),
        stat('Добавлено', formatDate(w.addedAt)),
        stat('Последнее повторение', w.lastReviewedAt ? dateWithRelative(w.lastReviewedAt, now) : 'ещё не было'),
        stat('Следующее повторение', nextReviewText(w, now)),
      ),
    );

    const hardSwitch = h('button', {
      class: 'switch-row',
      type: 'button',
      role: 'switch',
      'aria-checked': String(w.hard),
      'aria-describedby': 'word-hard-note',
      onClick: toggleHard,
    },
      h('span', { class: 'switch-row__text' },
        h('span', { class: 'switch-row__label' }, 'Трудное слово'),
        h('span', { class: 'switch-row__note', id: 'word-hard-note' }, 'Ставится само после 3 ошибок и снимается, когда слово выучено'),
      ),
      h('span', { class: 'switch', 'aria-hidden': 'true' }),
    );

    return [
      backHead('Слово', back),
      hero,
      progress,
      hardSwitch,
      h('div', { class: 'word-actions' },
        h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => { editing = true; draw(); focusFirst(); } }, 'Изменить'),
        h('button', { class: 'btn btn--danger btn--block', type: 'button', onClick: remove }, 'Удалить слово'),
      ),
    ];
  }

  function toggleHard() {
    let hard = false;
    const ok = update((s) => {
      const w = s.words.find((x) => x.id === id);
      if (w) { w.hard = !w.hard; hard = w.hard; w.updatedAt = new Date().toISOString(); }
    });
    if (!ok) return;
    toast(hard ? 'Отмечено как трудное' : 'Метка «трудное» снята');
    draw();
    const sw = root.querySelector('.switch-row');
    if (!sw) return;
    // Карточка нарисована заново: начать с прежнего положения, чтобы переключатель переехал
    sw.setAttribute('aria-checked', String(!hard));
    void sw.offsetWidth;
    sw.setAttribute('aria-checked', String(hard));
    sw.focus();
  }

  async function remove() {
    const w = findWord(id);
    if (!w) return;
    const yes = await confirmDialog({
      title: 'Удалить слово?',
      text: `«${w.word}» и его прогресс удалятся. Вернуть можно только из бэкапа.`,
      ok: 'Удалить',
      danger: true,
    });
    if (!yes) return;
    const ok = update((s) => {
      const r = removeWords(s.words, s.tombstones, [id]);
      s.words = r.words;
      s.tombstones = r.tombstones;
    });
    if (!ok) return;
    toast('Слово удалено');
    navigate(back.slice(1));
  }

  // ---------- Правка ----------
  function focusFirst() {
    root.querySelector('#edit-word')?.focus();
  }

  function editView(w) {
    const errors = {};
    function row(name, label, control, hint) {
      const err = h('p', { class: 'form-error', id: `edit-${name}-err`, role: 'alert', hidden: true });
      errors[name] = err;
      return h('div', { class: 'form-row' },
        h('label', { class: 'form-label', for: `edit-${name}` }, label),
        h('div', { class: ['field', control.classList.contains('scroll-area') && 'field--area'] }, control),
        hint ? h('p', { class: 'form-hint' }, hint) : null,
        err,
      );
    }
    const input = (name, value, attrs = {}) => h('input', {
      id: `edit-${name}`, name, type: 'text', value, autocomplete: 'off', spellcheck: 'false', ...attrs,
    });

    const form = h('form', { class: 'word-form', novalidate: true },
      row('word', 'Слово', input('word', w.word, { ...langAttrs(w.lang), autocapitalize: 'off', required: true }), 'Варианты написания — через «/»: colour / color'),
      row('translations', 'Перевод', input('translations', w.translations.join(', '), { required: true }), 'Несколько — через запятую'),
      row('transcription', transcriptionLabel(w.lang), input('transcription', w.transcription, { autocapitalize: 'off', placeholder: getLang(w.lang).transcription.placeholder })),
      row('categories', 'Категории', input('categories', w.categories.join(', ')), 'Через запятую'),
      row('example', 'Пример', scrollArea(h('textarea', { id: 'edit-example', name: 'example', rows: 3, ...langAttrs(w.lang), spellcheck: 'false' }, w.example))),
      h('div', { class: 'word-actions' },
        h('button', { class: 'btn btn--primary btn--block', type: 'submit' }, 'Сохранить'),
        h('button', { class: 'btn btn--ghost btn--block', type: 'button', onClick: cancel }, 'Отмена'),
      ),
    );

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      for (const [name, err] of Object.entries(errors)) {
        err.hidden = true;
        const el = form.elements[name];
        el.closest('.field').classList.remove('is-error');
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
      }
      const res = applyEdit(getState().words, id, data);
      if (!res.ok) {
        if (res.field && errors[res.field]) {
          const el = form.elements[res.field];
          errors[res.field].textContent = res.error;
          errors[res.field].hidden = false;
          el.closest('.field').classList.add('is-error');
          el.setAttribute('aria-invalid', 'true');
          el.setAttribute('aria-describedby', errors[res.field].id);
          el.focus();
        } else {
          toast(res.error, { type: 'error' });
        }
        return;
      }
      const ok = update((s) => {
        const i = s.words.findIndex((x) => x.id === id);
        if (i >= 0) s.words[i] = res.word;
      });
      if (!ok) return;
      toast('Сохранено', { type: 'success' });
      editing = false;
      draw();
      window.scrollTo(0, 0);
    });

    function cancel() {
      editing = false;
      draw();
      window.scrollTo(0, 0);
    }

    const head = h('div', { class: 'page-head page-head--back' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Отмена', onClick: cancel }, icon('back', 24, 2.2)),
      h('h1', null, 'Изменить слово'),
    );
    return [head, form];
  }

  draw();
  return root;
}

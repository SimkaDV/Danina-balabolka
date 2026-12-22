// Экран игры (#/game): режимы «выбор из 4» и «ввод». Логика — в js/game/session.js
// и js/game/check.js, здесь только DOM.
import { getLang, langAttrs } from '../langs.js';
import { RESULT } from '../srs.js';
import { DIR } from '../game/options.js';
import { MODE } from '../game/session.js';
import { CHECK, COMMON_HINTS } from '../game/check.js';
import { getSession, getSessionSettings, clearSession, setResults } from '../game/current.js';
import { makeResults } from '../game/results.js';
import { canSpeak, speak, stopSpeech } from '../speech.js';
import { playSound } from '../sounds.js';
import { plural } from '../dict.js';
import { h, icon, confirmDialog, toast } from './dom.js';

export const screenClass = 'screen--game';

/** Сколько показываем подсветку верного ответа перед следующей карточкой. */
const CORRECT_DELAY = 750;

/** Сколько «Не знаю» не нажимается после смены карточки: палец по привычке жмёт
 *  туда, где только что был «Дальше», и попадает в «Не знаю» следующего слова. */
const DONT_KNOW_GUARD = 500;

/** Клавиатура телефона открыта, если видимая область ниже полной на столько. */
const KEYBOARD_RATIO = 0.8;

let cleanupFns = [];
export function destroy() {
  cleanupFns.forEach((fn) => fn());
  cleanupFns = [];
  stopSpeech();
}

/** Подпись к правильному ответу, засчитанному по мягкому сравнению языка. */
function foldHint(lang, marks) {
  const hints = getLang(lang).foldHints;
  return hints[marks] || COMMON_HINTS[marks] || hints.default;
}

function dirLabel(lang, dir) {
  const code = getLang(lang).short;
  return dir === DIR.FROM_RU ? `RU → ${code}` : `${code} → RU`;
}

function taskText(lang, dir, input) {
  const l = getLang(lang);
  if (input && dir === DIR.FROM_RU && l.write) return l.write;
  return dir === DIR.FROM_RU ? `Переведи ${l.to}` : 'Переведи на русский';
}

/** «через 3 карточки» */
const cardsWord = (n) => `${n} ${plural(n, ['карточку', 'карточки', 'карточек'])}`;

export function render({ navigate }) {
  const session = getSession();
  if (!session) {
    // Перезагрузка или прямой заход: игры в памяти нет — на настройку.
    queueMicrotask(() => navigate('/game-setup', { replace: true }));
    return h('div', { class: 'screen__body' });
  }

  playSound('start');

  const inputMode = session.mode === MODE.INPUT;
  const root = h('div', { class: ['game', inputMode && 'game--input'] });
  let timer = null;
  let leaving = false;
  let cardShownAt = 0;

  const count = h('div', { class: 'game-head__count', 'aria-hidden': 'true' });
  const bar = h('div', { class: 'progress__bar' });
  const progress = h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Прогресс игры', 'aria-valuemin': 0 }, bar);
  const live = h('div', { class: 'visually-hidden', 'aria-live': 'polite' });

  const head = h('div', { class: 'game-head' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Выйти из игры', onClick: exit }, icon('close', 22, 2.2)),
    progress,
    count,
  );
  const main = h('div', { class: 'game-main' });
  const foot = h('div', { class: 'game-foot' });
  root.append(head, main, foot, live);

  // ---------- Режим ввода: поле живёт всё время игры, чтобы не терять фокус и клавиатуру ----------
  let field = null;
  let keysRow = null;
  let answerBox = null;
  let metaEl = null;
  let promptEl = null;
  if (inputMode) {
    field = h('input', {
      id: 'game-answer',
      class: 'game-input',
      type: 'text',
      autocomplete: 'off',
      autocorrect: 'off',
      autocapitalize: 'none',
      spellcheck: 'false',
      enterkeyhint: 'done',
      'aria-describedby': 'game-answer-task',
      onBeforeinput: (e) => { if (session.current()?.answered) e.preventDefault(); },
    });
    keysRow = h('div', { class: 'game-keys', role: 'group', 'aria-label': 'Буквы со знаками' });
    const form = h('form', {
      id: 'game-form',
      class: 'game-answer',
      novalidate: true,
      autocomplete: 'off',
      onSubmit: (e) => { e.preventDefault(); onSubmit(); },
    },
    h('label', { class: 'game-answer__label', for: 'game-answer' }, 'Твой ответ'),
    field,
    keysRow);
    answerBox = form;
    metaEl = h('div');
    promptEl = h('div');
    main.append(metaEl, promptEl, answerBox);
  }

  function updateProgress() {
    const { done, total } = session.progress();
    bar.style.width = `${total ? (done / total) * 100 : 0}%`;
    progress.setAttribute('aria-valuemax', String(total));
    progress.setAttribute('aria-valuenow', String(done));
    progress.setAttribute('aria-valuetext', `${done} из ${total}`);
    count.textContent = `${done}/${total}`;
  }

  function finish() {
    const results = makeResults(session.summary(), { settings: getSessionSettings() });
    setResults(results);
    playSound(results.correct === results.total ? 'clean' : 'end');
    clearSession();
    leaving = true;
    navigate('/results', { replace: true });
  }

  async function exit() {
    const { answered } = session.summary();
    const yes = await confirmDialog({
      title: 'Выйти из игры?',
      text: answered
        ? 'Ответы, которые ты уже дал, сохранены в прогрессе слов.'
        : 'Ты ещё не ответил ни на одно слово.',
      ok: 'Выйти',
      cancel: 'Продолжить',
    });
    if (!yes) return;
    clearSession();
    leaving = true;
    navigate('/');
  }

  function next() {
    clearTimeout(timer);
    if (!session.current()?.answered) return;
    session.next();
    cardShownAt = performance.now();
    if (session.isFinished()) finish();
    else {
      draw();
      if (inputMode) {
        field.focus({ preventScroll: true });
        keepVisible();
      }
    }
  }

  function speakBtn(word, extraClass) {
    if (!canSpeak()) return null;
    return h('button', {
      class: ['icon-btn icon-btn--soft', extraClass],
      type: 'button',
      'aria-label': `Озвучить «${word.word}»`,
      onClick: () => speak(word.word, word.lang, { onNoVoice: (msg) => toast(msg, { duration: 5000 }) }),
    }, icon('speaker', 20, 2.2));
  }

  function draw() {
    const card = session.current();
    if (!card) { finish(); return; }
    updateProgress();
    if (inputMode) drawInput(card);
    else drawChoice(card);
    root.classList.toggle('game--feedback', Boolean(card.answered && !card.answered.correct));
  }

  function metaFor(card) {
    const { word, dir, answered } = card;
    return h('div', { class: 'game-meta' },
      word.categories[0] ? h('span', { class: 'badge badge--new game-meta__cat' }, word.categories[0]) : h('span'),
      h('button', {
        class: 'game-meta__dir',
        type: 'button',
        disabled: Boolean(answered) || !session.canFlip(),
        'aria-label': `Направление ${dirLabel(word.lang, dir)}. Поменять для этой карточки`,
        onClick: () => { session.flip(); draw(); },
      }, dirLabel(word.lang, dir)),
    );
  }

  function promptFor(card) {
    const { word, dir, answered } = card;
    const foreign = dir === DIR.TO_RU;
    return h('div', { class: ['game-prompt', answered && 'game-prompt--compact'] },
      h('div', { class: 'game-prompt__task', id: 'game-answer-task' }, taskText(word.lang, dir, inputMode)),
      h('div', { class: 'game-prompt__text', ...langAttrs(foreign ? word.lang : 'ru') }, card.prompt),
      foreign && (word.transcription || canSpeak())
        ? h('div', { class: 'game-prompt__sub' },
          word.transcription ? h('span', { class: 'game-prompt__tr' }, word.transcription) : null,
          speakBtn(word))
        : null,
    );
  }

  function dontKnowBtn(cls) {
    return h('button', { class: cls, type: 'button', onClick: dontKnow }, 'Не знаю');
  }

  function drawInput(card) {
    const { word, dir, answered } = card;
    const answerLang = dir === DIR.TO_RU ? 'ru' : word.lang;

    const meta = metaFor(card);
    metaEl.replaceWith(meta);
    metaEl = meta;
    const prompt = promptFor(card);
    promptEl.replaceWith(prompt);
    promptEl = prompt;

    // Поле: новая карточка — пусто; после ответа — что ввёл, с цветом результата.
    const state = answered
      ? (answered.correct ? (answered.check?.result === CHECK.CORRECT ? 'is-correct' : 'is-close') : 'is-wrong')
      : '';
    field.className = ['game-input', state].filter(Boolean).join(' ');
    const attrs = langAttrs(answerLang);
    field.lang = attrs.lang;
    field.dir = attrs.dir;
    if (!answered) field.value = '';
    // «Не знаю»: пустое поле не нужно — остаётся только разбор
    answerBox.hidden = answered?.result === RESULT.DONT_KNOW;
    field.setAttribute('aria-readonly', String(Boolean(answered)));
    if (answered && !answered.correct) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');

    const keys = answered || answerLang === 'ru' ? [] : getLang(answerLang).keys;
    keysRow.replaceChildren(...keys.map((ch) => h('button', {
      class: 'game-key',
      type: 'button',
      tabindex: '-1',
      'aria-label': `Вставить ${ch}`,
      // Не забираем фокус у поля: клавиатура телефона не прячется
      onPointerdown: (e) => e.preventDefault(),
      onMousedown: (e) => e.preventDefault(),
      onClick: (e) => insertChar(ch, e.currentTarget),
    }, ch)));
    keysRow.hidden = !keys.length;

    foot.replaceChildren(answered ? feedback(card) : h('div', { class: 'game-actions' },
      dontKnowBtn('btn game-actions__dontknow'),
      h('button', { class: 'btn btn--primary', type: 'submit', form: 'game-form' }, 'Проверить'),
    ));
  }

  function insertChar(ch, btn) {
    if (session.current()?.answered) return;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    field.setRangeText(ch, start, end, 'end');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus({ preventScroll: true });
    btn.classList.remove('is-hit');
    void btn.offsetWidth; // перезапуск подсветки при повторном нажатии
    btn.classList.add('is-hit');
  }

  function onSubmit() {
    const card = session.current();
    if (!card) return;
    if (card.answered) { next(); return; }
    const res = session.submit(field.value);
    if (!res) {
      // Пустой ответ — не отправляем, просто подсказываем
      field.classList.add('is-empty');
      setTimeout(() => field.classList.remove('is-empty'), 400);
      field.focus();
      return;
    }
    afterAnswer(res);
  }

  function drawChoice(card) {
    const { word, dir, options, answered } = card;
    const foreign = dir === DIR.TO_RU;

    const meta = metaFor(card);
    const prompt = promptFor(card);

    const list = h('div', { class: 'game-options', role: 'group', 'aria-label': 'Варианты ответа' },
      options.map((opt, i) => {
        let state = '';
        if (answered) {
          if (opt.correct) state = 'is-correct';
          else if (answered.chosen === i) state = 'is-wrong';
          else state = 'is-dim';
        }
        return h('button', {
          class: ['game-option', state],
          type: 'button',
          disabled: Boolean(answered),
          onClick: () => choose(i),
        },
        h('span', { class: 'game-option__key', 'aria-hidden': 'true' }, String(i + 1)),
        h('span', { class: 'game-option__text', ...langAttrs(foreign ? 'ru' : word.lang) }, opt.text),
        state === 'is-correct' ? icon('check', 20, 2.6) : null,
        state === 'is-wrong' ? icon('close', 20, 2.6) : null);
      }),
    );

    main.replaceChildren(meta, prompt, list);
    foot.replaceChildren(answered ? feedback(card) : dontKnowBtn('btn btn--ghost btn--block game-dontknow'));
  }

  function feedback(card) {
    const { word, answered } = card;
    const kind = answered.check?.result;
    if (answered.correct && (kind === CHECK.TYPO || kind === CHECK.ACCENT)) {
      const lang = card.dir === DIR.TO_RU ? 'ru' : word.lang;
      return h('div', { class: 'game-ok game-ok--hint' },
        h('div', { class: 'game-ok__body' },
          h('span', { class: 'game-ok__title' }, icon('check', 22, 2.6), 'Засчитано'),
          h('span', { class: 'game-ok__hint' },
            kind === CHECK.TYPO ? 'с опечаткой: '
              : `${foldHint(word.lang, answered.check.marks)}: `,
            h('bdi', { class: 'game-ok__word', ...langAttrs(lang) }, answered.check.matched || card.answer)),
        ),
        h('button', { class: 'btn btn--primary btn--sm', type: 'button', 'data-next': '', onClick: next }, 'Дальше'),
      );
    }
    if (answered.correct) {
      return h('div', { class: 'game-ok' },
        h('span', { class: 'game-ok__title' }, icon('check', 22, 2.6), card.repeat ? 'Верно, запомнил' : 'Верно!'),
        h('button', { class: 'btn btn--primary btn--sm', type: 'button', 'data-next': '', onClick: next }, 'Дальше'),
      );
    }
    const dk = answered.result === RESULT.DONT_KNOW;
    const note = answered.returnsIn > 0
      ? `Слово вернётся через ${cardsWord(answered.returnsIn)}`
      : 'Слово сейчас вернётся ещё раз';
    return h('div', { class: 'game-fail', role: 'region', 'aria-label': 'Разбор ответа' },
      h('div', { class: 'game-fail__title' }, icon('flag', 22, 2.2), dk ? 'Запомни' : 'Не совсем'),
      h('div', { class: 'game-fail__answer' },
        h('span', null, 'Правильно: ', h('bdi', { class: 'game-fail__word', ...langAttrs(card.dir === DIR.TO_RU ? 'ru' : word.lang) }, card.answer)),
        speakBtn(word, 'game-fail__speak'),
      ),
      card.dir === DIR.FROM_RU && word.transcription ? h('div', { class: 'game-fail__line' }, word.transcription) : null,
      word.example ? h('div', { class: 'game-fail__line game-fail__example', ...langAttrs(word.lang) }, word.example) : null,
      h('div', { class: 'game-fail__note' }, answered.first ? `${note} и попадёт в «Повторить»` : note),
      h('button', { class: 'btn btn--error btn--block', type: 'button', 'data-next': '', onClick: next }, 'Дальше'),
    );
  }

  function afterAnswer(res) {
    const card = session.current();
    draw();
    live.textContent = res.correct ? 'Верно' : `Неверно. Правильный ответ: ${card.answer}`;
    const kind = res.check?.result;
    const hint = kind === CHECK.TYPO || kind === CHECK.ACCENT;
    if (res.correct) playSound(hint ? 'close' : 'ok');
    else playSound(res.result === RESULT.DONT_KNOW ? 'skip' : 'bad');
    if (hint) live.textContent = `Засчитано. Правильно: ${res.check.matched || card.answer}`;
    if (res.correct && !hint) {
      timer = setTimeout(next, CORRECT_DELAY);
    }
    const nextBtn = foot.querySelector('[data-next]');
    if (inputMode && res.correct) {
      // Фокус остаётся в поле: клавиатура не прячется, Enter — «Дальше»
      field.focus({ preventScroll: true });
      keepVisible();
    } else if (nextBtn) {
      nextBtn.focus({ preventScroll: true });
      nextBtn.scrollIntoView({ block: 'nearest' });
    }
  }

  function choose(i) {
    if (session.current()?.answered) return;
    afterAnswer(session.choose(i));
  }

  function dontKnow() {
    if (session.current()?.answered) return;
    if (performance.now() - cardShownAt < DONT_KNOW_GUARD) return;
    afterAnswer(session.dontKnow());
  }

  // Клавиатура: 1–4 — вариант, Enter / пробел — дальше (когда кнопка «Дальше» не в фокусе).
  const onKey = (e) => {
    if (leaving || document.querySelector('.modal')) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const card = session.current();
    if (!card) return;
    if (!inputMode && !card.answered && /^[1-9]$/.test(e.key)) {
      const i = Number(e.key) - 1;
      if (i < card.options.length) { e.preventDefault(); choose(i); }
    } else if (card.answered && e.key === 'Enter' && !e.isComposing && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      next();
    }
  };
  document.addEventListener('keydown', onKey);
  cleanupFns.push(() => {
    document.removeEventListener('keydown', onKey);
    clearTimeout(timer);
  });

  // ---------- Экранная клавиатура телефона ----------
  // Когда клавиатура открыта, игра ужимается до видимой области (visualViewport),
  // чтобы поле, спецсимволы и «Проверить» не уходили под клавиатуру.
  const vv = window.visualViewport;
  let fullHeight = vv ? vv.height : window.innerHeight;
  function fitViewport() {
    if (!vv || !inputMode) return;
    fullHeight = Math.max(fullHeight, window.innerHeight, vv.height);
    const kb = vv.height < fullHeight * KEYBOARD_RATIO;
    root.classList.toggle('game--kb', kb);
    root.style.setProperty('--game-vh', `${Math.round(vv.height)}px`);
    if (kb) keepVisible();
  }
  function keepVisible() {
    if (!inputMode) return;
    requestAnimationFrame(() => {
      if (root.classList.contains('game--kb')) window.scrollTo(0, 0);
      foot.scrollIntoView({ block: 'nearest' });
      answerBox.scrollIntoView({ block: 'nearest' });
    });
  }
  if (vv && inputMode) {
    vv.addEventListener('resize', fitViewport);
    vv.addEventListener('scroll', fitViewport);
    cleanupFns.push(() => {
      vv.removeEventListener('resize', fitViewport);
      vv.removeEventListener('scroll', fitViewport);
    });
  }

  draw();
  if (inputMode) {
    // Автофокус после вставки экрана в DOM
    queueMicrotask(() => { field.focus({ preventScroll: true }); fitViewport(); });
  }
  return root;
}

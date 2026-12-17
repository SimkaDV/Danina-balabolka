// Экран игры (#/game): режим «выбор из 4». Логика — в js/game/session.js, здесь только DOM.
import { LANGS } from '../model.js';
import { RESULT } from '../srs.js';
import { DIR } from '../game/options.js';
import { getSession, clearSession, setResults } from '../game/current.js';
import { canSpeak, speak, stopSpeech } from '../speech.js';
import { plural } from '../dict.js';
import { h, icon, confirmDialog } from './dom.js';

export const screenClass = 'screen--game';

/** Сколько показываем подсветку верного ответа перед следующей карточкой. */
const CORRECT_DELAY = 750;

const LANG_SHORT = { en: 'EN', es: 'ES' };
const LANG_TO = { en: 'английский', es: 'испанский' };

let cleanupFns = [];
export function destroy() {
  cleanupFns.forEach((fn) => fn());
  cleanupFns = [];
  stopSpeech();
}

function dirLabel(lang, dir) {
  const code = LANG_SHORT[lang] || String(lang).toUpperCase();
  return dir === DIR.FROM_RU ? `RU → ${code}` : `${code} → RU`;
}

function taskText(lang, dir) {
  return dir === DIR.FROM_RU ? `Переведи на ${LANG_TO[lang] || (LANGS[lang] || lang).toLowerCase()}` : 'Переведи на русский';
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

  const root = h('div', { class: 'game' });
  let timer = null;
  let leaving = false;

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

  function updateProgress() {
    const { done, total } = session.progress();
    bar.style.width = `${total ? (done / total) * 100 : 0}%`;
    progress.setAttribute('aria-valuemax', String(total));
    progress.setAttribute('aria-valuenow', String(done));
    progress.setAttribute('aria-valuetext', `${done} из ${total}`);
    count.textContent = `${done}/${total}`;
  }

  function finish() {
    setResults(session.summary());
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
    if (session.isFinished()) finish();
    else draw();
  }

  function speakBtn(word, extraClass) {
    if (!canSpeak()) return null;
    return h('button', {
      class: ['icon-btn icon-btn--soft', extraClass],
      type: 'button',
      'aria-label': `Озвучить «${word.word}»`,
      onClick: () => speak(word.word, word.lang),
    }, icon('speaker', 20, 2.2));
  }

  function draw() {
    const card = session.current();
    if (!card) { finish(); return; }
    updateProgress();
    const { word, dir, options, answered } = card;
    const foreign = dir === DIR.TO_RU;

    const meta = h('div', { class: 'game-meta' },
      word.categories[0] ? h('span', { class: 'badge badge--new game-meta__cat' }, word.categories[0]) : h('span'),
      h('button', {
        class: 'game-meta__dir',
        type: 'button',
        disabled: Boolean(answered),
        'aria-label': `Направление ${dirLabel(word.lang, dir)}. Поменять для этой карточки`,
        onClick: () => { session.flip(); draw(); },
      }, dirLabel(word.lang, dir)),
    );

    const prompt = h('div', { class: ['game-prompt', answered && 'game-prompt--compact'] },
      h('div', { class: 'game-prompt__task' }, taskText(word.lang, dir)),
      h('div', { class: 'game-prompt__text', lang: foreign ? word.lang : 'ru' }, card.prompt),
      foreign && (word.transcription || canSpeak())
        ? h('div', { class: 'game-prompt__sub' },
          word.transcription ? h('span', { class: 'game-prompt__tr' }, word.transcription) : null,
          speakBtn(word))
        : null,
    );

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
          lang: foreign ? 'ru' : word.lang,
          onClick: () => choose(i),
        },
        h('span', { class: 'game-option__key', 'aria-hidden': 'true' }, String(i + 1)),
        h('span', { class: 'game-option__text' }, opt.text),
        state === 'is-correct' ? icon('check', 20, 2.6) : null,
        state === 'is-wrong' ? icon('close', 20, 2.6) : null);
      }),
    );

    main.replaceChildren(meta, prompt, list);
    foot.replaceChildren(answered ? feedback(card) : h('button', {
      class: 'btn btn--ghost btn--block game-dontknow', type: 'button', onClick: dontKnow,
    }, 'Не знаю'));
    root.classList.toggle('game--feedback', Boolean(answered && !answered.correct));
  }

  function feedback(card) {
    const { word, answered } = card;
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
        h('span', null, 'Правильно: ', h('b', { lang: card.dir === DIR.TO_RU ? 'ru' : word.lang }, card.answer)),
        speakBtn(word, 'game-fail__speak'),
      ),
      card.dir === DIR.FROM_RU && word.transcription ? h('div', { class: 'game-fail__line' }, word.transcription) : null,
      word.example ? h('div', { class: 'game-fail__line game-fail__example', lang: word.lang }, word.example) : null,
      h('div', { class: 'game-fail__note' }, answered.first ? `${note} и попадёт в «Повторить»` : note),
      h('button', { class: 'btn btn--error btn--block', type: 'button', 'data-next': '', onClick: next }, 'Дальше'),
    );
  }

  function afterAnswer(res) {
    const card = session.current();
    draw();
    live.textContent = res.correct ? 'Верно' : `Неверно. Правильный ответ: ${card.answer}`;
    if (res.correct) {
      timer = setTimeout(next, CORRECT_DELAY);
    }
    const nextBtn = foot.querySelector('[data-next]');
    if (nextBtn) {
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
    afterAnswer(session.dontKnow());
  }

  // Клавиатура: 1–4 — вариант, Enter / пробел — дальше (когда кнопка «Дальше» не в фокусе).
  const onKey = (e) => {
    if (leaving || document.querySelector('.modal')) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const card = session.current();
    if (!card) return;
    if (!card.answered && /^[1-9]$/.test(e.key)) {
      const i = Number(e.key) - 1;
      if (i < card.options.length) { e.preventDefault(); choose(i); }
    } else if (card.answered && e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      next();
    }
  };
  document.addEventListener('keydown', onKey);
  cleanupFns.push(() => {
    document.removeEventListener('keydown', onKey);
    clearTimeout(timer);
  });

  draw();
  return root;
}

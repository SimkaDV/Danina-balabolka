// Итоги игры (#/results): счёт по первой попытке, что изменилось в статусах, список ошибок,
// «Повторить ошибки», «Ещё раз», «На главную». Логика — js/game/results.js, здесь только DOM.
// Итоги лежат в sessionStorage (game/current.js): переживают перезагрузку и переход в карточку слова.
import { getState } from '../store.js';
import { RESULT } from '../srs.js';
import { DIR } from '../game/options.js';
import { getResults, startGame } from '../game/current.js';
import { scoreNote, retryPlan, againPlan } from '../game/results.js';
import { plural } from '../dict.js';
import { langAttrs } from '../langs.js';
import { h, icon, toast } from './dom.js';
import { statusBadge } from './dictionary.js';

export const screenClass = 'screen--results';

function effect(cls, value, label) {
  return h('li', { class: ['results-fx', cls] },
    h('span', { class: 'results-fx__value' }, value),
    h('span', { class: 'results-fx__label' }, label),
  );
}

function mistakeRow(m, current) {
  const w = current || m; // слово могли изменить в карточке — показываем, как сейчас в словаре
  const givenLang = m.dir === DIR.FROM_RU ? m.lang : 'ru';
  const given = m.result === RESULT.DONT_KNOW || m.given == null
    ? h('span', { class: 'results-row__given results-row__given--dk' }, 'Не знаю')
    : h('span', { class: 'results-row__given' },
      'Твой ответ: ', h('s', langAttrs(givenLang), m.given));
  const body = [
    h('div', { class: 'results-row__main' },
      h('div', { class: 'results-row__word' }, h('bdi', langAttrs(w.lang), w.word)),
      h('div', { class: 'results-row__trans' }, w.translations.join(', ')),
      given,
    ),
    w.hard ? h('span', { class: 'badge badge--hard' }, 'трудное') : statusBadge(w),
  ];
  return h('li', null, current
    ? h('a', { class: 'results-row', href: `#/word/${encodeURIComponent(m.id)}?from=results` }, body)
    : h('div', { class: 'results-row results-row--gone' }, body));
}

export function render({ navigate }) {
  const r = getResults();
  if (!r) {
    // Прямой заход или итоги потерялись: на главную
    queueMicrotask(() => navigate('/', { replace: true }));
    return h('div', { class: 'screen__body' });
  }

  const words = getState().words;
  const byId = new Map(words.map((w) => [w.id, w]));
  const retry = retryPlan(r, words);

  function play(plan) {
    startGame(plan);
    navigate('/game');
  }

  function again() {
    const plan = againPlan(r, getState().words);
    if (plan) { play(plan); return; }
    toast('Под эти настройки слов больше нет — выбери другие');
    navigate('/game-setup');
  }

  const hardWord = plural(r.becameHard.length, ['стало трудным', 'стали трудными', 'стали трудными']);

  const mistakes = r.mistakes.length
    ? h('section', { class: 'results-mistakes', 'aria-labelledby': 'results-mistakes-title' },
      h('h2', { class: 'results-mistakes__title', id: 'results-mistakes-title' },
        'Ошибки ', h('span', { class: 'results-mistakes__count' }, String(r.mistakes.length))),
      h('ul', { class: 'results-list' }, r.mistakes.map((m) => mistakeRow(m, byId.get(m.id)))),
    )
    : h('div', { class: 'card card--surface results-clean' },
      h('span', { class: 'results-clean__icon', 'aria-hidden': 'true' }, icon('check', 22, 2.6)),
      h('div', null,
        h('div', { class: 'card__title' }, 'Ошибок нет'),
        h('div', { class: 'card__sub' }, 'Все слова — с первой попытки'),
      ),
    );

  return h('div', { class: 'screen__body results' },
    h('header', { class: 'results-score' },
      h('div', { class: 'results-score__kicker' }, 'Игра окончена'),
      h('h1', { class: 'results-score__value', 'aria-label': `${r.correct} из ${r.total} верных с первой попытки` },
        String(r.correct), h('span', { class: 'results-score__of' }, ` из ${r.total}`)),
      h('div', { class: 'results-score__label', 'aria-hidden': 'true' }, 'верных с первой попытки'),
      h('p', { class: 'results-score__note' }, scoreNote(r.correct, r.total)),
    ),
    h('ul', { class: 'results-fxs', 'aria-label': 'Что изменилось за игру' },
      effect('results-fx--learned', `+${r.learned.length}`, 'выучено'),
      effect('results-fx--repeat', String(r.toReview.length), 'в «Повторить»'),
      effect('results-fx--hard', String(r.becameHard.length), hardWord),
    ),
    mistakes,
    h('div', { class: 'results-actions' },
      retry ? h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => play(retry) }, 'Повторить ошибки') : null,
      h('div', { class: 'results-actions__row' },
        h('button', { class: ['btn btn--block', !retry && 'btn--primary'], type: 'button', onClick: again }, 'Ещё раз'),
        h('a', { class: 'btn btn--block', href: '#/' }, 'На главную'),
      ),
    ),
  );
}

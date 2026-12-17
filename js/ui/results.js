// Итоги игры (#/results). Минимальная версия: полноценный экран — этап 7.
import { getResults } from '../game/current.js';
import { plural } from '../dict.js';
import { h, icon } from './dom.js';

export const screenClass = 'screen--results';

const words = (n) => `${n} ${plural(n, ['слово', 'слова', 'слов'])}`;

export function render() {
  const r = getResults();
  if (!r) {
    return h('div', { class: 'screen__body' },
      h('div', { class: 'empty' },
        h('div', { class: 'empty__icon' }, icon('flag', 28)),
        h('div', { class: 'empty__title' }, 'Итогов пока нет'),
        h('p', null, 'Сыграй, и здесь появится счёт.'),
        h('a', { class: 'btn btn--primary', href: '#/game-setup' }, 'К игре'),
      ),
    );
  }

  const stat = (label, n) => h('div', { class: 'results-stat' }, h('dt', null, label), h('dd', null, String(n)));

  return h('div', { class: 'screen__body results' },
    h('div', { class: 'page-head' }, h('h1', null, 'Итоги')),
    h('div', { class: 'card card--surface card--lg results-score' },
      h('div', { class: 'results-score__label' }, 'Счёт'),
      h('div', { class: 'results-score__value' }, `${r.correct} из ${r.total}`),
      h('div', { class: 'results-score__note' }, 'По первой попытке'),
    ),
    h('dl', { class: 'results-stats' },
      stat('Выучено', r.learned.length),
      stat('В «Повторить»', r.toReview.length),
      stat('Стали трудными', r.becameHard.length),
    ),
    r.mistakes.length ? h('section', { class: 'results-mistakes', 'aria-labelledby': 'results-mistakes-title' },
      h('h2', { id: 'results-mistakes-title' }, `Ошибки · ${words(r.mistakes.length)}`),
      h('ul', { class: 'results-list' },
        r.mistakes.map(({ word, result }) => h('li', { class: 'results-row' },
          h('div', { class: 'results-row__main' },
            h('div', { class: 'results-row__word', lang: word.lang }, word.word),
            h('div', { class: 'results-row__trans' }, word.translations.join(', ')),
          ),
          result === 'dontknow' ? h('span', { class: 'badge badge--repeat' }, 'не знаю') : null,
        )),
      ),
    ) : null,
    h('div', { class: 'results-actions' },
      h('a', { class: 'btn btn--primary btn--block', href: '#/game-setup' }, 'Ещё игра'),
      h('a', { class: 'btn btn--ghost btn--block', href: '#/' }, 'На главную'),
    ),
  );
}

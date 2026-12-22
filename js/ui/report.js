// Сервисная выгрузка (#/report): отчёт тестера. Сводка → три вопроса → «Отправить» или
// чат с разработчиком. Что в файле — js/report.js.
import { getState, getJournal, getUsage } from '../store.js';
import {
  makeReport, reportFileName, reportMessage, telegramLink, REPORT_TELEGRAM,
} from '../report.js';
import { listLangs } from '../dict.js';
import { downloadText } from '../backup.js';
import { h, icon, toast } from './dom.js';
import { backHead } from './stub.js';
import { deviceInfo } from './device.js';
import { sendJsonFile } from './send.js';

export const screenClass = 'screen--report';

const RATINGS = [1, 2, 3, 4, 5];

/** Ответы живут, пока открыто приложение: можно уйти с экрана и вернуться. */
const view = { rating: null, problems: '', wishes: '', hideNames: false };

export function render() {
  // Сведения о телефоне собираем заранее: перед отправкой ждать нельзя (см. sendJsonFile)
  let device = null;

  const build = () => makeReport({
    state: getState(), journal: getJournal(), usage: getUsage(), device, feedback: view, hideNames: view.hideNames,
  });
  const file = () => {
    const report = build();
    return { json: JSON.stringify(report, null, 2), name: reportFileName(report), text: reportMessage(report) };
  };

  const report = build();
  const row = (label, value) => h('div', { class: 'set-row' },
    h('span', { class: 'set-row__label' }, label),
    h('span', { class: 'set-row__value' }, String(value)));

  const ratingBtns = RATINGS.map((n) => h('button', {
    type: 'button',
    'aria-pressed': String(view.rating === n),
    'aria-label': `Оценка ${n} из 5`,
    onClick: () => {
      view.rating = view.rating === n ? null : n;
      ratingBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(RATINGS[i] === view.rating)));
    },
  }, String(n)));

  const question = (key, label) => h('div', { class: 'form-row' },
    h('label', { class: 'form-label', for: `report-${key}` }, label),
    h('div', { class: 'field field--area' },
      h('textarea', { id: `report-${key}`, rows: 2, maxlength: 2000, onInput: (e) => { view[key] = e.target.value; } }, view[key])),
  );

  const preview = h('pre', { class: 'report__json', tabindex: 0, 'aria-label': 'Содержимое файла' });
  const details = h('details', { class: 'report__file' },
    h('summary', null, 'Посмотреть файл целиком'), preview);
  const showFile = () => { if (details.open) preview.textContent = file().json; };
  details.addEventListener('toggle', showFile);

  deviceInfo(listLangs(getState().words).map((l) => l.code))
    .then((d) => { device = d; showFile(); })
    .catch((err) => console.warn('[report] нет сведений о телефоне', err));

  const chat = telegramLink(reportMessage(report));

  return h('div', { class: 'screen__body report' },
    backHead('Сервисная выгрузка', '#/export'),
    h('p', { class: 'report__intro' }, 'Отчёт поможет понять, как работает Балаболка. Самих слов, переводов и примеров в нём нет, без тебя он никуда не отправится.'),
    h('div', { class: 'set-list' },
      row('Слов в словаре', report.words.total),
      row('Ответов в играх', report.answers.total),
      row('Заходов', report.usage.opens),
      row('Игр закончено', `${report.usage.gamesFinished} из ${report.usage.gamesStarted}`),
      row('Ошибок приложения', report.usage.errors.reduce((n, e) => n + (e.count || 1), 0)),
    ),
    h('p', { class: 'set-hint' }, 'Ещё в файле: языки, статусы и категории, ответы по дням, модель телефона и браузер.'),
    h('div', { class: 'form-row' },
      h('span', { class: 'form-label', id: 'report-rating' }, 'Как тебе Балаболка? Необязательно'),
      h('div', { class: 'segmented segmented--lg', role: 'group', 'aria-labelledby': 'report-rating' }, ratingBtns)),
    question('problems', 'Что мешало или сломалось? Необязательно'),
    question('wishes', 'Чего не хватает? Необязательно'),
    h('label', { class: 'report__check' },
      h('input', {
        type: 'checkbox', checked: view.hideNames,
        onChange: (e) => { view.hideNames = e.target.checked; showFile(); },
      }),
      'Не отправлять названия категорий'),
    details,
    h('div', { class: 'report__actions' },
      h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => sendJsonFile(file()) },
        icon('share', 20, 2.2), 'Отправить файл'),
      chat ? h('p', { class: 'set-hint' }, `В меню выбери Telegram и чат @${REPORT_TELEGRAM}. Нет такого чата? Скачай файл, открой чат кнопкой ниже и прикрепи файл к сообщению.`) : null,
      h('button', {
        class: 'btn btn--outline btn--block', type: 'button',
        onClick: () => {
          const f = file();
          downloadText(f.json, f.name, 'application/json');
          toast(`Скачан ${f.name}`, { type: 'success' });
        },
      }, icon('download', 20, 2.2), 'Скачать файл'),
      chat ? h('a', { class: 'btn btn--outline btn--block', href: chat, target: '_blank', rel: 'noopener' },
        'Открыть чат в Telegram') : null,
    ),
  );
}

import { group, test, assert } from './runner.js';
import {
  makeReport, reportFileName, reportMessage, telegramLink, parseUserAgent, REPORT_FORMAT,
} from '../js/report.js';
import { emptyUsage, addOpen, addSeconds, addGame } from '../js/usage.js';
import { parseBackup } from '../js/backup.js';
import { createWord } from '../js/model.js';

const D0 = new Date(2026, 11, 20, 10, 0);
const NOW = new Date(2026, 11, 22, 18, 0);
const mk = (word, extra = {}, at = D0) => ({
  ...createWord({ word, translations: `перевод-${word}`, example: `пример-${word}`, transcription: `звук-${word}`, lang: 'en', categories: 'Моя еда' }, at), ...extra,
});
const entry = (result, extra = {}) => ({ at: NOW.toISOString(), wordId: 'x', lang: 'en', dir: 'to-ru', mode: 'choice', result, first: true, ...extra });

function sample(opts = {}) {
  let usage = addOpen(emptyUsage(NOW), [], NOW);
  usage = addSeconds(usage, 150, NOW);
  usage = addGame(usage, 'started', NOW);
  return makeReport({
    state: {
      words: [
        mk('секретслово1'),
        mk('секретслово2', { status: 'learned', source: { listId: 'L1', version: 2 } }, NOW),
        mk('секретслово3', { status: 'review', hard: true, lang: 'es', categories: [] }),
      ],
      tombstones: [{ id: 'z', deletedAt: NOW.toISOString() }],
      settings: { newPerGame: 10, backupReminderDays: 7 },
      meta: { deviceId: '1a2b3c4d-5555', createdAt: D0.toISOString(), lastBackupAt: null },
    },
    journal: [entry('correct'), entry('typo', { mode: 'input' }), entry('wrong'), entry('correct', { first: false })],
    usage,
    now: NOW,
    ...opts,
  });
}

group('report: состав', () => {
  test('слова: по языкам и статусам, по дням, подборки, списки', () => {
    const { words } = sample();
    assert.equal(words.total, 3);
    assert.equal(words.deleted, 1);
    assert.deepEqual(words.byLang.en, { new: 1, learning: 0, review: 0, learned: 1, hard: 0, total: 2, due: 0 });
    assert.equal(words.byLang.es.hard, 1);
    assert.equal(words.byLang.es.due, 1);
    assert.deepEqual(words.addedByDay, { '2026-12-20': { en: 1, es: 1 }, '2026-12-22': { en: 1 } });
    assert.deepEqual(words.categories, [{ name: 'Моя еда', lang: 'en', words: 2, learned: 1, hard: 0 }]);
    assert.equal(words.noCategory, 1);
    assert.deepEqual(words.lists, [{ listId: 'L1', version: 2, lang: 'en', words: 1, learned: 1 }]);
  });
  test('в файле нет слов, переводов, примеров и транскрипции', () => {
    const json = JSON.stringify(sample());
    for (const s of ['секретслово', 'перевод-', 'пример-', 'звук-']) assert.notOk(json.includes(s), s);
  });
  test('названия категорий можно скрыть', () => {
    const r = sample({ hideNames: true });
    assert.notOk(JSON.stringify(r).includes('Моя еда'));
    assert.equal(r.words.categories[0].name, 'Категория 1');
    assert.equal(r.words.categories[0].words, 2);
  });
  test('ответы: опечатка — верно, точность — по первым попыткам', () => {
    const { answers } = sample();
    assert.equal(answers.total, 4);
    assert.equal(answers.byLang.en.first, 3);
    assert.equal(answers.byLang.en.firstCorrect, 2);
    assert.deepEqual(answers.byLang.en.results, { correct: 2, typo: 1, wrong: 1 });
    assert.deepEqual(answers.byLang.en.modes, { choice: 3, input: 1 });
    assert.equal(answers.byDay['2026-12-22'].en.total, 4);
  });
  test('использование и отзыв', () => {
    const r = sample({ feedback: { rating: 4, problems: ' нет звука ', wishes: '' } });
    assert.equal(r.format, REPORT_FORMAT);
    assert.equal(r.usage.opens, 1);
    assert.equal(r.usage.minutes, 3);
    assert.equal(r.usage.gamesStarted, 1);
    assert.equal(r.usage.gamesFinished, 0);
    assert.deepEqual(r.feedback, { rating: 4, problems: 'нет звука', wishes: '' });
  });
  test('пустой словарь — отчёт всё равно собирается', () => {
    const r = makeReport({ state: { words: [], meta: {} }, journal: [], usage: emptyUsage(NOW), now: NOW });
    assert.equal(r.words.total, 0);
    assert.deepEqual(r.period, { from: '2026-12-22', to: '2026-12-22' });
  });
  test('отчёт не загрузится как бэкап', () => {
    assert.equal(parseBackup(JSON.stringify(sample())).ok, false);
  });
});

group('report: файл и сообщение', () => {
  test('имя файла — с номером устройства и датой', () => {
    assert.equal(reportFileName(sample()), 'balabolka-report-1a2b3c4d-2026-12-22.json');
  });
  test('сообщение — только период', () => {
    assert.equal(reportMessage(sample()), 'Тестовая выгрузка Балаболки за период 20.12.2026 – 22.12.2026');
    assert.equal(reportMessage({ period: { from: '2026-12-22', to: '2026-12-22' } }), 'Тестовая выгрузка Балаболки за период 22.12.2026');
  });
  test('ссылка на чат: без имени пользователя её нет', () => {
    assert.equal(telegramLink('а б', ''), '');
    assert.equal(telegramLink('а б', 'someone'), 'https://t.me/someone?text=%D0%B0%20%D0%B1');
  });
  test('система и браузер по User-Agent', () => {
    const cases = [
      ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', 'iOS 26.0', 'Safari 26.0'],
      ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1', 'iOS 27.2', 'Safari 27.2'],
      ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 'iOS 17.5.1', 'Safari 17.5'],
      ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1', 'iOS 17.5', 'Chrome 126.0.0.0'],
      ['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', 'Android 10', 'Chrome 140.0.0.0'],
      ['Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36', 'Android 14', 'Samsung Internet 27.0'],
      ['Mozilla/5.0 (Linux; arm_64; Android 13; X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 YaBrowser/24.12.0.1 Mobile Safari/537.36', 'Android 13', 'Яндекс Браузер 24.12.0.1'],
      ['', '', ''],
    ];
    for (const [ua, os, browser] of cases) assert.deepEqual(parseUserAgent(ua), { os, browser }, ua);
  });
});

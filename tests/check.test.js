import { group, test, assert } from './runner.js';
import { createWord, STATUS } from '../js/model.js';
import { RESULT } from '../js/srs.js';
import { DIR } from '../js/game/options.js';
import {
  CHECK, checkAnswer, normalizeAnswer, stripAccents, damerauLevenshtein, isAccepted,
} from '../js/game/check.js';
import { createSession, MODE, DIRECTION } from '../js/game/session.js';

const NOW = new Date(2026, 11, 17, 12, 0);
const mk = (word, translations, lang = 'en', id = word) => createWord({ id, word, translations, lang }, NOW);

const house = mk('house', 'дом, здание');
const cancion = mk('canción', 'песня', 'es');
const hello = mk('¿Qué tal?', 'как дела', 'es');
const yolka = mk('fir tree', 'ёлка');
const casa = mk('casa', 'дом', 'es');
const nino = mk('niño', 'ребёнок', 'es');
const take = mk('take', 'брать (с собой)');

const res = (input, word, dir) => checkAnswer(input, word, dir).result;

group('check: нормализация', () => {
  test('регистр, ё/е, пробелы, пунктуация по краям', () => {
    assert.equal(normalizeAnswer('  Ёлка   ЗЕЛЁНАЯ!  '), 'елка зеленая');
    assert.equal(normalizeAnswer('¿Qué  tal?'), 'qué tal');
    assert.equal(normalizeAnswer('¡Hola!'), 'hola');
    assert.equal(normalizeAnswer('house.'), 'house');
    assert.equal(normalizeAnswer('   '), '');
  });
  test('stripAccents: испанские знаки, кириллицу не трогает', () => {
    assert.equal(stripAccents('canción niño pingüino'), 'cancion nino pinguino');
    assert.equal(stripAccents('йогурт'), 'йогурт');
  });
  test('Дамерау — Левенштейн', () => {
    assert.equal(damerauLevenshtein('house', 'house'), 0);
    assert.equal(damerauLevenshtein('house', 'huose'), 1, 'перестановка соседних');
    assert.equal(damerauLevenshtein('house', 'hous'), 1, 'пропуск');
    assert.equal(damerauLevenshtein('house', 'houses'), 1, 'лишняя');
    assert.equal(damerauLevenshtein('house', 'hoose'), 1, 'замена');
    assert.equal(damerauLevenshtein('house', 'hsoue'), 2);
    assert.equal(damerauLevenshtein('', 'abc'), 3);
  });
});

group('check: верный ответ', () => {
  test('ИН → РУ: точное совпадение, регистр, пробелы, точка', () => {
    assert.equal(res('дом', house, DIR.TO_RU), CHECK.CORRECT);
    assert.equal(res('  ДОМ.  ', house, DIR.TO_RU), CHECK.CORRECT);
  });
  test('несколько переводов: засчитывается любой, matched — какой', () => {
    const r = checkAnswer('здание', house, DIR.TO_RU);
    assert.equal(r.result, CHECK.CORRECT);
    assert.equal(r.matched, 'здание');
    assert.equal(r.expected, 'дом, здание');
  });
  test('весь перевод через запятую целиком не считается одним вариантом', () => {
    assert.equal(res('дом, здание', house, DIR.TO_RU), CHECK.WRONG);
  });
  test('ё/е в обе стороны', () => {
    assert.equal(res('елка', yolka, DIR.TO_RU), CHECK.CORRECT);
    assert.equal(res('ёлка', yolka, DIR.TO_RU), CHECK.CORRECT);
    assert.equal(res('ребенок', nino, DIR.TO_RU), CHECK.CORRECT);
  });
  test('РУ → ИН проверяет иностранное слово, а не перевод', () => {
    assert.equal(res('house', house, DIR.FROM_RU), CHECK.CORRECT);
    assert.equal(res('дом', house, DIR.FROM_RU), CHECK.WRONG);
    assert.equal(res('house', house, DIR.TO_RU), CHECK.WRONG);
    assert.equal(checkAnswer('x', house, DIR.FROM_RU).expected, 'house');
  });
  test('несколько слов, лишние пробелы внутри', () => {
    assert.equal(res('fir   tree', yolka, DIR.FROM_RU), CHECK.CORRECT);
    assert.equal(res('как  дела', hello, DIR.TO_RU), CHECK.CORRECT);
  });
  test('¿¡ в начале и ? в конце необязательны', () => {
    assert.equal(res('¿Qué tal?', hello, DIR.FROM_RU), CHECK.CORRECT);
    assert.equal(res('qué tal', hello, DIR.FROM_RU), CHECK.CORRECT);
    assert.equal(res('Qué tal?', hello, DIR.FROM_RU), CHECK.CORRECT);
  });
  test('пояснение в скобках необязательно', () => {
    assert.equal(res('брать', take, DIR.TO_RU), CHECK.CORRECT);
    assert.equal(res('брать (с собой)', take, DIR.TO_RU), CHECK.CORRECT);
  });
  test('пустой ввод — неверно', () => {
    assert.equal(res('', house, DIR.TO_RU), CHECK.WRONG);
    assert.equal(res('  ?! ', house, DIR.TO_RU), CHECK.WRONG);
  });
});

group('check: испанский без ударений', () => {
  test('без ударения — accent, показываем правильное', () => {
    const r = checkAnswer('cancion', cancion, DIR.FROM_RU);
    assert.equal(r.result, CHECK.ACCENT);
    assert.equal(r.expected, 'canción');
    assert.equal(r.matched, 'canción');
  });
  test('ñ → n, ü → u', () => {
    assert.equal(res('nino', nino, DIR.FROM_RU), CHECK.ACCENT);
    assert.equal(res('pinguino', mk('pingüino', 'пингвин', 'es'), DIR.FROM_RU), CHECK.ACCENT);
  });
  test('с ударением — просто верно; без ¿ и ударения — accent', () => {
    assert.equal(res('canción', cancion, DIR.FROM_RU), CHECK.CORRECT);
    assert.equal(res('CANCIÓN', cancion, DIR.FROM_RU), CHECK.CORRECT);
    assert.equal(res('que tal', hello, DIR.FROM_RU), CHECK.ACCENT);
  });
  test('marks: что пропущено — ударение, буква ñ/ü или и то и другое', () => {
    assert.equal(checkAnswer('cancion', cancion, DIR.FROM_RU).marks, 'stress');
    assert.equal(checkAnswer('nino', nino, DIR.FROM_RU).marks, 'letters');
    assert.equal(checkAnswer('pinguino', mk('pingüino', 'пингвин', 'es'), DIR.FROM_RU).marks, 'letters');
    assert.equal(checkAnswer('cancion', mk('cañción', 'тест', 'es'), DIR.FROM_RU).marks, 'both');
    assert.equal(checkAnswer('cáncion', cancion, DIR.FROM_RU).marks, 'stress');
  });
  test('ударение не там — тоже accent (засчитано)', () => {
    assert.equal(res('cáncion', cancion, DIR.FROM_RU), CHECK.ACCENT);
  });
  test('в английском ударения не прощаются', () => {
    const cafe = mk('café', 'кафе');
    assert.equal(res('cafe', cafe, DIR.FROM_RU), CHECK.WRONG, 'длина 4 — и не опечатка');
  });
  test('без ударения и с опечаткой — typo', () => {
    assert.equal(res('cancoin', cancion, DIR.FROM_RU), CHECK.TYPO);
  });
});

group('check: опечатка', () => {
  test('длина 5: одна замена — typo с правильным написанием', () => {
    const r = checkAnswer('hoise', house, DIR.FROM_RU);
    assert.equal(r.result, CHECK.TYPO);
    assert.equal(r.expected, 'house');
  });
  test('перестановка соседних букв — одна опечатка', () => {
    assert.equal(res('huose', house, DIR.FROM_RU), CHECK.TYPO);
  });
  test('пропуск и лишняя буква при длине 5', () => {
    assert.equal(res('hose', house, DIR.FROM_RU), CHECK.TYPO);
    assert.equal(res('housee', house, DIR.FROM_RU), CHECK.TYPO);
  });
  test('длина ровно 4 — опечатка не засчитывается', () => {
    assert.equal(res('cosa', casa, DIR.FROM_RU), CHECK.WRONG);
    assert.equal(res('csaa', casa, DIR.FROM_RU), CHECK.WRONG);
  });
  test('две ошибки — неверно', () => {
    assert.equal(res('hsoue', house, DIR.FROM_RU), CHECK.WRONG);
    assert.equal(res('hause!!', mk('houses', 'дома'), DIR.FROM_RU), CHECK.WRONG);
  });
  test('опечатка в русском переводе (ИН → РУ)', () => {
    assert.equal(res('зданее', house, DIR.TO_RU), CHECK.TYPO);
    assert.equal(res('дим', house, DIR.TO_RU), CHECK.WRONG, '«дом» короче 5');
  });
  test('isAccepted: typo и accent засчитываются', () => {
    assert.ok(isAccepted(CHECK.CORRECT));
    assert.ok(isAccepted(CHECK.TYPO));
    assert.ok(isAccepted(CHECK.ACCENT));
    assert.notOk(isAccepted(CHECK.WRONG));
  });
});

group('session: режим ввода', () => {
  const words = () => [mk('house', 'дом, здание'), mk('canción', 'песня', 'es')];
  test('без вариантов, submit засчитывает typo/accent как верный', () => {
    const saved = [];
    const s = createSession(words(), {
      mode: MODE.INPUT, direction: DIRECTION.FROM_RU, commit: (w) => saved.push(w), now: () => NOW,
    });
    assert.deepEqual(s.current().options, []);
    const a = s.submit('huose');
    assert.ok(a.correct);
    assert.equal(a.result, RESULT.CORRECT);
    assert.equal(a.check.result, CHECK.TYPO);
    assert.equal(saved[0].status, STATUS.LEARNING);
    s.next();
    const b = s.submit('cancion');
    assert.equal(b.check.result, CHECK.ACCENT);
    assert.ok(b.correct);
    assert.equal(s.summary().correct, 2);
  });
  test('пустой ввод не считается ответом', () => {
    const s = createSession(words(), { mode: MODE.INPUT, direction: DIRECTION.TO_RU });
    assert.equal(s.submit('   '), null);
    assert.notOk(s.current().answered);
  });
  test('неверный ввод: «Повторить», возврат в игру, ввод в ошибках', () => {
    const s = createSession(words(), { mode: MODE.INPUT, direction: DIRECTION.TO_RU, rng: () => 0, now: () => NOW });
    const a = s.submit('кот');
    assert.notOk(a.correct);
    assert.equal(a.word.status, STATUS.REVIEW);
    assert.equal(a.check.expected, 'дом, здание');
    assert.ok(a.returnsIn !== null);
    assert.equal(s.summary().mistakes[0].input, 'кот');
  });
});

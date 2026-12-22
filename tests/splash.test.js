import { group, test, assert } from './runner.js';
import { createLogo, GLYPHS, GREETINGS, LETTERS, MOVES, SEQUENCE } from '../js/logo.js';
import { wasAway, AWAY_MS } from '../js/splash.js';

const NOW = new Date(2026, 11, 22, 12, 0).getTime();
const DT = 1 / 60;

/** Проиграть движение и собрать все кадры. */
function framesOf(name) {
  const logo = createLogo();
  logo.play(name);
  const frames = [];
  for (let i = 0; i < 60 * 10; i++) {
    if (logo.advance(DT)) return { frames, last: logo.frame(), seconds: i * DT };
    frames.push(logo.frame());
  }
  throw new Error('движение не закончилось: ' + name);
}

group('splash: когда показывать', () => {
  test('первый вход или битая отметка — показываем', () => {
    assert.ok(wasAway(null, NOW));
    assert.ok(wasAway('', NOW));
    assert.ok(wasAway('мусор', NOW));
  });
  test('только если прошло больше часа', () => {
    assert.notOk(wasAway(String(NOW - 5 * 60 * 1000), NOW));
    assert.notOk(wasAway(String(NOW - AWAY_MS), NOW));
    assert.ok(wasAway(String(NOW - AWAY_MS - 1), NOW));
  });
  test('часы перевели назад — не показываем', () => {
    assert.notOk(wasAway(String(NOW + AWAY_MS), NOW));
  });
});

group('splash: движения лого', () => {
  test('приветствие при входе — не дольше 2 секунд, рот успевает открыться', () => {
    for (const name of GREETINGS) {
      const { frames, seconds } = framesOf(name);
      assert.ok(seconds <= 2, `${name}: ${seconds} с`);
      assert.equal(Math.max(...frames.map((f) => f.mouth)), 1, name);
    }
  });
  test('долгая загрузка: болтает → кричит → болтает → зевает', () => {
    assert.deepEqual([...SEQUENCE], ['talk', 'scream', 'talk', 'yawn']);
    for (const name of SEQUENCE) assert.ok(MOVES[name], name);
  });
  test('у каждой буквы есть контур', () => {
    for (const id of LETTERS.filter(Boolean)) assert.ok(GLYPHS[id], id);
  });
  test('«болтает»: О всё время буква, рот не появляется', () => {
    for (const f of framesOf('talk').frames) {
      assert.equal(f.mouth, 0);
      assert.equal(f.rayOOpacity, 0);
    }
  });
  test('крик — рот, зубы и лучи; зевок — рот без зубов и лучей', () => {
    const max = (name, key) => Math.max(...framesOf(name).frames.map((f) => f[key]));
    assert.equal(max('scream', 'mouth'), 1);
    assert.equal(max('scream', 'teethOpacity'), 1);
    assert.equal(max('scream', 'rayOOpacity'), 1);
    assert.equal(max('yawn', 'mouth'), 1);
    assert.equal(max('yawn', 'teethOpacity'), 0);
    assert.equal(max('yawn', 'rayOOpacity'), 0);
  });
  test('редкие кадры (5 в секунду): лого не разлетается', () => {
    for (const name of Object.keys(MOVES)) {
      const logo = createLogo();
      logo.play(name);
      while (!logo.advance(0.2)) {
        const { rx, ry } = logo.frame().tongue;
        assert.ok(rx > 0 && rx < 300 && ry > 0 && ry < 350, `${name}: ${rx} × ${ry}`);
      }
    }
  });
  test('каждое движение кончается покоем, в кадрах нет NaN', () => {
    const calm = createLogo().frame();
    for (const name of Object.keys(MOVES)) {
      const { frames, last } = framesOf(name);
      assert.deepEqual(last, calm, name);
      assert.notOk(/NaN|undefined|null/.test(JSON.stringify(frames)), name);
    }
  });
});

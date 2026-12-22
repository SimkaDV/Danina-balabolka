import { group, test, assert } from './runner.js';
import { SOUNDS, schedule, soundLength, playSound, stopSound } from '../js/sounds.js';

/** Подставной AudioContext: запоминает частоты и время, звука нет. */
function fakeContext() {
  const freqs = [];
  const times = [];
  const param = (log) => ({
    value: 0,
    setValueAtTime(v, t) { log?.push(v); times.push(t); },
    linearRampToValueAtTime(v, t) { times.push(t); },
    exponentialRampToValueAtTime(v, t) { log?.push(v); times.push(t); },
    setTargetAtTime(v, t) { times.push(t); },
  });
  const node = (extra) => ({ connect() {}, start(t) { times.push(t); }, stop(t) { times.push(t); }, ...extra });
  return {
    freqs,
    times,
    sampleRate: 8000,
    createGain: () => node({ gain: param() }),
    createOscillator: () => node({ frequency: param(freqs) }),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createBufferSource: () => node(),
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
  };
}

group('sounds: звуки интерфейса', () => {
  test('каждый звук собирается: частоты слышны, время не отрицательное', () => {
    for (const name of Object.keys(SOUNDS)) {
      const ctx = fakeContext();
      schedule(ctx, {}, name, 2);
      assert.ok(ctx.freqs.length > 0, name);
      for (const f of ctx.freqs) assert.ok(f >= 200 && f <= 16000, `${name}: ${f} Гц`);
      for (const t of ctx.times) assert.ok(t >= 2 && t < 4, `${name}: ${t} с`);
    }
  });
  test('«верно» успевает до следующей карточки, щелчок совсем короткий', () => {
    assert.ok(soundLength('ok') < 0.75, String(soundLength('ok')));
    assert.ok(soundLength('toggle') <= 0.1, String(soundLength('toggle')));
  });
  test('вход не длиннее заставки (1,6 с)', () => {
    assert.ok(soundLength('enter') < 1.6);
  });
  test('громкость с запасом, без перегруза', () => {
    for (const [name, s] of Object.entries(SOUNDS)) assert.ok(s.level > 0 && s.level <= 0.6, name);
  });
  test('без Web Audio — тишина, а не ошибка', () => {
    if (typeof window !== 'undefined' && window.AudioContext) return; // в браузере звук есть
    playSound('ok');
    stopSound();
  });
});

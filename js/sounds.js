// Звуки интерфейса: синтез через Web Audio, без файлов. Модуль ничего не импортирует —
// его берёт и заставка (splash.js), которая запускается раньше остального приложения.
// Тембры: «капля» (упругий пузырёк), «дерево» (маримба), короткие «хлопок» и щелчок. Варианты, из которых выбирали:
// https://claude.ai/artifact/VQjyM2Sh7uV8dztEZXb5dr

/** Выключатель — свой у каждого устройства, как тема: читается до загрузки данных. В бэкап не входит. */
export const SOUNDS_KEY = 'balabolka.sounds';

const NOTE = {
  G4: 392, A4: 440, C5: 523.25, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5,
};

/**
 * Звуки: voice — тембр, level — громкость (выровнена на слух между звуками),
 * notes — [нота, начало с, сила, затухание с], down — высота падает, а не растёт.
 */
export const SOUNDS = Object.freeze({
  // вход: лого проговаривает слово
  enter: { voice: 'drop', level: 0.35, notes: [['E5', 0, 0.7], ['G5', 0.1, 0.8], ['E5', 0.2, 0.7], ['C6', 0.36, 1, 0.26]] },
  // начало игры (варианты: https://claude.ai/artifact/MhSvYeqoprpVkbi29Kg8a8)
  start: { voice: 'pop', level: 0.43, notes: [[620, 0, 1, 0.13]] },
  // верно
  ok: { voice: 'drop', level: 0.4, notes: [['G5', 0, 0.7, 0.1], ['C6', 0.08, 1, 0.2]] },
  // засчитано с опечаткой или без знаков
  close: { voice: 'wood', level: 0.3, notes: [['G5', 0, 0.8, 0.25], ['A5', 0.1, 0.9, 0.4]] },
  // неверно
  bad: { voice: 'wood', level: 0.3, notes: [['A4', 0, 0.9, 0.22], ['G4', 0.12, 0.8, 0.34]] },
  // «Не знаю»
  skip: { voice: 'drop', level: 0.37, notes: [['C5', 0, 0.9, 0.15]] },
  // игра окончена
  end: { voice: 'drop', level: 0.36, notes: [['C5', 0, 0.7], ['E5', 0.11, 0.8], ['G5', 0.22, 1, 0.28]] },
  // игра без ошибок
  clean: {
    voice: 'drop',
    level: 0.34,
    notes: [['C5', 0, 0.7, 0.12], ['E5', 0.08, 0.7, 0.12], ['G5', 0.16, 0.8, 0.12], ['C6', 0.24, 0.9, 0.12], ['G5', 0.36, 0.7, 0.12], ['E6', 0.46, 1, 0.3]],
  },
  // слова добавлены, бэкап сохранён
  save: { voice: 'drop', level: 0.31, notes: [['E5', 0, 0.8, 0.12], ['A5', 0.1, 1, 0.2]] },
  // переключатели (вкладки меню — без звука: слишком часто)
  toggle: { voice: 'tick', level: 0.32, notes: [[700, 0, 0.7, 0.06]] },
});

/** Когда звук затих, секунды от начала. */
export const soundLength = (name) => Math.max(...SOUNDS[name].notes.map(([, at, , d = 0.42]) => at + d * 1.6));

/** Поставить звук в очередь: ctx — AudioContext (или Offline), out — куда, at — когда начать. */
export function schedule(ctx, out, name, at = 0) {
  const { voice, level, notes } = SOUNDS[name];
  const bus = ctx.createGain();
  bus.gain.value = level;
  bus.connect(out);

  const envelope = (t, g, attack, decay) => {
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(g, t + attack);
    e.gain.setTargetAtTime(0, t + attack, decay / 4.6);
    e.connect(bus);
    return e;
  };
  const sine = (f, t, g, attack, decay, from = f, glide = 0.05) => {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(from, t);
    if (from !== f) o.frequency.exponentialRampToValueAtTime(f, t + glide);
    o.connect(envelope(t, g, attack, decay));
    o.start(t);
    o.stop(t + attack + decay * 1.6);
  };
  const VOICES = {
    drop(f, t, g, d = 0.17) {
      sine(f, t, g, 0.006, d, f * 0.5, 0.055);
      sine(f * 2, t + 0.01, g * 0.1, 0.004, d * 0.5, f, 0.05);
    },
    wood(f, t, g, d = 0.42) {
      sine(f, t, g, 0.003, d);
      sine(f * 3.93, t, g * 0.22, 0.002, d * 0.22);
      sine(f * 9.2, t, g * 0.05, 0.001, 0.03);
      knock(f * 2.2, t, g * 0.22);
    },
    pop(f, t, g, d) {
      sine(f, t, g, 0.004, d, f * 0.42, 0.05);
      knock(1500, t, g * 0.25);
    },
    tick(f, t, g, d) { sine(f, t, g, 0.003, d, f * 0.6, 0.04); },
  };
  /** Короткий стук молоточка: отфильтрованный шум. */
  function knock(f, t, g) {
    const src = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = f;
    band.Q.value = 1.2;
    src.buffer = buf;
    src.connect(band);
    band.connect(envelope(t, g, 0.001, 0.018));
    src.start(t);
  }

  for (const [note, start, g, d] of notes) VOICES[voice](NOTE[note] ?? note, at + start, g, d);
  return bus;
}

// ---------- Выключатель ----------
/** Включены ли звуки (по умолчанию — да). */
export function soundsOn() {
  try { return localStorage.getItem(SOUNDS_KEY) !== 'off'; } catch { return true; }
}

export function setSounds(on) {
  try { localStorage.setItem(SOUNDS_KEY, on ? 'on' : 'off'); } catch { /* недоступно */ }
  if (!on) stopSound();
}

// ---------- Проигрывание ----------
/** Браузер не дал звук сразу (не было касания) — запоздалый не играем. */
const LATE_MS = 400;

let ctx = null;
let current = null; // { bus, until }; until — по performance.now(): часы ctx замирают вместе со звуком

function audio() {
  if (ctx) return ctx;
  const Ctx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Ctx) return null;
  ctx = new Ctx();
  // Свернули приложение — обрываем звук и отпускаем динамик: иначе остаток доиграет при возврате
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    current?.bus.disconnect();
    current = null;
    ctx.suspend().catch(() => {});
  });
  return ctx;
}

/** Проиграть звук. Новый обрывает прежний, а щелчок 'toggle' уступает тому, что уже звучит. */
export function playSound(name) {
  if (!soundsOn()) return;
  try {
    const ac = audio();
    if (!ac) return;
    const start = () => {
      if (name === 'toggle' && current && performance.now() < current.until) return;
      stopSound();
      const at = ac.currentTime + 0.005;
      current = { bus: schedule(ac, ac.destination, name, at), until: performance.now() + soundLength(name) * 1000 };
    };
    if (ac.state === 'running') { start(); return; }
    const asked = performance.now();
    ac.resume().then(() => {
      if (performance.now() - asked < LATE_MS && soundsOn()) start();
    }).catch(() => {});
  } catch (err) {
    console.warn('[sounds] не удалось проиграть', err);
  }
}

/** Мягко оборвать звук (например, заговорила озвучка слова). */
export function stopSound() {
  if (!current) return;
  const { bus } = current;
  current = null;
  bus.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
  setTimeout(() => bus.disconnect(), 120);
}

/**
 * Касания: первое разрешает звук (браузеры молчат до него), переключатели щёлкают.
 * Слушаем до обработчиков кнопок — пока видно, какой вариант был выбран.
 */
export function watchTouches() {
  const wake = () => {
    if (!soundsOn()) return;
    try {
      const ac = audio();
      if (ac && ac.state !== 'running') ac.resume().catch(() => {});
    } catch { /* звука нет */ }
  };
  for (const type of ['pointerup', 'keydown']) document.addEventListener(type, wake, { capture: true, passive: true });
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.segmented button:not([aria-pressed="true"]), .switch-row')) playSound('toggle');
  }, true);
}

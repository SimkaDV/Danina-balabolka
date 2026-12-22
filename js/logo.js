// Живое лого «БалабОлка»: буквы Rubik SemiBold контурами, у Б откидывается верх, О меняет форму.
// Чистые расчёты, без DOM: play() — начать движение, advance() — шаг времени, frame() — атрибуты SVG.
// Рисует и показывает лого js/splash.js. Черновики и другие движения — холст
// https://claude.ai/artifact/1am3riEqzVbE5dvLTrZeJ4 (страница «Rubik: Б и О вместе»).
// Единицы — как в шрифте (кегль 1000), ось Y вниз, верх прописных — 0, строка — 700.

/** Контуры букв. Б — из двух частей: низ и верх («челюсть»), О рисует frame(). */
export const GLYPHS = Object.freeze({
  bodyB: 'M99 700Q88 700 81 693T74 675V354A79.4 79.4 0 0 1 153 274.5H388Q504 274.5 570 331T637 485Q637 528 621 567Q604 606 573 636Q542 666 496 683Q449 700 388 700ZM233 583H373Q405 583 427 569Q450 555 461 532Q473 509 473 483Q473 443 448 416T373 389H233Z',
  jawB: 'M74 354V25Q74 14 81 7T99 0H567Q578 0 585 7T592 25V110Q592 120 585 127T567 134H233V354A79.5 79.5 0 0 1 74 354Z',
  a: 'M216 710Q163 710 121 690Q79 669 54 634Q29 599 29 556Q29 485 86 444Q144 403 238 388L369 369V351Q369 312 351 291Q333 270 288 270Q255 270 235 283Q215 296 204 317Q196 330 181 330H86Q75 330 69 324Q63 317 64 308Q64 291 77 268Q90 245 117 222Q144 200 186 185Q228 170 289 170Q352 170 397 185Q442 200 469 227Q496 254 509 290Q522 325 522 366V675Q522 686 515 693Q508 700 497 700H399Q389 700 382 693Q375 686 375 675V638Q362 657 340 674Q318 690 288 700Q257 710 216 710ZM256 606Q289 606 315 592Q341 578 356 549Q371 520 371 476V459L278 474Q224 483 199 501Q174 519 174 545Q174 564 186 578Q197 592 216 599Q235 606 256 606Z',
  l: 'M50 700Q40 700 32 692Q25 685 25 675V600Q25 578 49 576Q78 573 94 548Q111 524 118 473Q125 422 125 342V205Q125 194 132 187Q139 180 150 180H523Q534 180 541 187Q548 194 548 205V675Q548 686 541 693Q534 700 523 700H423Q413 700 406 693Q398 686 398 675V298H268V359Q268 454 258 520Q247 586 222 626Q197 665 155 682Q113 700 50 700Z',
  b: 'M305 710Q218 710 162 681Q107 652 80 594Q52 535 48 448Q47 419 47 388Q47 357 48 328Q50 242 66 184Q81 125 112 86Q144 48 194 22Q243 -3 312 -22Q381 -41 472 -62Q482 -64 491 -59Q500 -54 501 -43L516 35Q518 46 512 54Q507 62 498 64Q421 80 367 93Q313 106 278 122Q242 139 223 166Q204 192 196 234Q189 277 191 342L168 319Q175 290 199 267Q223 244 258 230Q293 215 332 215Q405 215 455 241Q505 267 532 314Q558 362 562 428Q564 465 562 497Q558 561 528 610Q499 658 443 684Q387 710 305 710ZM305 609Q354 609 379 580Q404 550 406 492Q407 481 407 464Q407 446 406 432Q404 376 380 346Q355 316 312 316Q262 316 234 346Q206 376 203 432Q202 446 202 464Q202 481 203 492Q206 550 231 580Q256 609 305 609Z',
  k: 'M87 700Q77 700 70 693Q63 686 63 675V205Q63 194 70 187Q77 180 87 180H185Q196 180 203 187Q210 194 210 205V377H273L389 196Q392 190 398 185Q405 180 416 180H525Q534 180 540 186Q547 191 547 199Q547 202 546 206Q544 210 542 213L401 431L564 668Q568 674 568 681Q568 689 562 694Q556 700 547 700H426Q416 700 410 696Q403 691 398 684L272 496H210V675Q210 686 203 693Q196 700 185 700Z',
});
/** Буквы слова по порядку; null — Б и О, они рисуются отдельно. */
export const LETTERS = Object.freeze([null, 'a', 'l', 'a', 'b', null, 'l', 'k', 'a']);
const ADVANCE = [653, 580, 614, 580, 605, 703, 614, 588, 580];
const O_INDEX = 5;

export const VIEW = Object.freeze({ width: 6150, top: -360, height: 1290 });
/** Толщина линии О и лучей. */
export const O_STROKE = 132;
export const RAY_STROKE = 66;

/** Угол верха Б в покое, градусы. */
const JAW_REST = 13;

// Позы О: w — полуширина, u/d — высота вверх и вниз от центра, y — сдвиг центра,
// k — «квадратность»; mouth, teeth, ray — видимость рта, зубов и лучей (0…1).
const BASE = { y: 0, k: 0.7, mouth: 0, teeth: 0, ray: 0 };
const POSES = {
  rest:   { ...BASE, w: 224, u: 294, d: 294 },
  squash: { ...BASE, w: 268, u: 196, d: 196, y: 98, k: 0.66 },
  tall:   { ...BASE, w: 204, u: 352, d: 352, y: -58 },
  shut:   { ...BASE, w: 235, u: 12, d: 12, y: 80, k: 0.56 },
  small:  { ...BASE, w: 180, u: 192, d: 192, y: 92, k: 0.64 },
  yawn:   { ...BASE, w: 250, u: 420, d: 400, y: 20, k: 0.62, mouth: 1 },
  scream: { ...BASE, w: 350, u: 370, d: 385, k: 0.6, mouth: 1, teeth: 1, ray: 1 },
};

// Начало приветствия: Б и О быстро «проговаривают» слово, дальше — крик или зевок.
const HELLO = {
  len: 1.6,
  o: [[0, 'squash'], [0.1, 'rest'], [0.2, 'squash'], [0.3, 'rest'], [0.4, 'small']],
  jaw: [[0, 30], [0.1, 2], [0.2, 26], [0.3, 2], [0.5, 36], [1.2, JAW_REST]],
  hops: [0, 0.06, 0.12, 0.18, 0.24, 0.3, 0.36, 0.42, 0.48],
};

// Движения: o — кадры О, jaw — кадры верха Б [секунда, значение], hops — когда подпрыгивает буква.
export const MOVES = Object.freeze({
  talk: {
    len: 2.2,
    o: [[0, 'squash'], [0.13, 'rest'], [0.26, 'squash'], [0.39, 'rest'], [0.5, 'tall'], [0.8, 'squash'], [0.98, 'rest'], [1.1, 'squash'], [1.24, 'rest']],
    jaw: [[0, 32], [0.13, 2], [0.26, 24], [0.39, 2], [0.52, 32], [0.86, 4], [0.98, 22], [1.15, JAW_REST]],
    hops: [0, 0, 0.26, 0.26, 0.52, 0.52, 0.52, 0.98, 0.98],
  },
  scream: { len: 2.6, o: [[0, 'shut'], [0.3, 'scream'], [1.7, 'rest']], jaw: [[0, 0], [0.3, 38], [1.6, JAW_REST]], shake: true },
  yawn:   { len: 2.6, o: [[0, 'small'], [0.45, 'yawn'], [1.7, 'rest']], jaw: [[0, 2], [0.3, 34], [1.5, JAW_REST]] },
  helloScream: { ...HELLO, o: [...HELLO.o, [0.5, 'scream'], [1.2, 'rest']] },
  helloYawn:   { ...HELLO, o: [...HELLO.o, [0.5, 'yawn'], [1.2, 'rest']] },
});

/** Приветствие при входе: одно короткое движение, каждый раз случайное. */
export const GREETINGS = Object.freeze(['helloScream', 'helloYawn']);
/** Долгая загрузка, по кругу: болтает → кричит → болтает → зевает. */
export const SEQUENCE = Object.freeze(['talk', 'scream', 'talk', 'yawn']);
/** Пауза между движениями, секунды. */
export const GAP = 0.15;

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round = Math.round;
const keyAt = (keys, t) => keys.reduce((cur, [at, value]) => (t >= at ? value : cur), keys[0][1]);

// Четверти контура О (кубические кривые) на единичном квадрате: по часовой стрелке от правого края.
const quarters = (k) => [
  [[1, 0], [1, k], [k, 1], [0, 1]],
  [[0, 1], [-k, 1], [-1, k], [-1, 0]],
  [[-1, 0], [-1, -k], [-k, -1], [0, -1]],
  [[0, -1], [k, -1], [1, -k], [1, 0]],
];

export function createLogo() {
  const home = () => ({ ...POSES.rest, jaw: JAW_REST });
  let cur = home();
  let vel = {};
  let move = null;
  let t = 0;

  function rest() {
    cur = home();
    vel = {};
    move = null;
  }

  function play(name) {
    move = MOVES[name];
    t = 0;
  }

  /** Прошло dt секунд. true — движение закончилось, лого в покое. */
  function advance(dt) {
    if (!move) return true;
    t += dt;
    if (t >= move.len) { rest(); return true; }
    const target = { ...POSES[keyAt(move.o, t)], jaw: keyAt(move.jaw, t) };
    // Пружина с лёгким перелётом; шаг не больше 5 мс — чтобы не разлеталась на редких кадрах.
    const steps = Math.ceil(dt / 0.005);
    const step = dt / steps;
    for (let i = 0; i < steps; i++) {
      for (const p of Object.keys(target)) {
        const v = vel[p] || 0;
        vel[p] = v + (540 * (target[p] - cur[p]) - 28 * v) * step;
        cur[p] += vel[p] * step;
      }
    }
    return false;
  }

  /** Атрибуты SVG для текущего момента. */
  function frame() {
    const w = Math.max(80, cur.w);
    const u = Math.max(8, cur.u);
    const d = Math.max(8, cur.d);
    const ray = clamp01(cur.ray);

    const widths = ADVANCE.slice();
    widths[O_INDEX] = 2 * w + O_STROKE + 96;
    const left = (VIEW.width - widths.reduce((a, b) => a + b, 0)) / 2;
    const letters = [];
    let x = left;
    let cx = 0;
    let cy = 350 + cur.y;
    widths.forEach((width, i) => {
      let hop = 0;
      let shake = 0;
      if (move?.hops) {
        const q = (t - move.hops[i]) / 0.28;
        if (q > 0 && q < 1) hop = Math.sin(q * Math.PI) * 105;
      }
      if (move?.shake && ray > 0.3) shake = Math.sin(t * 70 + i * 2) * 15 * ray;
      letters.push(`translate(${round(x + shake)} ${round(-hop)})`);
      if (i === O_INDEX) { cx = x + width / 2; cy -= hop; }
      x += width;
    });

    const o = quarters(cur.k).map((points) => points
      .map(([px, py]) => `${round(cx + w * px)} ${round(cy + (py < 0 ? u : d) * py)}`));
    const outline = `M${o[0][0]}${o.map((p) => `C${p[1]} ${p[2]} ${p[3]}`).join('')}Z`;

    // Зубы — полоса, которая повторяет верхнюю губу; лишнее обрезает clipPath по контуру О.
    const drop = O_STROKE / 2 + 95 * clamp01(cur.teeth);
    const lip = [o[2], o[3]].map((p) => p.map((s) => {
      const [px, py] = s.split(' ').map(Number);
      return `${px} ${round(py + drop)}`;
    }));
    const teeth = `M${lip[0][0]}${lip.map((p) => `C${p[1]} ${p[2]} ${p[3]}`).join('')}V${round(cy - u - 200)}H${round(cx - w)}Z`;

    const rayO = [-0.62, 0, 0.62].map((a) => {
      const at = (r) => `${round(cx + Math.sin(a) * r)} ${round(cy - Math.cos(a) * r)}`;
      return `M${at(525)}L${at(525 + 120 * ray)}`;
    }).join('');
    const rayBOpacity = clamp01((cur.jaw - 4) / 8);
    const bx = round(left + 690);
    const rayB = `M${bx} 36L${round(bx + 100 * rayBOpacity)} 14M${bx - 30} -112L${round(bx - 30 + 86 * rayBOpacity)} ${round(-112 - 62 * rayBOpacity)}`;

    return {
      letters,
      jaw: `rotate(${(-Math.max(-2, cur.jaw)).toFixed(1)} 153.5 354)`,
      outline,
      mouth: clamp01(cur.mouth),
      teeth,
      teethOpacity: clamp01(cur.teeth * 1.5),
      tongue: { cx: round(cx), cy: round(cy + d + 20), rx: round(w * 0.62), ry: round(d * 0.6) },
      rayO,
      rayOOpacity: ray,
      rayB,
      rayBOpacity,
    };
  }

  return { play, advance, frame, rest };
}

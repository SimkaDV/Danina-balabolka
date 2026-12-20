// Минимальный раннер тестов в браузере, без библиотек.
const tests = [];
let currentGroup = '';

export function group(name, fn) {
  const prev = currentGroup;
  currentGroup = name;
  fn();
  currentGroup = prev;
}

export function test(name, fn) {
  tests.push({ group: currentGroup, name, fn });
}

export class AssertionError extends Error {}

function fmt(v) {
  if (v instanceof Date) return `Date(${v.toISOString()})`;
  try { return JSON.stringify(v); } catch { return String(v); }
}

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEqual(a[k], b[k]));
}

export const assert = {
  ok(v, msg = 'ожидалось истинное значение') {
    if (!v) throw new AssertionError(`${msg}: получено ${fmt(v)}`);
  },
  notOk(v, msg = 'ожидалось ложное значение') {
    if (v) throw new AssertionError(`${msg}: получено ${fmt(v)}`);
  },
  equal(actual, expected, msg = '') {
    if (!Object.is(actual, expected)) {
      throw new AssertionError(`${msg ? msg + ': ' : ''}ожидалось ${fmt(expected)}, получено ${fmt(actual)}`);
    }
  },
  deepEqual(actual, expected, msg = '') {
    if (!deepEqual(actual, expected)) {
      throw new AssertionError(`${msg ? msg + ': ' : ''}ожидалось ${fmt(expected)}, получено ${fmt(actual)}`);
    }
  },
  throws(fn, msg = 'ожидалась ошибка') {
    try { fn(); } catch { return; }
    throw new AssertionError(msg);
  },
};

/**
 * Прогнать все тесты без DOM. log: true — печатать каждый результат в консоль (Node / CI).
 * Возвращает { passed, failed, total, rows }.
 */
export async function runAll({ log = false } = {}) {
  let passed = 0;
  const rows = [];
  for (const t of tests) {
    const title = t.group ? `${t.group} › ${t.name}` : t.name;
    try {
      await t.fn();
      passed += 1;
      rows.push({ ok: true, title });
      if (log) console.log(`✓ ${title}`);
    } catch (err) {
      rows.push({ ok: false, title, err });
      console.error(`✗ ${title}\n`, log ? (err?.stack || err) : err);
    }
  }
  const failed = rows.length - passed;
  if (log) console.log(`\n${failed ? `Провалено: ${failed} из ${rows.length}` : `Все тесты пройдены: ${passed} из ${rows.length}`}`);
  return { passed, failed, total: rows.length, rows };
}

/** Запустить все тесты и нарисовать отчёт в `root`. Возвращает { passed, failed }. */
export async function run(root) {
  const { passed, failed, rows } = await runAll();
  document.title = `${failed ? '✗' : '✓'} ${passed}/${tests.length} — тесты Балаболки`;
  root.innerHTML = '';
  const summary = document.createElement('div');
  summary.className = `summary ${failed ? 'bad' : 'good'}`;
  summary.textContent = failed
    ? `Провалено: ${failed} из ${tests.length}`
    : `Все тесты пройдены: ${passed} из ${tests.length}`;
  root.append(summary);

  let lastGroup = null;
  const list = document.createElement('ul');
  for (const r of rows) {
    const g = r.title.split(' › ')[0];
    if (g !== lastGroup && r.title.includes(' › ')) {
      const h = document.createElement('li');
      h.className = 'group';
      h.textContent = g;
      list.append(h);
      lastGroup = g;
    }
    const li = document.createElement('li');
    li.className = r.ok ? 'pass' : 'fail';
    li.textContent = `${r.ok ? '✓' : '✗'} ${r.title.split(' › ').slice(1).join(' › ') || r.title}`;
    if (!r.ok) {
      const pre = document.createElement('pre');
      pre.textContent = r.err?.message || String(r.err);
      li.append(pre);
    }
    list.append(li);
  }
  root.append(list);
  window.__testResults = { passed, failed, total: tests.length };
  return { passed, failed };
}

// Запуск тестов в Node без браузера: `node tests/node.mjs` (так их гоняет CI).
// Подставляем минимальные localStorage / window / document — ровно то, что трогают тесты.

class MemoryStorage {
  #m = new Map();
  get length() { return this.#m.size; }
  key(i) { return [...this.#m.keys()][i] ?? null; }
  getItem(k) { return this.#m.has(String(k)) ? this.#m.get(String(k)) : null; }
  setItem(k, v) { this.#m.set(String(k), String(v)); }
  removeItem(k) { this.#m.delete(String(k)); }
  clear() { this.#m.clear(); }
}

const events = new EventTarget();
const g = globalThis;
for (const name of ['localStorage', 'sessionStorage']) {
  // В Node 22+ эти имена могут быть геттерами с предупреждением — заменяем своими.
  Object.defineProperty(g, name, { value: new MemoryStorage(), configurable: true, writable: true });
}
g.window = g;
g.addEventListener = events.addEventListener.bind(events);
g.removeEventListener = events.removeEventListener.bind(events);
g.dispatchEvent = events.dispatchEvent.bind(events);
const meta = { content: '' };
g.document = {
  documentElement: { dataset: {} },
  head: { append() {} },
  querySelector: () => meta,
  createElement: () => ({}),
};
g.getComputedStyle = () => ({ getPropertyValue: () => '' });

const { runAll } = await import('./runner.js');
await import('./all.js');
await import('./node-only.js');
const { failed } = await runAll({ log: true });
process.exitCode = failed ? 1 : 0;

// Импорт слов: мастер из 3 шагов на одном экране.
// 1) язык и промпт под него → 2) вставить ответ или загрузить .txt/.csv → 3) общая категория.
// Файл выгрузки (.json — бэкап или список для обмена) добавляется сразу: язык и категории в нём уже есть.
// Язык выбирается в начале: от него зависит промпт (транскрипция, пример строки).
import { getState, update, updateUsage } from '../store.js';
import { addImport, VIA } from '../usage.js';
import { LANGS } from '../model.js';
import { getLang, langName, detectScript, transcriptionLabel } from '../langs.js';
import {
  buildImportPrompt, parseText, decodeBytes, isSupportedFile, isJsonFile, previewImport, mergeImport, pluralWords,
} from '../importer.js';
import { orderLangs } from '../dict.js';
import { parseBackup } from '../backup.js';
import { playSound } from '../sounds.js';
import { h, icon, toast } from './dom.js';
import { scrollArea } from './scroll-area.js';
import { confirmAndApply } from './load-file.js';
import { backHead } from './stub.js';

export const screenClass = 'screen--import';

/** Ушли с экрана: если вставленный текст так и не добавили — отметить это для отчёта. */
let onLeave = null;
export function destroy() {
  onLeave?.();
  onLeave = null;
}

/** Скопировать текст; запасной вариант — через скрытую textarea. */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { class: 'visually-hidden', readonly: true }, text);
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

export function render({ navigate }) {
  const st = {
    copied: false,
    text: '',
    fileName: '',
    lang: getState().settings.lastImportLang in LANGS ? getState().settings.lastImportLang : 'en',
    category: '',
    parsed: parseText(''),
  };

  // ---------- Шаг 1: язык и промпт ----------
  const langBtns = orderLangs(Object.keys(LANGS), getState().words).map((code) => {
    const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', dataset: { lang: code } }, LANGS[code]);
    b.addEventListener('click', () => setLang(code));
    return b;
  });
  const copyBtn = h('button', { class: 'btn btn--outline btn--sm', type: 'button' });
  const promptText = h('pre', { class: 'import-prompt__text' });
  const promptBox = h('details', { class: 'import-prompt' },
    h('summary', null, 'Показать промпт'),
    promptText,
  );
  const step1 = h('section', { class: 'import-step', 'aria-labelledby': 'imp-s1' },
    h('span', { class: 'import-step__num', 'aria-hidden': 'true' }),
    h('div', { class: 'import-step__body' },
      h('h2', { class: 'import-step__title', id: 'imp-s1' }, 'Выбери язык и подготовь список'),
      h('div', { class: 'chips import-langs', role: 'group', 'aria-label': 'Язык слов' }, langBtns),
      h('p', { class: 'import-step__text' }, 'Скопируй промпт, вставь в ChatGPT или Claude и добавь свои слова, фото или файл'),
      copyBtn,
      promptBox,
    ),
  );
  function setLang(code) {
    if (code === st.lang) return;
    st.lang = code;
    st.copied = false; // промпт стал другим — скопировать заново
    refresh();
  }
  copyBtn.addEventListener('click', async () => {
    const ok = await copyText(buildImportPrompt(st.lang));
    if (ok) {
      st.copied = true;
      toast('Промпт скопирован');
    } else {
      promptBox.open = true;
      toast('Не удалось скопировать — выдели текст промпта вручную', { type: 'error' });
    }
    refresh();
  });

  // ---------- Шаг 2: ответ или файл ----------
  const textarea = h('textarea', {
    id: 'imp-paste',
    class: 'import-textarea',
    rows: 6,
    spellcheck: 'false',
    autocapitalize: 'off',
    autocomplete: 'off',
  });
  const textArea = scrollArea(textarea);
  textarea.addEventListener('input', () => {
    st.text = textarea.value;
    st.fileName = '';
    reparse();
  });

  const fileInput = h('input', {
    type: 'file',
    accept: '.txt,.csv,.json,text/plain,text/csv,application/json',
    class: 'visually-hidden',
    tabindex: '-1',
    'aria-hidden': 'true',
  });
  const fileBtn = h('button', { class: 'btn btn--outline btn--sm', type: 'button' },
    icon('upload', 18, 2.2), 'или загрузить файл');
  fileBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    if (!isSupportedFile(file.name)) {
      toast('Подходят только файлы .txt, .csv и .json', { type: 'error' });
      return;
    }
    try {
      const text = decodeBytes(await file.arrayBuffer());
      if (isJsonFile(file.name, text)) {
        const parsed = parseBackup(text);
        if (!parsed.ok) toast(parsed.error, { type: 'error', duration: 4000 });
        else if (await confirmAndApply(parsed, file.name)) navigate('/dict');
        return;
      }
      st.text = text;
      st.fileName = file.name;
      textarea.value = text;
      textArea.refresh();
      reparse();
    } catch (err) {
      console.error('[import] не удалось прочитать файл', err);
      toast('Не удалось прочитать файл', { type: 'error' });
    }
  });

  const fileNote = h('p', { class: 'import-step__text', 'aria-live': 'polite' });
  // Слова похожи на другой язык (по письменности) — предложить сменить
  const langGuess = h('div', { class: 'import-guess', 'aria-live': 'polite' });
  const stats = h('div', { class: 'chips import-stats', 'aria-live': 'polite' });

  const step2 = h('section', { class: 'import-step', 'aria-labelledby': 'imp-s2' },
    h('span', { class: 'import-step__num', 'aria-hidden': 'true' }),
    h('div', { class: 'import-step__body' },
      h('label', { class: 'import-step__title', id: 'imp-s2', for: 'imp-paste' }, 'Вставь ответ нейросети'),
      textArea,
      h('div', { class: 'import-file' }, fileBtn, fileInput),
      h('p', { class: 'import-step__text' }, '.txt, .csv или .json: список от одногруппника, бэкап'),
      fileNote,
      stats,
      langGuess,
    ),
  );

  // ---------- Шаг 3: категория ----------
  const langNote = h('p', { class: 'import-step__text' });
  const catInput = h('input', {
    id: 'imp-cat',
    type: 'text',
    placeholder: 'Например, Unidad 3',
    autocomplete: 'off',
    enterkeyhint: 'done',
  });
  catInput.addEventListener('input', () => { st.category = catInput.value; });

  const step3 = h('section', { class: 'import-step', 'aria-labelledby': 'imp-s3' },
    h('span', { class: 'import-step__num', 'aria-hidden': 'true' }),
    h('div', { class: 'import-step__body' },
      h('h2', { class: 'import-step__title', id: 'imp-s3' }, 'Категория'),
      langNote,
      h('label', { class: 'import-cat', for: 'imp-cat' }, 'Категория для всех слов, необязательно'),
      h('div', { class: 'field' }, catInput),
    ),
  );

  // ---------- Низ: кнопка «Добавить» ----------
  const addBtn = h('button', { class: 'btn btn--primary btn--block', type: 'button' });
  const addNote = h('p', { class: 'import-foot__note' });
  addBtn.addEventListener('click', doImport);

  const steps = [step1, step2, step3];

  function reparse() {
    st.parsed = parseText(st.text);
    refresh();
  }

  function setStep(el, n, state) {
    el.className = `import-step import-step--${state}`;
    const num = el.querySelector('.import-step__num');
    num.replaceChildren(state === 'done' ? icon('check', 16, 3) : String(n));
  }

  function refresh() {
    const { items, skipped, repeats } = st.parsed;
    const pv = previewImport(getState().words, items, st.lang);
    const hasText = st.text.trim().length > 0;
    const ready = pv.recognized > 0;

    // состояния шагов: готово / текущий / ждёт
    setStep(step1, 1, st.copied || hasText ? 'done' : 'current');
    setStep(step2, 2, ready ? 'done' : (st.copied || hasText ? 'current' : 'next'));
    setStep(step3, 3, ready ? 'current' : 'next');

    copyBtn.replaceChildren(st.copied ? 'Скопировано ✓' : 'Скопировать промпт');

    fileNote.hidden = !st.fileName;
    fileNote.textContent = st.fileName ? `Файл: ${st.fileName}` : '';

    const badges = [];
    if (hasText) {
      badges.push(h('span', { class: 'badge badge--learning' }, `Распознано ${pv.recognized}`));
      if (ready) {
        badges.push(h('span', { class: 'badge badge--learned' }, `новых ${pv.fresh}`));
        if (pv.dups) badges.push(h('span', { class: 'badge badge--repeat' }, `уже есть ${pv.dups}`));
      }
      if (skipped) badges.push(h('span', { class: 'badge badge--hard' }, `пропущено строк ${skipped}`));
      if (repeats) badges.push(h('span', { class: 'badge badge--learning' }, `повторов в списке ${repeats}`));
      // У языка транскрипция обязательна (пиньинь) — сколько строк без неё
      const noTr = getLang(st.lang).transcription.required ? items.filter((it) => !it.transcription).length : 0;
      if (ready && noTr) {
        badges.push(h('span', { class: 'badge badge--repeat' }, `без поля «${transcriptionLabel(st.lang).toLowerCase()}» ${noTr}`));
      }
    }
    stats.replaceChildren(...badges);
    stats.hidden = badges.length === 0;

    for (const b of langBtns) b.setAttribute('aria-pressed', String(b.dataset.lang === st.lang));
    promptText.textContent = buildImportPrompt(st.lang);
    textarea.placeholder = `Например:\n${getLang(st.lang).promptExample || getLang('en').promptExample}`;
    langNote.textContent = `Язык: ${langName(st.lang).toLowerCase()} — сменить можно в шаге 1`;

    // Подсказка: слова на другой письменности (иероглифы, арабский), чем у выбранного языка
    const guess = ready ? detectScript(items.map((it) => it.word)) : null;
    langGuess.replaceChildren(...(guess && guess !== st.lang ? [
      h('span', null, `Похоже, это ${langName(guess).toLowerCase()}`),
      h('button', { class: 'link-btn', type: 'button', onClick: () => setLang(guess) }, 'Сменить язык'),
    ] : []));
    langGuess.hidden = !langGuess.childNodes.length;

    addBtn.disabled = !ready;
    if (!ready) {
      addBtn.textContent = 'Добавить слова';
      addNote.textContent = hasText
        ? 'Не нашли ни одной строки вида «слово ; перевод»'
        : 'Формат строки: слово ; перевод ; транскрипция ; категории ; пример';
    } else if (pv.fresh > 0) {
      addBtn.textContent = `Добавить ${pluralWords(pv.fresh)}`;
      const n = pv.dups;
      const rep = n % 10 === 1 && n % 100 !== 11 ? 'повтора' : 'повторов';
      addNote.textContent = n ? `У ${n} ${rep} обновим перевод и категории` : 'Повторов нет';
    } else {
      addBtn.textContent = `Обновить ${pluralWords(pv.dups)}`;
      addNote.textContent = 'Все слова уже есть — обновим перевод и категории';
    }
  }

  /** Для сервисной выгрузки: язык и числа, без слов. */
  function track({ added = 0, updated = 0 } = {}) {
    updateUsage((u) => addImport(u, {
      lang: st.lang,
      via: st.fileName ? VIA.FILE : VIA.PASTE,
      recognized: st.parsed.items.length,
      skipped: st.parsed.skipped,
      added,
      updated,
    }));
  }
  onLeave = () => { if (st.text.trim()) track(); };

  function doImport() {
    const { items } = st.parsed;
    if (!items.length) return;
    let result = null;
    const ok = update((s) => {
      result = mergeImport(s.words, items, { lang: st.lang, category: st.category });
      s.words = result.words;
      s.settings.lastImportLang = st.lang;
    });
    if (!ok) return; // toast об ошибке покажет app.js по событию store:error
    track(result);
    onLeave = null;
    const parts = [];
    if (result.added) parts.push(`добавлено ${pluralWords(result.added)}`);
    if (result.updated) parts.push(`обновлено ${result.updated}`);
    const msg = parts.join(', ');
    playSound('save');
    toast(msg.charAt(0).toUpperCase() + msg.slice(1), { type: 'success' });
    navigate('/dict');
  }

  refresh();

  return h('div', { class: 'screen__body import' },
    backHead('Добавить слова', '#/dict'),
    h('div', { class: 'import__steps' }, steps),
    h('div', { class: 'import-foot' }, addBtn, addNote),
  );
}

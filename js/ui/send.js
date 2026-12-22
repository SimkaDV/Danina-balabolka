// Отправка файла в мессенджер через меню «Поделиться» системы.
import { downloadText } from '../backup.js';
import { h, toast } from './dom.js';

/** Скопировать текст: Clipboard API, а без него — через скрытое поле. */
export async function copyText(text) {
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

/**
 * Отправить .json с припиской. Android пускает в «Поделиться» не любые файлы: если .json
 * нельзя — пробуем тот же файл как .txt. Совсем нельзя — скачиваем файл и копируем приписку.
 * Перед navigator.share нет await: иначе браузер посчитает, что нажатия не было.
 */
export function sendJsonFile({ json, name, text }) {
  const candidates = [
    new File([json], name, { type: 'application/json' }),
    new File([json], name.replace(/\.json$/, '.txt'), { type: 'text/plain' }),
  ];
  const data = candidates.map((f) => ({ files: [f], text })).find((d) => navigator.canShare?.(d));
  if (!data) {
    fallback({ json, name, text });
    return;
  }
  navigator.share(data).catch((err) => {
    if (err?.name === 'AbortError') return; // закрыли меню — ничего не делаем
    fallback({ json, name, text });
  });
}

async function fallback({ json, name, text }) {
  downloadText(json, name, 'application/json');
  const copied = await copyText(text);
  toast(copied
    ? 'Файл скачан, приписка скопирована — отправь их в мессенджер'
    : 'Файл скачан — отправь его в мессенджер', { duration: 4000 });
}

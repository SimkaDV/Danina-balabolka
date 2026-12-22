// Загрузка файла Балаболки (бэкап или список для обмена): подтверждение, применение, итог.
// Общая для Настроек («Загрузить файл») и импорта слов. Разбор файла — backup.parseBackup.
import { getState } from '../store.js';
import { plural, formatDate } from '../dict.js';
import { applyBackup, listLangNames } from '../backup.js';
import { THEMES } from '../theme.js';
import { playSound } from '../sounds.js';
import { toast, confirmDialog } from './dom.js';

const words3 = (n) => `${n} ${plural(n, ['слово', 'слова', 'слов'])}`;

/**
 * Спросить и применить разобранный файл. mode: 'merge' | 'replace' (список всегда добавляется).
 * Возвращает true, если данные применены, false — если пользователь отказался.
 */
export async function confirmAndApply(parsed, fileName, mode = 'merge') {
  const st = getState();
  const skipped = parsed.skipped ? ` Пропущено битых записей: ${parsed.skipped}.` : '';
  if (parsed.kind === 'list') {
    const ok = await confirmDialog({
      title: 'Добавить слова из списка?',
      text: `В файле «${fileName}» — список для обмена: ${words3(parsed.total)} (${listLangNames(parsed)}) без прогресса. Он всегда добавляется к словарю, как импорт: новые слова появятся, у совпадающих обновится перевод.${skipped}`,
      ok: 'Добавить',
    });
    if (!ok) return false;
    const r = applyBackup(parsed, 'merge');
    playSound('save');
    toast(`Добавлено ${r.added}, обновлено ${r.updated}`, { type: 'success' });
    return true;
  }

  const when = parsed.exportedAt ? ` от ${formatDate(parsed.exportedAt)}` : '';
  const themeNote = parsed.theme ? ` Оформление станет «${THEMES.find((t) => t.id === parsed.theme).name}».` : '';
  if (mode === 'replace') {
    const ok = await confirmDialog({
      title: 'Заменить всё?',
      text: `Сейчас в словаре ${words3(st.words.length)} — они удалятся. Вместо них будет ${words3(parsed.words.length)} из бэкапа${when}.${themeNote}${skipped} Отменить это нельзя.`,
      ok: 'Заменить всё',
      danger: true,
    });
    if (!ok) return false;
  } else {
    const ok = await confirmDialog({
      title: 'Объединить с бэкапом?',
      text: `В бэкапе${when} ${words3(parsed.words.length)}. Новые добавятся, у совпадающих останется более свежий прогресс.${themeNote}${skipped}`,
      ok: 'Объединить',
    });
    if (!ok) return false;
  }
  const r = applyBackup(parsed, mode);
  playSound('save');
  toast(mode === 'replace'
    ? `Готово: в словаре ${words3(getState().words.length)}`
    : `Добавлено ${r.added}, обновлено ${r.updated}, без изменений ${r.kept}`, { type: 'success', duration: 3500 });
  return true;
}

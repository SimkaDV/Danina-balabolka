import { stubScreen, backHead } from './stub.js';

export function render() {
  return stubScreen({
    title: 'Импорт слов',
    iconName: 'upload',
    text: 'Мастер из 3 шагов: промпт → ответ или файл → язык и категория.',
    head: backHead('Импорт слов', '#/dict'),
  });
}

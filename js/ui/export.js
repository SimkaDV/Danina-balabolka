import { stubScreen } from './stub.js';

export function render() {
  return stubScreen({
    title: 'Выгрузка',
    iconName: 'download',
    text: 'Бэкап, список для обмена, красивый словарь и шпаргалка — во 2-м этапе.',
  });
}

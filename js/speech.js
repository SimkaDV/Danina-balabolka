// Озвучка слов через speechSynthesis. Без голосов или без поддержки — молча ничего не делает.

import { LANG_REGISTRY, getLang } from './langs.js';

/** Язык голоса по коду языка слова (из реестра языков). */
export const SPEECH_LANG = Object.freeze(Object.fromEntries(
  Object.values(LANG_REGISTRY).map((l) => [l.code, l.speech]),
));

/** Тег голоса для языка слова: из реестра, для неизвестного — сам код. */
const speechTag = (lang) => (lang ? getLang(lang).speech : '');

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

/** Поддерживает ли браузер озвучку. */
export function canSpeak() {
  return Boolean(synth()) && typeof window.SpeechSynthesisUtterance === 'function';
}

let voicesCache = [];
function voices() {
  const s = synth();
  if (!s) return [];
  try {
    const list = s.getVoices();
    if (list && list.length) voicesCache = list;
  } catch { /* нет голосов */ }
  return voicesCache;
}
// Голоса в Chrome приходят асинхронно — подхватываем, когда появятся.
if (synth()) {
  try { synth().addEventListener?.('voiceschanged', voices); } catch { /* не поддерживается */ }
  voices();
}

/**
 * Голос для языка: точное совпадение (en-US), потом тот же язык (en-GB),
 * среди них — сначала локальные. Нет подходящего → null (браузер выберет сам по u.lang).
 */
export function pickVoice(lang, list = voices()) {
  const tag = (speechTag(lang) || '').toLowerCase().replace('_', '-');
  const base = tag.split('-')[0];
  const norm = (v) => String(v.lang || '').toLowerCase().replace('_', '-');
  const local = (arr) => arr.find((v) => v.localService) || arr[0] || null;
  const exact = list.filter((v) => norm(v) === tag);
  if (exact.length) return local(exact);
  const same = list.filter((v) => norm(v).split('-')[0] === base);
  return local(same);
}

/** Произнести текст на языке слова ('en' | 'es' | …). */
export function speak(text, lang) {
  if (!canSpeak() || !text) return;
  try {
    const s = synth();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = speechTag(lang) || '';
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.rate = 0.9;
    s.cancel();
    s.speak(u);
  } catch (err) {
    console.warn('[speech] не удалось озвучить', err);
  }
}

/** Остановить озвучку (при уходе с экрана). */
export function stopSpeech() {
  try { synth()?.cancel(); } catch { /* нет озвучки */ }
}

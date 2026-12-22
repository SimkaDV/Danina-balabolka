// Озвучка слов через speechSynthesis. Нет голоса для языка — speak() не молчит, а зовёт onNoVoice
// (экран показывает noVoiceMessage). Без поддержки озвучки кнопок нет вовсе (canSpeak).

import { LANG_REGISTRY, getLang, langName } from './langs.js';
import { stopSound } from './sounds.js';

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

/**
 * Есть ли голос для языка: 'ok' — есть; 'none' — голоса загружены, а этого языка нет;
 * 'unknown' — список голосов ещё пуст (Chrome и iOS отдают его не сразу) — пробуем озвучить.
 */
export function voiceStatus(lang, list = voices(), supported = canSpeak()) {
  if (!supported) return 'none';
  if (!list || !list.length) return 'unknown';
  return pickVoice(lang, list) ? 'ok' : 'none';
}

/** Текст сообщения «нет голоса» для языка. */
export function noVoiceMessage(lang) {
  const name = langName(lang);
  const what = name && name !== lang ? `для языка «${name}»` : `для языка ${String(lang).toUpperCase()}`;
  return `На этом устройстве нет голоса ${what}. Его можно добавить в настройках телефона (синтез речи).`;
}

/** Ошибки, после которых ясно, что голоса нет (а не что озвучку прервали). */
const NO_VOICE_ERRORS = new Set(['language-unavailable', 'voice-unavailable', 'synthesis-unavailable']);

/**
 * Произнести текст на языке слова ('en' | 'es' | …).
 * onNoVoice(message) — если голоса для языка нет (сразу или по ошибке озвучки).
 */
export function speak(text, lang, { onNoVoice } = {}) {
  if (!canSpeak() || !text) return;
  if (voiceStatus(lang) === 'none') {
    onNoVoice?.(noVoiceMessage(lang));
    return;
  }
  try {
    const s = synth();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = speechTag(lang) || '';
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.onerror = (e) => { if (NO_VOICE_ERRORS.has(e?.error)) onNoVoice?.(noVoiceMessage(lang)); };
    u.rate = 0.9;
    stopSound(); // голос важнее звуков интерфейса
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

// Три языка интерфейса (ru / kk / en). В коде пишется русская фраза, перевод берётся из словарей kk.js, en.js
// и tr-extra.js; если перевода нет — показывается русский текст.
import { KK } from './kk.js';
import { EN } from './en.js';
import { EXTRA, PATTERNS } from './tr-extra.js';

export const LANGS = ['ru', 'kk', 'en'];
const DICT = { kk: { ...KK }, en: { ...EN } };
for (const [ru, kk, en] of EXTRA) { DICT.kk[ru] = kk; DICT.en[ru] = en; }
let current = 'ru';
try {
  const saved = localStorage.getItem('tq_lang');
  if (LANGS.includes(saved)) current = saved;
  else if (!saved && /^en\b/i.test(navigator.language || '')) current = 'en';
} catch { /* приватный режим */ }
document.documentElement.lang = current;

export const lang = () => current;

export function setLang(l) {
  current = LANGS.includes(l) ? l : 'ru';
  document.documentElement.lang = current;
  try { localStorage.setItem('tq_lang', current); } catch { /* приватный режим */ }
}

// Сообщения сервера с подставленными значениями («Вопрос 3: …», «ИИ ответил ошибкой 500: …») переводим по шаблонам из tr-extra.js;
// куски внутри ({1}, {2}) переводятся тем же t().
function fromPattern(s) {
  for (const [re, kk, en] of PATTERNS) {
    const m = re.exec(s);
    if (m) return (current === 'kk' ? kk : en).replace(/\{(\d)\}/g, (x, i) => t(m[i] ?? ''));
  }
  return s;
}

export function t(s, vars) {
  const r = DICT[current]?.[s] ?? (current === 'ru' || typeof s !== 'string' ? s : fromPattern(s));
  return vars ? r.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : r;
}

// Заголовок вкладки и описание сайта (index.html статичный, на русском) — под выбранный язык.
export function applyMeta() {
  document.title = 'TugQuiz · SL165';
  const d = document.querySelector('meta[name="description"]');
  if (d) d.setAttribute('content', t('Квизы и «Арқан тартыс» для учеников и учителей лицея №165'));
}

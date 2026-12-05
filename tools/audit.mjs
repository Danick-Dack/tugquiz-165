// Аудит перевода: русские строки в коде, которых нет в словарях kk/en (kk.js, en.js, tr-extra.js).
// node tools/audit.mjs        — t('…') и литералы без перевода в web/ и server/
// node tools/audit.mjs raw    — ещё и русский текст вне кавычек (html, шаблоны)
import fs from 'node:fs'; import path from 'node:path';
import { KK } from '../web/js/kk.js'; import { EN } from '../web/js/en.js'; import { EXTRA } from '../web/js/tr-extra.js';
const K = { ...KK }, E = { ...EN }; for (const [r, k, e] of EXTRA) { K[r] = k; E[r] = e; }
const cyr = /[А-Яа-яЁё]/, kkLetters = /[әіңғүұқөһӘІҢҒҮҰҚӨҺ]/;
const files = [];
function walk(d, skip) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (!skip.test(f.name)) walk(p, skip); } else if (/\.(js|html)$/.test(p) && !/[\\/](kk|en|names-data|tr-extra)\.js$/.test(p)) files.push(p); } }
walk('web', /vendor|node_modules/); walk('server', /node_modules/);
const tcall = /\bt\(\s*'((?:[^'\\]|\\.)*)'/g;
const lit = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
const raw = process.argv[2] === 'raw';
const out = (f, i, tag, s) => console.log(`${f.replace(/\\/g, '/')}:${i + 1}: ${tag} ${s.slice(0, 170)}`);
for (const f of files) {
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (!cyr.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line)) return;
    let code = line.replace(/\s\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
    for (const m of code.matchAll(tcall)) { const k = m[1].replace(/\\'/g, "'"); if (cyr.test(k) && (!(k in K) || !(k in E))) out(f, i, `[T ${!(k in K) ? 'kk' : ''}${!(k in E) ? 'en' : ''}]`, k); }
    code = code.replace(tcall, '');
    if (!cyr.test(code)) return;
    let found = false;
    for (const m of code.matchAll(lit)) {
      const k = (m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'");
      if (!cyr.test(k)) continue; found = true;
      const parts = k.split(/\$\{[^}]*\}/).map((x) => x.trim()).filter((x) => cyr.test(x));
      if (k in K && k in E) continue;
      if (kkLetters.test(k) && !/[ыэъщ]/i.test(k)) continue;
      if (parts.length && parts.every((p) => (p in K && p in E))) continue;
      out(f, i, '[LIT]', k);
    }
    if (raw && !found) out(f, i, 'RAW', code.trim());
  });
}

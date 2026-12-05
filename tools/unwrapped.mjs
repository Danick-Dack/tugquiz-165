// Русские литералы в web/js, не обёрнутые в t('…') (кроме комментариев): их надо проверить глазами — переведутся ли они иначе.
import fs from 'node:fs'; import path from 'node:path';
const cyr = /[А-Яа-яЁё]/, kkLetters = /[әіңғүұқөһӘІҢҒҮҰҚӨҺ]/;
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== 'vendor') walk(p); } else if (/\.(js|html)$/.test(p) && !/[\\/](kk|en|names-data|tr-extra|names)\.js$/.test(p)) files.push(p); } })(process.argv[2] || 'web');
const tcall = /\bt\(\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g;
const lit = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
for (const f of files) {
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (!cyr.test(line) || /^\s*(\/\/|\*|\/\*)/.test(line)) return;
    const code = line.replace(/\s\/\/.*$/, '').replace(/\/\*.*?\*\//g, '').replace(tcall, 'T()');
    for (const m of code.matchAll(lit)) {
      const k = m[1] ?? m[2] ?? m[3];
      if (cyr.test(k.replace(/\$\{[^}]*\}/g, ''))) console.log(`${f.replace(/\\/g, '/')}:${i + 1}: ${k.slice(0, 100)}`);
    }
  });
}

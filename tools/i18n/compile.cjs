// Builds frontend/src/i18n/dict/<lang>.json (English -> translation) from <lang>.*.txt ("index<TAB>text").
const fs = require('fs');
const path = require('path');
const strings = require('./strings.json');
const OUT = path.resolve(process.argv[2] && !/^[a-z]{2}$/.test(process.argv[2]) ? process.argv[2] : path.join(__dirname, '../../frontend/src/i18n/dict'));
const langs = process.argv.slice(2).filter((a) => /^[a-z]{2}$/.test(a));
fs.mkdirSync(OUT, { recursive: true });
for (const lang of langs) {
  const dict = {};
  let n = 0;
  const files = fs.readdirSync(path.join(__dirname, 'translations')).filter((f) => new RegExp(`^${lang}\\.\\d+\\.txt$`).test(f)).sort();
  for (const f of files) {
    for (const line of fs.readFileSync(path.join(__dirname, 'translations', f), 'utf8').split(/\r?\n/)) {
      if (!line.trim()) continue;
      const m = /^(\d+)\t(.+)$/.exec(line);
      if (!m) { console.warn(`${f}: bad line: ${line.slice(0, 60)}`); continue; }
      const i = Number(m[1]);
      if (i >= strings.length) { console.warn(`${f}: index ${i} out of range`); continue; }
      const en = strings[i];
      const tr = m[2].trim();
      if (tr && tr !== en) { dict[en] = tr; n++; }
    }
  }
  fs.writeFileSync(path.join(OUT, `${lang}.json`), JSON.stringify(dict));
  console.log(`${lang}: ${n} of ${strings.length} texts (${files.length} files)`);
}

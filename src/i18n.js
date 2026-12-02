// Languages are data, not code: add locales/<code>.json and list the code in config/app.json.
const fs = require('fs');
const path = require('path');
const config = require('../config/app.json');

const dicts = {};
for (const code of config.languages) {
  dicts[code] = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'locales', `${code}.json`), 'utf8'));
}

function t(lang, key, vars = {}) {
  const s = dicts[lang]?.[key] ?? dicts.en?.[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? `{${k}}`));
}

function missingKeys() {
  const base = Object.keys(dicts.en || {});
  const out = {};
  for (const code of config.languages) out[code] = base.filter((k) => !(k in dicts[code]));
  return out;
}

module.exports = { t, languages: config.languages, missingKeys };

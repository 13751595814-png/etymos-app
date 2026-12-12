// Maintainer tool. build.mjs consumes the smaller, checked-in source snapshot.
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync, spawn } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';

const path = name => join(tmpdir(), 'etymos-' + name);
const read = name => readFileSync(path(name), 'utf8');
const rows = name => readFileSync(new URL(name, import.meta.url), 'utf8').trim().split(/\r?\n/);
function extract(archive, item) {
  const result = spawnSync('tar', ['-xOf', path(archive), item], { encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(String(result.stderr || result.error));
  return result.stdout;
}

const gaokao = new Map();
for (const { name, trans, usphone } of JSON.parse(read('gaokao'))) {
  if (!/^[a-z]+(?:[-'][a-z]+)*$/i.test(name) || /^[A-Z]/.test(name) && name !== 'I') continue;
  gaokao.set(name, { trans, usphone });
}
if (existsSync(path('secondary'))) {
  for (const [word] of JSON.parse(read('secondary')).words.slice(1)) {
    if (/^[a-z]+(?:[-'][a-z]+)*$/.test(word) && !gaokao.has(word)) gaokao.set(word, { trans: [] });
  }
}
const extra = new Set(rows('roots.txt').flatMap(line => line.split('|').slice(-2).join(' ').split(/ +/)));
for (const line of rows('themes.txt')) {
  for (const word of line.split('|').at(-1).split(' ')) extra.add(word);
}
for (const line of rows('confusables.txt')) {
  for (const word of line.split('|')[0].split('/')) extra.add(word);
}
const wanted = new Set([...gaokao.keys(), ...extra, ...[...gaokao.keys()].filter(w => w.includes('-')).map(w => w.replaceAll('-', ' '))]);

const ecdict = new Map();
for (const line of read('ecdict').split(/\r?\n/)) {
  const word = line.slice(0, line.indexOf(','));
  if (!wanted.has(word)) continue;
  const fields = [...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map(([, value]) =>
    value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value);
  const [, phonetic, , translation, , , , tag, bnc, frq] = fields;
  ecdict.set(word, { phonetic, translation, tag, freq: +frq || +bnc || 0 });
}
console.log('Headwords', gaokao.size, 'ECDICT', ecdict.size);

const lexnames = new Map();
for (const line of extract('wordnet', 'wordnet/index.sense').trim().split('\n')) {
  const [key, , rank, counts] = line.split(/\s+/);
  const [raw, type] = key.split('%');
  const word = raw.replaceAll('_', ' ');
  if (!wanted.has(word)) continue;
  if (!lexnames.has(word)) lexnames.set(word, []);
  if (Number(rank) <= 2) lexnames.get(word).push(`${type.split(':').slice(0, 2).join(':')}:${counts}`);
}

const cmu = new Map();
for (const line of read('cmu').split(/\r?\n/)) {
  const space = line.indexOf(' ');
  const form = line.slice(0, space);
  if (wanted.has(form) || form === 'i') cmu.set(form, line.slice(space + 1).trim());
}

// Prefer the leading etymology for each POS. Preserve distinct alternatives for
// words such as content and train. Keep attested forms, not etymology prose.
const ety = new Map();
const relationNames = new Set(['bor', 'inh', 'der', 'lbor', 'slbor', 'ubor', 'obor', 'uder', 'ufrom', 'borrowed', 'inherited', 'derived']);
const formationNames = new Set(['affix', 'compound', 'com', 'af', 'suf', 'suffix', 'pre', 'prefix', 'univerbation', 'blend', 'confix']);
const glossTags = new Set(['archaic', 'obsolete', 'dated', 'rare', 'historical', 'nonstandard', 'misspelling', 'alternative']);
function getEtymology(entry) {
  const formations = [];
  const ancestors = [];
  const observed = new Set();
  const put = (lang, term) => {
    if (!lang || !term || term === '-' || lang === 'en' || lang === 'ine-pro') return;
    const key = lang + ':' + term;
    if (observed.has(key)) return;
    observed.add(key);
    ancestors.push([lang, term]);
  };
  function walk(node) {
    if (!node || ['cognate', 'related'].includes(node.keyword)) return;
    for (const item of node.children ?? []) walk(item);
    for (const item of node.terms ?? []) walk(item);
    if (!node.status || node.status === 'ok' || node.status === 'inline') put(node.lang, node.alt || node.term);
  }
  for (const { name, args, expansion } of entry.etymology_templates ?? []) {
    if (relationNames.has(name) && args[1] === 'en') put(args[2], args.alt ||
      (['la', 'la-lat', 'la-vul', 'la-med'].includes(args[2]) && /re$/u.test(args[4] ?? '') ? args[4] : args[3]));
    if (formationNames.has(name) && args[1] === 'en' && args[2] && args[3]) {
      formations.push([args[2], args[3], args[4] || ''].filter(Boolean));
    }
    if (!['ety', 'etymon'].includes(name)) continue;
    const data = expansion.match(/data-etymology="(.*?)" data-id=/s);
    if (data) {
      try { walk(JSON.parse(data[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'))); } catch { /* Inline forms below. */ }
    }
    for (const match of Object.values(args).join(' ').matchAll(/(?:^|[<>\s])([\w-]+):([\p{L}\p{M}*][^\s<>,;]*)/gu)) {
      if (!match[1].startsWith('etym') && !['ety', 'id', 't', 'pos'].includes(match[1])) put(match[1], match[2]);
    }
    if (expansion) {
      for (const [label, code] of [['Proto-Germanic','gem-pro'],['Proto-West Germanic','gmw-pro'],['Old English','ang'],['Old Norse','non'],['Old French','fro'],['Middle English','enm'],['Latin','la'],['Ancient Greek','grc'],['New Latin','la-new'],['Anglo-Norman','xno']]) {
        for (const line of expansion.split(/\r?\n/).slice(0, 35)) {
          if (line.startsWith(label + ' ')) put(code, line.slice(label.length + 1).replace(/(?:bor|der|inh|lbor)\.$/, '').trim());
        }
      }
    }
  }
  const us = entry.sounds?.find(sound => sound.ipa?.startsWith('/') &&
    sound.tags?.some(tag => ['US', 'General-American'].includes(tag)))?.ipa;
  const senses = (entry.senses ?? []).filter(s => s.glosses?.length && !s.tags?.some(tag => glossTags.has(tag)));
  const forms = (entry.forms ?? [])
    .filter(form => /^[a-z]+$/i.test(form.form) && form.tags?.some(tag => ['plural', 'past', 'participle', 'third-person', 'comparative', 'superlative'].includes(tag)))
    .map(form => form.form);
  return {
    pos: entry.pos,
    anc: ancestors.slice(-12),
    forms: [...new Set(forms)].slice(0, 12),
    formation: formations[0],
    us,
    number: entry.etymology_number,
    current: senses.length > 0,
  };
}

for await (const line of createInterface({ input: createReadStream(path('kaikki')).pipe(createGunzip()) })) {
  const raw = line.match(/"word":\s*"([^"\\]*)",\s*"lang":\s*"English"/);
  if (!raw || !wanted.has(raw[1])) continue;
  const entry = JSON.parse(line);
  if (!wanted.has(entry.word)) continue;
  const info = getEtymology(entry);
  const list = ety.get(entry.word) ?? [];
  if (info.current && !list.some(row => row.pos === info.pos && row.number === info.number)) {
    list.push(info);
    ety.set(entry.word, list);
  }
}
console.log('Wiktionary', ety.size);

const snapshot = [...wanted].filter(word => gaokao.has(word) || cmu.has(word) || ety.has(word)).map(word => {
  const alt = word.replaceAll('-', ' ');
  return [word, gaokao.get(word)?.trans ?? null, ecdict.get(word) ?? ecdict.get(alt) ?? null,
    cmu.get(word.toLowerCase()) || null, ety.get(word) || ety.get(alt) || [], lexnames.get(word) || [],
    gaokao.get(word)?.usphone ?? null];
});
writeFileSync(new URL('lexicon.json', import.meta.url), JSON.stringify(snapshot.map(([word, list, dict, phones, origin, senses, fallback]) =>
  [word, Boolean(list), dict?.translation || list?.join('；') || '', dict?.freq || 0, phones, origin, senses, fallback])) + '\n');

const examples = new Map();
const byForm = new Map();
for (const [word, , , , origin] of snapshot) {
  for (const form of new Set([word.toLowerCase(), ...origin.flatMap(row => row.forms)])) {
    const words = byForm.get(form) ?? [];
    words.push(word);
    byForm.set(form, words);
  }
}

function pair(en, zh, credit) {
  if (!en || !zh || !/\p{Script=Han}/u.test(zh) || en.length > 220 || zh.length > 150) return;
  if (!/^[A-Z"“]/.test(en) || !/[.!?]["”]?$/.test(en) || /https?:|\b(?:Tom|Mary|Boston|Obama|John|Sami|Fadil|Layla)\b/.test(en)) return;
  const tokens = en.toLowerCase().match(/[a-z]+(?:['-][a-z]+)*/g) ?? [];
  if (tokens.length < 4 || tokens.length > 37) return;
  const words = new Set(tokens.flatMap(token => byForm.get(token) ?? []));
  for (const word of words) {
    const exact = tokens.filter(form => form === word.toLowerCase()).length === 1;
    const type = exact && tokens.length <= 12 ? 0 : tokens.length >= 14 ? 2 : 1;
    const entry = examples.get(word) ?? [[], [], []];
    const weight = type === 2 ? Math.abs(tokens.length - 21) : Math.abs(tokens.length - (type ? 10 : 8));
    const difficulty = (en.match(/\b(?:although|because|whereas|which|unless|while|whose|whether)\b/gi)?.length ?? 0);
    const score = weight - (type === 2 ? difficulty * 2 : 0) + (exact ? 0 : 3);
    const bucket = entry[type];
    if (bucket.some(row => row[1] === en)) continue;
    bucket.push([score, en, zh, credit]);
    bucket.sort((a, b) => a[0] - b[0]);
    if (bucket.length > 5) bucket.pop();
    examples.set(word, entry);
  }
}

for (const line of extract('cmn', 'cmn.txt').split(/\r?\n/)) pair(...line.split('\t'));

// Additional bilingual Tatoeba pairs. Per-language exports omit the owner
// display name, so preserve each original sentence ID for attribution.
const english = new Map();
const chinese = new Map();
for await (const line of createInterface({ input: createReadStream(path('eng.tsv')) })) {
  const [id, lang, sentence] = line.split('\t');
  if (lang === 'eng') english.set(Number(id), sentence);
}
for await (const line of createInterface({ input: createReadStream(path('zho.tsv')) })) {
  const [id, lang, sentence] = line.split('\t');
  if (lang === 'cmn') chinese.set(Number(id), sentence);
}
console.log('Tatoeba sentence pool', english.size, chinese.size);
const child = spawn('tar', ['-xOf', path('links'), 'links.csv']);
for await (const line of createInterface({ input: child.stdout })) {
  const [enId, zhId] = line.split('\t').map(Number);
  if (english.has(enId) && chinese.has(zhId)) pair(english.get(enId), chinese.get(zhId), `Tatoeba ${enId}/${zhId}`);
}
writeFileSync(new URL('examples.json', import.meta.url), JSON.stringify([...examples]) + '\n');
console.log('Bilingual coverage', [0, 1, 2].map(index => [...examples.values()].filter(entry => entry[index].length).length));

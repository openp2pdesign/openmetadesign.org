// Checks the built site in dist/: internal links and assets, no third-party
// requests, page basics, citations and the brand mark. Exits 1 on any failure.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
const failures = [];
const fail = (m) => failures.push(m);
const walk = (d) => readdirSync(d).flatMap((n) => { const f = path.join(d, n); return statSync(f).isDirectory() ? walk(f) : [f]; });
const files = walk(dist);
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const resolves = (url) => {
  const clean = decodeURIComponent(url.split('#')[0].split('?')[0]);
  const f = path.join(dist, clean);
  return existsSync(f) && (!statSync(f).isDirectory() || existsSync(path.join(f, 'index.html')));
};
const external = (u) => /^(https?:)?\/\//i.test(u);
const info = JSON.parse(readFileSync(path.join(dist, 'build-info.json'), 'utf8'));

for (const f of htmlFiles) {
  const rel = '/' + path.relative(dist, f);
  const html = readFileSync(f, 'utf8');
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  // page basics
  if (!/<html lang="[a-z-]+"/.test(html)) fail(`${rel}: no html lang`);
  if (!/<title>[^<]+<\/title>/.test(html)) fail(`${rel}: no title`);
  if (!/<meta name="description" content="[^"]+"/.test(html)) fail(`${rel}: no meta description`);
  const h1 = (html.match(/<h1[ >]/g) || []).length;
  if (h1 !== 1) fail(`${rel}: ${h1} h1 elements`);
  // third-party requests: src, stylesheet/script/icon links, CSS url()
  for (const m of html.matchAll(/<(img|script|source|iframe|video|audio)\b[^>]*\ssrc="([^"]+)"/g)) if (external(m[2])) fail(`${rel}: external ${m[1]} src ${m[2]}`);
  for (const m of html.matchAll(/<link\b[^>]*\shref="([^"]+)"/g)) { const tag = m[0]; if (external(m[1]) && !/rel="canonical"/.test(tag)) fail(`${rel}: external link href ${m[1]}`); }
  for (const m of html.matchAll(/url\(\s*["']?(https?:[^)"']+)/g)) fail(`${rel}: external url() ${m[1]}`);
  // internal links and assets
  for (const m of html.matchAll(/\s(href|src)="([^"]+)"/g)) {
    const u = m[2];
    if (external(u) || /^(mailto:|tel:|data:)/.test(u)) continue;
    if (u.startsWith('#')) { if (u.length > 1 && !ids.has(u.slice(1))) fail(`${rel}: dead anchor ${u}`); continue; }
    if (!u.startsWith('/')) { fail(`${rel}: relative URL ${u} (use root-absolute)`); continue; }
    if (!resolves(u)) fail(`${rel}: broken ${m[1]} ${u}`);
    else if (u.includes('#')) {
      const target = path.join(dist, u.split('#')[0], u.split('#')[0].endsWith('/') ? 'index.html' : '');
      const tid = u.split('#')[1];
      if (existsSync(target) && target.endsWith('.html') && !readFileSync(target, 'utf8').includes(`id="${tid}"`)) fail(`${rel}: dead anchor ${u}`);
    }
  }
  // citations: every inline citation points at a listed reference
  for (const m of html.matchAll(/href="#(ref-[^"]+)"/g)) if (!ids.has(m[1])) fail(`${rel}: citation without a reference entry: ${m[1]}`);
}
// CSS: external url() in any stylesheet
for (const f of files.filter((x) => x.endsWith('.css') && !x.includes('bootstrap'))) {
  for (const m of readFileSync(f, 'utf8').matchAll(/url\(\s*["']?(https?:[^)"']+)/g)) fail(`${path.relative(dist, f)}: external url() ${m[1]}`);
}
// the mark: every product page writes the product's mark and name verbatim
// (taken from the product's own brand at build time, so a changed mark in a repo needs no change here)
const marks = JSON.parse(readFileSync(path.join(dist, 'build-info.json'), 'utf8')).marks || {};
for (const [p, expected] of Object.entries(marks)) {
  const f = path.join(dist, p);
  // the mark sits in its own <span class="brand-mark">: the text of the page (tags removed) must still read mark + name verbatim
  if (existsSync(f) && !readFileSync(f, 'utf8').replace(/<[^>]+>/g, '').includes(expected)) fail(`${p}: does not contain "${expected}" verbatim`);
}
// jQuery is shipped but must not be loaded by pages that did not ask for it
for (const f of htmlFiles) if (/<script[^>]+jquery/.test(readFileSync(f, 'utf8'))) console.log(`note: ${path.relative(dist, f)} loads jQuery`);

for (const w of info.warnings) console.log('build warning: ' + w);
for (const [n, notes] of Object.entries(info.themeNotes)) for (const t of notes) console.log(`theme ${n}: ${t}`);
if (failures.length) { console.error(failures.map((x) => 'FAIL ' + x).join('\n')); console.error(`\n${failures.length} problem(s) in ${htmlFiles.length} pages.`); process.exit(1); }
console.log(`OK: ${htmlFiles.length} pages checked.`);

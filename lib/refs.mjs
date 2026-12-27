// Scientific references: [@key] in the Markdown, resolved against the .bib
// files at build time with citation-js, listed at the bottom of the page.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Cite = require('citation-js');

const linkUrls = (html) => html.replace(/(https?:\/\/[^\s<"]+[^\s<".,;)])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');

export function loadBibliography(root, files, style) {
  const entries = new Map(); // key -> { key, file, year, entry html }
  const all = [];
  const sources = [];
  for (const f of files) {
    const text = readFileSync(path.join(root, f), 'utf8');
    const cite = new Cite(text);
    const stem = path.basename(f, '.bib');
    sources.push({ file: f, stem });
    for (const d of cite.data) { d['x-file'] = stem; all.push(d); }
  }
  const cite = new Cite(all);
  // one bibliography for every file: one set of year suffixes (2018a, 2018b) across the site
  const html = cite.format('bibliography', { format: 'html', template: style, lang: 'en-US' });
  for (const m of html.matchAll(/<div data-csl-entry-id="([^"]+)" class="csl-entry">([\s\S]*?)<\/div>/g)) entries.set(m[1], m[2].trim());
  const meta = new Map(all.map((d) => [d.id, d]));
  for (const id of meta.keys()) if (!entries.has(id)) throw new Error(`No formatted entry for ${id}`);
  const label = (id) => {
    const t = cite.format('citation', { entry: id, template: style, format: 'text', lang: 'en-US' });
    // a single-entry citation has no year suffix (2018a): take it from the bibliography entry
    const suffixed = (entries.get(id).match(/\((\d{4}[a-z])\)\./) || [])[1];
    return t.replace(/^\(|\)$/g, '').replace(/\d{4}[a-z]?$/, suffixed || '$&');
  };
  const labels = new Map([...meta.keys()].map((id) => [id, label(id)]));
  return {
    has: (id) => meta.has(id),
    data: (id) => meta.get(id),
    label: (id) => labels.get(id),
    year: (id) => { const d = meta.get(id); return d && d.issued && d.issued['date-parts'] ? d.issued['date-parts'][0][0] : 0; },
    file: (id) => meta.get(id)['x-file'],
    keysOf: (stem) => [...meta.values()].filter((d) => d['x-file'] === stem).map((d) => d.id),
    entryHtml: (id) => linkUrls(entries.get(id)),
    sources
  };
}

// [@a; @b] -> (Author, 2020; Other, 2018). Records the keys used in `used`.
// A locator follows the key: [@a, p. 80] -> (Author, 2020, p. 80).
export function citeInline(text, bib, used, where) {
  return text.replace(/\[@([^\]]+)\]/g, (_, inner) => {
    const items = inner.split(';').map((k) => k.trim().replace(/^@/, '')).filter(Boolean).map((k) => {
      const m = k.match(/^([^,\s]+)(?:,\s*(.+))?$/);
      return { key: m[1], locator: m[2] || '' };
    });
    for (const { key } of items) if (!bib.has(key)) throw new Error(`${where}: unknown citation key "${key}"`);
    items.forEach(({ key }) => used.add(key));
    return '<span class="cite">(' + items.map(({ key, locator }) => `<a href="#ref-${key}">${bib.label(key)}</a>${locator ? ', ' + locator.replace(/&/g, '&amp;').replace(/</g, '&lt;') : ''}`).join('; ') + ')</span>';
  });
}

// The "References" block of a page: only the works cited on it
export function refsHtml(keys, bib) {
  if (!keys.size) return '';
  const items = [...keys].sort((a, b) => bib.entryHtml(a).replace(/<[^>]+>/g, '').localeCompare(bib.entryHtml(b).replace(/<[^>]+>/g, '')));
  return `<ul class="refs-list">${items.map((k) => `<li id="ref-${k}">${bib.entryHtml(k)}</li>`).join('')}</ul>`;
}

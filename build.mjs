// openmetadesign.org: builds the static site into dist/.
//   node build.mjs
// Reads the products from their git repos (see site.config.json), content
// from content/, references from references/*.bib. No network access.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import * as git from './lib/git.mjs';
import { loadProduct } from './lib/product.mjs';
import { buildTheme } from './lib/theme.mjs';
import { loadBibliography, refsHtml } from './lib/refs.mjs';
import { parseFrontMatter, renderMarkdown, makeRewriter, slugify } from './lib/md.mjs';
import { navigation, page, refsSection, esc, brandHtml } from './lib/layout.mjs';

const root = process.cwd();
const site = JSON.parse(readFileSync(path.join(root, 'site.config.json'), 'utf8'));
const out = path.join(root, 'dist');
const warnings = [];
const warn = (m) => { warnings.push(m); console.warn('warning: ' + m); };
const write = (rel, data) => { const f = path.join(out, rel); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, data); };
const nm = (...p) => path.join(root, 'node_modules', ...p);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// ---------- vendor files and fonts, from node_modules (self-hosted) ----------
const vendor = (from, to) => { mkdirSync(path.dirname(path.join(out, to)), { recursive: true }); cpSync(nm(from), path.join(out, to)); };
vendor('bootstrap/dist/css/bootstrap.min.css', 'assets/vendor/bootstrap.min.css');
vendor('bootstrap/dist/js/bootstrap.bundle.min.js', 'assets/vendor/bootstrap.bundle.min.js');
vendor('jquery/dist/jquery.min.js', 'assets/vendor/jquery.min.js'); // loaded only by pages with "jquery: true"
for (const f of ['dosis-latin-wght-normal.woff2', 'dosis-latin-ext-wght-normal.woff2']) vendor(`@fontsource-variable/dosis/files/${f}`, `assets/fonts/${f}`);
for (const w of [400, 500, 600, 700]) for (const s of ['latin', 'latin-ext']) vendor(`@fontsource/ibm-plex-sans/files/ibm-plex-sans-${s}-${w}-normal.woff2`, `assets/fonts/ibm-plex-sans-${s}-${w}-normal.woff2`);
for (const s of ['latin', 'latin-ext']) vendor(`@fontsource/ibm-plex-sans/files/ibm-plex-sans-${s}-400-italic.woff2`, `assets/fonts/ibm-plex-sans-${s}-400-italic.woff2`);
for (const f of ['space-grotesk-latin-wght-normal.woff2', 'space-grotesk-latin-ext-wght-normal.woff2']) vendor(`@fontsource-variable/space-grotesk/files/${f}`, `assets/fonts/${f}`);
vendor('@fontsource-variable/dosis/LICENSE', 'assets/fonts/OFL-Dosis.txt');
vendor('@fontsource-variable/space-grotesk/LICENSE', 'assets/fonts/OFL-SpaceGrotesk.txt');
for (const w of [400, 500, 600]) for (const s of ['latin', 'latin-ext']) vendor(`@fontsource/ibm-plex-mono/files/ibm-plex-mono-${s}-${w}-normal.woff2`, `assets/fonts/ibm-plex-mono-${s}-${w}-normal.woff2`);
vendor('@fontsource/ibm-plex-sans/LICENSE', 'assets/fonts/OFL-IBMPlexSans.txt');
vendor('@fontsource/ibm-plex-mono/LICENSE', 'assets/fonts/OFL-IBMPlexMono.txt');
cpSync(path.join(root, 'static/site.css'), path.join(out, 'assets/css/site.css'));
if (existsSync(path.join(root, 'images'))) cpSync(path.join(root, 'images'), path.join(out, 'images'), { recursive: true });
for (const f of site.bibliography) { mkdirSync(path.join(out, 'references'), { recursive: true }); cpSync(path.join(root, f), path.join(out, 'references', path.basename(f))); }

// ---------- bibliography and products ----------
const bib = loadBibliography(root, site.bibliography, site.style);
const products = [];
for (const cfg of site.products) {
  if (cfg.status !== 'live') { products.push({ cfg, slug: cfg.slug, planned: true, displayName: cfg.title, description: cfg.description, pageUrl: null }); continue; }
  const p = await loadProduct(cfg, root, out, warn);
  p.pageUrl = cfg.kind === 'platform' ? '/platform/' : `/apps/${cfg.slug}/`;
  products.push(p);
}
const live = products.filter((p) => !p.planned);
for (const p of live) if (p.cfg.release && p.cfg.release.tag !== `v${p.json.version}`) warn(`${p.slug}: site.config.json release ${p.cfg.release.tag} is not v${p.json.version} (the repo's current version): update the release tag and DOI`);
const omd = live.find((p) => p.slug === 'openmetadesign');
site.baseIcons = (omd && omd.icons.filter((i) => /favicon-(16|32)|apple-icon-180/.test(i.href))) || [];
const themeNotes = {};

// ---------- themes ----------
const themes = { base: buildTheme('base', null, site.grid, warn) };
for (const p of live) if (p.cfg.kind !== 'platform') themes[p.slug] = buildTheme(p.slug, p, { ...site.grid, ...p.cfg.grid }, warn);
for (const [name, t] of Object.entries(themes)) { write(`assets/css/theme-${name}.css`, t.css); if (t.notes.length) themeNotes[name] = t.notes; }

// ---------- documentation pulled from the repos ----------
const docMap = new Map();
for (const p of live) for (const d of p.cfg.docs || []) docMap.set(`${p.github.toLowerCase()}/${d.path}`, d.section ? `${p.pageUrl}#documentation` : d.url);
const copyDocFile = (p, rel) => {
  const dest = `assets/docs/${path.basename(p.cfg.repo)}/${rel}`;
  write(dest, git.readBuffer(p.repo, p.branch, rel));
  return '/' + dest;
};
const rewriterFor = (p, docPath) => makeRewriter({ product: p, docPath, products: live, docMap, copyDocFile, isDir: (q, rel) => git.isDir(q.repo, q.branch, rel) });
const docHtml = (p, d, extra = {}) => renderMarkdown(git.readText(p.repo, p.branch, d.path), {
  skipSections: d.skipSections, skipImages: d.skipImages, dropTitle: true, rewrite: rewriterFor(p, d.path), ...extra
});

// ---------- helpers for pages ----------
const buildLine = `Built ${new Date().toISOString().slice(0, 10)} from ` + live.map((p) => `<a href="https://github.com/${p.github}/commit/${p.sha}">${path.basename(p.cfg.repo)}@${p.sha.slice(0, 7)}</a>`).join(', ') + '. Source: <a href="https://github.com/openp2pdesign/openmetadesign.org">openp2pdesign/openmetadesign.org</a>.';
const pages = [];
const releaseRows = (p) => {
  const r = p.cfg.release;
  if (!r) return '';
  return `<dt>Release</dt><dd><a href="https://github.com/${p.github}/releases/tag/${esc(r.tag)}">${esc(r.tag)}</a>${p.cff && p.cff.released ? ` (${esc(p.cff.released)})` : ''}</dd><dt>Release DOI</dt><dd><a href="https://doi.org/${esc(r.doi)}">${esc(r.doi)}</a> (this version only)</dd>`;
};
const emit = (url, html) => { write(url === '/' ? 'index.html' : `${url.replace(/^\//, '')}index.html`, html); pages.push(url); };
const accentOf = (p) => (p.colors && p.colors.accent) || '#F4623C';

const productCard = (p) => p.planned
  ? `<div class="col-md-6 col-lg-4"><div class="rule-card"><div class="card-logo-slot"></div><h3>${esc(p.displayName)}</h3><p>${esc(p.description)}</p><p class="status">planned</p></div></div>`
  : `<div class="col-md-6 col-lg-4"><div class="rule-card" style="border-top-color:${accentOf(p)}"><div class="card-logo-slot">${p.logoSmall && p.cfg.kind !== 'platform' ? `<img class="card-logo" src="${p.logoSmall}" alt="">` : ''}</div><h3>${brandHtml(p)}</h3><p>${esc(p.description)}</p><p class="status">v${esc(p.json.version)} · ${esc(p.json.license)}</p><p><a href="${p.pageUrl}">Read more</a></p></div></div>`;

const directives = (used) => ({
  products: () => `<div class="row g-4">${products.map(productCard).join('')}</div>`,
  bibliography: (stem) => {
    const keys = bib.keysOf(stem).sort((a, b) => bib.year(b) - bib.year(a) || bib.entryHtml(a).localeCompare(bib.entryHtml(b)));
    keys.forEach((k) => used.add(k));
    return `<ul class="refs-list">${keys.map((k) => `<li id="ref-${k}">${bib.entryHtml(k)}</li>`).join('')}</ul>`;
  },
  thesis: () => {
    const k = bib.keysOf('thesis')[0]; used.add(k);
    const d = bib.data(k);
    const series = String(d['collection-title'] || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
    return `<div class="facts" id="ref-${k}"><div class="facts-head">Doctoral dissertation</div><dl><dt>Title</dt><dd>${esc(d.title)}</dd><dt>Author</dt><dd>${d.author.map((a) => esc(`${a.given} ${a.family}`)).join(', ')}</dd><dt>Institution</dt><dd>${esc(d.publisher)}</dd><dt>Series</dt><dd>${esc(`${series} ${d['collection-number'] || ''}`.trim())}</dd><dt>Year</dt><dd>${d.issued['date-parts'][0][0]}</dd><dt>ISBN</dt><dd>${esc(d.ISBN)}</dd><dt>Full text</dt><dd><a href="${esc(d.URL)}">${esc(d.URL)}</a></dd></dl></div><details class="mt-4" open><summary class="fw-bold">Abstract</summary><blockquote><p>${esc(d.abstract)}</p><p class="small"><cite>Abstract, ${bib.label(k)}</cite></p></blockquote></details>`;
  },
  cff: () => live.map((p) => {
    const c = p.cff;
    if (!c) return `<div class="facts mb-4"><div class="facts-head">${brandHtml(p)}</div><dl><dt>Citation file</dt><dd>The repository has no CITATION.cff yet.</dd></dl></div>`;
    return `<div class="facts mb-4"><div class="facts-head">${brandHtml(p)} · CITATION.cff</div><dl><dt>Title</dt><dd>${esc(c.title)}</dd>${c.author ? `<dt>Author</dt><dd>${esc(c.author)}</dd>` : ''}${c.version ? `<dt>Version</dt><dd>${esc(c.version)}</dd>` : ''}${c.license ? `<dt>Licence</dt><dd>${esc(c.license)}</dd>` : ''}<dt>DOI</dt><dd>${c.doi ? `<a href="https://doi.org/${esc(c.doi)}">${esc(c.doi)}</a> (concept DOI: always points to the latest release)` : 'none yet: Zenodo is turned on just before the first release'}</dd>${releaseRows(p)}<dt>Repository</dt><dd><a href="${esc(c.repository || 'https://github.com/' + p.github)}">${esc(c.repository || 'github.com/' + p.github)}</a></dd></dl></div>`;
  }).join('')
});

// Sections ("## Title") of an editorial page, alternating white and tinted
function sections(body, used, where) {
  const parts = body.split(/^## /m);
  let html = '';
  parts.forEach((part, i) => {
    if (!part.trim()) return;
    let title = '', md = part;
    if (i > 0) { const nl = part.indexOf('\n'); title = part.slice(0, nl).trim(); md = part.slice(nl + 1); }
    const r = renderMarkdown(md, { cite: { bib, used, where }, directives: directives(used) });
    const tint = i > 0 && i % 2 === 0 ? ' tinted' : '';
    html += `<section class="page-section${tint}"${title ? ` id="${slugify(title)}"` : ''}><div class="container">${title ? `<h2 class="section-title">${esc(title)}</h2>` : ''}<div class="prose">${r.html}</div></div></section>\n`;
  });
  return html;
}

const finish = (o) => {
  const used = o.used;
  if (!o.noRefsWarning && !used.size) warn(`${o.url}: no citation on this page`);
  return page({ site, nav: navigation(site, products, o.active), buildLine, ...o, refs: o.noRefs ? '' : refsSection(refsHtml(used, bib)) });
};

// ---------- editorial pages ----------
const contentPage = (file, url, active, heroExtra = {}) => {
  const { data, body } = parseFrontMatter(readFileSync(path.join(root, 'content', file), 'utf8'));
  const used = new Set();
  const html = sections(body, used, file);
  const scripts = data.jquery === 'true' ? ['/assets/vendor/jquery.min.js'] : [];
  emit(url, finish({ theme: 'base', used, url, active, title: data.title, titleIsFull: url === '/', description: data.description, scripts, noRefs: data.refs === 'false',
    hero: { compact: url !== '/', h1: esc(data.title), lead: esc(data.lead || data.description), ...heroExtra }, body: html }));
};
contentPage('home.md', '/', 'home', {
  compact: false, tags: ['Free / open source'],
  h1: '<span class="brand-name">OpenMetaDesign</span>', lead: 'A scientific framework for describing, documenting, sharing and designing collaborative design processes, and the open source platform and apps built on it.',
  buttons: [{ href: '/framework/', label: 'The framework' }, { href: '#the-platform-and-the-apps', label: 'Platform and apps' }]
});
contentPage('framework.md', '/framework/', 'framework');
contentPage('organization.md', '/framework/organization/', 'framework');
contentPage('doctorate.md', '/doctorate/', 'doctorate');
contentPage('cite.md', '/cite/', 'cite');

// ---------- product and platform pages ----------
const factsFor = (p) => {
  const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  return `<div class="facts"><div class="facts-head">${esc(path.basename(p.cfg.repo))}</div><dl>`
    + row('Version', esc(p.json.version)) + row('Licence', esc(p.json.license)) + row('Platform API', esc(p.json.platform))
    + row('Repository', `<a href="https://github.com/${p.github}">github.com/${p.github}</a>`)
    + row('Built from', `<a href="https://github.com/${p.github}/commit/${p.sha}">${p.branch}@${p.sha.slice(0, 7)}</a>`)
    + (p.cfg.release ? row('Release', `<a href="https://github.com/${p.github}/releases/tag/${esc(p.cfg.release.tag)}">${esc(p.cfg.release.tag)}</a> · <a href="https://doi.org/${esc(p.cfg.release.doi)}">doi:${esc(p.cfg.release.doi)}</a>`) : '')
    + row(p.cfg.release ? 'Cite (all versions)' : 'Cite', p.cff && p.cff.doi ? `<a href="https://doi.org/${esc(p.cff.doi)}">doi:${esc(p.cff.doi)}</a> · <a href="/cite/">details</a>` : '<a href="/cite/">details</a>')
    + '</dl></div>';
};
const docSection = (p, d, r, tinted) => `<section class="page-section${tinted ? ' tinted' : ''}" id="documentation"><div class="container">
  <h2 class="section-title">Documentation</h2>
  <div class="row g-4"><aside class="col-lg-3" aria-label="Contents of the documentation"><div class="toc-wrap"><div class="toc"><div class="toc-title">Contents</div><ol>${r.toc.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol></div></div></aside>
  <div class="col-lg-9"><div class="file-head"><span>${esc(d.path)}</span><span><a href="https://github.com/${p.github}/blob/${p.sha}/${d.path}">View on GitHub</a></span></div>
  <article class="file-body"><div class="doc">${r.html}</div></article></div></div></div></section>`;

for (const p of live) {
  const isPlatform = p.cfg.kind === 'platform';
  const theme = isPlatform ? 'base' : p.slug;
  const used = new Set();
  const aboutSrc = parseFrontMatter(readFileSync(path.join(root, 'content', isPlatform ? 'platform.md' : `apps/${p.slug}.md`), 'utf8'));
  const about = renderMarkdown(aboutSrc.body, { cite: { bib, used, where: p.slug }, directives: directives(used) });
  const figures = p.figures.length ? `<section class="page-section"><div class="container"><h2 class="section-title">What it models</h2><div class="fig-grid">${p.figures.map((f) => `<figure class="fig"><img src="${f.url}" alt="${esc(f.caption)}" loading="lazy"><figcaption>${esc(f.caption)}</figcaption></figure>`).join('')}</div></div></section>` : '';
  const main = p.cfg.docs.find((d) => d.section);
  const r = docHtml(p, main, { demote: 1 });
  const subdocs = p.cfg.docs.filter((d) => !d.section && d.group !== 'students');
  const subLinks = subdocs.length ? `<p class="mt-3">${subdocs.map((d) => `<a class="btn btn-solid rounded-0 me-2 mb-2" href="${d.url}">${esc(d.title)}</a>`).join('')}</p>` : '';
  const body = `<section class="page-section" id="about"><div class="container"><h2 class="section-title">About</h2><div class="row gy-4 gx-lg-5"><div class="col-lg-7 prose">${about.html}${subLinks}</div><div class="col-lg-5">${factsFor(p)}</div></div></div></section>
${figures}
${docSection(p, main, r, true)}`;
  const h1 = p.cfg.logoInTitle && p.logoLarge ? `<img src="${p.logoLarge}" alt="${esc(p.displayName)}">` : brandHtml(p);
  const icons = isPlatform ? null : p.icons;
  emit(p.pageUrl, finish({ theme, used, url: p.pageUrl, active: isPlatform ? 'platform' : 'apps', title: p.title === p.name ? p.displayName : `${p.mark ?? ''}${p.title}`,
    description: p.description, icons, themeColor: isPlatform ? null : p.themeColor,
    hero: { h1, lead: esc(p.description), tags: [`v${esc(p.json.version)}`, esc(p.json.license)], buttons: [{ href: '#documentation', label: 'Documentation' }, { href: `https://github.com/${p.github}`, label: 'Code on GitHub' }] },
    body }));
  // students: overview page and one page per document, all from the platform repo
  if (isPlatform) {
    const sdocs = p.cfg.docs.filter((d) => d.group === 'students');
    const sMain = sdocs.find((d) => d.url === '/researchers/');
    const sRest = sdocs.filter((d) => d !== sMain);
    const sUsed = new Set();
    const sSrc = parseFrontMatter(readFileSync(path.join(root, 'content', 'researchers.md'), 'utf8'));
    const sAbout = renderMarkdown(sSrc.body, { cite: { bib, used: sUsed, where: 'students' }, directives: directives(sUsed) });
    const cat = JSON.parse(git.readText(p.repo, p.branch, 'docs/products.json')).products;
    const catRows = cat.map((c) => {
      const mine = live.find((q) => q.github.toLowerCase() === c.repo.replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').toLowerCase());
      const label = `${esc(c.mark)}${esc(c.name)}`;
      return `<li><span class="cat-name">${mine ? `<a href="${mine.pageUrl}">${label}</a>` : label}</span><span class="cat-meta">${esc(c.status)} · contract ${esc(c.contract)} · ${esc(c.maintainer)} · <a href="${esc(c.repo.replace(/\.git$/, ''))}">repository</a> (${esc(c.ref)})</span></li>`;
    }).join('');
    const catalogue = `<h3 class="h4">Approved products</h3><p>The list in <a href="https://github.com/${p.github}/blob/${p.sha}/docs/products.json">docs/products.json</a>, kept by the maintainer. Being listed merges no code and hosts nothing.</p><ul class="cat">${catRows}</ul>`;
    const steps = `<p class="mt-3">${sRest.map((d) => `<a class="btn btn-solid rounded-0 me-2 mb-2" href="${d.url}">${esc(d.title)}</a>`).join('')}</p>`;
    const rs = docHtml(p, sMain, { demote: 1 });
    emit('/researchers/', finish({ theme: 'base', used: sUsed, url: '/researchers/', active: 'students', title: sSrc.data.title, description: sSrc.data.description,
      hero: { compact: true, h1: esc(sSrc.data.title), lead: esc(sSrc.data.description) },
      body: `<section class="page-section" id="about"><div class="container"><div class="row gy-4 gx-lg-5"><div class="col-lg-7 prose">${sAbout.html}${steps}</div><div class="col-lg-5">${catalogue}</div></div></div></section>
${docSection(p, sMain, rs, true)}` }));
    for (const d of sRest) {
      const rr = docHtml(p, d, { demote: 0 });
      emit(d.url, finish({ theme: 'base', used: new Set(), noRefsWarning: true, url: d.url, active: 'students', title: rr.title || d.title, description: `${d.title}, from ${path.basename(p.cfg.repo)}.`,
        hero: { compact: true, h1: esc(rr.title || d.title), lead: `For researchers. From the ${esc(path.basename(p.cfg.repo))} repository.` },
        body: docSection(p, d, rr, false).replace('<h2 class="section-title">Documentation</h2>', '') }));
    }
  }
  // separate doc pages (platform contract and style)
  for (const d of subdocs) {
    const rr = docHtml(p, d, { demote: 0 });
    emit(d.url, finish({ theme, used: new Set(), noRefsWarning: true, url: d.url, active: 'platform', title: rr.title || d.title, description: `${d.title}, from ${path.basename(p.cfg.repo)}.`,
      hero: { compact: true, h1: esc(rr.title || d.title), lead: `From the ${esc(path.basename(p.cfg.repo))} repository.` },
      body: docSection(p, d, rr, false).replace('<h2 class="section-title">Documentation</h2>', '') }));
  }
}

// ---------- redirects from renamed URLs (GitHub Pages has no server redirects: a page with a meta refresh and a link) ----------
for (const [from, to] of Object.entries(site.redirects || {})) {
  write(`${from.replace(/^\//, '')}index.html`, page({ site, theme: 'base', nav: navigation(site, products, ''), buildLine, title: 'This page has moved', description: `This page has moved to ${to}.`, url: to, refresh: to,
    hero: { compact: true, h1: 'This page has moved', lead: `Its new address is <a href="${to}">${site.url}${to}</a>.` }, body: '', refs: '' }));
}

// ---------- 404, sitemap, robots, CNAME, build info ----------
write('404.html', page({ site, theme: 'base', nav: navigation(site, products, ''), buildLine, title: 'Page not found', description: 'Page not found.', url: '/404.html',
  hero: { compact: true, h1: 'Page not found', lead: 'This page does not exist. Start from <a href="/">the home page</a>.' }, body: '', refs: '' }));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((u) => `  <url><loc>${site.url}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`);
write('CNAME', 'openmetadesign.org\n');
write('build-info.json', JSON.stringify({ builtAt: new Date().toISOString(), marks: Object.fromEntries(live.map((p) => [`${p.pageUrl.replace(/^\//, '')}index.html`, p.displayName])), sources: live.map((p) => ({ repo: p.github, branch: p.branch, sha: p.sha, mark: p.mark ?? null, markSource: p.markSource })), pages, themeNotes, warnings }, null, 2) + '\n');
console.log(`Built ${pages.length} pages into dist/ (${warnings.length} warning${warnings.length === 1 ? '' : 's'}).`);

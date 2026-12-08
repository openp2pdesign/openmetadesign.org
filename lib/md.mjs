// Markdown at build time: editorial content (with [@key] citations and
// {{directives}}) and documentation pulled from the repos (links, images and
// headings rewritten for the site).
import path from 'node:path';
import { Marked } from 'marked';
import { citeInline } from './refs.mjs';

export const parseFrontMatter = (src) => {
  const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { data: {}, body: src };
  const data = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (kv) data[kv[1]] = kv[2].replace(/^"(.*)"$/, '$1');
  }
  return { data, body: src.slice(m[0].length) };
};

// Like GitHub's anchors (the repos' docs link to them): lowercase, drop punctuation, spaces to hyphens
export const slugify = (t) => t.replace(/<[^>]+>/g, '').replace(/&#39;|&quot;|&amp;|&lt;|&gt;/g, (m) => ({ '&#39;': "'", '&quot;': '"', '&amp;': '&', '&lt;': '<', '&gt;': '>' }[m]))
  .toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-') || 'section';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let ctx = null; // the document being rendered (walkTokens reads it)
const marked = new Marked({ gfm: true });
marked.use({
  walkTokens(token) {
    if (!ctx || !ctx.rewrite) return;
    if (token.type === 'link' || token.type === 'image') {
      const out = ctx.rewrite(token.href, token.type === 'image');
      if (out === null) { token.href = '#'; token.dropped = true; } else token.href = out;
    }
  }
});

// Removes the sections (## Title ... up to the next ## or #) named in `skip`
const dropSections = (md, skip) => {
  if (!skip || !skip.length) return md;
  const out = []; let dropping = false;
  for (const line of md.split('\n')) {
    const h = line.match(/^(#{1,2})\s+(.*?)\s*$/);
    if (h) dropping = h[1] === '##' && skip.includes(h[2]);
    if (!dropping) out.push(line);
  }
  return out.join('\n');
};

/**
 * opts: { cite:{bib,used,where}, directives:{name(arg)->html}, skipSections, skipImages, repoPath, rewrite,
 *         dropTitle (remove the first h1 and return it), demote (levels) }
 * returns { html, toc:[{id,text}], title }
 */
export function renderMarkdown(src, opts = {}) {
  let md = src.replace(/\r\n/g, '\n');
  md = dropSections(md, opts.skipSections);
  // badge links ([![x](https://...badge)](...)) pull images from other hosts: drop them
  md = md.replace(/^\s*\[!\[[^\]]*\]\(https?:\/\/[^)]*\)\]\([^)]*\)\s*$/gm, '');
  for (const img of opts.skipImages || []) md = md.replace(new RegExp(`^!\\[[^\\]]*\\]\\(${esc(img)}\\)\\s*$`, 'gm'), '');
  if (opts.directives) {
    md = md.replace(/\{\{(\w+)(?::([\w-]+))?\}\}/g, (all, name, arg) => {
      if (!opts.directives[name]) throw new Error(`${opts.cite?.where || 'content'}: unknown directive ${all}`);
      return `\n\n${opts.directives[name](arg)}\n\n`;
    });
  }
  if (opts.cite) md = citeInline(md, opts.cite.bib, opts.cite.used, opts.cite.where);
  ctx = { rewrite: opts.rewrite };
  let html = marked.parse(md);
  ctx = null;

  // external links open in a new tab
  html = html.replace(/<a href="(https?:\/\/[^"]+)"/g, '<a href="$1" target="_blank" rel="noopener"');
  // links the rewriter dropped become plain text
  html = html.replace(/<a href="#">([\s\S]*?)<\/a>/g, '$1');
  // tables
  html = html.replace(/<table>/g, '<div class="table-responsive"><table class="table table-sm">').replace(/<\/table>/g, '</table></div>');

  let title = null;
  if (opts.dropTitle) {
    const m = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    if (m) { title = m[1].replace(/<[^>]+>/g, ''); html = html.replace(m[0], ''); }
  }
  // heading ids and table of contents (the top level of what is left)
  const levels = [...html.matchAll(/<h([1-6])>/g)].map((m) => Number(m[1]));
  const top = levels.length ? Math.min(...levels) : 2;
  const used = new Set(); const toc = [];
  html = html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (all, lvl, inner) => {
    let id = slugify(inner), n = 2; const base = id;
    while (used.has(id)) id = `${base}-${n++}`;
    used.add(id);
    if (Number(lvl) === top) toc.push({ id, text: inner.replace(/<[^>]+>/g, '') });
    return `<h${lvl} id="${id}">${inner}</h${lvl}>`;
  });
  if (opts.demote) {
    html = html.replace(/<h([1-6])( |>)/g, (a, l, r) => `<h${Math.min(6, Number(l) + opts.demote)}${r}`)
      .replace(/<\/h([1-6])>/g, (a, l) => `</h${Math.min(6, Number(l) + opts.demote)}>`);
  }
  return { html, toc, title };
}

// Builds the link/image rewriter for a document taken from a repo
export function makeRewriter({ product, docPath, products, docMap, copyDocFile, isDir }) {
  const dir = path.posix.dirname(docPath);
  return (href, isImage) => {
    if (!href || /^(#|mailto:|tel:)/.test(href)) return href;
    if (/^https?:\/\//i.test(href)) {
      // an absolute GitHub link to a page we render -> the site page
      const m = href.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|tree)\/[^/]+\/([^#?]+)(#.*)?$/i);
      if (m) { const hit = docMap.get(`${m[1].toLowerCase()}/${m[2]}`); if (hit) return hit + (m[3] || ''); }
      return href;
    }
    const [target, hash] = href.split('#');
    const rel = path.posix.normalize(path.posix.join(dir, target));
    if (rel.startsWith('..')) {
      // outside this repo: a sibling repo of the project
      const sibling = rel.split('/')[1];
      const hit = products.find((q) => q.cfg.repo.split('/').pop() === sibling);
      return hit ? hit.pageUrl : null;
    }
    const hit = docMap.get(`${product.github.toLowerCase()}/${rel}`);
    if (hit) return hit + (hash ? '#' + hash : '');
    if (isImage) return copyDocFile(product, rel);
    const kind = isDir(product, rel) ? 'tree' : 'blob';
    return `https://github.com/${product.github}/${kind}/${product.sha}/${rel}` + (hash ? '#' + hash : '');
  };
}

// Reads a product (or the platform) from its repo: product.json, tokens.json,
// brand.js, CITATION.cff and the files of public/. Everything comes from git
// at the configured branch.
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import * as git from './git.mjs';

const EXT = 'org.openmetadesign';
const MARK_PROBLEMS = (mark) => {
  if (mark === undefined) return null;
  if (typeof mark !== 'string' || !mark.length) return 'must be a non-empty string';
  if (mark.length > 8) return 'is longer than 8 characters';
  return null;
};

// Pulls the colour out of a token $value (hex string, or the 2025 object with .hex/.components)
const colorHex = (v) => {
  if (typeof v === 'string') return v.toLowerCase();
  if (v && typeof v.hex === 'string') return v.hex.toLowerCase();
  if (v && Array.isArray(v.components)) return '#' + v.components.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
  throw new Error('Unreadable colour token');
};

// brand.js is ESM with no imports: load it as a data: module
const loadBrand = async (source, where) => {
  if (/^\s*import\s/m.test(source)) throw new Error(`${where}/brand.js has an import: the site reads it as a self-contained module`);
  const mod = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  if (!mod.brand) throw new Error(`${where}/brand.js has no "brand" export`);
  return mod.brand;
};

// A minimal CITATION.cff reader: top-level scalars and the first author
const readCff = (text) => {
  const scalar = (key) => { const m = text.match(new RegExp(`^${key}:\\s*"?([^"\\n]+?)"?\\s*$`, 'm')); return m ? m[1] : null; };
  const head = text.split(/^references:/m)[0];
  const fam = head.match(/family-names:\s*"?([^"\n]+)"?/);
  const giv = head.match(/given-names:\s*"?([^"\n]+)"?/);
  return {
    title: scalar('title'), message: scalar('message'), doi: scalar('doi'), version: scalar('version'),
    license: scalar('license'), repository: scalar('repository-code'),
    abstract: scalar('abstract'),
    author: fam ? `${giv ? giv[1] + ' ' : ''}${fam[1]}` : null
  };
};

export async function loadProduct(cfg, root, outDir, warn) {
  const repo = path.resolve(root, cfg.repo);
  const branch = cfg.branch;
  const slug = cfg.slug;
  const read = (p) => git.readText(repo, branch, p);
  const p = {
    cfg, slug, repo, branch, github: cfg.github,
    sha: git.sha(repo, branch),
    json: null,
    tokens: git.exists(repo, branch, 'tokens.json') ? JSON.parse(read('tokens.json')) : null,
    brand: git.exists(repo, branch, 'brand.js') ? await loadBrand(read('brand.js'), cfg.repo) : null,
    cff: git.exists(repo, branch, 'CITATION.cff') ? readCff(read('CITATION.cff')) : null,
    assets: {} // '/product/x' -> site URL
  };
  // The platform has no product.json: take its facts from CITATION.cff and api.js
  if (git.exists(repo, branch, 'product.json')) p.json = JSON.parse(read('product.json'));
  else if (cfg.kind === 'platform' && p.cff) {
    const api = git.exists(repo, branch, 'app/imports/platform/api.js') ? read('app/imports/platform/api.js').match(/platformVersion\s*=\s*['"]([^'"]+)['"]/) : null;
    p.json = { title: p.cff.title, description: p.cff.abstract || '', version: p.cff.version, license: p.cff.license, platform: api ? api[1] : '' };
  } else throw new Error(`${cfg.repo}: no product.json`);
  const ahead = git.aheadOfOrigin(repo, branch);
  if (ahead) warn(`${cfg.repo}: ${ahead} commit(s) on ${branch} are not on origin: the CI build will not see them`);

  // ----- identity: tokens must agree with the brand (as the platform checks at startup)
  const ext = (p.tokens && p.tokens.$extensions && p.tokens.$extensions[EXT]) || {};
  const b = p.brand || {};
  p.name = b.name || ext.name || p.json.title;
  p.title = b.title || p.json.title;
  p.mark = b.mark !== undefined ? b.mark : ext.mark;
  p.description = p.json.description || b.description || '';
  // The platform's mark comes from an identity file in its repo (cfg.identityFile, JSON with a "mark").
  // Until that file exists the site uses cfg.fallbackMark and says so in the build output (a warning) and in build-info.json.
  p.markSource = p.mark !== undefined ? 'brand' : null;
  if (cfg.kind === 'platform' && p.mark === undefined) {
    if (cfg.identityFile && git.exists(repo, branch, cfg.identityFile)) {
      let id;
      try { id = JSON.parse(read(cfg.identityFile)); } catch (e) { throw new Error(`${cfg.repo}: ${cfg.identityFile} is not JSON (${e.message}): adapt lib/product.mjs to its format`); }
      if (typeof id.mark !== 'string') throw new Error(`${cfg.repo}: ${cfg.identityFile} has no "mark" string: adapt lib/product.mjs to its format`);
      p.mark = id.mark; p.markSource = cfg.identityFile;
      if (typeof id.name === 'string' && id.name !== p.name) throw new Error(`${cfg.repo}: ${cfg.identityFile} name "${id.name}" differs from "${p.name}"`);
    } else if (cfg.fallbackMark) {
      p.mark = cfg.fallbackMark; p.markSource = 'FALLBACK';
      warn(`${cfg.repo}: FALLBACK mark ${JSON.stringify(cfg.fallbackMark)} from site.config.json (${cfg.identityFile ? cfg.identityFile + ' is not in the repo yet' : 'no identityFile set'}): switch to the repo's identity file when it lands`);
    }
  }
  const mp = MARK_PROBLEMS(p.mark);
  if (mp) throw new Error(`${cfg.repo}: the mark ${mp}`);
  if (ext.name !== undefined && b.name !== undefined && ext.name !== b.name) throw new Error(`${cfg.repo}: tokens name "${ext.name}" differs from brand name "${b.name}"`);
  if (ext.name !== undefined && (ext.mark ?? null) !== (b.mark ?? null)) throw new Error(`${cfg.repo}: tokens mark ${JSON.stringify(ext.mark)} differs from brand mark ${JSON.stringify(b.mark)}`);
  if (ext.logo && b.logo) for (const k of ['small', 'large']) if (ext.logo[k] !== b.logo[k]) throw new Error(`${cfg.repo}: tokens logo.${k} differs from the brand's`);
  p.logo = b.logo || ext.logo || null;
  p.displayName = (p.mark ?? '') + p.name; // the mark is attached verbatim, never trimmed

  // ----- design tokens
  const tok = p.tokens || {};
  const c = (n) => (tok.color && tok.color[n] ? colorHex(tok.color[n].$value) : null);
  p.colors = { accent: c('accent'), accentHover: c('accent-hover'), onAccent: c('on-accent'), link: c('navbar-link'), linkHover: c('navbar-link-hover'), button: c('form-button'), buttonHover: c('form-button-hover'), muted: c('muted') };
  const fam = (n) => (tok.font && tok.font[n] ? [].concat(tok.font[n].$value) : null);
  p.fonts = { body: fam('body'), display: fam('display') };
  p.fontFaces = ext.fonts || [];

  // ----- copy assets from public/ into dist/assets/products/<slug>/
  const copy = (urlPath) => {
    if (!urlPath || !urlPath.startsWith('/product/')) return null;
    if (p.assets[urlPath]) return p.assets[urlPath];
    const rel = urlPath.slice('/product/'.length);
    const src = 'public/' + rel;
    if (!git.exists(repo, branch, src)) throw new Error(`${cfg.repo}: ${src} is referenced but not in the repo`);
    const dest = path.join(outDir, 'assets', 'products', slug, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, git.readBuffer(repo, branch, src));
    return (p.assets[urlPath] = `/assets/products/${slug}/${rel}`);
  };
  p.assetUrl = copy;
  if (p.logo) { p.logoSmall = copy(p.logo.small); p.logoLarge = copy(p.logo.large); }
  p.fontFaces = p.fontFaces.map((f) => ({ ...f, url: copy(f.src) }));
  // licence texts that sit beside the font files
  const fontDirs = new Set(p.fontFaces.map((f) => path.posix.dirname(f.src.slice('/product/'.length))));
  for (const d of fontDirs) for (const n of git.list(repo, branch, 'public/' + d)) if (/^OFL.*\.txt$/i.test(n)) copy(`/product/${d}/${n}`);
  // head tags: favicons and theme colour
  p.icons = []; p.themeColor = null;
  for (const tag of b.headTags || []) {
    const rel = tag.match(/rel="([^"]+)"/), href = tag.match(/href="([^"]+)"/);
    if (rel && href && /^(icon|apple-touch-icon)$/.test(rel[1]) && href[1].startsWith('/product/')) {
      p.icons.push({ rel: rel[1], sizes: (tag.match(/sizes="([^"]+)"/) || [])[1], type: (tag.match(/type="([^"]+)"/) || [])[1], href: copy(href[1]) });
    }
    const tc = tag.match(/name="theme-color"\s+content="([^"]+)"/);
    if (tc) p.themeColor = tc[1];
  }
  // figures named in the config
  p.figures = (cfg.figures || []).map((f) => ({ ...f, url: copy('/product/' + f.file) }));
  return p;
}

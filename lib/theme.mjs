// Themes: the base theme of the site, and one per product that has its own
// tokens (colours and fonts from tokens.json, a grid from the site config).
import { contrast, ensureOn, mix, pickText, toHex, parseHex } from './color.mjs';
import { gridVars } from './grid.mjs';

const NAVY = '#0B2545', WHITE = '#ffffff', PAPER = '#FBFBFD', MIST = '#EBEFF7', END = '#C9D6E8';
const BASE = { accent: '#F4623C', link: '#1F3FD1', linkHover: '#172F9E', muted: '#4A5873' };
const stack = (names, fallback) => [...(names || []).map((n) => (/^(serif|sans-serif|monospace|system-ui)$/.test(n) ? n : `"${n}"`)), ...fallback].join(', ');
const GENERIC = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export function buildTheme(name, product, grid, warn) {
  const hasTokens = !!(product && product.tokens);
  const t = hasTokens ? product.colors : {};
  // A product without tokens (the template) has only its brand: use the theme colour of its head tags
  const identity = hasTokens ? t.accent : product && product.themeColor;
  const accent = identity || BASE.accent;
  const notes = [];
  if (product && !hasTokens && product.themeColor) notes.push(`no tokens.json: accent taken from the brand's theme-color ${product.themeColor}`);

  // hero: a light accent gradient with navy text, or, when the accent is dark, an accent-to-navy gradient with white text
  // A grid with its own flat background (graph-fine) makes the hero that light colour instead
  const flat = grid && grid.pattern === 'graph-fine' ? (grid.bg || '#E5E5F7') : null;
  const dark = !flat && contrast(WHITE, accent) >= 4.5 && contrast(NAVY, accent) < 4.5;
  const stops = flat ? [flat, flat, flat] : dark ? [accent, mix(accent, NAVY, 0.45), NAVY] : [accent, mix(accent, WHITE, 0.45), END];
  const text = pickText(dark ? [WHITE, NAVY] : [NAVY, WHITE], stops.slice(0, 2));
  if (!text.ok) warn(`${name}: no text colour reaches 4.5:1 on the hero (best ${text.ratio.toFixed(2)}:1)`);
  const heroText = text.color;
  if (flat) notes.push(`flat hero ${flat}: ${heroText} text ${contrast(heroText, flat).toFixed(1)}:1; links, muted text and buttons checked on it too (the grid lines are decoration)`);

  // links and buttons must read on white and on the tinted sections
  let link = (t && t.link) || (!hasTokens && product && product.themeColor) || BASE.link;
  const surfaces = flat ? [PAPER, MIST, WHITE, flat] : [PAPER, MIST, WHITE];
  const l = ensureOn(link, surfaces);
  if (l.changed) notes.push(`links darkened from ${link} to ${l.color} (4.5:1 on white and on the tint)`);
  link = l.color;
  const linkHover = ensureOn(mix(link, '#000000', 0.25), surfaces).color;
  let muted = (t && t.muted) || BASE.muted;
  const m = ensureOn(muted, surfaces);
  if (m.changed) notes.push(`muted text darkened from ${muted} to ${m.color}`);
  muted = m.color;
  // solid buttons: navy, hovering to the (dark enough) link colour
  const btnHover = ensureOn(link, [WHITE]).color;
  if (contrast(accent, WHITE) < 4.5 && t && t.accent) notes.push(`accent ${accent} is used for lines and marks only: white on it is ${contrast(accent, WHITE).toFixed(2)}:1`);

  // fonts: Dosis is the brand face (marks and product names); headings and buttons use Space Grotesk.
  // Body text is IBM Plex Sans everywhere. Products may get their own fonts later: their font files are not loaded for now.
  const brand = `"Site Dosis", ${GENERIC}`;
  const head = `"Site Space Grotesk", ${GENERIC}`;
  const body = `"Site IBM Plex Sans", ${GENERIC}`;
  const code = `"Site IBM Plex Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace`;

  const togglerSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30"><path stroke="${heroText}" stroke-linecap="round" stroke-miterlimit="10" stroke-width="2" d="M4 7h22M4 15h22M4 23h22"/></svg>`;
  const vars = {
    '--ink': NAVY, '--paper': PAPER, '--mist': MIST, '--rule': '#C5CEE0', '--muted': muted,
    '--accent': accent, '--link': link, '--link-hover': linkHover,
    '--btn-bg': NAVY, '--btn-text': WHITE, '--btn-hover': btnHover,
    '--hero-btn-bg': dark ? WHITE : NAVY, '--hero-btn-text': dark ? NAVY : WHITE, '--hero-btn-hover': dark ? mix(WHITE, accent, 0.18) : btnHover,
    '--hero-gradient': flat ? flat : `linear-gradient(135deg, ${stops[0]} 0%, ${stops[1]} 40%, ${stops[2]} 100%)`,
    '--hero-text': heroText, '--hero-bg-end': heroText === NAVY ? WHITE : NAVY,
    '--tag-bg': heroText, '--tag-text': heroText === NAVY ? accent : NAVY,
    '--font-brand': brand, '--font-head': head, '--font-body': body, '--font-code': code, '--bs-font-monospace': 'var(--font-code)',
    '--toggler-icon': `url("data:image/svg+xml,${encodeURIComponent(togglerSvg)}")`,
    ...gridVars(dark && (!grid || !grid.color || grid.color === 'ink') ? { ...grid, color: '#ffffff' } : grid, accent),
    '--bs-body-font-family': 'var(--font-body)', '--bs-body-color': NAVY, '--bs-body-bg': PAPER, '--bs-link-color-rgb': parseHex(link).join(', '), '--bs-link-hover-color-rgb': parseHex(linkHover).join(', ')
  };
  // the tag's orange on navy must read (it is text)
  if (heroText === NAVY && contrast(accent, NAVY) < 4.5) vars['--tag-text'] = '#ffffff';

  const faces = [];
  const siteDosis = [
    '@font-face{font-family:"Site Dosis";font-weight:200 800;font-style:normal;font-display:swap;src:url(/assets/fonts/dosis-latin-wght-normal.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}',
    '@font-face{font-family:"Site Dosis";font-weight:200 800;font-style:normal;font-display:swap;src:url(/assets/fonts/dosis-latin-ext-wght-normal.woff2) format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF}'
  ];
  const sg = (file, range) => `@font-face{font-family:"Site Space Grotesk";font-weight:300 700;font-style:normal;font-display:swap;src:url(/assets/fonts/${file}) format("woff2");unicode-range:${range}}`;
  faces.push(...siteDosis, sg('space-grotesk-latin-wght-normal.woff2', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'), sg('space-grotesk-latin-ext-wght-normal.woff2', 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'));
  const plex = (file, w, st, range) => `@font-face{font-family:"Site IBM Plex Sans";font-weight:${w};font-style:${st};font-display:swap;src:url(/assets/fonts/${file}) format("woff2");unicode-range:${range}}`;
  for (const w of [400, 500, 600, 700]) {
    faces.push(plex(`ibm-plex-sans-latin-${w}-normal.woff2`, w, 'normal', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'));
    faces.push(plex(`ibm-plex-sans-latin-ext-${w}-normal.woff2`, w, 'normal', 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'));
  }
  faces.push(plex('ibm-plex-sans-latin-400-italic.woff2', 400, 'italic', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'));
  faces.push(plex('ibm-plex-sans-latin-ext-400-italic.woff2', 400, 'italic', 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'));
  const mono = (file, w, range) => `@font-face{font-family:"Site IBM Plex Mono";font-weight:${w};font-style:normal;font-display:swap;src:url(/assets/fonts/${file}) format("woff2");unicode-range:${range}}`;
  for (const w of [400, 500, 600]) {
    faces.push(mono(`ibm-plex-mono-latin-${w}-normal.woff2`, w, 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'));
    faces.push(mono(`ibm-plex-mono-latin-ext-${w}-normal.woff2`, w, 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF'));
  }
  const low = vars['--grid-image-lowres'];
  delete vars['--grid-image-lowres'];
  const css = `${faces.join('\n')}\n:root{\n${Object.entries(vars).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n` + (low ? `@media (max-resolution: 1.5dppx){:root{--grid-image: ${low};}}\n` : '');
  return { css, notes, vars };
}

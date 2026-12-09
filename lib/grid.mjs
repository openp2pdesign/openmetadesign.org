// Background grids: SVG tiles drawn here (no third-party CSS), used as a
// data: URI, so the pages make no extra request.
import { parseHex, mix } from './color.mjs';

const INK = '#0B2545';
const colorOf = (name, accent) => (name === 'ink' || !name ? INK : name === 'accent' ? accent : name);

const tiles = {
  dots: (s, c) => `<circle cx="${s / 2}" cy="${s / 2}" r="1.3" fill="${c}"/>`,
  polka: (s, c) => `<circle cx="${s / 4}" cy="${s / 4}" r="2" fill="${c}"/><circle cx="${(3 * s) / 4}" cy="${(3 * s) / 4}" r="2" fill="${c}"/>`,
  graph: (s, c) => `<path d="M0 .5H${s}M.5 0V${s}" stroke="${c}" stroke-width="1" fill="none"/>`,
  'graph-dashed': (s, c) => `<path d="M0 .5H${s}M.5 0V${s}" stroke="${c}" stroke-width="1" stroke-dasharray="4 4" fill="none"/>`,
  paper: (s, c) => `<path d="M0 .5H${s}" stroke="${c}" stroke-width="1" fill="none"/>`,
  diagonal: (s, c) => `<path d="M0 ${s}L${s} 0M-1 1L1 -1M${s - 1} ${s + 1}L${s + 1} ${s - 1}" stroke="${c}" stroke-width="1" fill="none"/>`,
  cross: (s, c) => `<path d="M${s / 2 - 3.5} ${s / 2}H${s / 2 + 3.5}M${s / 2} ${s / 2 - 3.5}V${s / 2 + 3.5}" stroke="${c}" stroke-width="1.2" fill="none"/>`,
  diamond: (s, c) => `<path d="M${s / 2} 1L${s - 1} ${s / 2}L${s / 2} ${s - 1}L1 ${s / 2}Z" stroke="${c}" stroke-width="1" fill="none"/>`
};
export const patterns = [...Object.keys(tiles), 'graph-fine'];

export const masks = {
  tr: 'linear-gradient(to top right, transparent 25%, #000 90%)',
  left: 'linear-gradient(to left, #000 0%, transparent 70%)',
  right: 'linear-gradient(to right, #000 0%, transparent 70%)',
  // for text on top of the grid: lines at full strength at the top, fading to 30% at the bottom ('down'), or quiet everywhere ('veil')
  down: 'linear-gradient(to bottom, #000 0%, rgba(0,0,0,.3) 100%)',
  veil: 'linear-gradient(rgba(0,0,0,.2), rgba(0,0,0,.2))',
  none: 'none'
};

// Returns the CSS variables of a grid for the hero and the footer
export const gridVars = (grid, accent) => {
  const g = { pattern: 'dots', size: 26, opacity: 0.4, rotation: 0, color: 'ink', heroFade: 'tr', footerFade: 'left', ...grid };
  const masksOf = { '--hero-mask': masks[g.heroFade] ?? masks.tr, '--footer-mask': masks[g.footerFade] ?? masks.left };
  if (g.pattern === 'graph-fine') {
    // Two-level graph paper in CSS: major lines every `major` px (1px), minor lines every `minor` px (.5px), on a flat `bg`.
    // The opacity applies to this layer only (the pseudo-element), never to the hero's text.
    const { major = 50, minor = 10, bg = '#E5E5F7' } = g;
    const c = colorOf(g.color, accent); parseHex(c); parseHex(bg);
    const line = (deg, w) => `linear-gradient(${deg}, ${c} ${w}px, transparent ${w}px)`;
    return {
      '--grid-image': [line('', 1), line('90deg', 1), line('', 0.5), line('90deg', 0.5)].map((x) => x.replace('(, ', '(')).join(', '),
      // Screens at 1x draw no line thinner than a pixel: there the minor lines are 1px in a paler colour (the theme CSS applies this in a media query)
      '--grid-image-lowres': [line('', 1), line('90deg', 1), line('', 1).replace(new RegExp(c, 'g'), mix(c, bg, 0.45)), line('90deg', 1).replace(new RegExp(c, 'g'), mix(c, bg, 0.45))].map((x) => x.replace('(, ', '(')).join(', '),
      '--grid-size': [major, major, minor, minor].map((n) => `${n}px ${n}px`).join(', '),
      '--grid-position': '-1px -1px, -1px -1px, -0.5px -0.5px, -0.5px -0.5px',
      '--grid-bg': bg, '--grid-opacity': String(g.opacity === undefined || grid?.opacity === undefined ? 0.8 : g.opacity),
      '--grid-inset': '0', '--grid-rotate': '0deg', ...masksOf
    };
  }
  if (!tiles[g.pattern]) throw new Error(`Unknown grid pattern "${g.pattern}" (known: ${patterns.join(', ')})`);
  const hex = colorOf(g.color, accent);
  parseHex(hex);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${g.size}" height="${g.size}" viewBox="0 0 ${g.size} ${g.size}" opacity="${g.opacity}">${tiles[g.pattern](g.size, hex)}</svg>`;
  return {
    '--grid-image': `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    '--grid-size': `${g.size}px ${g.size}px`,
    '--grid-position': '0 0', '--grid-bg': 'transparent', '--grid-opacity': '1',
    '--grid-inset': g.rotation ? '-40%' : '0',
    '--grid-rotate': `${g.rotation}deg`,
    ...masksOf
  };
};

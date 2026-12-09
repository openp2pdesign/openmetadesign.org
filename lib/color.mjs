// Colour maths: WCAG contrast, mixing, darkening.
export const parseHex = (hex) => {
  let h = String(hex).trim().replace(/^#/, '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(h)) throw new Error(`Not a hex colour: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
export const toHex = (rgb) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const luminance = (hex) => { const [r, g, b] = parseHex(hex); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
export const mix = (a, b, t) => { const A = parseHex(a), B = parseHex(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
export const darken = (hex, t) => mix(hex, '#000000', t);
// Darken `hex` until it reaches `min` contrast on every background; returns { color, changed }
export const ensureOn = (hex, backgrounds, min = 4.5) => {
  const ok = (c) => backgrounds.every((bg) => contrast(c, bg) >= min);
  if (ok(hex)) return { color: hex, changed: false };
  for (let t = 0.02; t <= 1; t += 0.02) { const c = darken(hex, t); if (ok(c)) return { color: c, changed: true }; }
  return { color: '#000000', changed: true };
};
// The first candidate text colour that reaches `min` on all backgrounds, else the best one
export const pickText = (candidates, backgrounds, min = 4.5) => {
  const score = (c) => Math.min(...backgrounds.map((bg) => contrast(c, bg)));
  const good = candidates.find((c) => score(c) >= min);
  if (good) return { color: good, ratio: score(good), ok: true };
  const best = [...candidates].sort((a, b) => score(b) - score(a))[0];
  return { color: best, ratio: score(best), ok: false };
};

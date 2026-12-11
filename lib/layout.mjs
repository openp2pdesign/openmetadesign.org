// The HTML shell of every page: head, navigation, hero, footer.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export { esc };

// A product's mark and name for HTML: the mark in its own fixed-width box, so that names start at the same place in lists (plain text stays mark + name, verbatim)
export const brandHtml = (p) => `<span class="brand-name">${p.mark ? `<span class="brand-mark">${esc(p.mark)}</span>` : ''}${esc(p.name)}</span>`;

export function navigation(site, products, active) {
  const platform = products.find((p) => p.cfg.kind === 'platform' && p.cfg.status === 'live');
  const apps = products.filter((p) => p.cfg.kind !== 'platform' && p.cfg.status === 'live');
  const item = (href, label, key) => `<li class="nav-item"><a class="nav-link${active === key ? ' active' : ''}" href="${href}"${active === key ? ' aria-current="page"' : ''}>${label}</a></li>`;
  return `<ul class="navbar-nav">
    ${item('/framework/', 'Framework', 'framework')}
    ${item('/researchers/', 'For researchers', 'students')}
    <li class="nav-item dropdown"><a class="nav-link dropdown-toggle${active === 'apps' || active === 'platform' ? ' active' : ''}" href="#" role="button" data-bs-toggle="dropdown" aria-expanded="false">Apps</a>
      <ul class="dropdown-menu">${platform ? `<li><a class="dropdown-item${active === 'platform' ? ' active' : ''}" href="${platform.pageUrl}">${brandHtml(platform)}</a></li><li><hr class="dropdown-divider"></li>` : ''}${apps.map((p) => `<li><a class="dropdown-item" href="${p.pageUrl}">${brandHtml(p)}</a></li>`).join('')}</ul></li>
    ${item('/doctorate/', 'Research', 'doctorate')}
    ${item('/cite/', 'Cite', 'cite')}
    <li class="nav-item"><a class="nav-link" href="${site.githubOrg}">GitHub</a></li>
  </ul>`;
}

export function page(o) {
  const { site, theme, title, description, url, nav, hero, body, icons, themeColor, scripts = [], refs = '', buildLine } = o;
  const fullTitle = o.titleIsFull ? title : `${title} · ${site.siteName}`;
  const canonical = site.url + url;
  const iconTags = (icons && icons.length ? icons : site.baseIcons).map((i) => `<link rel="${i.rel}"${i.sizes ? ` sizes="${i.sizes}"` : ''}${i.type ? ` type="${i.type}"` : ''} href="${i.href}">`).join('\n  ');
  const heroTags = (hero.tags || []).map((t) => `<span class="badge-tag">${t}</span>`).join('');
  const buttons = (hero.buttons || []).map((b, i) => `<a class="btn ${i === 0 ? 'btn-solid' : 'btn-line'}" href="${b.href}">${b.label}</a>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(fullTitle)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${canonical}">
  ${o.refresh ? `<meta http-equiv="refresh" content="0; url=${o.refresh}"><meta name="robots" content="noindex">` : ''}
  <meta property="og:type" content="website"><meta property="og:title" content="${esc(fullTitle)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${canonical}">
  ${themeColor ? `<meta name="theme-color" content="${themeColor}">` : ''}
  ${iconTags}
  <link rel="stylesheet" href="/assets/vendor/bootstrap.min.css">
  <link rel="stylesheet" href="/assets/css/site.css">
  <link rel="stylesheet" href="/assets/css/theme-${theme}.css">
</head>
<body class="theme-${theme}">
<header class="hero${hero.compact ? ' compact' : ''}">
  <div class="container">
    <nav class="navbar navbar-expand-lg px-0" aria-label="Main">
      <a class="navbar-brand" href="/">${esc(site.siteName)}</a>
      <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#mainnav" aria-controls="mainnav" aria-expanded="false" aria-label="Toggle navigation"><span class="navbar-toggler-icon"></span></button>
      <div class="collapse navbar-collapse justify-content-end" id="mainnav">${nav}</div>
    </nav>
    <div class="hero-body">
      ${heroTags ? `<div>${heroTags}</div>` : ''}
      <h1>${hero.h1}</h1>
      ${hero.lead ? `<p class="lead">${hero.lead}</p>` : ''}
      ${buttons ? `<div class="d-flex flex-wrap gap-3 mt-4">${buttons}</div>` : ''}
    </div>
  </div>
</header>
<main>
${body}
${refs}
</main>
<footer class="site-footer">
  <div class="container">
    <p>Texts and images made for this site: <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, Massimo Menichinelli. Documentation taken from the repositories keeps their licences (OpenMetaPlatform and OpenMetaDesign AGPL-3.0, OpenMetaTemplate MIT). The thesis keeps its own rights. Figures may carry their own licence. The site generator is MIT.</p>
    <p class="small">${buildLine}</p>
  </div>
</footer>
<script src="/assets/vendor/bootstrap.bundle.min.js"></script>
${scripts.map((s) => `<script src="${s}"></script>`).join('\n')}
</body>
</html>
`;
}

export const refsSection = (html) => html ? `<section class="page-section refs" id="references"><div class="container">
  <h2 class="section-title">References</h2>
  ${html}
  <p class="refs-note">Cited works, formatted in APA from the BibTeX files in <a href="/references/publications.bib">publications.bib</a> and <a href="/references/thesis.bib">thesis.bib</a>.</p>
</div></section>` : '';

# openmetadesign.org

The static site for OpenMetaDesign (a scientific framework), OpenMetaPlatform and the apps built on it, hosted on GitHub Pages at https://openmetadesign.org.

It is a small Node generator (`build.mjs`, `lib/`): no framework, no template engine. Bootstrap, jQuery, IBM Plex Sans, IBM Plex Mono, Space Grotesk and Dosis are self-hosted; marked and citation-js run at build time. The built site makes no third-party requests.

## Build

    npm ci
    npm run build      # writes dist/
    npm run check      # links, assets, third-party requests, page basics, citations, brand marks
    npm run serve      # http://localhost:8080

The products are read from sibling folders (`../OpenMetaPlatform`, `../OpenMetaDesign`, `../OpenMetaTemplate`, see `site.config.json`) with `git show BRANCH:path`, never from the working tree: the site shows what is committed on the configured branch. The commit of each repo is written to `dist/build-info.json` and the footer. A warning says when a local branch is ahead of `origin` (the GitHub build would not see those commits).

## What comes from where

| Page | Source |
|---|---|
| `/`, `/framework/`, `/doctorate/`, `/cite/` | `content/*.md` (sections start at `## `) |
| `/platform/`, `/apps/<product>/` | `content/platform.md`, `content/apps/<slug>.md`, plus the product repo: `product.json`, `CITATION.cff`, README |
| `/platform/contract/`, `/platform/style/` | the platform repo's `docs/platform/*.md` |
| Colours, fonts, mark, logos, favicons | the product's `tokens.json` and `brand.js` (W3C design tokens plus the `org.openmetadesign` extension), files copied from its `public/` |
| Background grid | `grid` in `site.config.json` (`dots`, `polka`, `graph`, `graph-dashed`, `paper`, `diagonal`, `cross`, `diamond`) |
| References | `references/*.bib`, APA by citation-js |

A product without `tokens.json` (the template) takes its accent from the `theme-color` of its brand. Text and link colours are checked for 4.5:1 contrast and darkened when needed; the notes are in `dist/build-info.json`. A product's `font.size-base` is not used (the site body stays 16px).

## Writing content

- Cite with `[@key]` or `[@a; @b]` (keys from the `.bib` files). Each page lists the works it cites under References; an unknown key fails the build.
- Directives: `{{products}}` (cards), `{{thesis}}`, `{{bibliography:publications}}` (all entries of a `.bib` file), `{{cff}}` (the CITATION.cff data of each repo).
- Front matter: `title`, `description`, `lead`, `refs: false` (no References block, when the page lists the works itself), `jquery: true` (load jQuery on that page; no page does yet).
- `/framework/` is a draft: the text still has to be written.

## Deploy

`.github/workflows/pages.yml` builds from this repo and the three product repos and deploys with GitHub's Pages actions. In the repository settings: Pages, source "GitHub Actions", custom domain `openmetadesign.org`, enforce HTTPS; DNS as GitHub documents.

## Licences

- Texts and images made for this site (`content/`, and `images/` unless a figure says otherwise): CC BY 4.0. Figures may carry their own licence (the activity design worksheet is CC BY-SA 3.0).
- The generator (`build.mjs`, `check.mjs`, `lib/`, `static/`, the workflow): MIT, see `LICENSE`.
- Documentation taken from the repositories keeps their licences. The thesis keeps its own rights (see `references/thesis.bib`).
- TODO: add the CC BY 4.0 legal text as `LICENSE-CONTENT` (the generator's environment could not fetch it).

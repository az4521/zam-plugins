# Zam plugins

Zam's official plugin repo. Zam reads it straight from GitHub at the latest
commit on `main`, so whatever is pushed to `main` is what users run.

New to writing plugins? [GUIDE.md](GUIDE.md) shows which part of the API
to use for what (settings tabs, member list, custom events, overlays, DOM).

## Layout

    index.json            the catalogue (schema 1): plugins, widgets, themes
    plugins/<id>/         each published plugin: manifest.json (every file with
                          its size and SHA-256), the entry bundle, its files
    widgets/<id>/         each bundle widget: one self-contained widget.html
    themes/<id>/          each published theme: theme.json (colours and CSS)
    src/themes/<id>/      source of the themes built here: theme.json, theme.css
    loader/widget.html    the widget loader and store page served at
                          https://zam.crafty.moe/widget.html
    src/<name>/           source of the plugins built here (src/dpdfnet:
                          com.zam.dpdfnet)
    zam-api/              Zam's plugin API (TypeScript declarations, and the
                          Java interfaces Android native hosts implement),
                          copied from Zam by scripts/sync-zam-api.mjs

There are three kinds of entry. Plugins are the `plugins` array of index.json.
Themes are the `themes` array: a colour palette with optional CSS, see
[THEMES.md](THEMES.md). Widgets are the `widgets` array, one HTML file each,
which you add to a room as a widget. Settings → Plugins has Plugins, Themes and
Widgets tabs. See [WIDGETS.md](WIDGETS.md) for the widget format.

## Widgets in other Matrix clients

[loader/widget.html](loader/widget.html) is the page served at
https://zam.crafty.moe/widget.html. Clients other than Zam load bundle
widgets through it, and added to a room on its own it is a widget store that
lists the widgets in this repo and runs them. To add it, send this in the room
from any Matrix client that supports `/addwidget` (Element, for one):

    /addwidget https://zam.crafty.moe/widget.html?roomId=$matrix_room_id&userId=$matrix_user_id&theme=$org.matrix.msc2873.client_theme

The client fills in the `$` variables. The copy here is for reference: edit it,
then copy it to the web server.

## Working on a widget

    pnpm build:widgets   checks widgets/*/widget.html and rewrites the
                         widgets array in index.json (sha256 and size)

Add `widgets/<id>/widget.html`, run the build, then commit both.

The Project Board is built from `src/project-board/` instead: `node src/project-board/build.mjs`
(or `pnpm build:project-board`) writes `widgets/com.zam.project-board/`. Its chat commands
(`/issue`, `/bug`, `/feature`, and the "Add to project board" message action) live in the
`plugins/com.zam.project-board/` plugin.

## Working on a theme

    pnpm build:themes    checks src/themes/*/ and writes themes/<id>/theme.json
                         and the themes array in index.json (sha256 and size)

Add `src/themes/<id>/theme.json` (and optionally `theme.css`), run the build,
then commit the source, `themes/` and `index.json` together. See
[THEMES.md](THEMES.md).

## Languages

Plugins show their text in the language picked in Zam (which it puts on
`<html lang>`): aii, de, en, es, fr, ja, pt, ru, uk or zh, else English. Each
plugin keeps its text in a `MESSAGES` catalogue: `strings.ts` / `strings.js`
in its source, or main.js itself for the hand-written ones. The lookup and the
rules for plurals are in [src/plugin-i18n](src/plugin-i18n/index.ts). A new
string needs every language; `pnpm test` checks that none is missing.

Names, descriptions and settings labels come from manifest.json and
index.json, which Zam shows as they are: English only.

## Working on a plugin

    pnpm install
    pnpm check           type-check against zam-api/
    pnpm test
    pnpm build:dpdfnet   writes plugins/com.zam.dpdfnet and its index.json entry
    pnpm build:video-compressor
                         writes plugins/org.zam.community.video-compressor and
                         its index.json entry
    pnpm build:docspreview
                         writes plugins/es.victorewik.docspreview and its
                         index.json entry
    pnpm pack:docspreview-editor
                         repacks that plugin's ONLYOFFICE editors (only to
                         change them), then run its build
    pnpm build:teto      puts src/teto-tts into plugins/moe.crafty.teto-tts
                         (never add voicebank files: users get them from
                         the official site)

Bump the plugin's version in its build script, build, commit the source and
the output together, and push. When Zam's plugin API changes, refresh
zam-api/ from a Zam checkout:

    pnpm sync-api ../vue_matrix_client

A plugin's `minAppVersion` is the first Zam with every API it uses.

# The document editors

The ONLYOFFICE editors 9.3.0, from the
[ranuts/document](https://github.com/ranuts/document) image (commit
`f9ffc10acf56a67a981e6f3ba7c0b528734747bd`), run inside the plugin. No server is
involved.

- `pack.mjs` downloads that image, checks its SHA-256 and packs the files the
  plugin uses into `plugins/es.victorewik.docspreview/editor`. Only needed to
  change the editor: `pnpm pack:docspreview-editor`, then
  `pnpm build:docspreview`. With `DOCSPREVIEW_EDITOR` set to an unpacked
  image's `public` folder it downloads nothing.
- `../src/packs.js` says which pack each file is in. Each font is a file of its
  own, so only those a document uses are downloaded.
- `frame/` runs in the editor's page, which is Zam's `widget-runner.html` in a
  sandboxed frame with an origin of its own. `files.js` answers the editor's
  requests for its files with what the plugin sends it, and sets a policy that
  blocks the network. `session.ts` opens and saves the document.
- `vendor/` has the fixes from ranuts/document that this build of the editors
  needs, unchanged.

After changing the editor, open, edit and save a file of each kind.

## Licence

The editors, `vendor/` and `frame/` are AGPL-3.0: see `vendor/LICENSE` and
`vendor/NOTICE`. The packed files are not modified; those left out are listed in
`pack.mjs`. Source: https://github.com/ONLYOFFICE/sdkjs and
https://github.com/ONLYOFFICE/web-apps (9.3.0), and
https://github.com/ranuts/document.

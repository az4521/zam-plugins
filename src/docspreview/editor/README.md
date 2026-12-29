# Hosting the web editor for Documents preview

The plugin edits documents with [ranuts/document](https://github.com/ranuts/document),
which runs entirely in the browser. You only serve its files: there is no
document server, no database and no accounts.

## 1. DNS

Point a subdomain (for example `editor.example.org`) at your server.

## 2. Container

With `docker-compose.yml` from this folder, or its `documentpreview` service
copied into yours:

```bash
docker compose up -d documentpreview
```

Use the network your reverse proxy is on (`PROXY_NETWORK`). The image is large,
about 400 MB of editors and fonts; browsers download only what they use.

## 3. Reverse proxy

Use `Caddyfile.example`. Keep the `Content-Security-Policy` line: the editor's
pages load Google Analytics even when you host them yourself, and this blocks it.

Do not add `X-Frame-Options`: Zam shows the editor in a frame.

Check `https://editor.example.org/editor`, and in the browser's developer tools
that nothing is requested from another domain.

## 4. Tell the plugin

Any of these, the first one wins:

1. The plugin setting **Web editor address**.
2. Zam's `config.json`, for everyone using that client:
   `"docs_web_editor": { "url": "https://editor.example.org" }`
3. Nothing: `https://documentpreview.victorewik.es`.

## Updating

```bash
docker compose pull documentpreview && docker compose up -d documentpreview
```

Then open and save one document of each kind: the editor changes often.

## Licence

ranuts/document is AGPL-3.0. It is not part of this repository.

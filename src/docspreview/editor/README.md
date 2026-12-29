# Hosting the web editor for Documents preview

The plugin edits documents with [ranuts/document](https://github.com/ranuts/document),
which runs entirely in the browser. You only serve its files: there is no
document server, no database and no accounts.

Whoever controls this server can see the documents people open with it,
unencrypted, by changing the page it serves. Tell your users who runs it.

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

## 4. Theme (optional)

With this, the editor uses the "Modern Light" or "Modern Dark" theme to match
Zam. It appends `zam-theme.js` to one file of the image:

```bash
docker create --name dp-tmp ghcr.io/ranuts/document:latest
docker cp dp-tmp:/public/theme-presentation.js .
docker rm dp-tmp
cat zam-theme.js >> theme-presentation.js
```

Then add to the `documentpreview` service and run `docker compose up -d documentpreview`:

```yaml
        volumes:
            - ./theme-presentation.js:/public/theme-presentation.js:ro
```

## 5. Front page (optional)

The image also has a home page of its own, which the plugin does not use. To send
visitors elsewhere, add this to the Caddy block:

```
	@home path / /index.html
	redir @home https://chat.example.org 302
```

## 6. Tell the plugin

There is no default server. Either of these, the first one wins:

1. The plugin setting **Web editor address**.
2. Zam's `config.json`, for everyone using that client:
   `"docs_web_editor": { "url": "https://editor.example.org" }`

## Updating

```bash
docker compose pull documentpreview && docker compose up -d documentpreview
```

If you use the theme file, repeat the four commands of step 4 after pulling.

Then open and save one document of each kind: the editor changes often.

## Licence

ranuts/document is AGPL-3.0. It is not part of this repository.

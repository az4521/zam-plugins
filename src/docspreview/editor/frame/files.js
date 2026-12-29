/**
 * Runs in the editor's frame (Zam's widget-runner.html), before the editor.
 *
 * That frame has an origin of its own ("null"), so nothing in it can reach
 * Zam's page or storage, and no server has the editor's files: they come from
 * the plugin, over postMessage. The editor asks for them by path in the usual
 * ways (script, fetch, XHR, url() ...). Each path is resolved against BASE, a
 * host that does not exist, and swapped for a blob: URL. The page's policy
 * allows nothing but blob: and data:, so it cannot use the network.
 */
const BASE = "https://editor.invalid/";
const BOOT = window.__boot; // {dir}: the app's folder
const HOST = location.origin;
const MIME = {
    js: "text/javascript",
    css: "text/css",
    json: "application/json",
    svg: "image/svg+xml",
    png: "image/png",
    gif: "image/gif",
    jpg: "image/jpeg",
    cur: "image/x-icon",
    ico: "image/x-icon",
    wasm: "application/wasm",
    br: "application/wasm",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
    html: "text/html",
    xml: "text/xml",
};
const post = (m, t) =>
    parent.postMessage({ zamEditor: 1, ...m }, HOST, t || []);
const realFetch = window.fetch.bind(window);

// ---- files, asked from the plugin
const waiting = new Map(),
    files = new Map(),
    urls = new Map(),
    done = new Map();
const pathOf = (u) => {
    let x;
    try {
        x = new URL(String(u), BASE + BOOT.dir);
    } catch {
        return null;
    }
    return x.href.startsWith(BASE)
        ? decodeURIComponent(x.pathname.slice(1))
        : null;
};
const file = (path) =>
    files.get(path) ||
    (files.set(
        path,
        new Promise((ok) => {
            waiting.set(path, ok);
            post({ type: "get", path });
        }),
    ),
    files.get(path));
const ext = (p) => p.split(".").pop().toLowerCase();
function blobUrl(path) {
    if (!urls.has(path))
        urls.set(
            path,
            (async () => {
                let data = await file(path);
                if (!data) return null;
                if (ext(path) === "css")
                    data = await css(new TextDecoder().decode(data), path);
                const u = URL.createObjectURL(
                    new Blob([data], {
                        type: MIME[ext(path)] || "application/octet-stream",
                    }),
                );
                done.set(path, u);
                return u;
            })(),
        );
    return urls.get(path);
}
async function css(text, path) {
    const found = [
        ...text.matchAll(
            /url\(\s*(['"]?)([^'")]+)\1\s*\)|@import\s+(['"])([^'"]+)\3/g,
        ),
    ];
    const map = new Map();
    await Promise.all(
        found.map(async (m) => {
            const raw = m[2] || m[4];
            if (/^(data:|blob:|#)/.test(raw)) return;
            const p = pathOf(new URL(raw, BASE + path));
            if (p) map.set(raw, await blobUrl(p));
        }),
    );
    return text.replace(
        /(url\(\s*['"]?|@import\s+['"])([^'")]+)/g,
        (all, a, raw) => (map.get(raw) ? a + map.get(raw) : all),
    );
}

// ---- requests the page makes
window.fetch = async (input, init) => {
    const p = pathOf(
        typeof input === "string" || input instanceof URL ? input : input.url,
    );
    if (p === null) return realFetch(input, init);
    const u = await blobUrl(p);
    return u ? realFetch(u) : new Response(null, { status: 404 });
};
const XO = XMLHttpRequest.prototype.open,
    XS = XMLHttpRequest.prototype.send,
    XH = XMLHttpRequest.prototype.setRequestHeader,
    XA = XMLHttpRequest.prototype.abort;
XMLHttpRequest.prototype.open = function (method, url, async = true, ...rest) {
    const p = pathOf(url);
    this.__p = null;
    if (p === null) return XO.call(this, method, url, async, ...rest);
    if (!async) {
        return XO.call(this, "GET", done.get(p) || "data:,", false);
    }
    this.__p = p;
    this.__dead = false;
    // Opened now so that properties can be set; opened again on the real file.
    XO.call(this, "GET", "data:,", true);
};
XMLHttpRequest.prototype.setRequestHeader = function (...a) {
    if (!this.__p) return XH.apply(this, a);
};
XMLHttpRequest.prototype.abort = function () {
    this.__dead = true;
    return XA.call(this);
};
XMLHttpRequest.prototype.send = function (body) {
    if (!this.__p) return XS.call(this, body);
    blobUrl(this.__p).then((u) => {
        if (this.__dead) return;
        const type = this.responseType,
            t = this.timeout;
        XO.call(this, "GET", u || "blob:null/missing", true);
        this.responseType = type;
        this.timeout = t;
        XS.call(this);
    });
};
function lazyAttr(proto, prop, tags) {
    const d = Object.getOwnPropertyDescriptor(proto, prop);
    Object.defineProperty(proto, prop, {
        ...d,
        get() {
            return this["__v_" + prop] ?? d.get.call(this);
        },
        set(v) {
            const p = v && !/^(data|blob):/.test(v) ? pathOf(v) : null;
            this["__v_" + prop] = undefined;
            if (p === null) return d.set.call(this, v);
            const abs = (this["__v_" + prop] = BASE + p);
            blobUrl(p).then((u) => {
                if (this["__v_" + prop] === abs)
                    d.set.call(this, u || "data:,");
            });
        },
    });
}
lazyAttr(HTMLScriptElement.prototype, "src");
lazyAttr(HTMLLinkElement.prototype, "href");
lazyAttr(HTMLImageElement.prototype, "src");
const SA = Element.prototype.setAttribute;
Element.prototype.setAttribute = function (n, v) {
    if (
        (n === "src" &&
            (this instanceof HTMLScriptElement ||
                this instanceof HTMLImageElement)) ||
        (n === "href" && this instanceof HTMLLinkElement)
    ) {
        this[n] = v;
        return;
    }
    return SA.call(this, n, v);
};

try {
    document.cookie;
} catch {
    Object.defineProperty(Document.prototype, "cookie", {
        configurable: true,
        get: () => "",
        set() {},
    });
}
for (const k of ["SharedWorker", "indexedDB"])
    Object.defineProperty(window, k, { configurable: true, value: undefined });
Object.defineProperty(Navigator.prototype, "serviceWorker", {
    configurable: true,
    value: {
        register: () => new Promise(() => {}),
        ready: new Promise(() => {}),
        addEventListener() {},
        getRegistrations: async () => [],
    },
});
const RealWorker = window.Worker;

window.__zamfs = { listen, blobUrl, pathOf, post, RealWorker, HOST, BASE };

// ---- messages from the plugin

// Inline styles name the icon sprites relative to the app's stylesheet.
const CSSDIR = BOOT.dir + "resources/css/";
const hasUrl = (t) => /url\(\s*['"]?(?!data:|blob:|#|['"]|\s)/.test(t);
async function inlineStyle(el) {
    const text = el.textContent;
    if (!hasUrl(text)) return;
    const out = await css(text, CSSDIR + "inline");
    if (el.textContent === text && out !== text) el.textContent = out;
}
// Cursors are set as style values, so their files are fetched ahead.
const CURSOR = Object.getOwnPropertyDescriptor(
    CSSStyleDeclaration.prototype,
    "cursor",
);
if (CURSOR)
    Object.defineProperty(CSSStyleDeclaration.prototype, "cursor", {
        ...CURSOR,
        set(v) {
            CURSOR.set.call(
                this,
                String(v).replace(/url\((['"]?)([^'")]+)\1\)/g, (all, q, u) => {
                    const p = pathOf(u);
                    if (p === null || /^(data|blob):/.test(u)) return all;
                    blobUrl(p);
                    return "url(" + (done.get(p) || "data:,") + ")";
                }),
            );
        },
    });
// document.open() drops every listener, so these go on again after it.
function listen() {
    new MutationObserver((list) => {
        for (const m of list)
            for (const n of m.addedNodes) {
                if (n.nodeType !== 1) {
                    if (n.parentNode?.nodeName === "STYLE")
                        inlineStyle(n.parentNode);
                    continue;
                }
                for (const st of n.nodeName === "STYLE"
                    ? [n]
                    : n.querySelectorAll("style"))
                    inlineStyle(st);
                for (const el of [n, ...n.querySelectorAll("img[src]")])
                    if (el instanceof HTMLImageElement) {
                        const s = el.getAttribute("src");
                        if (s && !/^(data|blob):/.test(s)) el.src = s;
                    }
            }
    }).observe(document, { childList: true, subtree: true });
    window.addEventListener("error", (e) =>
        post({ type: "error", text: e.message }),
    );
    window.addEventListener("unhandledrejection", (e) =>
        post({ type: "error", text: String(e.reason?.message || e.reason) }),
    );
    if (BOOT.debug)
        document.addEventListener("securitypolicyviolation", (e) =>
            post({
                type: "blocked",
                text: e.violatedDirective + " " + e.blockedURI,
            }),
        );
    window.addEventListener(
        "message",
        (e) => {
            if (e.source !== parent || e.origin !== HOST || !e.data?.zamEditor)
                return;
            e.stopImmediatePropagation();
            const d = e.data;
            if (d.type === "file") {
                waiting.get(d.path)?.(d.data);
                waiting.delete(d.path);
            } else window.__zamOn?.(d);
        },
        true,
    );
}
listen();

// ---- the editor page, with its own files filled in
(async () => {
    let html = new TextDecoder().decode(await file(BOOT.dir + "index.html"));
    const tags = [
        ...html.matchAll(/<(script|link)\b[^>]*?\b(src|href)="([^"]+)"[^>]*>/g),
    ].filter((m) => !m[3].startsWith("data:"));
    const map = new Map(
        await Promise.all(
            tags.map(async (m) => [
                m[0],
                m[0].replace(m[3], (await blobUrl(pathOf(m[3]))) || "data:,"),
            ]),
        ),
    );
    for (const [a, b] of map) html = html.replace(a, () => b);
    const policy =
        "default-src data: blob: 'unsafe-inline' 'unsafe-eval'; base-uri " +
        BASE +
        "; form-action 'none'";
    html = html.replace(
        "<head>",
        () =>
            `<head><meta http-equiv="Content-Security-Policy" content="${policy}"><base href="${BASE + BOOT.dir}"><script>window.__zamEditorHook()</script>`,
    );
    document.open();
    document.write(html);
    document.close();
})();

/**
 * Editing Word, Excel, PowerPoint, OpenDocument and PDF files with the
 * ONLYOFFICE editors, which ship with the plugin (editor/) and run in the
 * browser. They run in Zam's widget-runner.html, a page with an origin of its
 * own, and get their files and the document from here by postMessage: nothing
 * is uploaded, and that page cannot use the network (editor/frame/files.js).
 */
import FRAME from "editor-frame";
import { appOf, assetOf, packsFor, standIn } from "./packs.js";
import { t } from "./strings.js";

export const EDITABLE = /\.(docx|doc|odt|rtf|xlsx|xls|ods|pptx|ppt|odp|pdf)$/i;
/** Presentations are shown in the editor, read only: the quick preview misses most of the slide. */
export const SLIDES = /\.(pptx|ppt|odp)$/i;
const OPEN_DOCUMENT = /\.(odt|ods|odp)$/i;
/** Old formats the editor reads but cannot write. */
const SAVED_AS = { doc: "docx", xls: "xlsx", ppt: "pptx" };
const MIME = {
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    odt: "application/vnd.oasis.opendocument.text",
    ods: "application/vnd.oasis.opendocument.spreadsheet",
    odp: "application/vnd.oasis.opendocument.presentation",
    rtf: "application/rtf",
    pdf: "application/pdf",
};

const gunzip = (bytes) =>
    new Response(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer();

/** The editor's files, by path, from the plugin's assets (see packs.js). */
function library(zam) {
    const packs = new Map();
    const load = (asset) => {
        if (!packs.has(asset))
            packs.set(
                asset,
                zam.assets.get(asset).then(async (packed) => {
                    const data = await gunzip(packed);
                    if (asset.startsWith("editor/fonts/")) return data;
                    const start = 4 + new DataView(data).getUint32(0, true);
                    const list = JSON.parse(
                        new TextDecoder().decode(
                            new Uint8Array(data, 4, start - 4),
                        ),
                    );
                    const files = new Map();
                    let at = start;
                    for (const [path, size] of list) {
                        files.set(path, [at, at + size]);
                        at += size;
                    }
                    return { data, files };
                }),
            );
        return packs.get(asset);
    };
    return {
        load,
        /** A copy of the file, or null if the editor has none by that name. */
        async file(path) {
            path = standIn(path);
            const pack = await load(assetOf(path));
            if (pack instanceof ArrayBuffer) return pack.slice(0);
            const range = pack.files.get(path);
            return range ? pack.data.slice(...range) : null;
        },
    };
}

export const editorAvailable = (zam) =>
    typeof zam.assets?.get === "function" &&
    typeof DecompressionStream === "function";

/** Whether the editor for this file is on the device already. */
export async function editorDownloaded(zam, name) {
    const type = name.split(".").pop().toLowerCase();
    try {
        const found = await Promise.all(
            packsFor(type).map((asset) => zam.assets.cached(asset)),
        );
        return found.every(Boolean);
    } catch {
        return false;
    }
}

const make = (tag, css, text) => {
    const el = document.createElement(tag);
    if (css) el.style.cssText = css;
    if (text !== undefined) el.textContent = text;
    return el;
};
/** A button with Zam's own look (4px corners), following its theme. */
export function button(look, text) {
    const el = make("button", "flex-shrink:0;cursor:pointer", text);
    el.className = "button " + look;
    return el;
}
const PRIMARY = "button-primary";
const SECONDARY = "button-secondary";

/** Whether Zam is showing a dark theme right now, whatever its name. */
function isDark(el) {
    const [r, g, b] =
        getComputedStyle(el).backgroundColor.match(/[\d.]+/g) || [];
    if (b === undefined)
        return matchMedia("(prefers-color-scheme: dark)").matches;
    return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/** The editor has no Suret. */
const language = () => {
    const lang = (document.documentElement.lang || "en")
        .toLowerCase()
        .split("-")[0];
    return lang === "aii" ? "en" : lang;
};

let asking = false; // one notice at a time

/**
 * The notice before the editor opens, with its download if there is one.
 * Resolves with "go", "other" (the second button) or null.
 */
export function askToOpen(zam, { name, downloaded, view }) {
    if (asking) return Promise.resolve(null);
    asking = true;
    return new Promise((resolve) => {
        let overlay;
        const done = (answer) => {
            asking = false;
            window.removeEventListener("keydown", onKey, true);
            overlay?.dispose();
            resolve(answer);
        };
        const onKey = (e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            done(null);
        };
        window.addEventListener("keydown", onKey, true);
        overlay = zam.ui.addOverlay({
            interactive: true,
            render(el) {
                const shade = make(
                    "div",
                    "position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:16px;pointer-events:auto;background:rgba(0,0,0,.5);font-family:var(--zam-font-family,inherit)",
                );
                const box = make(
                    "div",
                    "box-sizing:border-box;width:28rem;max-width:100%;max-height:100%;overflow:auto;padding:20px;border-radius:8px;background:var(--zam-bg-secondary,var(--zam-bg,#fff));color:var(--zam-text-primary,#222);box-shadow:0 12px 40px rgba(0,0,0,.3);font-size:14px;line-height:1.45;text-align:left",
                );
                box.setAttribute("role", "dialog");
                box.setAttribute("aria-modal", "true");
                const title = view ? t("viewSlides") : t("edit");
                box.setAttribute("aria-label", title);
                box.append(
                    make("h2", "margin:0 0 4px;font-size:18px", title),
                    make(
                        "p",
                        "margin:0 0 12px;overflow-wrap:anywhere;color:var(--zam-text-muted,#777)",
                        name,
                    ),
                    make("p", "margin:0 0 10px", t("noticeLocal")),
                );
                const warning = (text) =>
                    box.append(
                        make(
                            "p",
                            "margin:0 0 10px;padding:8px 10px;border-radius:4px;border-left:3px solid #e0a100;background:rgba(224,161,0,.12)",
                            text,
                        ),
                    );
                if (!downloaded)
                    box.append(
                        make("p", "margin:0 0 10px", t("noticeDownload")),
                    );
                box.append(make("p", "margin:0 0 10px", t("noticeBeta")));
                if (OPEN_DOCUMENT.test(name)) warning(t("noticeOdf"));
                const ext = name.split(".").pop().toLowerCase();
                if (!view && SAVED_AS[ext])
                    warning(t("savedAs", { format: "." + SAVED_AS[ext] }));
                const phone = window.innerWidth < 480;
                const row = make(
                    "div",
                    "display:flex;justify-content:flex-end;gap:8px;margin-top:16px" +
                        (phone ? ";flex-direction:column-reverse" : ""),
                );
                const add = (look, text, answer) => {
                    const b = button(look, text);
                    b.onclick = () => done(answer);
                    row.append(b);
                    return b;
                };
                add(SECONDARY, t("cancel"), null);
                if (view) add(SECONDARY, t("quickView"), "other");
                const go = add(
                    PRIMARY,
                    view ? t("viewSlides") : t("editNow"),
                    "go",
                );
                box.append(row);
                shade.append(box);
                shade.onclick = (e) => e.target === shade && done(null);
                el.append(shade);
                go.focus();
                return () => shade.remove();
            },
        });
    });
}

/** The moving bar shown while something loads. */
export function progressTrack(width) {
    const track = make(
        "div",
        `width:${width};max-width:100%;height:6px;border-radius:3px;overflow:hidden;background:var(--zam-bg-tertiary,#e9eaee)`,
    );
    const bar = make(
        "div",
        "width:40%;height:100%;border-radius:3px;background:var(--zam-accent-fill,#5c6db1)",
    );
    track.append(bar);
    bar.animate?.(
        [{ transform: "translateX(-100%)" }, { transform: "translateX(250%)" }],
        { duration: 1400, iterations: Infinity, easing: "ease-in-out" },
    );
    return track;
}

const SENT_MS = 5000;
let dismissSent = null;

/**
 * After sending an edited file: goes to it in the chat and says so, centred
 * above the message box, for five seconds.
 */
export function showSent(zam, roomId, name) {
    goToSent(zam, roomId, name, Date.now() - 60_000);
    dismissSent?.();
    const overlay = zam.ui.addOverlay({
        interactive: false,
        render(el) {
            const box = make(
                "div",
                "position:fixed;transform:translateX(-50%);z-index:100;box-sizing:border-box;max-width:90vw;padding:10px 18px;border-radius:8px;border-left:4px solid var(--zam-accent-fill,#5c6db1);background:var(--zam-bg-tertiary,#e9eaee);color:var(--zam-text-primary,#222);font-size:14px;box-shadow:0 4px 14px rgba(0,0,0,.18);white-space:nowrap;font-family:var(--zam-font-family,inherit)",
                t("fileSent"),
            );
            box.setAttribute("role", "status");
            // Centred on the chat, not on the window with its side lists.
            const chat = document
                .querySelector('[data-zam-region="timeline"]')
                ?.getBoundingClientRect();
            box.style.left = chat?.width
                ? chat.left + chat.width / 2 + "px"
                : "50%";
            box.style.bottom =
                chat?.height && chat.bottom > window.innerHeight / 2
                    ? Math.max(16, window.innerHeight - chat.bottom + 8) + "px"
                    : "90px";
            el.append(box);
            return () => box.remove();
        },
    });
    const timer = setTimeout(() => dismissSent?.(), SENT_MS);
    dismissSent = () => {
        clearTimeout(timer);
        dismissSent = null;
        overlay.dispose();
    };
}

/** Scrolls the chat to the file just sent, once the server has it. */
function goToSent(zam, roomId, name, since, tries = 0) {
    if (zam.navigation.getActiveRoomId() !== roomId) return;
    const sent = zam.matrix
        .getRecentMessages?.(roomId, 20)
        ?.findLast(
            (m) =>
                m.isOwn &&
                m.body === name &&
                m.timestamp >= since &&
                !m.eventId.startsWith("~"),
        );
    if (sent) zam.navigation.openRoom(roomId, { eventId: sent.eventId });
    else if (tries < 20)
        setTimeout(() => goToSent(zam, roomId, name, since, tries + 1), 400);
}

/** What is shown while the editor downloads and opens the document. */
function loadingPanel(reveal) {
    const el = make(
        "div",
        "position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;background:var(--zam-bg,#fff)",
    );
    el.setAttribute("role", "status");
    const step = make("div", "font-weight:600", t("downloading"));
    const track = progressTrack("16rem");
    const hint = make(
        "div",
        "font-size:13px;color:var(--zam-text-muted,#777)",
        "0 s · " + t("depends"),
    );
    el.append(step, track, hint);
    const started = Date.now();
    let extra;
    const clock = setInterval(() => {
        const seconds = Math.round((Date.now() - started) / 1000);
        hint.textContent = seconds + " s · " + t("depends");
        // The editor may be asking for something, such as a password.
        if (seconds >= 30 && !extra) {
            extra = button(SECONDARY, t("showAnyway"));
            extra.onclick = reveal;
            el.append(extra);
        }
    }, 1000);
    return {
        el,
        remove() {
            clearInterval(clock);
            el.remove();
        },
    };
}

/** Full-screen editor. Returns a function that closes it, or false if the user has to confirm. */
export function openEditor(
    zam,
    { roomId, name, blob, readonly = false, onEdit, onClosed },
) {
    const type = name.split(".").pop().toLowerCase();
    const files = library(zam);
    let open = true,
        dirty = false,
        warned = false,
        pending = null;
    let overlay, frame, root, status, save, closeButton, timer, loading;
    let opened = false;

    // The frame's origin is "null", which postMessage cannot name.
    const tell = (message, transfer = []) =>
        frame?.contentWindow?.postMessage(
            { zamEditor: 1, ...message },
            "*",
            transfer,
        );

    const close = () => {
        if (!open) return;
        open = false;
        clearTimeout(timer);
        loading?.remove();
        pending?.reject(new Error("closed"));
        window.removeEventListener("message", onMessage);
        window.removeEventListener("beforeunload", onLeave);
        window.visualViewport?.removeEventListener("resize", onViewport);
        window.visualViewport?.removeEventListener("scroll", onViewport);
        overlay?.dispose();
        onClosed?.();
    };
    const tryClose = () => {
        if (dirty && !warned) {
            warned = true;
            closeButton.textContent = t("discardChanges");
            setTimeout(() => {
                warned = false;
                closeButton.textContent = "✕";
            }, 3000);
            return false;
        }
        close();
        return true;
    };
    const onLeave = (e) => {
        if (dirty) e.preventDefault();
    };
    const onViewport = () => {
        const v = window.visualViewport;
        if (!root || v.scale > 1.01) return;
        root.style.height = v.height + "px";
        root.style.top = v.offsetTop + "px";
        root.style.bottom = "auto";
    };
    const fail = (error) => {
        clearTimeout(timer);
        loading?.remove();
        status.textContent = t("couldNotOpen", { error: error || "?" });
        status.style.display = "";
    };

    const start = () => {
        const boot = {
            dir: `web-apps/apps/${appOf(type)}/main/`,
        };
        const script = (code) =>
            "<script>" +
            code.replaceAll("</script", "<\\/script") +
            "</" +
            "script>";
        frame.contentWindow.postMessage(
            {
                type: "zam-widget-runner-load",
                html:
                    "<!doctype html><html><head>" +
                    script("window.__boot=" + JSON.stringify(boot)) +
                    script(FRAME) +
                    "</head><body></body></html>",
                storage: {},
            },
            "*",
        );
    };
    const small = () =>
        Math.min(window.innerWidth, window.innerHeight) <= 600 &&
        (window.innerWidth <= 600 || matchMedia("(pointer: coarse)").matches);

    async function openDocument() {
        const data = await blob.arrayBuffer();
        tell(
            {
                type: "open",
                name,
                fileType: type,
                readonly,
                small: small(),
                data,
                config: {
                    mode: readonly ? "view" : "edit",
                    lang: language(),
                    coEditing: { mode: "fast", change: false },
                    user: { id: "me", name: " " },
                    customization: {
                        help: false,
                        about: true,
                        feedback: false,
                        macros: false,
                        plugins: false,
                        hideRightMenu: true,
                        ...(small() ? { compactHeader: true, zoom: -2 } : {}),
                        features: {
                            featuresTips: false,
                            spellcheck: { mode: false, change: false },
                        },
                        anonymous: { request: false, label: " " },
                    },
                },
            },
            [data],
        );
    }

    async function onMessage(e) {
        if (!frame || e.source !== frame.contentWindow) return;
        const d = e.data;
        if (d?.type === "zam-widget-runner-ready") return start();
        if (typeof d === "string") {
            // The editor's own messages.
            let event;
            try {
                event = JSON.parse(d);
            } catch {
                return;
            }
            if (event.event === "onAppReady") await openDocument();
            else if (event.event === "onDocumentReady") {
                clearTimeout(timer);
                opened = true;
                loading.remove();
                status.style.display = "none";
                if (!readonly) {
                    save.disabled = false;
                    save.style.opacity = "1";
                }
            } else if (event.event === "onDocumentStateChange")
                dirty = !!event.data && !readonly;
            else if (event.event === "onError" && !opened)
                fail(event.data?.errorDescription);
            return;
        }
        if (d?.zamEditor !== 1) return;
        if (d.type === "get") {
            let data = null;
            try {
                data = await files.file(String(d.path));
            } catch (error) {
                if (!opened) fail(String(error?.message || error));
            }
            if (open)
                tell({ type: "file", path: d.path, data }, data ? [data] : []);
        } else if (d.type === "save-requested") {
            // The editor's own Save: ask here before anything reaches the room.
            if (!readonly && !armed && !save.disabled) send();
        } else if (d.type === "saved")
            pending?.resolve({ name: String(d.name), data: d.data });
        else if (d.type === "save-error") pending?.reject(new Error(d.text));
    }

    /** The edited file, from the editor. */
    const exported = () =>
        new Promise((resolve, reject) => {
            const limit = setTimeout(
                () => reject(new Error("timeout")),
                120_000,
            );
            const settle = (fn) => (value) => {
                clearTimeout(limit);
                pending = null;
                fn(value);
            };
            pending = { resolve: settle(resolve), reject: settle(reject) };
            tell({ type: "save", fileType: SAVED_AS[type] || type });
        });

    let armed = false;
    const rest = () => {
        armed = false;
        save.textContent =
            window.innerWidth < 600 ? t("send") : t("saveAndSend");
    };
    async function send() {
        if (!armed) {
            armed = true;
            save.textContent = t("sendChat");
            // The editor leaves a cell that is still being typed in out of the file.
            if (/\.(xlsx|ods)$/i.test(name)) {
                status.textContent = t("finishCell");
                status.style.display = "";
            }
            return;
        }
        status.style.display = "none";
        save.disabled = true;
        save.textContent = t("sending");
        try {
            const result = await exported();
            const saved = SAVED_AS[type] || type;
            const file = name.replace(/\.[^.]+$/, "") + "." + saved;
            const mime = MIME[saved] || "application/octet-stream";
            await zam.matrix.sendMedia(
                roomId,
                new Blob([result.data], { type: mime }),
                { name: file, type: mime, msgtype: "m.file" },
            );
            dirty = false;
            close();
            showSent(zam, roomId, file);
            return;
        } catch (e) {
            if (!open) return;
            zam.ui.notify({
                title: t("couldNotSend"),
                body: String(e?.message || e),
            });
        }
        save.disabled = false;
        rest();
    }

    window.addEventListener("message", onMessage);
    window.addEventListener("beforeunload", onLeave);
    overlay = zam.ui.addOverlay({
        interactive: true,
        render(el) {
            root = make(
                "div",
                "position:fixed;inset:0;display:flex;flex-direction:column;pointer-events:auto;background:var(--zam-bg-tertiary,#e9eaee);color:var(--zam-text-primary,#222);font-family:var(--zam-font-family,inherit)",
            );
            const bar = make(
                "div",
                "display:flex;align-items:center;gap:6px;flex-shrink:0;min-height:48px;padding:env(safe-area-inset-top) 8px 0 16px;background:var(--zam-bg,#fff);border-bottom:1px solid var(--zam-divider,#ddd)",
            );
            const title = make(
                "div",
                "flex:1;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis",
                name,
            );
            if (readonly) {
                const blobUrl = URL.createObjectURL(blob);
                const download = make(
                    "a",
                    "text-decoration:none",
                    t("download"),
                );
                download.className = "button " + SECONDARY;
                download.href = blobUrl;
                download.download = name;
                save = button(PRIMARY, t("editNow"));
                save.onclick = () => {
                    close();
                    onEdit?.();
                };
                bar.append(title, download, save);
            } else {
                save = button(PRIMARY);
                save.style.opacity = ".5";
                save.disabled = true;
                save.onclick = send;
                rest();
                bar.append(title, save);
            }
            closeButton = button(SECONDARY, "✕");
            closeButton.title = t("close");
            closeButton.setAttribute("aria-label", t("close"));
            closeButton.onclick = tryClose;
            bar.append(closeButton);
            status = make(
                "p",
                "display:none;margin:0;padding:12px 16px;text-align:center",
            );
            frame = make(
                "iframe",
                "flex:1;min-width:0;width:100%;height:100%;border:0;background:var(--zam-bg,#fff)",
            );
            // Without allow-same-origin: the page cannot reach Zam's, or its storage.
            frame.setAttribute(
                "sandbox",
                "allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads",
            );
            frame.setAttribute(
                "allow",
                "clipboard-read; clipboard-write; fullscreen",
            );
            frame.title = name;
            // The editor reads these from its address, as from its own API.
            const query = new URLSearchParams({
                _dc: "0",
                lang: language(),
                customer: "ONLYOFFICE",
                frameEditorId: "zam",
                parentOrigin: location.origin,
                fileType: type,
            });
            if (type === "pdf") query.set("isForm", "false");
            if (readonly)
                query.set("mode", type === "pdf" ? "fillforms" : "view");
            if (small()) query.set("compact", "true");
            const area = make(
                "div",
                "position:relative;display:flex;flex:1;min-height:0",
            );
            loading = loadingPanel(() => loading.remove());
            area.append(frame, loading.el);
            root.append(bar, status, area);
            el.append(root);
            // The theme is read from the bar, which needs to be on screen.
            query.set("uitheme", isDark(bar) ? "theme-night" : "theme-white");
            frame.src = "/widget-runner.html?" + query;
            window.visualViewport?.addEventListener("resize", onViewport);
            window.visualViewport?.addEventListener("scroll", onViewport);
            return () => root.remove();
        },
    });
    for (const asset of packsFor(type))
        files
            .load(asset)
            .catch((e) => open && !opened && fail(String(e?.message || e)));
    timer = setTimeout(() => fail("timeout"), 300_000);
    return tryClose;
}

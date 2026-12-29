/**
 * Editing Word, Excel, PowerPoint and OpenDocument files in a web editor that
 * runs in the browser (https://github.com/ranuts/document). The page gets the
 * decrypted document, so whoever runs its server can read it: there is no
 * default server, and the notice says so before anything is loaded.
 */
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

/** https only: that page gets the document. */
function clean(value) {
    const text = String(value || "").trim();
    if (!text) return null;
    try {
        const u = new URL(text.includes("://") ? text : "https://" + text);
        const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
        if (u.protocol !== "https:" && !(local && u.protocol === "http:"))
            return null;
        return {
            base: u.origin + u.pathname.replace(/\/+$/, ""),
            origin: u.origin,
            host: u.host,
        };
    } catch {
        return null;
    }
}

let fromConfig;
export const forgetEditors = () => (fromConfig = undefined);

/** The Zam client's own choice, if its config.json names one. */
async function configured() {
    if (!/^https?:$/.test(location.protocol)) return "";
    try {
        const res = await fetch(new URL("/config.json", location.origin), {
            signal: AbortSignal.timeout(8000),
        });
        return res.ok
            ? String((await res.json())?.docs_web_editor?.url || "")
            : "";
    } catch {
        return "";
    }
}

/**
 * The editor to use, or null. In order: the plugin setting, the Zam client's
 * config.json. With neither, or "off", there is no editor and no button.
 */
export async function findEditor(zam) {
    let value = String(zam.settings?.get("webEditor", "") || "").trim();
    if (!value) value = (await (fromConfig ||= configured())).trim();
    if (value.toLowerCase() === "off") return null;
    return clean(value);
}

const make = (tag, css, text) => {
    const el = document.createElement(tag);
    if (css) el.style.cssText = css;
    if (text !== undefined) el.textContent = text;
    return el;
};
const BUTTON =
    "flex-shrink:0;height:34px;padding:0 14px;border:0;border-radius:6px;font:inherit;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap";
export const PRIMARY =
    BUTTON + ";background:var(--zam-accent-fill,#5c6db1);color:#fff";
export const SECONDARY =
    BUTTON +
    ";background:var(--zam-bg-tertiary,#e9eaee);color:var(--zam-text-primary,#222)";

/** Whether Zam is showing a dark theme right now, whatever its name. */
function isDark(el) {
    const [r, g, b] =
        getComputedStyle(el).backgroundColor.match(/[\d.]+/g) || [];
    if (b === undefined)
        return matchMedia("(prefers-color-scheme: dark)").matches;
    return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

let asking = false; // one notice at a time

/**
 * The notice before anything is loaded from the editor's server.
 * Resolves with "go", "other" (the second button) or null.
 */
export function askToOpen(zam, { name, editor, view }) {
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
                    "box-sizing:border-box;width:28rem;max-width:100%;max-height:100%;overflow:auto;padding:20px;border-radius:12px;background:var(--zam-bg,#fff);color:var(--zam-text-primary,#222);box-shadow:0 12px 40px rgba(0,0,0,.3);font-size:14px;line-height:1.45;text-align:left",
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
                    make(
                        "p",
                        "margin:0 0 10px",
                        t("noticeLocal", { host: editor.host }),
                    ),
                );
                const warning = (text) =>
                    box.append(
                        make(
                            "p",
                            "margin:0 0 10px;padding:8px 10px;border-radius:6px;border-left:3px solid #e0a100;background:rgba(224,161,0,.12)",
                            text,
                        ),
                    );
                warning(t("noticeServer", { host: editor.host }));
                box.append(make("p", "margin:0 0 10px", t("noticeBeta")));
                if (OPEN_DOCUMENT.test(name)) warning(t("noticeOdf"));
                const ext = name.split(".").pop().toLowerCase();
                if (!view && SAVED_AS[ext])
                    warning(t("savedAs", { format: "." + SAVED_AS[ext] }));
                const row = make(
                    "div",
                    "display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-top:16px",
                );
                const button = (css, text, answer) => {
                    const b = make("button", css, text);
                    b.onclick = () => done(answer);
                    row.append(b);
                    return b;
                };
                button(SECONDARY, t("cancel"), null);
                if (view) button(SECONDARY, t("quickView"), "other");
                const go = button(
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

/** What is shown while the editor downloads and opens the document. */
function loadingPanel(host, reveal) {
    const el = make(
        "div",
        "position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;background:var(--zam-bg,#fff)",
    );
    el.setAttribute("role", "status");
    const step = make("div", "font-weight:600", t("connecting", { host }));
    const track = make(
        "div",
        "width:16rem;max-width:100%;height:6px;border-radius:3px;overflow:hidden;background:var(--zam-bg-tertiary,#e9eaee)",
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
    const hint = make(
        "div",
        "font-size:13px;color:var(--zam-text-muted,#777)",
        "0 s",
    );
    el.append(step, track, hint);
    const started = Date.now();
    let extra;
    const clock = setInterval(() => {
        const seconds = Math.round((Date.now() - started) / 1000);
        hint.textContent =
            seconds + " s" + (seconds >= 8 ? " · " + t("firstTime") : "");
        // The editor may be asking for something, such as a password.
        if (seconds >= 30 && !extra) {
            extra = make("button", SECONDARY, t("showAnyway"));
            extra.onclick = reveal;
            el.append(extra);
        }
    }, 1000);
    return {
        el,
        opening: () => (step.textContent = t("downloading")),
        remove() {
            clearInterval(clock);
            el.remove();
        },
    };
}

/** Full-screen editor. Returns a function that closes it, or false if the user has to confirm. */
export function openEditor(
    zam,
    { roomId, name, blob, editor, readonly = false, onEdit, onClosed },
) {
    let open = true,
        ready = false,
        dirty = false,
        warned = false,
        pending = null;
    let overlay, frame, root, status, save, closeButton, timer, poll, loading;
    let opened = false;

    const tell = (type, payload = {}) =>
        frame.contentWindow?.postMessage(
            { id: type, type, payload },
            editor.origin,
        );

    const close = () => {
        if (!open) return;
        open = false;
        clearTimeout(timer);
        clearInterval(poll);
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

    async function onMessage(e) {
        // Only our own frame, and only while it is still on the editor's origin.
        if (
            !frame ||
            e.source !== frame.contentWindow ||
            e.origin !== editor.origin
        )
            return;
        const { type, payload = {} } = e.data || {};
        // "ready" is not sent in every language (the page can finish loading
        // before it listens), so the answer to our question counts too.
        if (
            (type === "document:ready" || type === "document:state") &&
            !ready
        ) {
            ready = true;
            clearInterval(poll);
            loading.opening();
            const buffer = await blob.arrayBuffer();
            if (open)
                tell("document:open-buffer", {
                    fileName: name,
                    buffer,
                    readonly,
                });
        } else if (type === "document:opened") {
            clearTimeout(timer);
            opened = true;
            loading.remove();
            status.style.display = "none";
            if (!readonly) {
                save.disabled = false;
                save.style.opacity = "1";
            }
        } else if (type === "document:dirty-changed") {
            dirty = !!payload.dirty;
        } else if (type === "document:save-requested") {
            // The editor's own Save: ask here before anything reaches the room.
            tell("document:save-status", { status: "pending" });
            if (!readonly && !armed && !save.disabled) send();
        } else if (type === "document:saved") {
            pending?.resolve(payload.file);
        } else if (type === "document:error") {
            if (pending) pending.reject(new Error(payload.message));
            else if (!opened) fail(payload.message);
        }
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
            tell("document:save");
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
            const type = String(result?.name || name)
                .split(".")
                .pop()
                .toLowerCase();
            const file = name.replace(/\.[^.]+$/, "") + "." + type;
            const mime = MIME[type] || "application/octet-stream";
            await zam.matrix.sendMedia(
                roomId,
                new Blob([await result.arrayBuffer()], { type: mime }),
                { name: file, type: mime, msgtype: "m.file" },
            );
            dirty = false;
            close();
            zam.ui.notify({ title: t("fileSent") });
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
                    SECONDARY +
                        ";display:flex;align-items:center;text-decoration:none",
                    t("download"),
                );
                download.href = blobUrl;
                download.download = name;
                save = make("button", PRIMARY, t("editNow"));
                save.onclick = () => {
                    close();
                    onEdit?.();
                };
                bar.append(title, download, save);
            } else {
                save = make("button", PRIMARY + ";opacity:.5");
                save.disabled = true;
                save.onclick = send;
                rest();
                bar.append(title, save);
            }
            closeButton = make("button", SECONDARY + ";min-width:34px", "✕");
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
            // It may run its own scripts, but not move Zam's window elsewhere.
            frame.setAttribute(
                "sandbox",
                "allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads",
            );
            frame.setAttribute(
                "allow",
                "clipboard-read; clipboard-write; fullscreen",
            );
            frame.title = name;
            const query = new URLSearchParams({
                embed: "1",
                embedSave: "1",
                locale: (document.documentElement.lang || "en").slice(0, 2),
                // Read by editor/zam-theme.js on the server.
                zamtheme: "light",
            });
            if (/^https?:$/.test(location.protocol))
                query.set("embedOrigin", location.origin);
            const area = make(
                "div",
                "position:relative;display:flex;flex:1;min-height:0",
            );
            loading = loadingPanel(editor.host, () => loading.remove());
            area.append(frame, loading.el);
            root.append(bar, status, area);
            el.append(root);
            // The theme is read from the bar, which needs to be on screen.
            query.set("zamtheme", isDark(bar) ? "dark" : "light");
            frame.src = `${editor.base}/editor?${query}`;
            window.visualViewport?.addEventListener("resize", onViewport);
            window.visualViewport?.addEventListener("scroll", onViewport);
            return () => root.remove();
        },
    });
    poll = setInterval(() => tell("document:get-state"), 1000);
    timer = setTimeout(() => {
        clearInterval(poll);
        fail(editor.host);
    }, 90_000);
    return tryClose;
}

/**
 * Editing Word, Excel, PowerPoint and OpenDocument files in a web editor that
 * runs in the browser (https://github.com/ranuts/document). Its server only
 * serves static files: the document is handed to the page, never uploaded.
 */
import { t } from "./strings.js";

export const EDITABLE = /\.(docx|xlsx|pptx|odt|ods|odp)$/i;
const DEFAULT_EDITOR = "https://documentpreview.victorewik.es";
const MIME = {
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    odt: "application/vnd.oasis.opendocument.text",
    ods: "application/vnd.oasis.opendocument.spreadsheet",
    odp: "application/vnd.oasis.opendocument.presentation",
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
 * config.json, the default one. "off" in either place hides the button.
 */
export async function findEditor(zam) {
    let value = String(zam.settings?.get("webEditor", "") || "").trim();
    if (!value) value = (await (fromConfig ||= configured())).trim();
    if (value.toLowerCase() === "off") return null;
    return clean(value || DEFAULT_EDITOR);
}

const make = (tag, css, text) => {
    const el = document.createElement(tag);
    if (css) el.style.cssText = css;
    if (text !== undefined) el.textContent = text;
    return el;
};
const BUTTON =
    "flex-shrink:0;height:32px;padding:0 10px;border:0;border-radius:6px;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap";

/** Full-screen editor. Returns a function that closes it, or false if the user has to confirm. */
export function openEditor(zam, { roomId, name, blob, editor, onClosed }) {
    let open = true,
        ready = false,
        dirty = false,
        warned = false,
        pending = null;
    let overlay, frame, root, status, save, closeButton, timer, poll;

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
            const buffer = await blob.arrayBuffer();
            if (open)
                tell("document:open-buffer", {
                    fileName: name,
                    buffer,
                    readonly: false,
                });
        } else if (type === "document:opened") {
            clearTimeout(timer);
            status.style.display = "none";
            save.disabled = false;
            save.style.opacity = "1";
        } else if (type === "document:dirty-changed") {
            dirty = !!payload.dirty;
        } else if (type === "document:save-requested") {
            // The editor's own Save: ask here before anything reaches the room.
            tell("document:save-status", { status: "pending" });
            if (!armed && !save.disabled) send();
        } else if (type === "document:saved") {
            pending?.resolve(payload.file);
        } else if (type === "document:error") {
            if (pending) pending.reject(new Error(payload.message));
            else if (save.disabled) fail(payload.message);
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
            const room =
                zam.matrix.getRoomSummary(roomId)?.name || t("thisChat");
            save.textContent = t("sendTo", { room: room.slice(0, 20) });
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
            zam.ui.notify({
                title: t("edit"),
                body: t("versionSent", { name: file }),
            });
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
            save = make(
                "button",
                BUTTON +
                    ";background:var(--zam-accent-fill,#5c6db1);color:#fff;opacity:.5",
            );
            save.disabled = true;
            save.onclick = send;
            rest();
            closeButton = make(
                "button",
                BUTTON +
                    ";background:transparent;color:var(--zam-text-secondary,#555);min-width:34px",
                "✕",
            );
            closeButton.title = t("close");
            closeButton.setAttribute("aria-label", t("close"));
            closeButton.onclick = tryClose;
            bar.append(title, save, closeButton);
            status = make(
                "p",
                "margin:0;padding:12px 16px;text-align:center",
                t("loading"),
            );
            frame = make(
                "iframe",
                "flex:1;min-height:0;width:100%;border:0;background:#fff",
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
            });
            if (/^https?:$/.test(location.protocol))
                query.set("embedOrigin", location.origin);
            frame.src = `${editor.base}/editor?${query}`;
            root.append(bar, status, frame);
            el.append(root);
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

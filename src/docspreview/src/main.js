import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import * as pdfWorker from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { renderAsync } from "docx-preview";
import JSZip from "jszip";
import { odtPage } from "./odt.js";
import { flow, sheetsOf } from "./pages.js";
import { t } from "./strings.js";
import { EDITABLE, SLIDES, askToOpen, button as button_, editorAvailable, editorDownloaded, openEditor, progressTrack, showSent } from "./editor.js";
import { checkZip } from "./zip.js";
import { slidePages } from "./slides.js";
import { officeBlocks, sheets, SHEETS, WORD, OTHER, ODF } from "./office.js";

globalThis.pdfjsWorker = pdfWorker; // everything in one file, nothing loaded from outside

const MAX_BYTES = 30 * 1024 * 1024;
const MAX_PAGES = 100;
const MINI_PAGES = 1; // pages a card draws at first; scrolling down draws the rest (slides: 2, they are short)
const MINI_MAX = 10;
const CARD_TEXT = 60000; // bytes of a text file that its card lays out
const KEPT_CARDS = 16; // drawn cards remembered for when their message comes back
const ROW = '[data-zam-region="timeline"] [data-event-id]';
const AUTO_TEXT = 1024 * 1024; // above this the card does not auto-download and the file is read-only
const AUTO_DOC = 8 * 1024 * 1024;
const MAX_UNZIPPED = 300 * 1024 * 1024; // lo que puede ocupar un documento zip al descomprimirse
const AUTO_UNZIPPED = 64 * 1024 * 1024; // y en la tarjeta, que se pinta sola
const TEXT_EXT = /\.(txt|md|markdown|json|html?|xml|csv|tsv|log|ya?ml|toml|ini|conf|cfg|env|[cm]?js|jsx|tsx?|fdf|xfdf|py|sh|bash|java|kt|c|h|cpp|hpp|cs|go|rs|rb|php|lua|sql|css|scss|svelte|vue)$|(^|\/)(Dockerfile|Caddyfile|Makefile)$/i;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
let closeCurrent = null;

const nameOf = (ev) => String(ev?.content?.filename || ev?.content?.body || "");
const kindOf = (name, mime = "") => {
    const n = name.toLowerCase();
    if (mime === "application/pdf" || n.endsWith(".pdf")) return "pdf";
    if (mime === DOCX || WORD.test(n)) return "docx";
    if (SHEETS.test(n)) return "sheet";
    if (ODF.test(n)) return "odf";
    if (OTHER.test(n)) return "office";
    if (TEXT_EXT.test(n) || /^text\//.test(mime) || mime === "application/json") return "text";
    return null;
};

function fileInfo(zam, roomId, eventId) {
    const ev = zam.matrix.getEvent(roomId, eventId);
    if (!ev || ev.isRedacted || ev.content?.msgtype !== "m.file") return null;
    const name = nameOf(ev);
    const mime = ev.content.info?.mimetype || "";
    const kind = kindOf(name, mime);
    return kind && { name, mime, kind, size: ev.content.info?.size };
}

const cache = new Map(); // latest attachments, so opening is instant
function getMedia(zam, roomId, eventId) {
    let p = cache.get(eventId);
    if (!p) {
        p = zam.matrix.getMedia(roomId, eventId);
        cache.set(eventId, p);
        p.catch(() => cache.delete(eventId));
        if (cache.size > 12) cache.delete(cache.keys().next().value);
    }
    return p;
}

const ICONS = {
    file: "M6 3h8l4 4v14H6z M14 3v4h4",
    minus: "M5 12h14",
    numbers: "M10 6h10 M10 12h10 M10 18h10 M4 5l1.5-1v5 M4 15h2.5L4 19h2.5",
    plus: "M5 12h14 M12 5v14",
    jump: "M20 5v5a4 4 0 0 1-4 4H5 M9 10l-4 4 4 4",
    download: "M12 4v11 M7 11l5 5 5-5 M5 20h14",
    close: "M6 6l12 12 M18 6L6 18",
    edit: "M4 20h4L19 9l-4-4L4 16z M13 7l4 4",
};
function icon(name) {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: 20, height: 20, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", ICONS[name]);
    svg.append(path);
    svg.style.flexShrink = "0";
    return svg;
}

const make = (tag, css, text) => {
    const el = document.createElement(tag);
    if (css) el.style.cssText = css;
    if (text !== undefined) el.textContent = text;
    return el;
};
const BUTTON = "display:flex;align-items:center;justify-content:center;flex-shrink:0;min-width:34px;height:34px;padding:0 6px;border:0;border-radius:6px;background:transparent;color:var(--zam-text-secondary,#555);font:inherit;font-size:13px;cursor:pointer";

/**
 * Text of a file, remembering BOM and Windows line endings so it goes back unchanged.
 * UTF-16 and Windows-1252 (common in .txt) are also read; the edited copy goes out as UTF-8.
 * `partial`: the blob was cut, so it may end in the middle of a character.
 */
async function readText(blob, partial = false) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : null;
    let text, converted = !!utf16;
    if (utf16) text = new TextDecoder(utf16).decode(bytes);
    else {
        try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: partial });
        } catch {
            text = new TextDecoder("windows-1252").decode(bytes);
            converted = true;
        }
    }
    const editable = !text.includes("\0"); // binary data: saving would corrupt it
    return { text, editable, converted, bom, crlf: text.includes("\r\n") };
}

function table(rows) {
    const t = make("table", "border-collapse:collapse;background:#fff;color:#000;font-size:12px;text-align:left");
    for (const r of rows) {
        const tr = t.insertRow();
        for (const c of r) {
            const td = tr.insertCell();
            td.textContent = c;
            td.style.cssText = "border:1px solid #ccc;padding:2px 6px;white-space:nowrap";
        }
    }
    return t;
}

/** Draws the blocks as a white page. */
function paper(blocks) {
    const page = make("div", "box-sizing:border-box;max-width:800px;margin:8px auto;padding:20px;background:#fff;color:#111;text-align:left;overflow-wrap:anywhere");
    for (const b of blocks) {
        if (b.br) page.append(make("hr"));
        else if (b.h !== undefined) page.append(make("h3", "margin:18px 0 8px;font-size:17px;border-bottom:1px solid #ddd", b.h));
        else if (b.p !== undefined) page.append(make("p", "margin:6px 0;white-space:pre-wrap", b.p));
        else if (b.rows) {
            const wrap = make("div", "overflow:hidden;margin:8px 0");
            wrap.append(table(b.rows));
            page.append(wrap);
        } else if (b.img) {
            const img = make("img", "display:block;max-width:100%;margin:8px auto");
            img.src = b.img;
            page.append(img);
        }
    }
    if (!blocks.length) page.append(make("p", "", t("noText")));
    return page;
}

const narrow = () => window.innerWidth < 600;
const A4 = { width: 794, height: 1123, padding: "76px" };

/**
 * Page for formats shown as plain text (no original layout to keep): narrow in
 * the card and on phones, so the letters stay readable.
 */
function textPage(mini, slides) {
    const phone = !mini && narrow();
    if (!mini && !phone) return slides ? { width: 960, height: 540, padding: "40px" } : A4;
    const width = mini ? 360 : Math.max(320, window.innerWidth - 12);
    return { width, height: slides ? Math.round((width * 9) / 16) : mini ? 480 : 640, padding: mini ? "4px" : "6px" };
}

/**
 * One engine for the mini view and the full screen: draws the document in
 * `host` as real-size pages (zoom scales them). Returns { width, total, pages(), destroy() }.
 */
async function renderDoc(blob, info, host, { mini, scroller, alive, max }) {
    if (info.kind === "pdf") return renderPdf(blob, host, { mini, scroller, alive, max });
    if (info.kind !== "text") {
        await checkZip(blob, mini ? AUTO_UNZIPPED : MAX_UNZIPPED).catch((e) => {
            throw e instanceof RangeError ? new Error(t("tooLarge")) : e;
        });
    }
    if (info.kind === "docx") return renderDocx(blob, host, max);
    if (/\.(pptx|pptm|ppsx|ppsm|potx|potm|odp)$/i.test(info.name)) {
        // Slides as they are laid out; a file this can't draw falls back to its text.
        const drawn = await slidePages(info.name, blob, max || MAX_PAGES).catch(() => null);
        if (drawn) {
            host.style.width = drawn.width + "px";
            host.append(...drawn.pages);
            const more = drawn.total > drawn.pages.length;
            return { width: drawn.width, total: max ? drawn.total : drawn.pages.length, more: !!max && more, pages: () => drawn.pages, destroy: () => {} };
        }
    }
    let source, size = A4;
    if (info.kind === "sheet") {
        const book = await sheets(blob, mini ? 80 : 500);
        source = paper(book.flatMap((h, i) => [...(i ? [{ br: true }] : []), { h: h.name }, { rows: h.rows }]));
    } else if (info.kind === "odf") {
        source = await odtPage(blob, info.name);
        size = source.paper || A4;
        if (source.querySelector(".vp-slide")) size = { ...size, padding: "32px" };
        // In the mini view, skip leading empty lines (cover pages).
        while (mini && source.firstChild && !source.firstChild.textContent?.trim() && !source.firstChild.querySelector?.("img,table")) source.firstChild.remove();
    } else if (info.kind === "office") {
        const blocks = await officeBlocks(info.name, blob);
        const slides = /\.(pptx|pptm|ppsx|ppsm|potx|potm)$/i.test(info.name);
        size = textPage(mini, slides);
        source = paper(slides ? blocks.flatMap((x, i) => (i && x.h !== undefined ? [{ br: true }, x] : [x])) : blocks);
    } else {
        size = textPage(mini);
        const { text } = await readText(mini ? blob.slice(0, CARD_TEXT) : blob, mini);
        source = make("div", "font:13px/1.45 monospace;color:#111;text-align:left");
        for (const line of text.split("\n").slice(0, 20000)) source.append(make("div", "white-space:pre-wrap;overflow-wrap:anywhere;min-height:1.45em", line));
    }
    // A wide spreadsheet widens the page instead of being cut off.
    if (info.kind === "sheet") {
        const probe = make("div", "position:fixed;left:-20000px;top:0;visibility:hidden;width:max-content");
        probe.append(source);
        document.body.append(probe);
        // In the card and on phones, no wide margins: the table gets the room.
        const tight = mini || narrow();
        const width = Math.max(tight ? 360 : 794, Math.min(probe.offsetWidth + (tight ? 20 : 80), 3000));
        probe.remove();
        size = { width, height: Math.round(width * 1.414), padding: tight ? "8px" : "40px" };
    }
    // In documents, cells wrap so the table fits.
    if (info.kind !== "sheet") for (const td of source.querySelectorAll("td")) Object.assign(td.style, { whiteSpace: "pre-wrap", overflowWrap: "anywhere" });
    // The card shows a few pages but says how many there are: the file's own
    // count when it has one (.odt), otherwise everything is laid out once.
    const counted = max && info.kind === "odf" ? await odfPages(blob) : 0;
    const spare = max && counted <= max ? source.cloneNode(true) : null;
    const out = await sheetsOf(source, size, max);
    host.style.width = size.width + "px";
    host.append(out);
    const pages = trimBlank([...out.children]);
    const more = !!out.more;
    const truncated = max && info.kind === "text" && blob.size > CARD_TEXT; // not all of it was read
    const total = truncated ? null : more ? Math.max(counted, 0) || null : pages.length;
    // Laying out everything just to count it can wait until the card is drawn.
    const tally = more && !total && !truncated && spare ? async () => (await sheetsOf(spare, size)).children.length : null;
    return { width: size.width, total, more, tally, pages: () => pages, destroy: () => {} };
}

/** Page count an OpenDocument file says it has, or 0. */
async function odfPages(blob) {
    try {
        const zip = await JSZip.loadAsync(await blob.arrayBuffer());
        const xml = await zip.file("meta.xml")?.async("string");
        return Number(xml?.match(/meta:page-count="(\d+)"/)?.[1]) || 0;
    } catch {
        return 0;
    }
}

/** Wraps `host` to scale it without CSS zoom; returns {outer, set(scale)}. */
function scaler(host) {
    const outer = make("div", "position:relative;margin:0 auto;overflow:hidden");
    host.style.position = "absolute";
    host.style.left = host.style.top = "0";
    host.style.transformOrigin = "0 0";
    outer.append(host);
    let scale = 1;
    const size = () => {
        outer.style.width = Math.floor(host.offsetWidth * scale) + "px";
        outer.style.height = Math.ceil(host.offsetHeight * scale) + "px";
    };
    // A card that left the screen keeps its size for when it comes back.
    const watcher = new ResizeObserver(() => host.offsetWidth && size());
    watcher.observe(host);
    return {
        outer,
        set(s) {
            scale = s;
            host.style.transform = `scale(${s})`;
            size();
        },
        dispose: () => watcher.disconnect(),
    };
}

function pageTop(page) {
    const frame = page.ownerDocument.defaultView.frameElement;
    const top = page.getBoundingClientRect().top;
    if (!frame) return top;
    const f = frame.getBoundingClientRect();
    return f.top + top * (f.width / frame.offsetWidth);
}

/** Removes trailing empty pages. */
function trimBlank(pages) {
    while (pages.length > 1) {
        const last = pages.at(-1);
        const body = last.querySelector(":scope > article") || last;
        if (body.textContent.trim() || body.querySelector("img,table,svg,canvas")) break;
        pages.pop().remove();
    }
    return pages;
}

/** Current page in the scroller. */
function currentPage(doc, scroller) {
    const box = scroller.getBoundingClientRect();
    // The page near the top of the view wins; at the very bottom, the last one.
    if (scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) return doc.pages().length;
    const middle = box.top + Math.min(120, box.height / 2);
    let current = 1;
    doc.pages().forEach((page, i) => {
        const top = pageTop(page);
        if (top <= middle) current = i + 1;
    });
    return current;
}

function trackPages(doc, scroller, show) {
    let waiting = false;
    const update = () => {
        waiting = false;
        show(currentPage(doc, scroller));
    };
    scroller.addEventListener("scroll", () => {
        if (!waiting) {
            waiting = true;
            requestAnimationFrame(update);
        }
    }, { passive: true });
    update();
}

async function renderPdf(blob, host, { mini, scroller, alive, max }) {
    const width = A4.width;
    host.style.width = width + "px";
    const task = pdfjs.getDocument({ data: await blob.arrayBuffer(), isEvalSupported: false, useSystemFonts: true });
    const pdf = await task.promise;
    const total = Math.min(pdf.numPages, max || (mini ? MINI_MAX : MAX_PAGES));
    let queue = Promise.resolve();
    let painted;
    const ready = new Promise((r) => (painted = r));
    // Each page is drawn when it gets close to the view.
    const watcher = new IntersectionObserver((entries) => {
        for (const { isIntersecting, target } of entries) {
            if (!isIntersecting) continue;
            watcher.unobserve(target);
            queue = queue.then(async () => {
                if (!alive()) return;
                const page = await pdf.getPage(Number(target.dataset.page));
                const base = page.getViewport({ scale: 1 });
                // A card shows the page at about half size.
                const sharp = mini ? Math.min(0.5 * (window.devicePixelRatio || 1), 1) : Math.min(window.devicePixelRatio || 1, 2);
                const vp = page.getViewport({ scale: (width / base.width) * sharp });
                const canvas = make("canvas", "display:block;width:100%");
                canvas.width = vp.width;
                canvas.height = vp.height;
                await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
                target.style.height = "";
                target.replaceChildren(canvas);
            }).catch(() => {}).then(painted);
        }
    }, { root: scroller, rootMargin: "300px" });
    const first = (await pdf.getPage(1)).getViewport({ scale: 1 });
    for (let i = 1; i <= total && alive(); i++) {
        const slot = make("div", `background:#fff;margin:0 0 14px;height:${(width * first.height) / first.width}px`);
        slot.dataset.page = i;
        slot.className = "vp-page";
        host.append(slot);
        watcher.observe(slot);
    }
    const more = !!max && pdf.numPages > total && total < MINI_MAX;
    if (!max && pdf.numPages > total) host.append(make("p", "text-align:center;font-size:13px", t("showingFirst", { count: total })));
    const slots = [...host.querySelectorAll(".vp-page")];
    return { width, total: pdf.numPages, more, ready, pages: () => slots, destroy: () => { watcher.disconnect(); task.destroy(); } };
}

// DOCX is drawn in an iframe with no scripts and no network: the file may come from anyone.
const CSP = "default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'";
/**
 * The first part of a .docx body, so a card doesn't draw a whole book, and
 * the page count Word saved in the file (0 if none).
 */
async function docxHead(blob, blocks) {
    const whole = { blob, cut: false, counted: 0 };
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const file = zip.file("word/document.xml");
    if (!file) return whole;
    const text = await file.async("string");
    const xml = new DOMParser().parseFromString(text, "application/xml");
    const body = xml.getElementsByTagName("w:body")[0];
    const extra = [...(body?.children || [])].filter((c) => c.nodeName !== "w:sectPr").slice(blocks);
    if (!extra.length) return whole;
    const app = await zip.file("docProps/app.xml")?.async("string");
    const counted = Number(app?.match(/<Pages>(\d+)<\/Pages>/)?.[1]) || 0;
    for (const node of extra) node.remove();
    zip.file("word/document.xml", new XMLSerializer().serializeToString(xml));
    return { blob: await zip.generateAsync({ type: "blob" }), cut: true, counted };
}

async function renderDocx(blob, host, max) {
    const original = blob;
    let cut = false, counted = 0;
    if (max) ({ blob, cut, counted } = await docxHead(blob, max * 45).catch(() => ({ blob, cut: false, counted: 0 })));
    const frame = make("iframe", "display:block;width:794px;height:200px;border:0;background:transparent;pointer-events:none");
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.tabIndex = -1;
    frame.setAttribute("scrolling", "no");
    const ready = new Promise((r) => (frame.onload = r));
    frame.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><body style="margin:0">`;
    host.append(frame);
    await ready;
    const doc = frame.contentDocument;
    await renderAsync(blob, doc.body, doc.head, { renderAltChunks: false, useBase64URL: true });
    // After renderAsync, which empties <head>.
    doc.head.append(Object.assign(doc.createElement("style"), { textContent: "table.vp-fit *{overflow-wrap:anywhere!important;min-width:0!important;text-indent:0!important}html,body{overflow:hidden!important}section.docx{overflow:hidden!important}.docx-wrapper{padding:0!important;background:transparent!important;display:block!important}.docx-wrapper>section.docx{box-shadow:none!important;margin:0 0 14px!important}" }));
    await Promise.all([...doc.images].map((i) => i.decode().catch(() => {})));

    // Tables wider than the page are fitted: no horizontal bar, nothing cut off.
    for (const table of doc.querySelectorAll("section.docx table")) {
        // The usable width is the page's: <article> stretches with the table.
        const page = table.closest("section.docx");
        const css = doc.defaultView.getComputedStyle(page);
        if (table.offsetWidth <= page.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) + 1) continue;
        const article = table.closest("article");
        if (article) article.style.cssText += ";width:100%;min-width:0;box-sizing:border-box";
        table.style.cssText += ";width:100%!important;max-width:100%!important;table-layout:auto!important;margin-left:0!important";
        for (const cell of table.querySelectorAll("col,td,th")) {
            cell.style.width = "auto";
            cell.style.minWidth = "0";
        }
        table.classList.add("vp-fit"); // <span>s bring their own overflow-wrap
    }

    // docx-preview only splits on explicit breaks: the rest is paginated here.
    const width = Math.max(300, ...[...doc.querySelectorAll("section.docx")].map((s) => s.offsetWidth));
    frame.style.width = width + "px";
    for (const section of doc.querySelectorAll("section.docx")) {
        const article = section.querySelector("article");
        const height = parseFloat(doc.defaultView.getComputedStyle(section).minHeight);
        if (!article || !height || section.offsetHeight <= height + 2) continue;
        const header = section.querySelector(":scope > header");
        const footer = section.querySelector(":scope > footer");
        const items = [...article.childNodes];
        article.replaceChildren();
        let last = null;
        flow(items, () => {
            let page = section, body = article;
            if (last) {
                page = section.cloneNode(false);
                body = article.cloneNode(false);
                page.append(...[header?.cloneNode(true), body, footer?.cloneNode(true)].filter(Boolean));
                last.after(page);
            }
            last = page;
            const bottom = parseFloat(doc.defaultView.getComputedStyle(page).paddingBottom);
            return { body, limit: () => page.getBoundingClientRect().top + height - bottom };
        });
    }
    host.style.width = width + "px";
    const fit = () => (frame.style.height = Math.ceil(doc.body.scrollHeight) + 2 + "px");
    fit();
    const timer = setTimeout(fit, 500);
    const pages = trimBlank([...doc.querySelectorAll("section.docx")]);
    let total = pages.length;
    let more = false;
    if (max) {
        if (cut) total = counted > 1 ? Math.max(counted, pages.length) : null;
        if (pages.length > max) for (const page of pages.splice(max)) page.remove();
        more = cut || total > pages.length;
    }
    fit();
    // An iframe that leaves the page and comes back reloads empty: it gets the
    // drawn pages again (same rules: no scripts, no network).
    const drawn = "<!doctype html>" + doc.documentElement.outerHTML.replace("<head>", `<head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">`);
    frame.onload = () => {
        if (!frame.contentDocument?.querySelector("section.docx")) frame.srcdoc = drawn;
    };
    // Without a saved count, the whole document is drawn out of sight later.
    const tally = total || original.size > AUTO_DOC ? null : async () => {
        const hidden = make("div", "position:fixed;left:-20000px;top:0;visibility:hidden");
        document.body.append(hidden);
        try {
            const all = await renderDocx(original, hidden);
            all.destroy();
            return all.total;
        } finally {
            hidden.remove();
        }
    };
    return { width, more, total, tally, pages: () => [...(frame.contentDocument?.querySelectorAll("section.docx") || [])], destroy: () => clearTimeout(timer) };
}

/** Zam's bubble; if its markup changes, the card stays under the message. */
const bubbleOf = (row) => row.querySelector("[data-sticker-surface] .own-bubble, [data-sticker-surface] .other-bubble") || row.querySelector("[data-sticker-surface] > .contents > .contents");

// Cards are drawn one at a time, letting Zam breathe in between. The last
// one asked for goes first: it is the one on screen. `later` waits for all.
const jobs = [], later = [];
let drawing = false;
async function drawNext() {
    if (drawing) return;
    drawing = true;
    while (jobs.length || later.length) {
        await new Promise((r) => setTimeout(r, 16));
        const { job, resolve, reject } = jobs.pop() || later.shift();
        const run = Promise.resolve().then(job).then(resolve, reject);
        // A document that never finishes does not hold back the others.
        await Promise.race([run, new Promise((r) => setTimeout(r, 8000))]);
    }
    drawing = false;
}
const inTurn = (job, background = false) =>
    new Promise((resolve, reject) => {
        (background ? later : jobs).push({ job, resolve, reject });
        drawNext();
    });

// Zam only keeps the messages near the screen: a card that was already drawn
// is put back as it was instead of being drawn again.
const kept = new Map();
function keep(key, view) {
    kept.get(key)?.destroy();
    kept.delete(key);
    kept.set(key, view);
    if (kept.size > KEPT_CARDS) {
        const [oldest, old] = kept.entries().next().value;
        kept.delete(oldest);
        old.destroy();
    }
}

/** Puts the card of one message in its row. Returns { el, parent, dispose }. */
function buildCard(zam, row, roomId, eventId, info, bubble) {
    const key = roomId + " " + eventId;
    let view = kept.get(key);
    kept.delete(key);
    view ||= createCard(zam, roomId, eventId, info);
    const card = view.el;
    card.style.cssText = CARD;
    card.style.position = "relative";
    if (!bubble) card.style.cssText += ";flex-basis:100%;order:99;margin-left:52px;max-width:calc(100% - 52px)";
    const style = bubble ? null : zam.dom.style(row, { "flex-wrap": "wrap" });
    (bubble || row).append(card);
    view.restore();
    return {
        el: card,
        parent: bubble || row,
        dispose() {
            card.remove();
            style?.dispose();
            if (view.ready()) keep(key, view);
            else view.destroy();
        },
    };
}

const CARD = "box-sizing:border-box;width:24rem;max-width:100%;margin-top:6px;border-radius:8px;overflow:hidden;cursor:pointer;text-align:left;background:#fff;color:#222;border:1px solid rgba(0,0,0,.12)";

/**
 * One card, not yet in the page. Its height is the same while loading and
 * drawn, so the timeline doesn't move when the preview appears.
 */
function createCard(zam, roomId, eventId, info) {
    let dead = false, watcher, drawn, loadingMore = false, scrolled = 0, total = null, onScroll;
    const card = make("div", CARD);
    card.setAttribute("role", "button");
    card.tabIndex = 0;
    const body = make("div", "position:relative;height:220px;overflow-x:hidden;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#8a8d93 #eee");
    const small = info.size > (info.kind === "text" ? AUTO_TEXT : AUTO_DOC);
    let loader = null;
    if (small) body.append(make("p", "margin:8px;font-size:13px", t("largeFile")));
    else {
        // Over the preview area while it is drawn.
        loader = make("div", "position:absolute;left:0;right:0;top:0;height:220px;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:0 24px;box-sizing:border-box;background:var(--zam-bg,#fff);color:var(--zam-text-muted,#777);font-size:13px");
        loader.setAttribute("role", "status");
        loader.append(make("div", "", t("loading")), progressTrack("12rem"));
    }
    card.title = t("previewOf", { name: info.name });
    const count = make("span", "", "");
    const foot = make("div", "display:flex;justify-content:space-between;padding:5px 8px;font-size:12px;border-top:1px solid #ddd;color:#555");
    foot.append(count, make("span", "", t("expand")));
    card.style.position = "relative";
    card.append(body, foot);
    if (loader) card.append(loader);
    // A tap on the card must not trigger message gestures.
    for (const type of ["pointerdown", "touchstart", "touchmove", "touchend", "mousedown", "dblclick", "contextmenu"]) {
        card.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    }
    const open = (e) => {
        e.preventDefault();
        e.stopPropagation();
        openDocument(zam, roomId, eventId);
    };
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && open(e));
    const view = {
        el: card,
        ready: () => small || (!!drawn && !loadingMore),
        restore: () => (body.scrollTop = scrolled),
        destroy() {
            dead = true;
            watcher?.disconnect();
            body.removeEventListener("scroll", onScroll);
            drawn?.zoomer.dispose();
            drawn?.doc.destroy();
        },
    };
    if (small) return view;
    watcher = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        watcher.disconnect();
        (async () => {
            const { blob } = await getMedia(zam, roomId, eventId);
            /** Draws the card's first `max` pages. */
            const draw = (max) => inTurn(async () => {
                if (dead) return;
                const host = make("div", "text-align:left;visibility:hidden"); // unscaled while measuring
                const zoomer = scaler(host);
                const top = body.scrollTop;
                const holder = make("div", "position:absolute;left:0;top:0;width:100%;visibility:hidden");
                if (drawn) {
                    // Drawn out of sight, so the card doesn't blink.
                    holder.append(zoomer.outer);
                    body.append(holder);
                } else body.replaceChildren(zoomer.outer);
                body.style.background = "#e9eaee";
                const doc = await renderDoc(blob, info, host, { mini: true, scroller: body, alive: () => !dead, max });
                const old = drawn;
                drawn = { zoomer, doc };
                if (dead) return view.destroy();
                // A wide sheet scrolls sideways instead of shrinking until unreadable.
                const scale = body.clientWidth / doc.width;
                zoomer.set(info.kind === "sheet" ? Math.max(scale, 0.65) : scale);
                if (info.kind === "sheet" && scale < 0.65) body.style.overflowX = "auto";
                host.style.visibility = "";
                if (old) {
                    // Not moved: an iframe (.docx) that changes place reloads empty.
                    for (const child of [...body.children]) if (child !== holder) child.remove();
                    holder.style.cssText = "";
                    old.zoomer.dispose();
                    old.doc.destroy();
                    body.scrollTop = top;
                }
                const shown = doc.pages().length;
                if (max === MINI_MAX && (doc.total ? doc.total > shown : doc.more)) body.append(make("p", "text-align:center;font-size:13px;margin:8px", t("showingFirst", { count: shown })));
            });
            // The number of pages stays as first counted.
            const show = () => {
                if (!drawn.doc.pages().length) return; // an iframe still reloading
                total ||= drawn.doc.total;
                const n = currentPage(drawn.doc, body);
                count.textContent = total ? `${Math.min(n, total)} / ${total}` : String(n);
            };
            const first = /\.(pptx|pptm|ppsx|ppsm|potx|potm|odp)$/i.test(info.name) ? 2 : MINI_PAGES;
            let max = first;
            onScroll = () => {
                if (dead || !drawn || !body.isConnected) return;
                scrolled = body.scrollTop;
                show();
                if (max === MINI_MAX || !drawn.doc.more || loadingMore || body.scrollTop + body.clientHeight < body.scrollHeight - body.clientHeight) return;
                loadingMore = true;
                max = MINI_MAX;
                draw(MINI_MAX)
                    .then(() => !dead && show())
                    .catch(() => {})
                    .finally(() => (loadingMore = false));
            };
            await draw(max);
            if (dead) return;
            (drawn.doc.ready || Promise.resolve()).then(() => loader.remove());
            body.addEventListener("scroll", onScroll, { passive: true });
            show();
            // What is drawn may not fill the card, leaving nothing to scroll.
            if (drawn.doc.more && body.scrollHeight <= body.clientHeight + 4) {
                max = MINI_MAX;
                loadingMore = true;
                await draw(max).finally(() => (loadingMore = false));
                if (dead) return;
                show();
            }
            const { tally } = drawn.doc;
            if (!total && tally) {
                const n = await inTurn(async () => (dead ? 0 : tally()), true).catch(() => 0);
                if (n && !dead) {
                    total = n;
                    if (body.isConnected) show();
                    else count.textContent = `1 / ${n}`;
                }
            }
        })().catch(() => {
            loader.remove();
            body.replaceChildren(make("p", "margin:8px;font-size:13px", t("tapToOpen")));
        });
    }, { rootMargin: "400px" });
    watcher.observe(card);
    return view;
}

/**
 * Keeps the card of a row up to date. Zam reuses the row when a message goes from
 * "sending" to sent (only its data-event-id changes), when it decrypts, and may
 * redraw the bubble, so the row is watched instead of drawing the card only once.
 */
function attachCard(zam, row) {
    let card = null, dead = false, tries = 0, timer;
    const sync = () => {
        if (dead) return;
        const roomId = zam.navigation.getActiveRoomId();
        const eventId = row.dataset.eventId;
        // "~..." is the local copy of a message that is still being sent.
        const info = roomId && eventId && !eventId.startsWith("~") ? fileInfo(zam, roomId, eventId) : null;
        const bubble = info ? bubbleOf(row) : null;
        if (card && info && card.eventId === eventId && card.el.parentElement === (bubble || row)) return;
        card?.dispose();
        card = null;
        if (info) card = Object.assign(buildCard(zam, row, roomId, eventId, info, bubble), { eventId });
    };
    const changes = new MutationObserver((records) => {
        // Drawing inside the card is not a change to the message.
        if (card && records.every((r) => r.target !== card.parent && card.el.contains(r.target))) return;
        // Right away, so the row has its final height before it is painted.
        sync();
    });
    changes.observe(row, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-event-id"] });
    // It may still be arriving or decrypting.
    const retry = () => {
        sync();
        if (!card && ++tries < 5) timer = setTimeout(retry, tries * 1500);
    };
    retry();
    return () => {
        dead = true;
        clearTimeout(timer);
        changes.disconnect();
        card?.dispose();
    };
}

const MAX_ROWS = 20000; // read-only files longer than this are cut in the viewer

/**
 * Code view with a line-number gutter. Each line is a row that wraps (no horizontal bar);
 * when editable, a transparent textarea sits on top, and the rows only keep the heights
 * so that every number stays next to its line.
 */
function codeView(text, editable) {
    const el = make("div", "position:relative;min-height:100%;box-sizing:border-box;padding:8px 0;border-radius:8px;overflow:clip;font:13px/1.5 monospace;tab-size:4;color:var(--zam-text-primary,#222)");
    const rows = make("div", "");
    el.append(rows);
    const WRAP = "white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;letter-spacing:normal";
    const view = { numbers: true };
    let lines = text.split("\n");
    const cut = !editable && lines.length > MAX_ROWS;
    if (cut) lines = lines.slice(0, MAX_ROWS);
    let gutter = "", current = 0;

    const row = (value) => {
        const r = make("div", "display:flex;min-height:1.5em");
        const number = make("span", "flex-shrink:0;box-sizing:border-box;padding-right:8px;text-align:right;user-select:none;color:var(--zam-text-muted,#888)");
        const content = make("span", "flex:1;min-width:0;box-sizing:border-box;padding:0 8px;" + WRAP, value);
        if (editable) content.style.visibility = "hidden";
        r.append(number, content);
        return r;
    };
    const area = editable ? make("textarea", "position:absolute;top:8px;right:0;height:calc(100% - 16px);box-sizing:border-box;margin:0;border:0;outline:0;padding:0 8px;overflow:hidden;resize:none;background:transparent;color:inherit;font:inherit;line-height:inherit;tab-size:inherit;" + WRAP) : null;

    const layout = () => {
        const width = view.numbers ? `calc(${Math.max(2, String(lines.length).length)}ch + 16px)` : "0px";
        if (width === gutter) return;
        gutter = width;
        el.style.background = view.numbers ? `linear-gradient(to right,var(--zam-bg-tertiary,#f1f2f4) ${width},var(--zam-divider,#ddd) ${width},var(--zam-divider,#ddd) calc(${width} + 1px),var(--zam-bg,#fff) calc(${width} + 1px))` : "var(--zam-bg,#fff)";
        for (const r of rows.children) {
            r.firstChild.style.width = width;
            r.firstChild.style.display = view.numbers ? "" : "none";
        }
        if (area) {
            area.style.left = width;
            area.style.width = `calc(100% - ${width})`;
        }
    };
    const fill = () => {
        lines.forEach((value, i) => {
            let r = rows.children[i];
            if (!r) {
                r = row(value);
                r.firstChild.textContent = i + 1;
                r.firstChild.style.width = gutter;
                r.firstChild.style.display = view.numbers ? "" : "none";
                rows.append(r);
            } else if (r.lastChild.textContent !== value) r.lastChild.textContent = value;
        });
        while (rows.children.length > lines.length) rows.lastChild.remove();
        layout();
    };
    const mark = (n) => {
        if (rows.children[current - 1]) rows.children[current - 1].firstChild.style.color = "var(--zam-text-muted,#888)";
        current = n;
        if (rows.children[n - 1]) rows.children[n - 1].firstChild.style.color = "var(--zam-text-primary,#222)";
    };

    layout();
    fill();
    if (cut) el.append(make("div", "padding:8px;text-align:center;font-family:var(--zam-font-family,sans-serif)", t("firstLines", { count: MAX_ROWS })));
    if (area) {
        area.spellcheck = false;
        // Zam forces 16px on touch text fields; the text must match the numbered rows behind it.
        area.style.setProperty("font-size", "inherit", "important");
        area.setAttribute("aria-label", t("fileContent"));
        area.value = text;
        area.setSelectionRange(0, 0);
        area.addEventListener("input", () => {
            lines = area.value.split("\n");
            fill();
        });
        el.append(area);
    }

    return {
        el,
        area,
        count: () => lines.length,
        showNumbers(on) {
            view.numbers = on;
            layout();
        },
        caretLine: () => (area ? area.value.slice(0, area.selectionStart).split("\n").length : 1),
        mark,
        /** Puts line n at the top of the scroller and the cursor at its start. */
        goto(n, scroller) {
            if (area) {
                const at = lines.slice(0, n - 1).join("\n").length + (n > 1 ? 1 : 0);
                area.setSelectionRange(at, at);
            }
            const r = rows.children[n - 1];
            if (r) scroller.scrollTop += r.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
            mark(n);
        },
        /** Line for the counter while scrolling: the cursor line if on screen, else the first visible one. */
        topLine(scroller) {
            const view = scroller.getBoundingClientRect();
            const at = rows.children[current - 1]?.getBoundingClientRect();
            if (at && at.bottom > view.top + 4 && at.top < view.bottom - 4) return current;
            const top = view.top + 4;
            let lo = 0, hi = rows.children.length - 1;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (rows.children[mid].getBoundingClientRect().bottom > top) hi = mid;
                else lo = mid + 1;
            }
            return lo + 1;
        },
    };
}

function renderEditor(zam, roomId, info, file, box, bar, state, note) {
    const code = codeView(file.text, file.editable);
    if (note) box.append(make("div", "margin:0 2px 6px;font-size:12px;color:var(--zam-text-muted,#777)", note));
    box.append(code.el);
    const area = code.area;
    if (!area) return code;

    // Prose keeps the phone keyboard's help; code does not.
    if (!/\.(txt|md|markdown)$/i.test(info.name)) for (const a of ["autocapitalize", "autocorrect", "autocomplete"]) area.setAttribute(a, "off");
    const original = area.value;
    const LABEL = narrow() ? t("send") : t("saveAndSend");
    const save = button_("button-primary", LABEL);
    save.style.marginRight = "4px";
    save.disabled = true;
    save.style.opacity = ".5";
    let armed = false, sending = false;
    const reset = () => {
        armed = false;
        save.textContent = LABEL;
        save.disabled = sending || area.value === original;
        save.style.opacity = save.disabled ? ".5" : "1";
    };
    area.addEventListener("input", () => {
        state.dirty = area.value !== original;
        reset();
    });
    save.onclick = async () => {
        if (!armed) {
            armed = true;
            save.textContent = t("sendChat");
            return;
        }
        sending = true;
        save.disabled = true;
        save.textContent = t("sending");
        try {
            const sent = area.value;
            const text = (file.bom ? "\ufeff" : "") + (file.crlf ? sent.replace(/\n/g, "\r\n") : sent);
            const type = info.mime || "text/plain";
            await zam.matrix.sendMedia(roomId, new Blob([text], { type }), { name: info.name, type, msgtype: "m.file" });
            state.dirty = false;
            state.close();
            showSent(zam, roomId, info.name);
        } catch (e) {
            sending = false;
            reset();
            zam.ui.notify({ title: t("couldNotSend"), body: String(e?.message || e) });
        }
    };
    bar.prepend(save);
    return code;
}

/** The web editor, full screen. Read only, it is the viewer for presentations. */
async function openInEditor(zam, roomId, eventId, readonly) {
    try {
        const name = nameOf(zam.matrix.getEvent(roomId, eventId));
        const { blob } = await getMedia(zam, roomId, eventId);
        if (closeCurrent && closeCurrent() === false) return;
        closeCurrent = openEditor(zam, {
            roomId,
            name,
            blob,
            readonly,
            onEdit: () => openInEditor(zam, roomId, eventId, false),
            onClosed: () => (closeCurrent = null),
        });
    } catch (e) {
        zam.ui.notify({ title: t("couldNotOpen", { error: String(e?.message || e) }) });
    }
}

/** Presentations open in the editor, where the slides look right; the rest in the viewer. */
async function openDocument(zam, roomId, eventId) {
    const info = fileInfo(zam, roomId, eventId);
    if (!info || !SLIDES.test(info.name) || info.size > MAX_BYTES || !editorAvailable(zam)) return openViewer(zam, roomId, eventId);
    const answer = await askToOpen(zam, { name: info.name, downloaded: await editorDownloaded(zam, info.name), view: true });
    if (answer === "other") return openViewer(zam, roomId, eventId);
    if (answer !== "go") return;
    await openInEditor(zam, roomId, eventId, true);
}

function openViewer(zam, roomId, eventId) {
    if (closeCurrent && closeCurrent() === false) return;
    let open = true;
    let destroy;
    const state = { dirty: false };
    let overlay;
    const close = () => {
        if (!open) return;
        open = false;
        window.removeEventListener("keydown", onKey, true);
        window.removeEventListener("beforeunload", onLeave);
        window.visualViewport?.removeEventListener("resize", onViewport);
        window.visualViewport?.removeEventListener("scroll", onViewport);
        destroy?.();
        overlay?.dispose();
        closeCurrent = null;
    };
    const onKey = (e) => {
        if (e.key === "Escape") { e.stopPropagation(); tryClose(); }
    };
    const onLeave = (e) => { if (state.dirty) e.preventDefault(); };
    // The on-screen keyboard covers part of the page: keep the viewer above it.
    let screenRoot;
    const onViewport = () => {
        const v = window.visualViewport;
        if (!screenRoot || v.scale > 1.01) return;
        screenRoot.style.height = v.height + "px";
        screenRoot.style.top = v.offsetTop + "px";
        screenRoot.style.bottom = "auto";
    };
    let closeButton, warned = false;
    const tryClose = () => {
        if (state.dirty && !warned) {
            warned = true;
            closeButton.textContent = t("discardChanges");
            setTimeout(() => { warned = false; closeButton.replaceChildren(icon("close")); }, 3000);
            return false;
        }
        close();
        return true;
    };
    state.close = close;
    closeCurrent = tryClose;
    window.addEventListener("beforeunload", onLeave);
    window.addEventListener("keydown", onKey, true);

    overlay = zam.ui.addOverlay({
        interactive: true,
        render(el) {
            const name = nameOf(zam.matrix.getEvent(roomId, eventId)) || t("document");
            const root = document.createElement("div");
            root.style.cssText = "position:fixed;inset:0;display:flex;flex-direction:column;background:#2b2d31;color:#fff;pointer-events:auto;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)";
            root.style.cssText += ";background:var(--zam-bg-tertiary,#e9eaee);color:var(--zam-text-primary,#222);font-family:var(--zam-font-family,inherit);padding-top:0";
            // Room-like header: name on the left, actions on the right.
            const bar = make("div", "display:flex;align-items:center;gap:2px;flex-shrink:0;min-height:48px;padding:env(safe-area-inset-top) 8px 0 16px;background:var(--zam-bg,#fff);border-bottom:1px solid var(--zam-divider,#ddd);box-shadow:0 1px 2px rgba(0,0,0,.06)");
            const fileIcon = icon("file");
            fileIcon.style.marginRight = "8px";
            const phone = narrow();
            if (phone) fileIcon.style.display = "none";
            fileIcon.style.color = "var(--zam-text-muted,#777)";
            const title = make("div", "flex:1;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis", name);
            title.title = name;
            const actions = make("div", "display:flex;align-items:center;gap:2px");
            // Phones: name, send and close on one line; the tools on a second one.
            const main = phone ? make("div", "display:flex;align-items:center;gap:4px") : actions;
            bar.append(fileIcon, title, actions);
            if (phone) {
                bar.style.flexWrap = "wrap";
                bar.style.paddingLeft = "12px";
                actions.style.cssText += ";order:3;flex-basis:100%;justify-content:flex-end;flex-wrap:wrap;margin-left:-4px;padding-bottom:4px";
                bar.insertBefore(main, actions);
            }
            const box = make("div", "flex:1;min-height:0;overflow-x:hidden;overflow-y:auto;padding:8px 6px");
            const status = make("p", "text-align:center", t("loading"));
            box.append(status);
            const button = (content, hint, onclick) => {
                const b = make("button", BUTTON);
                b.append(content);
                b.title = hint;
                b.setAttribute("aria-label", hint);
                b.onmouseenter = () => (b.style.background = "var(--zam-bg-hover,#eee)");
                b.onmouseleave = () => (b.style.background = "transparent");
                b.onclick = onclick;
                actions.append(b);
                return b;
            };
            let zoom = 1, fit = 1, area, doc, zoomer;
            // "page / total" box, as in a PDF reader.
            const pager = make("div", "display:flex;align-items:center;gap:4px;margin-right:6px;font-size:13px;color:var(--zam-text-secondary,#555);white-space:nowrap");
            const pageInput = make("input", "width:44px;height:28px;box-sizing:border-box;text-align:center;font:inherit;border:1px solid var(--zam-divider,#ccc);border-radius:6px;background:var(--zam-bg,#fff);color:var(--zam-text-primary,#222);padding:0 2px");
            pageInput.type = "text";
            if (/iP(hone|ad|od)/.test(navigator.userAgent)) pageInput.style.fontSize = "16px"; // smaller makes iOS zoom in
            pageInput.inputMode = "numeric";
            pageInput.setAttribute("aria-label", t("goToPage"));
            const pageTotal = make("span", "");
            pager.append(pageInput, pageTotal);
            pager.hidden = true;
            pager.style.display = "none";
            actions.append(pager);
            if (phone) pager.style.marginRight = "auto";
            let max = 1, go = () => {};
            const showPage = (n) => {
                if (document.activeElement !== pageInput) pageInput.value = n;
            };
            const enablePager = (total, jump) => {
                max = total;
                go = jump;
                pageTotal.textContent = "/ " + total;
                pager.style.display = "flex";
            };
            const submit = () => {
                const n = Math.min(max, Math.max(1, parseInt(pageInput.value, 10) || 1));
                pageInput.value = n;
                go(n);
            };
            pageInput.addEventListener("focus", () => pageInput.select());
            pageInput.addEventListener("change", submit);
            pageInput.addEventListener("keydown", (e) => {
                e.stopPropagation(); // keep Zam from capturing the typing
                if (e.key === "Enter") { e.preventDefault(); submit(); pageInput.blur(); }
            });
            const setZoom = (z) => {
                zoom = Math.min(4, Math.max(0.5, Math.round(z * 100) / 100));
                percent.textContent = Math.round(zoom * 100) + "%";
                if (zoomer) {
                    zoomer.set(fit * zoom);
                    // Horizontal bar only if the zoomed page does not fit.
                    box.style.overflowX = doc.width * fit * zoom > box.clientWidth ? "auto" : "hidden";
                }
                if (area) area.style.fontSize = 13 * zoom + "px";
            };
            button(icon("minus"), t("zoomOut"), () => setZoom(zoom - 0.25));
            const percent = button("100%", t("resetZoom"), () => setZoom(1));
            if (window.innerWidth < 430) percent.style.display = "none"; // leaves room for the file name
            button(icon("plus"), t("zoomIn"), () => setZoom(zoom + 0.25));
            if (EDITABLE.test(name) && editorAvailable(zam)) {
                button(icon("edit"), t("edit"), async () => {
                    const answer = await askToOpen(zam, { name, downloaded: await editorDownloaded(zam, name) });
                    if (answer !== "go" || !open || !tryClose()) return;
                    await openInEditor(zam, roomId, eventId, false);
                });
            }
            button(icon("jump"), t("goToMessage"), () => {
                if (tryClose()) zam.navigation.openRoom(roomId, { eventId });
            });
            button(icon("download"), t("download"), async () => {
                const { blob } = await getMedia(zam, roomId, eventId);
                const url = URL.createObjectURL(blob);
                Object.assign(document.createElement("a"), { href: url, download: name }).click();
                setTimeout(() => URL.revokeObjectURL(url), 60000);
            });
            closeButton = button(icon("close"), t("close"), tryClose);
            if (phone) main.append(closeButton);
            root.append(bar, box);
            el.append(root);
            screenRoot = root;
            if (window.visualViewport) {
                window.visualViewport.addEventListener("resize", onViewport);
                window.visualViewport.addEventListener("scroll", onViewport);
                onViewport();
            }

            // Two fingers zoom the document.
            let pinch = null;
            const gap = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
            box.style.touchAction = "pan-x pan-y";
            box.addEventListener("touchstart", (e) => {
                if (e.touches.length === 2) pinch = { gap: gap(e.touches) || 1, zoom };
            }, { passive: true });
            box.addEventListener("touchmove", (e) => {
                if (!pinch || e.touches.length !== 2) return;
                e.preventDefault();
                const [a, b] = e.touches;
                const view = box.getBoundingClientRect();
                const x = (a.clientX + b.clientX) / 2 - view.left, y = (a.clientY + b.clientY) / 2 - view.top;
                const before = zoom;
                setZoom((pinch.zoom * gap(e.touches)) / pinch.gap);
                // Keep what is under the fingers in place.
                box.scrollLeft = ((box.scrollLeft + x) * zoom) / before - x;
                box.scrollTop = ((box.scrollTop + y) * zoom) / before - y;
            }, { passive: false });
            box.addEventListener("touchend", (e) => e.touches.length < 2 && (pinch = null), { passive: true });

            (async () => {
                const { blob, mimetype } = await getMedia(zam, roomId, eventId);
                if (!open) return;
                const kind = kindOf(name, mimetype);
                if (!kind) throw new Error(t("cantPreview"));
                if (blob.size > MAX_BYTES) throw new Error(t("tooBigMb"));
                status.remove();
                if (kind === "text") {
                    const file = await readText(blob);
                    if (!open) return;
                    let note = file.converted && file.editable ? t("savedAsUtf8") : "";
                    if (blob.size > AUTO_TEXT) {
                        file.editable = false;
                        note = t("readOnlyLarge");
                    }
                    const code = renderEditor(zam, roomId, { name, mime: mimetype }, file, box, main, state, note);
                    area = code.el; // zoom scales the text and the numbers together
                    // Touch screens start at 16px, as Zam does: smaller makes iOS zoom in on typing.
                    if (window.matchMedia("(pointer: coarse)").matches) zoom = 16 / 13;
                    area.style.fontSize = 13 * zoom + "px";
                    // Line numbers on or off, remembered on this device.
                    {
                        const key = "es.victorewik.docspreview.numbers";
                        let on = true;
                        try { on = localStorage.getItem(key) !== "off"; } catch {}
                        const b = button(icon("numbers"), t("lineNumbers"), () => {
                            on = !on;
                            try { localStorage.setItem(key, on ? "on" : "off"); } catch {}
                            apply();
                        });
                        actions.insertBefore(b, pager.nextSibling);
                        const paint = () => (b.style.background = on ? "var(--zam-bg-selected,#dfe1e5)" : "transparent");
                        const apply = () => {
                            code.showNumbers(on);
                            b.setAttribute("aria-pressed", String(on));
                            paint();
                        };
                        b.onmouseenter = () => (b.style.background = "var(--zam-bg-hover,#eee)");
                        b.onmouseleave = paint;
                        apply();
                    }
                    const show = (n) => {
                        code.mark(n);
                        showPage(n);
                    };
                    enablePager(code.count(), (n) => code.goto(n, box));
                    pageInput.setAttribute("aria-label", t("goToLine"));
                    pager.title = t("line");
                    if (code.area) {
                        for (const t of ["keyup", "click"]) code.area.addEventListener(t, () => show(code.caretLine()));
                        code.area.addEventListener("input", () => {
                            max = code.count();
                            pageTotal.textContent = "/ " + max;
                            show(code.caretLine());
                        });
                    }
                    box.addEventListener("scroll", () => showPage(code.topLine(box)), { passive: true });
                    show(1);
                } else {
                    const host = make("div", "text-align:left;visibility:hidden");
                    const wrapper = scaler(host);
                    box.append(wrapper.outer);
                    const rendered = await renderDoc(blob, { name, kind }, host, { mini: false, scroller: box, alive: () => open });
                    destroy = () => { wrapper.dispose(); rendered.destroy(); };
                    if (!open) return destroy();
                    doc = rendered;
                    zoomer = wrapper;
                    // 100% = page fitted to width (never above its real size).
                    fit = Math.min(1, (box.clientWidth - 12) / doc.width);
                    if (kind === "sheet") fit = Math.max(fit, 0.75); // readable; scrolls sideways
                    setZoom(1);
                    host.style.visibility = "";
                    enablePager(doc.total, (n) => {
                        const page = doc.pages()[Math.min(n, doc.pages().length) - 1];
                        box.scrollTop += pageTop(page) - box.getBoundingClientRect().top - 8;
                    });
                    trackPages(doc, box, showPage);
                }
            })().catch((e) => {
                if (!open) return;
                status.textContent = t("couldNotOpen", { error: e?.message || e });
                box.prepend(status);
            });
            return () => root.remove();
        },
    });
}

let stopRows = null;

/**
 * Attaches a card to each message row as soon as the row is inserted, before
 * the browser paints. `dom.observe` alone is one frame late: Zam has already
 * measured the row without its card, and the timeline jumps when it grows.
 */
function watchRows(zam) {
    const attached = new Map(); // row -> cleanup
    const attach = (row) => {
        if (!attached.has(row)) attached.set(row, attachCard(zam, row));
    };
    const detach = (row) => {
        attached.get(row)?.();
        attached.delete(row);
    };
    const rows = new MutationObserver((records) => {
        let removed = false;
        for (const record of records) {
            removed ||= record.removedNodes.length > 0;
            for (const node of record.addedNodes) {
                if (node.nodeType !== 1 || !node.isConnected) continue;
                if (node.matches(ROW)) attach(node);
                else if (node.firstElementChild) node.querySelectorAll(ROW).forEach(attach);
            }
        }
        if (removed) for (const row of attached.keys()) if (!row.isConnected) detach(row);
    });
    rows.observe(document.body, { childList: true, subtree: true });
    zam.dom.observe(ROW, {
        added: (row) => {
            attach(row);
            return () => detach(row);
        },
    });
    stopRows = () => {
        rows.disconnect();
        for (const row of [...attached.keys()]) detach(row);
        for (const view of kept.values()) view.destroy();
        kept.clear();
    };
}

export function onload(zam) {
    zam.messages.addAction({
        id: "vista-previa",
        label: t("preview"),
        when: ({ roomId, eventId }) => !!fileInfo(zam, roomId, eventId),
        onSelect: ({ roomId, eventId }) => {
            openDocument(zam, roomId, eventId);
        },
    });
    watchRows(zam);
}

export function onunload() {
    closeCurrent?.();
    closeCurrent = null;
    cache.clear();
    stopRows?.();
    stopRows = null;
}

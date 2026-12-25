// Formatted ODF: styles, numbering, bold, margins, tables, images and notes.
// Only allow-listed CSS properties are copied; text goes in through textContent/createTextNode.
import JSZip from "jszip";

const CSS = {
    "fo:font-size": "font-size", "fo:font-weight": "font-weight", "fo:font-style": "font-style",
    "fo:color": "color", "fo:background-color": "background-color", "fo:text-align": "text-align",
    "fo:margin-left": "margin-left", "fo:margin-right": "margin-right", "fo:margin-top": "margin-top",
    "fo:margin-bottom": "margin-bottom", "fo:text-indent": "text-indent", "fo:line-height": "line-height",
    "fo:text-transform": "text-transform", "fo:font-variant": "font-variant",
};
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
const xmlOf = (t) => new DOMParser().parseFromString(t, "application/xml");
const all = (node, name) => (node ? [...node.getElementsByTagName(name)] : []);

function roman(n) {
    let out = "";
    for (const [v, s] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]]) {
        while (n >= v) { out += s; n -= v; }
    }
    return out;
}
const format = (n, f) => f === "i" ? roman(n) : f === "I" ? roman(n).toUpperCase() : f === "a" ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : f === "A" ? String.fromCharCode(64 + ((n - 1) % 26) + 1) : f === "" ? "" : String(n);

export async function odtPage(blob, name) {
    const flat = /\.fod[tpg]$/i.test(name);
    const zip = flat ? null : await JSZip.loadAsync(await blob.arrayBuffer());
    const read = async (p) => { const f = zip.file(p); return f ? xmlOf(await f.async("string")) : null; };
    const content = flat ? xmlOf(await blob.text()) : await read("content.xml");
    const common = flat ? content : await read("styles.xml");
    const docs = flat ? [content] : [common, content].filter(Boolean);

    const styles = new Map(), defaults = new Map(), lists = new Map(), fonts = new Map();
    for (const d of docs) {
        for (const f of all(d, "style:font-face")) fonts.set(f.getAttribute("style:name"), f.getAttribute("svg:font-family"));
        for (const s of all(d, "style:style")) styles.set(s.getAttribute("style:family") + "/" + s.getAttribute("style:name"), s);
        for (const s of all(d, "style:default-style")) defaults.set(s.getAttribute("style:family"), s);
        for (const s of all(d, "text:list-style")) lists.set(s.getAttribute("style:name"), s);
        for (const s of all(d, "text:outline-style")) lists.set("__outline", s);
    }

    function props(el, style) {
        if (!style) return;
        for (const group of style.children) {
            for (const a of group.attributes) {
                if (CSS[a.name]) el.style.setProperty(CSS[a.name], a.value);
                else if (a.name === "style:font-name" || a.name === "fo:font-family") {
                    const family = String(fonts.get(a.value) || a.value).replace(/['"\\;{}]/g, "");
                    const generic = /times|serif|garamond|georgia|cambria/i.test(family) && !/sans/i.test(family) ? "serif" : "sans-serif";
                    el.style.fontFamily = `"${family}", ${generic}`;
                } else if (a.name === "style:text-underline-style" && a.value !== "none") el.style.textDecoration = "underline";
                else if (a.name === "style:text-position" && a.value.startsWith("super")) el.style.verticalAlign = "super";
                else if (a.name === "style:text-position" && a.value.startsWith("sub")) el.style.verticalAlign = "sub";
            }
        }
    }
    function apply(el, family, styleName, seen = new Set()) {
        const s = styles.get(family + "/" + styleName);
        if (!s || seen.has(styleName)) return;
        seen.add(styleName);
        const parent = s.getAttribute("style:parent-style-name");
        if (parent) apply(el, family, parent, seen);
        props(el, s);
    }
    const inherited = (styleName, attr) => {
        for (let i = 0; styleName && i < 20; i++) {
            const s = styles.get("paragraph/" + styleName);
            if (!s) return null;
            if (s.hasAttribute(attr)) return s.getAttribute(attr);
            styleName = s.getAttribute("style:parent-style-name");
        }
        return null;
    };

    const counters = new Map();
    function label(listName, level) {
        const def = lists.get(listName);
        const lv = def && [...def.children].find((c) => Number(c.getAttribute("text:level")) === level);
        if (!lv) return null;
        const c = counters.get(listName) || counters.set(listName, []).get(listName);
        const startOf = (i) => Number([...def.children].find((x) => Number(x.getAttribute("text:level")) === i)?.getAttribute("text:start-value") || 1);
        let text;
        if (lv.localName === "list-level-style-bullet") text = "•";
        else {
            const fmt = lv.getAttribute("style:num-format") || "";
            c[level - 1] = c[level - 1] === undefined ? startOf(level) : c[level - 1] + 1;
            c.length = level; // deeper levels start over
            const shown = Math.min(Number(lv.getAttribute("text:display-levels")) || 1, level);
            const parts = [];
            for (let i = level - shown + 1; i <= level; i++) {
                const f = [...def.children].find((x) => Number(x.getAttribute("text:level")) === i)?.getAttribute("style:num-format") || "";
                parts.push(format(c[i - 1] ?? startOf(i), f));
            }
            if (!fmt) return null;
            text = (lv.getAttribute("style:num-prefix") || "") + parts.join(".") + (lv.getAttribute("style:num-suffix") || "");
        }
        const align = lv.getElementsByTagName("style:list-level-label-alignment")[0];
        return { text, textStyle: lv.getAttribute("text:style-name"), left: align?.getAttribute("fo:margin-left"), indent: align?.getAttribute("fo:text-indent") };
    }

    const notes = [];
    async function inline(node, into) {
        for (const c of node.childNodes) {
            if (c.nodeType === 3) into.append(c.nodeValue);
            else if (c.nodeName === "text:s") into.append(" ".repeat(Math.min(Number(c.getAttribute("text:c")) || 1, 100)));
            else if (c.nodeName === "text:tab") into.append("\t");
            else if (c.nodeName === "text:line-break") into.append("\n");
            else if (c.nodeName === "text:span" || c.nodeName === "text:a") {
                const span = document.createElement("span");
                if (c.nodeName === "text:a") span.style.cssText = "color:#0563c1;text-decoration:underline";
                apply(span, "text", c.getAttribute("text:style-name"));
                await inline(c, span);
                into.append(span);
            } else if (c.nodeName === "text:note") {
                const sup = document.createElement("sup");
                sup.textContent = c.getElementsByTagName("text:note-citation")[0]?.textContent || "*";
                into.append(sup);
                notes.push([sup.textContent, c.getElementsByTagName("text:note-body")[0]]);
            } else if (c.nodeName === "draw:frame") {
                const href = c.getElementsByTagName("draw:image")[0]?.getAttribute("xlink:href")?.replace(/^(\.\/|#)/, "");
                const type = href && MIME[href.split(".").pop().toLowerCase()];
                const file = type && zip?.file(href);
                if (file) {
                    const img = document.createElement("img");
                    img.src = `data:${type};base64,${await file.async("base64")}`;
                    img.style.cssText = "max-width:100%;height:auto;vertical-align:middle";
                    const width = c.getAttribute("svg:width");
                    if (width) img.style.width = width;
                    into.append(img);
                } else {
                    const box = c.getElementsByTagName("draw:text-box")[0];
                    if (box) await walk(box, into);
                    else await inline(c, into);
                }
            } else if (c.nodeName !== "office:annotation") await inline(c, into);
        }
    }

    let count = 0;
    async function paragraph(el, into, list) {
        if (++count > 5000) return;
        const styleName = el.getAttribute("text:style-name");
        const p = document.createElement("div");
        p.style.cssText = "margin:0;white-space:pre-wrap;tab-size:4;min-height:1.2em";
        apply(p, "paragraph", styleName);
        let mark = null;
        if (list) mark = label(list.name || inherited(styleName, "style:list-style-name"), list.level);
        else if (el.nodeName === "text:h") mark = label(inherited(styleName, "style:list-style-name") || "__outline", Number(el.getAttribute("text:outline-level")) || 1);
        if (mark) {
            if (mark.left) p.style.marginLeft = mark.left;
            if (mark.indent) p.style.textIndent = mark.indent;
            const m = document.createElement("span");
            m.textContent = mark.text;
            apply(m, "text", mark.textStyle);
            // The label fills the hanging indent so the text stays aligned.
            m.style.cssText += ";display:inline-block;text-indent:0;padding-right:.3em;min-width:" + (mark.indent?.startsWith("-") ? mark.indent.slice(1) : "1.5em");
            p.append(m);
        }
        await inline(el, p);
        const own = styles.get("paragraph/" + styleName);
        if (inherited(styleName, "fo:break-before") === "page" || own?.getAttribute("style:master-page-name")) into.append(document.createElement("hr"));
        into.append(p);
        if (inherited(styleName, "fo:break-after") === "page") into.append(document.createElement("hr"));
    }

    async function walk(node, into, list) {
        for (const el of node.children) {
            if (count > 5000) return;
            const n = el.nodeName;
            if (n === "text:p" || n === "text:h") await paragraph(el, into, list);
            else if (n === "text:list" || n === "text:ordered-list" || n === "text:unordered-list") {
                await walk(el, into, { name: el.getAttribute("text:style-name") || list?.name, level: (list?.level || 0) + 1 });
            } else if (n === "table:table") {
                const table = document.createElement("table");
                table.style.cssText = "border-collapse:collapse;width:100%;margin:6px 0";
                for (const row of all(el, "table:table-row")) {
                    const tr = table.insertRow();
                    for (const cell of row.children) {
                        if (cell.nodeName !== "table:table-cell") continue;
                        const td = tr.insertCell();
                        td.style.cssText = "border:1px solid #999;padding:3px 6px;vertical-align:top";
                        td.colSpan = Number(cell.getAttribute("table:number-columns-spanned")) || 1;
                        td.rowSpan = Number(cell.getAttribute("table:number-rows-spanned")) || 1;
                        await walk(cell, td);
                    }
                }
                into.append(table);
            } else if (n === "draw:frame") await inline({ childNodes: [el] }, into);
            else if (n === "draw:image") await inline({ childNodes: [{ nodeName: "draw:frame", getElementsByTagName: (t) => (t === "draw:image" ? [el] : []), getAttribute: () => null, childNodes: [] }] }, into);
            else if (n === "draw:page") {
                const slide = document.createElement("div");
                slide.className = "vp-slide";
                await walk(el, slide);
                into.append(slide, document.createElement("hr"));
            } else if (n === "presentation:notes") continue;
            else if (n !== "text:tracked-changes") await walk(el, into, list);
        }
    }

    const page = document.createElement("div");
    page.style.cssText = "box-sizing:border-box;max-width:800px;margin:8px auto;padding:clamp(20px,8%,76px);background:#fff;color:#000;text-align:left;overflow-wrap:anywhere;font:12pt/1.25 'Liberation Serif','Times New Roman',serif";
    props(page, defaults.get("paragraph"));

    // Page size and margins from the document (A4 if missing).
    const px = (v, d) => {
        const m = /^([\d.]+)(cm|mm|in|pt|px)$/.exec(v || "");
        return m ? Number(m[1]) * { cm: 37.8, mm: 3.78, in: 96, pt: 1.333, px: 1 }[m[2]] : d;
    };
    const master = docs.flatMap((d) => all(d, "style:master-page")).find((m) => m.getAttribute("style:name") === "Standard") || docs.flatMap((d) => all(d, "style:master-page"))[0];
    const layout = docs.flatMap((d) => all(d, "style:page-layout")).find((l) => l.getAttribute("style:name") === master?.getAttribute("style:page-layout-name"));
    const lp = layout?.getElementsByTagName("style:page-layout-properties")[0];
    const get = (a, d) => px(lp?.getAttribute(a) || lp?.getAttribute("fo:margin"), d);
    const paperSize = {
        width: Math.round(px(lp?.getAttribute("fo:page-width"), 794)),
        height: Math.round(px(lp?.getAttribute("fo:page-height"), 1123)),
        padding: `${get("fo:margin-top", 76)}px ${get("fo:margin-right", 76)}px ${get("fo:margin-bottom", 76)}px ${get("fo:margin-left", 76)}px`,
    };
    const body = content.getElementsByTagName("office:body")[0];
    if (body) await walk(body, page);
    else {
        // Formulas (.odf): show the formula text.
        page.textContent = content.getElementsByTagName("annotation")[0]?.textContent || content.documentElement.textContent;
    }
    if (notes.length) {
        page.append(document.createElement("hr"));
        for (let i = 0; i < notes.length && i < 500; i++) {
            const [mark, body] = notes[i];
            const div = document.createElement("div");
            div.style.fontSize = "10pt";
            div.append(mark + " ");
            if (body) await walk(body, div);
            page.append(div);
        }
    }
    page.paper = paperSize;
    return page;
}

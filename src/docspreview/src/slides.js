// Draws .pptx and .odp slides as positioned boxes: backgrounds, pictures, text
// and tables where the file puts them. An approximation (no charts, effects or
// animations). Everything is built with createElement and textContent: the file
// may come from anyone.
import JSZip from "jszip";

const WIDTH = 960;
const MAX_SHAPES = 400; // per slide
const xmlOf = (text) =>
    new DOMParser().parseFromString(text, "application/xml");
const tags = (node, name) => [...(node?.getElementsByTagName(name) || [])];
const kid = (node, ...path) =>
    path.reduce(
        (n, name) => n && [...n.children].find((c) => c.nodeName === name),
        node,
    );
const attr = (node, name) => node?.getAttribute(name) ?? null;
const MIME = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    bmp: "image/bmp",
};

const make = (tag, css) => {
    const el = document.createElement(tag);
    if (css) el.style.cssText = css;
    return el;
};

function reader(zip) {
    const xml = new Map(),
        images = new Map();
    return {
        async xml(path) {
            if (!xml.has(path))
                xml.set(
                    path,
                    zip.file(path)
                        ? xmlOf(await zip.file(path).async("string"))
                        : null,
                );
            return xml.get(path);
        },
        async image(path) {
            const type = MIME[path.split(".").pop().toLowerCase()];
            const file = type && zip.file(path);
            if (!file) return null;
            if (!images.has(path))
                images.set(
                    path,
                    `data:${type};base64,${await file.async("base64")}`,
                );
            return images.get(path);
        },
    };
}

function slideBox(height) {
    const el = make(
        "div",
        `position:relative;overflow:hidden;width:${WIDTH}px;height:${height}px;background:#fff;color:#000;text-align:left;font-family:Calibri,Carlito,Arial,sans-serif;line-height:1.15`,
    );
    el.className = "vp-page";
    el.style.margin = "0 0 14px";
    return el;
}

const place = (el, b) => {
    Object.assign(el.style, {
        position: "absolute",
        left: b.x + "px",
        top: b.y + "px",
        width: b.w + "px",
        height: b.h + "px",
        boxSizing: "border-box",
    });
    const turns = [
        b.rot ? `rotate(${b.rot}deg)` : "",
        b.flipH ? "scaleX(-1)" : "",
        b.flipV ? "scaleY(-1)" : "",
    ]
        .join(" ")
        .trim();
    if (turns) el.style.transform = turns;
    return el;
};

/** A picture filling its box; `crop` are fractions cut from each side. */
function picture(src, box, crop = {}) {
    const holder = place(make("div", "overflow:hidden"), box);
    const { l = 0, t = 0, r = 0, b = 0 } = crop;
    const w = 1 - l - r,
        h = 1 - t - b;
    const img = make("img", "position:absolute;max-width:none");
    img.alt = "";
    img.src = src;
    Object.assign(img.style, {
        width: 100 / (w || 1) + "%",
        height: 100 / (h || 1) + "%",
        left: (-l / (w || 1)) * 100 + "%",
        top: (-t / (h || 1)) * 100 + "%",
    });
    holder.append(img);
    return holder;
}

// ---------------------------------------------------------------- PowerPoint

const resolve = (from, target) => {
    if (target.startsWith("/")) return target.slice(1);
    const parts = from.split("/").slice(0, -1);
    for (const p of target.split("/"))
        p === ".." ? parts.pop() : p !== "." && parts.push(p);
    return parts.join("/");
};

async function relations(zip, path) {
    const file = path.replace(/([^/]+)$/, "_rels/$1.rels");
    const map = new Map();
    for (const r of tags(await zip.xml(file), "Relationship"))
        if (r.getAttribute("TargetMode") !== "External")
            map.set(r.getAttribute("Id"), {
                type: r.getAttribute("Type").split("/").pop(),
                path: resolve(path, r.getAttribute("Target")),
            });
    return map;
}
const related = (map, type) =>
    [...map.values()].find((r) => r.type === type)?.path;

async function part(zip, path) {
    if (!path) return null;
    const xml = await zip.xml(path);
    return xml && { path, xml, rels: await relations(zip, path) };
}

function hslShift(hex, mod, off) {
    let [r, g, b] = [0, 2, 4].map(
        (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
    );
    const max = Math.max(r, g, b),
        min = Math.min(r, g, b),
        d = max - min;
    const l = (max + min) / 2;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const h = !d
        ? 0
        : max === r
          ? ((g - b) / d + 6) % 6
          : max === g
            ? (b - r) / d + 2
            : (r - g) / d + 4;
    return `hsl(${h * 60} ${s * 100}% ${Math.max(0, Math.min(1, l * mod + off)) * 100}%)`;
}

/** The CSS colour of a node holding srgbClr, schemeClr, sysClr or prstClr. */
function color(node, theme) {
    const c = node && [...node.children].find((n) => /Clr$/.test(n.nodeName));
    if (!c) return null;
    let hex = c.nodeName === "a:sysClr" ? attr(c, "lastClr") : attr(c, "val");
    if (c.nodeName === "a:prstClr")
        hex = {
            black: "000000",
            white: "FFFFFF",
            red: "FF0000",
            green: "008000",
            blue: "0000FF",
            yellow: "FFFF00",
            gray: "808080",
        }[hex];
    if (c.nodeName === "a:schemeClr")
        hex =
            theme.colors[
                { tx1: "dk1", bg1: "lt1", tx2: "dk2", bg2: "lt2" }[hex] || hex
            ];
    if (!/^[0-9a-f]{6}$/i.test(hex || "")) return null;
    const num = (name, fallback) =>
        Number(attr(kid(c, name), "val") ?? fallback) / 100000;
    const out =
        kid(c, "a:lumMod") || kid(c, "a:lumOff")
            ? hslShift(hex, num("a:lumMod", 100000), num("a:lumOff", 0))
            : "#" + hex;
    const alpha = num("a:alpha", 100000);
    return alpha < 1
        ? `color-mix(in srgb, ${out} ${alpha * 100}%, transparent)`
        : out;
}

/** solidFill, gradFill or noFill of `props`: a CSS background, "" for none, null if unsaid. */
function fill(props, theme) {
    if (!props) return null;
    if (kid(props, "a:noFill")) return "";
    const solid = kid(props, "a:solidFill");
    if (solid) return color(solid, theme);
    const stops = tags(kid(props, "a:gradFill"), "a:gs")
        .map((g) => color(g, theme))
        .filter(Boolean);
    if (stops.length > 1) return `linear-gradient(${stops.join(",")})`;
    return stops[0] || null;
}

async function themeOf(zip, master) {
    const theme = await part(zip, master && related(master.rels, "theme"));
    const colors = {};
    for (const c of kid(tags(theme?.xml, "a:clrScheme")[0])?.children || []) {
        const v = c.firstElementChild;
        colors[c.nodeName.slice(2)] = attr(v, "lastClr") || attr(v, "val");
    }
    const font = (name) =>
        attr(kid(tags(theme?.xml, name)[0], "a:latin"), "typeface");
    return { colors, major: font("a:majorFont"), minor: font("a:minorFont") };
}

const placeholder = (shape) => tags(shape, "p:ph")[0] || null;
/** The shape of a layout or master that a placeholder takes its looks from. */
function ancestor(file, ph) {
    if (!file || !ph) return null;
    const type = attr(ph, "type") || "body",
        idx = attr(ph, "idx");
    const all = tags(file.xml, "p:sp").filter(placeholder);
    const same = (t) =>
        t === type ||
        (t === "title" && type === "ctrTitle") ||
        (t === "body" && (type === "subTitle" || type === "obj"));
    return (
        all.find((s) => idx !== null && attr(placeholder(s), "idx") === idx) ||
        all.find((s) => same(attr(placeholder(s), "type") || "body")) ||
        null
    );
}

function boxOf(xfrm, scale, group) {
    const off = kid(xfrm, "a:off"),
        ext = kid(xfrm, "a:ext");
    if (!off || !ext) return null;
    let x = Number(attr(off, "x")),
        y = Number(attr(off, "y")),
        w = Number(attr(ext, "cx")),
        h = Number(attr(ext, "cy"));
    if (group)
        [x, y, w, h] = [
            group.x + (x - group.cx) * group.sx,
            group.y + (y - group.cy) * group.sy,
            w * group.sx,
            h * group.sy,
        ];
    return {
        x: x * scale,
        y: y * scale,
        w: w * scale,
        h: h * scale,
        rot: Number(attr(xfrm, "rot") || 0) / 60000,
        flipH: attr(xfrm, "flipH") === "1",
        flipV: attr(xfrm, "flipV") === "1",
        emu: [x, y, w, h],
    };
}

/**
 * The paragraphs of a text body. `looks` are the list styles it inherits from,
 * nearest first: each one holds a:lvlNpPr nodes.
 */
function paragraphs(txBody, looks, ctx, base) {
    const { theme, scale } = ctx;
    const out = make("div");
    const fit =
        Number(attr(tags(txBody, "a:normAutofit")[0], "fontScale") || 100000) /
        100000;
    const numbers = [];
    for (const p of [...(txBody?.children || [])].filter(
        (c) => c.nodeName === "a:p",
    )) {
        const pPr = kid(p, "a:pPr");
        const level = Number(attr(pPr, "lvl") || 0);
        const chain = [
            pPr,
            ...looks.map((l) => kid(l, `a:lvl${level + 1}pPr`)),
        ].filter(Boolean);
        const pick = (get) => {
            for (const node of chain) {
                const v = get(node);
                if (v !== null && v !== undefined) return v;
            }
            return null;
        };
        const style = (rPr) => {
            const all = [rPr, ...chain.map((c) => kid(c, "a:defRPr"))].filter(
                Boolean,
            );
            const first = (get) =>
                all.map(get).find((v) => v !== null && v !== undefined) ?? null;
            const face =
                first((r) => attr(kid(r, "a:latin"), "typeface")) || base.font;
            return {
                size:
                    (Number(first((r) => attr(r, "sz")) || base.size || 1800) /
                        100) *
                    12700 *
                    scale *
                    fit,
                color:
                    first((r) => color(kid(r, "a:solidFill"), theme)) ||
                    base.color,
                bold: first((r) => attr(r, "b")) === "1",
                italic: first((r) => attr(r, "i")) === "1",
                underline: !["none", null].includes(first((r) => attr(r, "u"))),
                font: face?.startsWith("+mj")
                    ? theme.major
                    : face?.startsWith("+mn")
                      ? theme.minor
                      : face,
            };
        };
        const line = make(
            "div",
            "white-space:pre-wrap;overflow-wrap:anywhere;margin:0",
        );
        line.style.textAlign =
            { ctr: "center", r: "right", just: "justify" }[
                pick((n) => attr(n, "algn"))
            ] || "left";
        const spacing = pick((n) => attr(kid(n, "a:lnSpc", "a:spcPct"), "val"));
        if (spacing)
            line.style.lineHeight = String((Number(spacing) / 100000) * 1.15);
        const before = pick((n) => attr(kid(n, "a:spcBef", "a:spcPts"), "val"));
        if (before)
            line.style.paddingTop =
                (Number(before) / 100) * 12700 * scale * fit + "px";
        const margin = Number(pick((n) => attr(n, "marL")) || 0) * scale;
        const indent = Number(pick((n) => attr(n, "indent")) || 0) * scale;
        line.style.paddingLeft = margin + "px";
        line.style.textIndent = indent + "px";
        for (const node of p.children) {
            if (node.nodeName === "a:br") line.append(make("br"));
            if (node.nodeName !== "a:r" && node.nodeName !== "a:fld") continue;
            const s = style(kid(node, "a:rPr"));
            const span = make("span");
            span.textContent = kid(node, "a:t")?.textContent || "";
            Object.assign(span.style, {
                fontSize: s.size + "px",
                color: s.color || "",
                fontWeight: s.bold ? "700" : "400",
                fontStyle: s.italic ? "italic" : "",
                textDecoration: s.underline ? "underline" : "",
            });
            if (s.font)
                span.style.fontFamily = `"${s.font.replace(/["\\;]/g, "")}", Carlito, Arial, sans-serif`;
            line.append(span);
        }
        const end = style(kid(p, "a:endParaRPr"));
        line.style.fontSize =
            (line.querySelector("span")
                ? parseFloat(line.querySelector("span").style.fontSize)
                : end.size) + "px";
        if (!line.textContent) line.append(make("br"));
        else {
            const kind = chain
                .map((n) =>
                    [...n.children].find((c) =>
                        /^a:bu(None|Char|AutoNum|Blip)$/.test(c.nodeName),
                    ),
                )
                .find(Boolean);
            if (kind && kind.nodeName !== "a:buNone") {
                numbers[level] = (numbers[level] || 0) + 1;
                const mark = make("span", "display:inline-block;text-indent:0");
                mark.textContent =
                    kind.nodeName === "a:buAutoNum"
                        ? numbers[level] + "."
                        : attr(kind, "char") || "•";
                mark.style.minWidth =
                    Math.max(-indent, parseFloat(line.style.fontSize)) + "px";
                mark.style.color =
                    line.querySelector("span")?.style.color || "";
                line.prepend(mark);
            }
        }
        out.append(line);
    }
    return out;
}

async function background(zip, files, ctx) {
    for (const file of files) {
        const bg = tags(file?.xml, "p:bg")[0];
        if (!bg) continue;
        const props = kid(bg, "p:bgPr");
        const embed = attr(tags(props, "a:blip")[0], "r:embed");
        const image =
            embed && (await zip.image(file.rels.get(embed)?.path || ""));
        if (image) return { image };
        const css =
            fill(props, ctx.theme) || color(kid(bg, "p:bgRef"), ctx.theme);
        if (css) return { css };
    }
    return {};
}

/** Draws the shapes of one part (slide, layout or master) into `into`. */
async function shapes(zip, file, tree, into, ctx, inherit, group) {
    for (const shape of tree?.children || []) {
        if (ctx.count++ > MAX_SHAPES) return;
        const name = shape.nodeName;
        const ph =
            name === "p:sp" || name === "p:pic" ? placeholder(shape) : null;
        // A layout's and a master's placeholders are only templates.
        if (ph && !inherit) continue;
        const fromLayout = ancestor(inherit?.layout, ph);
        const fromMaster = ancestor(
            inherit?.master,
            fromLayout ? placeholder(fromLayout) || ph : ph,
        );
        const chain = [shape, fromLayout, fromMaster].filter(Boolean);
        if (name === "p:grpSp") {
            const xfrm = kid(shape, "p:grpSpPr", "a:xfrm");
            const box = boxOf(xfrm, ctx.scale, group);
            const off = kid(xfrm, "a:chOff"),
                ext = kid(xfrm, "a:chExt");
            const inner = box &&
                off &&
                ext && {
                    x: box.emu[0],
                    y: box.emu[1],
                    cx: Number(attr(off, "x")),
                    cy: Number(attr(off, "y")),
                    sx: box.emu[2] / (Number(attr(ext, "cx")) || 1),
                    sy: box.emu[3] / (Number(attr(ext, "cy")) || 1),
                };
            await shapes(zip, file, shape, into, ctx, inherit, inner || group);
        } else if (name === "mc:AlternateContent") {
            await shapes(
                zip,
                file,
                kid(shape, "mc:Fallback") || kid(shape, "mc:Choice"),
                into,
                ctx,
                inherit,
                group,
            );
        } else if (name === "p:pic") {
            const box = chain
                .map((s) => boxOf(kid(s, "p:spPr", "a:xfrm"), ctx.scale, group))
                .find(Boolean);
            const blip = tags(shape, "a:blip")[0];
            const image = await zip.image(
                file.rels.get(attr(blip, "r:embed"))?.path || "",
            );
            if (!box || !image) continue;
            const src = tags(shape, "a:srcRect")[0];
            const part = (side) => Number(attr(src, side) || 0) / 100000;
            into.append(
                picture(image, box, {
                    l: part("l"),
                    t: part("t"),
                    r: part("r"),
                    b: part("b"),
                }),
            );
        } else if (name === "p:graphicFrame") {
            const box = boxOf(kid(shape, "p:xfrm"), ctx.scale, group);
            const tbl = tags(shape, "a:tbl")[0];
            if (!box || !tbl) continue;
            const table = make(
                "table",
                "border-collapse:collapse;table-layout:fixed",
            );
            place(table, box);
            table.style.height = "auto";
            const cols = tags(tbl, "a:gridCol");
            const group_ = make("colgroup");
            for (const c of cols)
                group_.append(
                    make("col", `width:${Number(attr(c, "w")) * ctx.scale}px`),
                );
            table.append(group_);
            for (const row of tags(tbl, "a:tr").slice(0, 60)) {
                const tr = table.insertRow();
                tr.style.height = Number(attr(row, "h")) * ctx.scale + "px";
                for (const cell of [...row.children].filter(
                    (c) => c.nodeName === "a:tc",
                )) {
                    if (attr(cell, "hMerge") || attr(cell, "vMerge")) continue;
                    const td = tr.insertCell();
                    td.colSpan = Number(attr(cell, "gridSpan")) || 1;
                    td.rowSpan = Number(attr(cell, "rowSpan")) || 1;
                    td.style.cssText =
                        "border:1px solid #999;padding:3px 6px;vertical-align:top";
                    td.style.background =
                        fill(kid(cell, "a:tcPr"), ctx.theme) || "";
                    td.append(
                        paragraphs(
                            kid(cell, "a:txBody"),
                            ctx.looks.other,
                            ctx,
                            { size: 1400, font: ctx.theme.minor },
                        ),
                    );
                }
            }
            into.append(table);
        } else if (name === "p:sp" || name === "p:cxnSp") {
            const box = chain
                .map((s) => boxOf(kid(s, "p:spPr", "a:xfrm"), ctx.scale, group))
                .find(Boolean);
            if (!box) continue;
            const props = chain.map((s) => kid(s, "p:spPr")).filter(Boolean);
            const ref = kid(shape, "p:style");
            let back = props
                .map((p) => fill(p, ctx.theme))
                .find((v) => v !== null);
            if (back === undefined && attr(kid(ref, "a:fillRef"), "idx") > 0)
                back = color(kid(ref, "a:fillRef"), ctx.theme);
            const ln = props.map((p) => kid(p, "a:ln")).find(Boolean);
            const stroke = ln
                ? kid(ln, "a:noFill")
                    ? null
                    : fill(ln, ctx.theme)
                : attr(kid(ref, "a:lnRef"), "idx") > 0
                  ? color(kid(ref, "a:lnRef"), ctx.theme)
                  : null;
            const geometry = attr(
                props.map((p) => kid(p, "a:prstGeom")).find(Boolean),
                "prst",
            );
            const el = place(make("div"), box);
            const weight = Math.max(
                1,
                Number(attr(ln, "w") || 9525) * ctx.scale,
            );
            if (name === "p:cxnSp" || geometry === "line") {
                if (stroke)
                    el.style[box.h > box.w ? "borderLeft" : "borderTop"] =
                        `${weight}px solid ${stroke}`;
            } else {
                if (back) el.style.background = back;
                if (stroke) el.style.border = `${weight}px solid ${stroke}`;
                if (geometry === "ellipse") el.style.borderRadius = "50%";
                if (geometry === "roundRect")
                    el.style.borderRadius =
                        Math.min(box.w, box.h) * 0.16 + "px";
            }
            into.append(el);
            const txBody = kid(shape, "p:txBody");
            if (!txBody?.textContent.trim()) continue;
            const type = attr(ph, "type") || (ph ? "body" : null);
            const title = type === "title" || type === "ctrTitle";
            const looks = [
                ...chain.map((s) => kid(s, "p:txBody", "a:lstStyle")),
                ...(title
                    ? ctx.looks.title
                    : type === "body" || type === "subTitle" || type === "obj"
                      ? ctx.looks.body
                      : ctx.looks.other),
            ].filter(Boolean);
            const bodies = chain
                .map((s) => kid(s, "p:txBody", "a:bodyPr"))
                .filter(Boolean);
            const bodyAttr = (n) =>
                bodies.map((b) => attr(b, n)).find((v) => v !== null) ?? null;
            const inset = (n, fallback) =>
                Number(bodyAttr(n) ?? fallback) * ctx.scale + "px";
            const text = place(
                make("div", "display:flex;flex-direction:column"),
                { ...box, flipH: false, flipV: false },
            );
            text.style.justifyContent =
                { ctr: "center", b: "flex-end" }[bodyAttr("anchor")] ||
                "flex-start";
            text.style.padding = `${inset("tIns", 45720)} ${inset("rIns", 91440)} ${inset("bIns", 45720)} ${inset("lIns", 91440)}`;
            text.append(
                paragraphs(txBody, looks, ctx, {
                    font: title ? ctx.theme.major : ctx.theme.minor,
                    color:
                        color(kid(ref, "a:fontRef"), ctx.theme) ||
                        "#" + (ctx.theme.colors.dk1 || "000000"),
                }),
            );
            into.append(text);
        }
    }
}

async function pptx(zip, limit) {
    const pres = await part(zip, "ppt/presentation.xml");
    if (!pres) throw new Error("not a presentation");
    const size = tags(pres.xml, "p:sldSz")[0];
    const cx = Number(attr(size, "cx")) || 12192000,
        cy = Number(attr(size, "cy")) || 6858000;
    const scale = WIDTH / cx;
    const paths = tags(pres.xml, "p:sldId")
        .map((s) => pres.rels.get(s.getAttribute("r:id"))?.path)
        .filter(Boolean);
    const pages = [];
    for (const path of paths.slice(0, limit)) {
        const slide = await part(zip, path);
        if (!slide || attr(slide.xml.documentElement, "show") === "0") continue;
        const layout = await part(zip, related(slide.rels, "slideLayout"));
        const master = await part(
            zip,
            layout && related(layout.rels, "slideMaster"),
        );
        const theme = await themeOf(zip, master);
        const styles = tags(master?.xml, "p:txStyles")[0];
        const looks = {
            title: [kid(styles, "p:titleStyle")],
            body: [kid(styles, "p:bodyStyle")],
            other: [
                kid(styles, "p:otherStyle"),
                tags(pres.xml, "p:defaultTextStyle")[0],
            ],
        };
        const ctx = { theme, scale, looks, count: 0 };
        const page = slideBox(Math.round(cy * scale));
        const bg = await background(zip, [slide, layout, master], ctx);
        if (bg.css) page.style.background = bg.css;
        if (bg.image)
            page.append(
                picture(bg.image, { x: 0, y: 0, w: WIDTH, h: cy * scale }),
            );
        const tree = (file) =>
            kid(file?.xml.documentElement, "p:cSld", "p:spTree");
        const shown = (file) =>
            attr(file?.xml.documentElement, "showMasterSp") !== "0";
        if (shown(slide) && shown(layout))
            await shapes(zip, master, tree(master), page, ctx, null);
        if (shown(slide))
            await shapes(zip, layout, tree(layout), page, ctx, null);
        await shapes(zip, slide, tree(slide), page, ctx, { layout, master });
        pages.push(page);
    }
    return { pages, total: paths.length };
}

// ---------------------------------------------------------------- OpenDocument

const UNITS = { cm: 37.7953, mm: 3.77953, in: 96, pt: 1.33333, px: 1 };
const length = (v) => {
    const m = /^(-?[\d.]+)(cm|mm|in|pt|px)$/.exec(v || "");
    return m ? Number(m[1]) * UNITS[m[2]] : null;
};

async function odp(zip, limit) {
    const content = await zip.xml("content.xml");
    const common = await zip.xml("styles.xml");
    const styles = new Map(),
        layouts = new Map(),
        masters = new Map(),
        images = new Map();
    for (const d of [common, content]) {
        for (const s of tags(d, "style:style"))
            styles.set(
                s.getAttribute("style:family") +
                    "/" +
                    s.getAttribute("style:name"),
                s,
            );
        for (const l of tags(d, "style:page-layout"))
            layouts.set(l.getAttribute("style:name"), l);
        for (const m of tags(d, "style:master-page"))
            masters.set(m.getAttribute("style:name"), m);
        for (const i of tags(d, "draw:fill-image"))
            images.set(
                i.getAttribute("draw:name"),
                i.getAttribute("xlink:href"),
            );
    }
    /** The property groups of a style and its parents, nearest first. */
    const groups = (family, name, seen = new Set()) => {
        const s = styles.get(family + "/" + name);
        if (!s || seen.has(name)) return [];
        seen.add(name);
        return [
            ...s.children,
            ...groups(family, s.getAttribute("style:parent-style-name"), seen),
        ];
    };
    const prop = (list, name) =>
        list.map((g) => g.getAttribute(name)).find((v) => v !== null) ?? null;
    const layoutOf = (master) =>
        tags(
            layouts.get(attr(master, "style:page-layout-name")),
            "style:page-layout-properties",
        )[0];
    const first = layoutOf(masters.values().next().value);
    const width = length(attr(first, "fo:page-width")) || 1058;
    const height = length(attr(first, "fo:page-height")) || 595;
    const scale = WIDTH / width;

    const paint = async (el, list) => {
        const kind = prop(list, "draw:fill");
        if (kind === "solid")
            el.style.backgroundColor = prop(list, "draw:fill-color") || "";
        else if (kind === "bitmap") {
            const href = images.get(prop(list, "draw:fill-image-name"));
            const image = href && (await zip.image(href.replace(/^\.\//, "")));
            if (image)
                Object.assign(el.style, {
                    backgroundImage: `url("${image}")`,
                    backgroundSize: "100% 100%",
                });
        }
    };
    const textStyle = (el, list) => {
        const size = prop(list, "fo:font-size");
        if (size?.endsWith("pt"))
            el.style.fontSize = parseFloat(size) * UNITS.pt * scale + "px";
        for (const [from, to] of [
            ["fo:color", "color"],
            ["fo:font-weight", "font-weight"],
            ["fo:font-style", "font-style"],
            ["fo:text-align", "text-align"],
            ["fo:font-family", "font-family"],
        ]) {
            const v = prop(list, from);
            if (v) el.style.setProperty(to, v);
        }
    };

    function text(node, into, outer) {
        for (const child of node.childNodes) {
            if (child.nodeType === 3) into.append(child.textContent);
            else if (child.nodeName === "text:s")
                into.append(
                    " ".repeat(
                        Math.min(Number(attr(child, "text:c")) || 1, 80),
                    ),
                );
            else if (child.nodeName === "text:tab") into.append("\t");
            else if (child.nodeName === "text:line-break")
                into.append(make("br"));
            else if (
                child.nodeName === "text:p" ||
                child.nodeName === "text:h"
            ) {
                const p = make(
                    "div",
                    "white-space:pre-wrap;overflow-wrap:anywhere;min-height:1em",
                );
                const name = attr(child, "text:style-name");
                textStyle(p, [...groups("paragraph", name), ...outer]);
                text(child, p, outer);
                into.append(p);
            } else if (child.nodeName === "text:span") {
                const span = make("span");
                textStyle(span, groups("text", attr(child, "text:style-name")));
                text(child, span, outer);
                into.append(span);
            } else if (child.nodeName === "text:list-item") {
                const item = make("div", "padding-left:1em;text-indent:-.8em");
                item.append("• ");
                text(child, item, outer);
                if (item.textContent.trim().length > 1) into.append(item);
            } else if (child.nodeType === 1) text(child, into, outer);
        }
    }

    async function draw(node, into, count, isMaster) {
        for (const el of node.children) {
            if (count.n++ > MAX_SHAPES) return;
            const name = el.nodeName;
            if (name === "draw:g") await draw(el, into, count, isMaster);
            if (!/^draw:(frame|rect|ellipse|custom-shape|line)$/.test(name))
                continue;
            // A master page's placeholders are only templates.
            if (isMaster && el.getAttribute("presentation:class")) continue;
            const family = el.hasAttribute("presentation:style-name")
                ? "presentation"
                : "graphic";
            const list = groups(
                family,
                attr(el, "presentation:style-name") ||
                    attr(el, "draw:style-name"),
            );
            if (name === "draw:line") {
                const [x1, y1, x2, y2] = [
                    "svg:x1",
                    "svg:y1",
                    "svg:x2",
                    "svg:y2",
                ].map((a) => (length(attr(el, a)) || 0) * scale);
                const line = make(
                    "div",
                    `position:absolute;left:${x1}px;top:${y1}px;width:${Math.hypot(x2 - x1, y2 - y1)}px;transform-origin:0 0;transform:rotate(${Math.atan2(y2 - y1, x2 - x1)}rad)`,
                );
                line.style.borderTop = `1px solid ${prop(list, "svg:stroke-color") || "#000"}`;
                into.append(line);
                continue;
            }
            const box = {
                x: (length(attr(el, "svg:x")) || 0) * scale,
                y: (length(attr(el, "svg:y")) || 0) * scale,
                w: (length(attr(el, "svg:width")) || 0) * scale,
                h: (length(attr(el, "svg:height")) || 0) * scale,
            };
            const turned =
                /rotate\s*\(([-\d.]+)\)[^)]*translate\s*\(([^\s,]+)[\s,]+([^)\s]+)\)/.exec(
                    attr(el, "draw:transform") || "",
                );
            if (turned)
                Object.assign(box, {
                    rot: (-Number(turned[1]) * 180) / Math.PI,
                    x: (length(turned[2]) || 0) * scale,
                    y: (length(turned[3]) || 0) * scale,
                });
            const image = kid(el, "draw:image");
            if (image) {
                const src = await zip.image(
                    (attr(image, "xlink:href") || "").replace(/^\.\//, ""),
                );
                if (src) {
                    const node = picture(src, box);
                    if (box.rot) node.style.transformOrigin = "0 0";
                    into.append(node);
                    continue;
                }
            }
            const shape = place(
                make(
                    "div",
                    "display:flex;flex-direction:column;padding:4px 8px",
                ),
                box,
            );
            if (box.rot) shape.style.transformOrigin = "0 0";
            await paint(shape, list);
            if (prop(list, "draw:stroke") === "solid")
                shape.style.border = `1px solid ${prop(list, "svg:stroke-color") || "#000"}`;
            if (name === "draw:ellipse") shape.style.borderRadius = "50%";
            shape.style.justifyContent =
                { middle: "center", bottom: "flex-end" }[
                    prop(list, "draw:textarea-vertical-align")
                ] || "flex-start";
            const body = make("div");
            const outer = [
                ...list,
                ...groups("paragraph", attr(el, "draw:text-style-name")),
            ];
            textStyle(body, outer);
            if (!body.style.fontSize)
                body.style.fontSize = 18 * UNITS.pt * scale + "px";
            const table = kid(el, "table:table");
            if (table) {
                const grid = make(
                    "table",
                    "border-collapse:collapse;width:100%",
                );
                for (const row of tags(table, "table:table-row").slice(0, 60)) {
                    const tr = grid.insertRow();
                    for (const cell of [...row.children].filter(
                        (c) => c.nodeName === "table:table-cell",
                    )) {
                        const td = tr.insertCell();
                        td.style.cssText =
                            "border:1px solid #999;padding:3px 6px;vertical-align:top";
                        text(cell, td, outer);
                    }
                }
                body.append(grid);
            } else text(kid(el, "draw:text-box") || el, body, outer);
            shape.append(body);
            into.append(shape);
        }
    }

    const all = tags(content, "draw:page");
    const pages = [];
    for (const source of all.slice(0, limit)) {
        const page = slideBox(Math.round(height * scale));
        const master = masters.get(attr(source, "draw:master-page-name"));
        const own = groups("drawing-page", attr(source, "draw:style-name"));
        const inherited = groups(
            "drawing-page",
            attr(master, "draw:style-name"),
        );
        await paint(page, prop(own, "draw:fill") ? own : inherited);
        if (master) await draw(master, page, { n: 0 }, true);
        await draw(source, page, { n: 0 }, false);
        pages.push(page);
    }
    return { pages, total: all.length };
}

/** {pages: [element], total} with at most `limit` pages, each 960px wide. */
export async function slidePages(name, blob, limit) {
    const zip = reader(await JSZip.loadAsync(await blob.arrayBuffer()));
    const out = /\.odp$/i.test(name)
        ? await odp(zip, limit)
        : await pptx(zip, limit);
    if (!out.pages.length) throw new Error("no slides");
    return { ...out, width: WIDTH };
}

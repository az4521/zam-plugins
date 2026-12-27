// Light readers for Office and LibreOffice: text, tables and images, not the layout.
// Everything is built with textContent: the file may come from anyone.
import JSZip from "jszip";
import * as XLSX from "@e965/xlsx";
import * as CFB from "cfb";
import { t } from "./strings.js";

export const SHEETS = /\.(xlsx|xlsm|xltx|xltm|xlsb|xlam|xls|xlt|xla|ods|ots|fods)$/i;
export const WORD = /\.(docx|docm|dotx|dotm)$/i;
export const OTHER = /\.(doc|dot|rtf|pptx|pptm|ppsx|ppsm|potx|potm|ppt|pps|pot)$/i;
// OpenDocument and old OpenOffice 1.x (.ods sheets are listed above).
export const ODF = /\.(odt|ott|fodt|odp|otp|fodp|odg|otg|fodg|odm|oth|odf|sxw|stw|sxc|stc|sxi|sti|sxd|std|sxg)$/i;

// A "block" is {h: heading} | {p: text} | {rows: [[cells]]} | {img: dataURL}
const MAX_BLOCKS = 4000;
const xmlOf = (text) => new DOMParser().parseFromString(text, "application/xml");
const tags = (node, name) => [...node.getElementsByTagName(name)];
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp" };

async function imageFrom(zip, path) {
    const type = MIME[path.split(".").pop().toLowerCase()];
    const file = type && zip.file(path);
    return file ? { img: `data:${type};base64,${await file.async("base64")}` } : null;
}

async function pptx(bytes) {
    const zip = await JSZip.loadAsync(bytes);
    const num = (p) => Number(p.match(/(\d+)\.xml$/)[1]);
    const rels = async (path) => {
        const f = zip.file(path);
        return f ? new Map(tags(xmlOf(await f.async("string")), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target")])) : new Map();
    };
    // Real slide order; otherwise by file number.
    const main = await rels("ppt/_rels/presentation.xml.rels");
    const pres = zip.file("ppt/presentation.xml");
    let slides = pres ? tags(xmlOf(await pres.async("string")), "p:sldId").map((s) => "ppt/" + String(main.get(s.getAttribute("r:id"))).replace(/^\/?(ppt\/)?/, "")).filter((p) => zip.file(p)) : [];
    if (!slides.length) slides = Object.keys(zip.files).filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p)).sort((a, b) => num(a) - num(b));
    const blocks = [];
    for (const [i, path] of slides.entries()) {
        if (blocks.length >= MAX_BLOCKS) break;
        blocks.push({ h: t("slide", { number: i + 1 }) });
        const xml = xmlOf(await zip.file(path).async("string"));
        for (const p of tags(xml, "a:p")) {
            const text = tags(p, "a:t").map((x) => x.textContent).join("");
            if (text.trim()) blocks.push({ p: text });
        }
        const map = await rels(path.replace("slides/", "slides/_rels/") + ".rels");
        for (const blip of tags(xml, "a:blip")) {
            const target = map.get(blip.getAttribute("r:embed"));
            const img = target && (await imageFrom(zip, "ppt/" + target.replace(/^(\.\.\/|\/ppt\/)/, "")));
            if (img) blocks.push(img);
        }
    }
    return blocks;
}

const lines = (text) => text.split("\n").filter((l) => l.trim()).slice(0, MAX_BLOCKS).map((p) => ({ p }));
const stream = (cfb, name) => {
    const entry = CFB.find(cfb, name);
    return entry ? new Uint8Array(entry.content) : null;
};

// Word 97-2003: follow the piece table to get the text in order.
function doc(bytes) {
    const cfb = CFB.read(bytes, { type: "array" });
    const word = stream(cfb, "WordDocument");
    if (!word) throw new Error(t("notWord"));
    const w = new DataView(word.buffer, word.byteOffset, word.byteLength);
    const flags = w.getUint16(0x0a, true);
    if (flags & 0x0100) throw new Error(t("passwordProtected"));
    const table = stream(cfb, flags & 0x0200 ? "1Table" : "0Table");
    const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
    let pos = w.getUint32(0x01a2, true);
    const end = pos + w.getUint32(0x01a6, true);
    while (pos < end && tv.getUint8(pos) === 1) pos += 3 + tv.getInt16(pos + 1, true);
    if (tv.getUint8(pos) !== 2) throw new Error(t("cantReadText"));
    const n = (tv.getUint32(pos + 1, true) - 4) / 12;
    const cps = pos + 5;
    const pcds = cps + (n + 1) * 4;
    const total = w.getUint32(0x4c, true); // body only, no notes or headers
    const ansi = new TextDecoder("windows-1252");
    const wide = new TextDecoder("utf-16le");
    let text = "";
    for (let i = 0; i < n; i++) {
        const from = tv.getUint32(cps + i * 4, true);
        const count = Math.min(tv.getUint32(cps + (i + 1) * 4, true), total) - from;
        if (count <= 0) continue;
        const fc = tv.getUint32(pcds + i * 8 + 2, true);
        const small = fc & 0x40000000;
        const off = small ? (fc & 0x3fffffff) / 2 : fc;
        text += (small ? ansi : wide).decode(word.subarray(off, off + count * (small ? 1 : 2)));
    }
    return lines(text.replace(/\x13[^\x13\x14\x15]*\x14?/g, "").replace(/[\r\x0b\x0c]/g, "\n").replace(/\x07/g, "\t").replace(/[\x00-\x08\x0e-\x1f]/g, ""));
}

// PowerPoint 97-2003: collect the text records.
function ppt(bytes) {
    const data = stream(CFB.read(bytes, { type: "array" }), "PowerPoint Document");
    if (!data) throw new Error(t("notPowerPoint"));
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const out = [];
    for (let pos = 0; pos + 8 <= data.length && out.length < MAX_BLOCKS; ) {
        const container = (view.getUint16(pos, true) & 0x0f) === 0x0f;
        const type = view.getUint16(pos + 2, true);
        const len = view.getUint32(pos + 4, true);
        if (container) { pos += 8; continue; }
        if (type === 4000 || type === 4008) {
            const text = new TextDecoder(type === 4000 ? "utf-16le" : "windows-1252").decode(data.subarray(pos + 8, pos + 8 + len));
            // Drop template texts.
            if (!/^(Click to|Haga clic|Pulse para|\*)/.test(text)) out.push(...lines(text.replace(/[\r\x0b]/g, "\n")));
        }
        pos += 8 + len;
    }
    return out;
}

function rtf(bytes) {
    const src = new TextDecoder("windows-1252").decode(bytes);
    const skip = /^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer|themedata|datastore|listtable|listoverridetable)$/;
    const re = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\(.)|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
    const ansi = new TextDecoder("windows-1252");
    const stack = [];
    let hidden = false, ignore = 0, out = "", m;
    while ((m = re.exec(src))) {
        const [, word, arg, hex, sym, brace, text] = m;
        if (brace === "{") stack.push(hidden);
        else if (brace === "}") hidden = stack.pop() ?? false;
        else if (sym === "*" || (word && skip.test(word))) hidden = true;
        else if (hidden) continue;
        else if (word === "par" || word === "line" || word === "row") out += "\n";
        else if (word === "tab" || word === "cell") out += "\t";
        else if (word === "u") { out += String.fromCharCode((Number(arg) + 65536) % 65536); ignore = 1; }
        else if (hex) { if (ignore) ignore--; else out += ansi.decode(new Uint8Array([parseInt(hex, 16)])); }
        else if (sym && "\\{}".includes(sym)) out += sym;
        else if (text) { out += text.slice(ignore); ignore = 0; }
    }
    return lines(out);
}

export async function officeBlocks(name, blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const n = name.toLowerCase();
    if (/\.(pptx|pptm|ppsx|ppsm|potx|potm)$/.test(n)) return pptx(bytes);
    if (/\.(ppt|pps|pot)$/.test(n)) return ppt(bytes);
    // Many .doc files are really RTF.
    if (n.endsWith(".rtf") || (bytes[0] === 0x7b && bytes[1] === 0x5c)) return rtf(bytes);
    return doc(bytes);
}

/** Spreadsheets: [{name, rows}] */
export async function sheets(blob, maxRows = 500) {
    const book = XLSX.read(new Uint8Array(await blob.arrayBuffer()), { type: "array", sheetRows: maxRows, cellDates: false });
    return book.SheetNames.slice(0, 30).map((name) => ({
        name,
        rows: XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, raw: false, defval: "" }).map((r) => r.slice(0, 50).map(String)),
    }));
}

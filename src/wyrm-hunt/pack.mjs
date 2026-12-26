// Packs the widget's script and files into the page as compactly as plain HTML text allows:
// compressed (see lzma.mjs), then written as 7-bit text, with a small loader that unpacks the
// files and runs the script.

import { transformSync } from "esbuild";
import { gzipAsync } from "@gfx/zopfli";
import { decodeLzma, encodeLzma } from "./lzma.mjs";

/**
 * Gzips as small as the gzip format allows. Zopfli searches far longer than zlib's level 9
 * and saves about 3 per cent; the browser unpacks the result exactly as fast.
 *
 * @param {Uint8Array} bytes
 * @returns {Promise<Uint8Array>}
 */
export function gzipSmallest(bytes) {
    return gzipAsync(bytes, { numiterations: 5 });
}

/**
 * 7-bit values a plain-text script block cannot hold as single characters: the HTML parser
 * replaces NUL and turns CR into LF, and `<` could close the block. decodeText keeps its own
 * copy, since the loader embeds its source.
 */
const RESERVED = [0x00, 0x0d, 0x3c];

/** Two-byte characters start here; below it, each character is one 7-bit value. */
const PAIR_BASE = 128;
/** Characters from here mark a reserved value that ends the data, with no value after it. */
const END_BASE = PAIR_BASE + RESERVED.length * 128;

/**
 * Encodes bytes as UTF-8 text at 7 bits per byte, where base64 manages 6 (a variant of
 * base-122). The bytes are read as a stream of 7-bit values, and each value becomes the
 * ASCII character with that code. A reserved value (see RESERVED) instead becomes one
 * two-byte character, 128 + 128 * its index + the next 7-bit value; at the very end, with no
 * next value, it becomes 128 + 3 * 128 + its index. The last value is padded with zero bits.
 *
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function encodeText(bytes) {
    const values = [];
    let bits = 0;
    let count = 0;
    for (const byte of bytes) {
        bits = (bits << 8) | byte;
        count += 8;
        while (count >= 7) {
            count -= 7;
            values.push(bits >> count);
            bits &= (1 << count) - 1;
        }
    }
    if (count > 0) values.push(bits << (7 - count));

    const codes = [];
    for (let i = 0; i < values.length; i++) {
        const reserved = RESERVED.indexOf(values[i]);
        if (reserved < 0) codes.push(values[i]);
        else if (i + 1 < values.length) codes.push(PAIR_BASE + 128 * reserved + values[++i]);
        else codes.push(END_BASE + reserved);
    }

    let text = "";
    for (let i = 0; i < codes.length; i += 65536) text += String.fromCharCode(...codes.slice(i, i + 65536));
    return text;
}

/**
 * Decodes text from encodeText back into `length` bytes. Throws if the text is not exactly
 * what encodeText makes of `length` bytes.
 *
 * The widget's loader embeds this function's source, so it uses nothing from outside its body.
 *
 * As UTF-8 the text has exactly one byte per 7-bit value: a two-byte character stands for two
 * values. So the browser's own encoder does the slow part, reading the characters, and every 8
 * bytes then become 7, always at the same places.
 *
 * @param {string} text
 * @param {number} length
 * @returns {Uint8Array}
 */
export function decodeText(text, length) {
    const reserved = [0x00, 0x0d, 0x3c];
    for (const value of reserved) {
        const at = text.indexOf(String.fromCharCode(value));
        if (at >= 0) throw new Error(`reserved character ${value} at ${at} in packed text`);
    }

    // both arrays have room to spare, so that the last turn of the loop may go past the data's end
    const count = Math.ceil((8 * length) / 7);
    const values = new Uint8Array(count + 16);
    const { read, written } = new TextEncoder().encodeInto(text, values.subarray(0, count + 8));
    if (read < text.length) throw new Error("packed text is longer than its data");
    const bytes = new Uint8Array(length + 16);
    const input = new DataView(values.buffer);
    const output = new DataView(bytes.buffer);
    let found = written;
    for (let from = 0, to = 0; from < written; from += 8, to += 7) {
        let high = input.getInt32(from);
        let low = input.getInt32(from + 4);
        // a two-byte character: put its two values in the place of its bytes
        if ((high | low) & 0x80808080) {
            for (let i = from; i < from + 8; i++) {
                if (values[i] < 128) continue;
                const code = ((values[i] - 0xc0) << 6) | (values[i + 1] & 63);
                const isEnd = code >= 512 && code < 515 && i === written - 2;
                if (code >= 512 && !isEnd) throw new Error(`invalid character at byte ${i} in packed text`);
                values[i] = reserved[isEnd ? code - 512 : (code - 128) >> 7];
                values[++i] = isEnd ? 0 : code & 127;
                if (isEnd) found--;
            }
            high = input.getInt32(from);
            low = input.getInt32(from + 4);
        }
        // close the gaps between the 7-bit values: first in each pair, then between the pairs
        high = ((high >> 1) & 0x3f803f80) | (high & 0x7f007f);
        high = ((high >> 2) & 0xfffc000) | (high & 0x3fff);
        low = ((low >> 1) & 0x3f803f80) | (low & 0x7f007f);
        low = ((low >> 2) & 0xfffc000) | (low & 0x3fff);
        output.setInt32(to, (high << 4) | (low >> 24));
        output.setInt32(to + 4, low << 8);
    }

    // encodeText pads only the last value, with zero bits, which end up after the data
    if (found !== count || bytes.subarray(length).some((byte) => byte !== 0)) throw new Error("packed text does not match its length");
    return bytes.subarray(0, length);
}

/**
 * The CRC-32 of some bytes, as gzip and PNG have it. LZMA itself does not notice damaged data.
 *
 * The widget's loader embeds this function's source, so it uses nothing from outside its body.
 *
 * @param {Uint8Array} bytes
 * @returns {number}
 */
export function checksum(bytes) {
    // 8 bytes at a time: table k holds what a byte does to the sum when k more bytes follow it
    const tables = new Int32Array(8 * 256);
    for (let i = 0; i < tables.length; i++) {
        let value = i < 256 ? i : tables[i - 256];
        if (i < 256) for (let k = 0; k < 8; k++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
        else value = (value >>> 8) ^ tables[value & 0xff];
        tables[i] = value;
    }
    const words = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    // a function per block, so that `sum` is a plain 32-bit number inside its loop (see decodeLzma)
    const addBlock = (sum, at, stop) => {
        sum |= 0;
        for (; at < stop; at += 8) {
            const low = words.getInt32(at, true) ^ sum;
            const high = words.getInt32(at + 4, true);
            sum =
                tables[1792 + (low & 0xff)] ^
                tables[1536 + ((low >> 8) & 0xff)] ^
                tables[1280 + ((low >> 16) & 0xff)] ^
                tables[1024 + (low >>> 24)] ^
                tables[768 + (high & 0xff)] ^
                tables[512 + ((high >> 8) & 0xff)] ^
                tables[256 + ((high >> 16) & 0xff)] ^
                tables[high >>> 24];
        }
        return sum;
    };

    const BLOCK = 4096;
    const end = bytes.length - (bytes.length % 8);
    let sum = -1;
    for (let at = 0; at < end; at += BLOCK) sum = addBlock(sum, at, Math.min(at + BLOCK, end));
    for (let at = end; at < bytes.length; at++) sum = (sum >>> 8) ^ tables[(sum ^ bytes[at]) & 0xff];
    return ~sum >>> 0;
}

/** The name the script goes by among the compressed files. */
const SCRIPT = "script";

/** The length of each file, by name. */
const lengthsOf = (files) => Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, bytes.length]));

/**
 * The script and the files it needs, inlined as text (see encodeText), with a small loader that
 * unpacks them. The script finds the files in window.packedFiles, by name (see packed-files.js).
 *
 * The text holds one LZMA stream with the script and `files.compressed` in a row, and then
 * `files.stored` as they are: pictures and sounds, which are compressed already.
 *
 * Unpacking finishes after the iframe's load event, and Zam sends its first widget API
 * request (`capabilities`) on that event. The loader keeps every message that arrives while
 * it unpacks and hands them to the script's own listeners once the script has run.
 * Without this, Zam's request times out and the widget gets no capabilities.
 *
 * @param {string} code
 * @param {{ compressed?: Record<string, Uint8Array>, stored?: Record<string, Uint8Array> }} [files]
 * @returns {string} HTML for the page's body
 */
export function packScript(code, { compressed = {}, stored = {} } = {}) {
    const inStream = { [SCRIPT]: Buffer.from(code), ...compressed };
    const contents = Buffer.concat(Object.values(inStream));
    const stream = encodeLzma(contents);
    const packed = Buffer.concat([stream, ...Object.values(stored)]);

    const loader = `(async () => {
        const queued = [];
        const keep = (e) => queued.push(e);
        addEventListener("message", keep);
        // unpacking blocks the page, so let it paint the loading screen first; a hidden page never paints
        await new Promise((done) => {
            requestAnimationFrame(() => setTimeout(done));
            setTimeout(done, 100);
        });
        const decodeText = ${decodeText};
        const checksum = ${checksum};
        const decodeLzma = ${decodeLzma};
        const text = document.getElementById("packed-script");
        const packed = decodeText(text.textContent, ${packed.length});
        text.remove();
        if (checksum(packed) !== ${checksum(packed)}) throw new Error("the widget's packed data is damaged");

        const files = {};
        const cut = (bytes, at, lengths) => {
            for (const name in lengths) files[name] = bytes.slice(at, (at += lengths[name]));
        };
        cut(decodeLzma(packed, ${contents.length}), 0, ${JSON.stringify(lengthsOf(inStream))});
        cut(packed, ${stream.length}, ${JSON.stringify(lengthsOf(stored))});
        window.packedFiles = files;

        const script = document.createElement("script");
        script.textContent = new TextDecoder().decode(files.${SCRIPT});
        delete files.${SCRIPT};
        document.body.appendChild(script);
        removeEventListener("message", keep);
        for (const e of queued) dispatchEvent(new MessageEvent("message", { data: e.data, origin: e.origin, source: e.source, ports: [...e.ports] }));
    })();`;
    const minified = transformSync(loader, { minify: true, target: "es2020" }).code.trim();
    return `<script type="text/plain" id="packed-script">${encodeText(packed)}</script><script>${minified}</script>`;
}

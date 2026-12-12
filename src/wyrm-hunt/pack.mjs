// Packs the widget's script into the page as compactly as plain HTML text allows: gzipped,
// then written as 7-bit text, with a small loader that unpacks and runs it.

import { transformSync } from "esbuild";
import { gzipAsync } from "@gfx/zopfli";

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
 * @param {string} text
 * @param {number} length
 * @returns {Uint8Array}
 */
export function decodeText(text, length) {
    const reserved = [0x00, 0x0d, 0x3c];
    const bytes = new Uint8Array(length);
    let written = 0;
    let bits = 0;
    let count = 0;
    const put = (value) => {
        bits = (bits << 7) | value;
        count += 7;
        if (count < 8) return;
        count -= 8;
        if (written === length) throw new Error("packed text is longer than its data");
        bytes[written++] = bits >> count;
        bits &= (1 << count) - 1;
    };

    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code < 128) {
            if (reserved.includes(code)) throw new Error(`reserved character ${code} at ${i} in packed text`);
            put(code);
            continue;
        }
        const index = (code - 128) >> 7;
        if (index < 3) {
            put(reserved[index]);
            put((code - 128) & 127);
        } else if (index === 3 && code - 512 < 3 && i === text.length - 1) {
            put(reserved[code - 512]);
        } else throw new Error(`invalid character ${code} at ${i} in packed text`);
    }

    // encodeText pads only the last value, with fewer than 7 zero bits
    if (written !== length || count >= 7 || bits !== 0) throw new Error("packed text does not match its length");
    return bytes;
}

/**
 * The script, gzipped and inlined as text (see encodeText), with a small loader that unpacks
 * it with the browser's DecompressionStream and runs it. The licence notices of the bundled
 * libraries move out of the script into a readable plain-text block beside it.
 *
 * Unpacking finishes after the iframe's load event, and Zam sends its first widget API
 * request (`capabilities`) on that event. The loader keeps every message that arrives while
 * it unpacks and hands them to the script's own listeners once the script has run.
 * Without this, Zam's request times out and the widget gets no capabilities.
 *
 * @param {string} code
 * @returns {Promise<string>} HTML for the page's body
 */
export async function packScript(code) {
    // minifiers keep comments that start with /*! or mention @license or @preserve
    const legal = /\/\*!(?:(?!\*\/)[\s\S])*\*\/|\/\*(?:(?!\*\/)[\s\S])*?@(?:license|preserve)(?:(?!\*\/)[\s\S])*\*\//g;
    const notices = [...new Set(code.match(legal) || [])].join("\n");
    if (notices.includes("</script")) throw new Error("licence notices contain </script");
    const packed = await gzipSmallest(Buffer.from(code.replace(legal, "")));
    const loader = `(async () => {
        const queued = [];
        const keep = (e) => queued.push(e);
        addEventListener("message", keep);
        const decodeText = ${decodeText};
        const bytes = decodeText(document.getElementById("packed-script").textContent, ${packed.length});
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        const script = document.createElement("script");
        script.textContent = await new Response(stream).text();
        document.body.appendChild(script);
        removeEventListener("message", keep);
        for (const e of queued) dispatchEvent(new MessageEvent("message", { data: e.data, origin: e.origin, source: e.source, ports: [...e.ports] }));
    })();`;
    const minified = transformSync(loader, { minify: true, target: "es2020" }).code.trim();
    return (
        `<script type="text/plain" id="third-party-licenses">\n${notices}\n</script>` +
        `<script type="text/plain" id="packed-script">${encodeText(packed)}</script><script>${minified}</script>`
    );
}

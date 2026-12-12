import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import { decodeText, encodeText, gzipSmallest, packScript } from "./pack.mjs";

/** The 7-bit values encodeText must never write as plain characters: NUL, CR and `<`. */
const RESERVED_VALUES = [0x00, 0x0d, 0x3c];
/** The first character code decodeText rejects: one past the last end-of-data marker. */
const FIRST_INVALID_CODE = 128 + 3 * 128 + 3;
const SEED = 0x5eed;

/** Deterministic pseudo-random numbers (mulberry32). */
function randomSource(seed) {
    let state = seed >>> 0;
    const next = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const int = (limit) => Math.floor(next() * limit);
    const bytes = (length) => Uint8Array.from({ length }, () => int(256));
    return { int, bytes };
}

/** The whole bytes that `count` repeats of the 7-bit `value` fill; the bits left over are dropped. */
function bytesOfSevenBitValues(value, count) {
    const bitCount = 7 * count;
    const bytes = new Uint8Array(Math.floor(bitCount / 8));
    for (let bit = 0; bit < bytes.length * 8; bit++) {
        const valueBit = (value >> (6 - (bit % 7))) & 1;
        bytes[bit >> 3] |= valueBit << (7 - (bit & 7));
    }
    return bytes;
}

/** Each byte of `bytes`, as the 7-bit values encodeText reads, the padded last one included. */
function sevenBitValueCount(byteCount) {
    return Math.ceil((8 * byteCount) / 7);
}

function expectRoundTrip(bytes) {
    const text = encodeText(bytes);

    const decoded = decodeText(text, bytes.length);

    // Buffer.equals: toEqual compares typed arrays element by element and is far too slow here
    expect(decoded.length).toBe(bytes.length);
    expect(Buffer.from(decoded).equals(Buffer.from(bytes)), `${bytes.length} bytes differ after the round trip`).toBe(true);
}

describe("encodeText and decodeText", () => {
    it("round-trips empty data as empty text", () => {
        const empty = new Uint8Array(0);

        const text = encodeText(empty);

        expect(text).toBe("");
        expect(decodeText(text, 0)).toEqual(empty);
    });

    it("round-trips every single byte value", () => {
        for (let byte = 0; byte < 256; byte++) expectRoundTrip(Uint8Array.of(byte));
    });

    it("round-trips every pair of byte values", () => {
        for (let first = 0; first < 256; first++) {
            for (let second = 0; second < 256; second++) expectRoundTrip(Uint8Array.of(first, second));
        }
    });

    it("round-trips data of every length up to 200 bytes, so every padding width occurs", () => {
        const random = randomSource(SEED);

        for (let length = 0; length <= 200; length++) expectRoundTrip(random.bytes(length));
    });

    it("round-trips data made only of reserved 7-bit values, whatever the count", () => {
        for (const value of RESERVED_VALUES) {
            for (let count = 1; count <= 64; count++) expectRoundTrip(bytesOfSevenBitValues(value, count));
        }
    });

    it("round-trips data that ends on a reserved value with no value after it", () => {
        // 2 zero bytes are 3 zero values (the last padded with zeros): one pair, then one alone
        const bytes = new Uint8Array(2);

        const text = encodeText(bytes);

        expect(text.charCodeAt(text.length - 1)).toBeGreaterThanOrEqual(128 + 3 * 128);
        expect(decodeText(text, bytes.length)).toEqual(bytes);
    });

    it("round-trips runs of the bytes most likely to produce reserved values", () => {
        const awkward = [0x00, 0xff, 0x0d, 0x3c, 0x0a, 0x80, 0x7f, 0x1e, 0x78, 0xf0];
        const random = randomSource(SEED);

        for (let round = 0; round < 2000; round++) {
            const bytes = Uint8Array.from({ length: random.int(100) }, () => awkward[random.int(awkward.length)]);
            expectRoundTrip(bytes);
        }
    });

    it("round-trips thousands of random buffers of random lengths", () => {
        const random = randomSource(SEED + 1);

        for (let round = 0; round < 3000; round++) expectRoundTrip(random.bytes(random.int(2000)));
    });

    it("round-trips 4 MB of random data, larger than the widget's script", () => {
        const random = randomSource(SEED + 2);

        expectRoundTrip(random.bytes(4 * 1024 * 1024));
    }, 30_000);
});

describe("encodeText output", () => {
    it("holds no NUL, CR or < and only one- and two-byte UTF-8 characters", () => {
        const random = randomSource(SEED + 3);
        const samples = [random.bytes(100_000), ...RESERVED_VALUES.map((value) => bytesOfSevenBitValues(value, 1000))];

        for (const bytes of samples) {
            const codes = [...encodeText(bytes)].map((c) => c.charCodeAt(0));

            for (const reserved of RESERVED_VALUES) expect(codes).not.toContain(reserved);
            expect(Math.max(...codes)).toBeLessThan(FIRST_INVALID_CODE);
        }
    });

    it("takes one UTF-8 byte per 7 bits of data, at most one byte more", () => {
        const random = randomSource(SEED + 4);
        const samples = [random.bytes(65_536), random.bytes(7), bytesOfSevenBitValues(0x00, 8), bytesOfSevenBitValues(0x0d, 9)];

        for (const bytes of samples) {
            const size = Buffer.byteLength(encodeText(bytes), "utf8");

            expect(size).toBeGreaterThanOrEqual(sevenBitValueCount(bytes.length));
            expect(size).toBeLessThanOrEqual(sevenBitValueCount(bytes.length) + 1);
        }
    });
});

describe("decodeText on text encodeText did not make", () => {
    const bytes = randomSource(SEED + 5).bytes(1000);
    let text;

    beforeEach(() => {
        text = encodeText(bytes);
    });

    it("throws when the expected length is one byte short", () => {
        expect(() => decodeText(text, bytes.length - 1)).toThrow(/longer than its data|does not match/);
    });

    it("throws when the expected length is one byte long", () => {
        expect(() => decodeText(text, bytes.length + 1)).toThrow(/does not match/);
    });

    it("throws when the last character is cut off", () => {
        expect(() => decodeText(text.slice(0, -1), bytes.length)).toThrow(/does not match/);
    });

    it("throws when a zero value follows data that fills its last value exactly", () => {
        // 7 bytes are exactly 8 values; an end marker for reserved value 0 adds 7 zero bits
        const sevenBytes = randomSource(SEED).bytes(7);
        const endMarkerForZero = String.fromCharCode(128 + 3 * 128);

        const padded = encodeText(sevenBytes) + endMarkerForZero;

        expect(() => decodeText(padded, sevenBytes.length)).toThrow(/does not match/);
    });

    it("throws when a character is appended", () => {
        expect(() => decodeText(text + "A", bytes.length)).toThrow(/longer than its data|does not match/);
    });

    it.each(RESERVED_VALUES)("throws when the reserved character %i appears as itself", (reserved) => {
        const tampered = text.slice(0, 10) + String.fromCharCode(reserved) + text.slice(11);

        expect(() => decodeText(tampered, bytes.length)).toThrow(/reserved character/);
    });

    it.each([FIRST_INVALID_CODE, 0x7ff, 0x800, 0xd800, 0xffff])("throws on the out-of-range character %i", (code) => {
        const tampered = text.slice(0, 10) + String.fromCharCode(code) + text.slice(11);

        expect(() => decodeText(tampered, bytes.length)).toThrow(/invalid character/);
    });

    it("throws when an end-of-data marker is not the last character", () => {
        const endMarker = String.fromCharCode(128 + 3 * 128);
        const tampered = text.slice(0, 10) + endMarker + text.slice(11);

        expect(() => decodeText(tampered, bytes.length)).toThrow(/invalid character/);
    });

    it("throws when the padding bits after the data are not zero", () => {
        // 1 byte is 8 bits: two 7-bit values, the second holding 1 data bit and 6 padding bits
        const oneByte = encodeText(Uint8Array.of(0xff));
        const lastValue = oneByte.charCodeAt(1);
        const nonzeroPadding = oneByte[0] + String.fromCharCode(lastValue | 0b1);

        expect(lastValue & 0b111111).toBe(0);
        expect(() => decodeText(nonzeroPadding, 1)).toThrow(/does not match/);
    });
});

describe("gzipSmallest", () => {
    it("makes gzip data that zlib unpacks to the original, empty input included", async () => {
        const random = randomSource(SEED + 10);
        const text = Buffer.from(Array.from({ length: 2000 }, (_, i) => `entry ${i % 37}: ${random.int(100)}\n`).join(""));
        const samples = [new Uint8Array(0), Uint8Array.of(0), random.bytes(10_000), text];

        for (const bytes of samples) {
            const packed = await gzipSmallest(bytes);

            expect(Buffer.from(gunzipSync(packed)).equals(Buffer.from(bytes))).toBe(true);
        }
    });

    it("makes compressible data no larger than zlib's best level", async () => {
        const random = randomSource(SEED + 11);
        const text = Buffer.from(Array.from({ length: 5000 }, () => `const x${random.int(50)} = ${random.int(1000)};\n`).join(""));

        const packed = await gzipSmallest(text);

        expect(packed.length).toBeLessThanOrEqual(gzipSync(text, { level: 9 }).length);
    });
});

describe("gzip, encodeText and decodeText together", () => {
    it("never unpacks packed gzip data with a corrupted character into different data", () => {
        const random = randomSource(SEED + 7);
        const data = Buffer.from(Array.from({ length: 1000 }, (_, i) => `line ${i}: ${random.int(1e9)}\n`).join(""));
        const packed = gzipSync(data, { level: 9 });
        const text = encodeText(packed);

        for (let round = 0; round < 3000; round++) {
            const at = random.int(text.length);
            const original = text.charCodeAt(at);
            let replacement = random.int(512);
            if (replacement === original) replacement ^= 1;
            const tampered = text.slice(0, at) + String.fromCharCode(replacement) + text.slice(at + 1);

            let unpacked = null;
            try {
                unpacked = gunzipSync(decodeText(tampered, packed.length));
            } catch {
                continue; // detected: the loader would fail instead of running damaged code
            }

            // gzip ignores some header fields (time stamp, OS), so a change there is harmless
            expect(unpacked.equals(data), `character ${at} changed from ${original} to ${replacement}`).toBe(true);
        }
    }, 30_000);
});

/** The newest Chromium that Playwright has installed. */
function chromiumPath() {
    const base = join(homedir(), ".cache", "ms-playwright");
    const dirs = existsSync(base) ? readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)) : [];
    dirs.sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    const executable = dirs.map((d) => join(base, d, "chrome-linux64", "chrome")).find(existsSync);
    if (!executable) throw new Error("no Playwright Chromium in ~/.cache/ms-playwright: run npx playwright-core install chromium");
    return executable;
}

describe("packed data in a real browser", () => {
    let browser;
    let page;

    beforeAll(async () => {
        browser = await chromium.launch({ executablePath: chromiumPath(), headless: true });
    });

    afterAll(async () => {
        await browser?.close();
    });

    beforeEach(async () => {
        page = await browser.newPage();
    });

    afterEach(async () => {
        await page.close();
    });

    it("decodes the original bytes after the HTML parser reads the text", async () => {
        const random = randomSource(SEED + 8);
        const scriptEnd = new TextEncoder().encode("</script><!-- \r\n\0 <script>");
        const samples = [
            random.bytes(50_000),
            scriptEnd,
            ...RESERVED_VALUES.flatMap((value) => [bytesOfSevenBitValues(value, 7), bytesOfSevenBitValues(value, 8)]),
            Uint8Array.from({ length: 256 }, (_, i) => i),
        ];
        const blocks = samples.map((bytes, i) => `<script type="text/plain" id="sample-${i}">${encodeText(bytes)}</script>`).join("");
        await page.setContent(`<!doctype html><meta charset="utf-8"><body>${blocks}</body>`);

        const decoded = await page.evaluate(
            ([source, lengths]) => {
                const decode = (0, eval)(`(${source})`);
                return lengths.map((length, i) => [...decode(document.getElementById(`sample-${i}`).textContent, length)]);
            },
            [decodeText.toString(), samples.map((bytes) => bytes.length)],
        );

        expect(decoded).toEqual(samples.map((bytes) => [...bytes]));
    });

    it("runs a packed script whose code holds </script> and non-ASCII text", async () => {
        const marker = "Wyrm é 🐉 </script><script>";
        const code = `window.packedResult = ${JSON.stringify(marker)};`;

        await page.setContent(`<!doctype html><meta charset="utf-8"><body>${await packScript(code)}</body>`);
        const result = await page.waitForFunction(() => window.packedResult).then((handle) => handle.jsonValue());

        expect(result).toBe(marker);
    });

    it("hands the script each message that arrived while it was still packed, once", async () => {
        // a large script takes long enough to unpack that the message arrives first
        const random = randomSource(SEED + 9);
        const filler = Array.from({ length: 200_000 }, () => random.int(1e9).toString(36)).join("");
        const code = `window.seen = []; addEventListener("message", (e) => window.seen.push(e.data)); /* ${filler} */`;
        const postEarly = `<script>postMessage({ request: "capabilities" }, "*")</script>`;

        await page.setContent(`<!doctype html><meta charset="utf-8"><body>${await packScript(code)}${postEarly}</body>`);
        // the loader hands queued messages over synchronously, right after the script runs
        await page.waitForFunction(() => window.seen?.length > 0);
        const seen = await page.evaluate(() => window.seen);

        expect(seen).toEqual([{ request: "capabilities" }]);
    }, 30_000);
});

describe("packScript", () => {
    it("moves the licence notices out of the packed code into a readable block beside it", async () => {
        const notice = "/*! three.js | MIT License */";

        const html = await packScript(`${notice}\nwindow.x = 1;`);

        const packedText = html.match(/id="packed-script">([^<]*)<\/script>/)[1];
        const packedLength = Number(html.match(/\.textContent,(\d+)\)/)[1]);
        const code = gunzipSync(decodeText(packedText, packedLength)).toString();
        expect(html).toContain(`<script type="text/plain" id="third-party-licenses">\n${notice}\n</script>`);
        expect(code).toBe("\nwindow.x = 1;");
    });

    it("refuses licence notices that would close their script block", async () => {
        await expect(packScript("/*! evil </script> */ window.x = 1;")).rejects.toThrow(/licence notices contain <\/script/);
    });
});

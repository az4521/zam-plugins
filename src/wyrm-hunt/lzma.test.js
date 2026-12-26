import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeLzma, encodeLzma } from "./lzma.mjs";

/** Deterministic pseudo-random bytes below `limit`. */
function randomBytes(length, limit = 256, seed = 0x5eed) {
    let state = seed;
    return Uint8Array.from({ length }, () => {
        state = (Math.imul(state, 1103515245) + 12345) >>> 0;
        return (state >>> 16) % limit;
    });
}

function expectRoundTrip(bytes) {
    const decoded = decodeLzma(encodeLzma(bytes), bytes.length);
    expect(Buffer.from(decoded).equals(Buffer.from(bytes)), `${bytes.length} bytes differ after the round trip`).toBe(true);
}

describe("encodeLzma and decodeLzma", () => {
    it("round-trip empty and very short data", () => {
        for (let length = 0; length <= 20; length++) expectRoundTrip(randomBytes(length));
    });

    it("round-trip data that cannot be compressed", () => {
        expectRoundTrip(randomBytes(200_000));
    });

    it("round-trip long runs, which are matches of every length at distance 1", () => {
        for (const length of [2, 9, 10, 17, 18, 273, 274, 275, 5000]) expectRoundTrip(new Uint8Array(length).fill(65));
    });

    it("round-trip repeats at near and far distances", () => {
        const phrase = randomBytes(60);
        // the encoder writes near, middle and far distances in three different ways
        for (const distance of [1, 3, 4, 100, 127, 128, 5000, 300_000]) {
            const filler = randomBytes(distance, 256, distance);
            expectRoundTrip(Buffer.concat([phrase, filler, phrase, filler.subarray(0, 7), phrase, phrase]));
        }
    });

    it("round-trip data with many small matches", () => {
        for (const limit of [2, 3, 8, 40]) expectRoundTrip(randomBytes(100_000, limit));
    });

    it("round-trip source code and a model", () => {
        expectRoundTrip(readFileSync(new URL("./board/models.js", import.meta.url)));
        expectRoundTrip(readFileSync(new URL("./models/dragon.glb", import.meta.url)));
    });

    it("decode a stream that other data follows", () => {
        const bytes = randomBytes(10_000, 20);

        const decoded = decodeLzma(Buffer.concat([encodeLzma(bytes), randomBytes(500)]), bytes.length);

        expect(Buffer.from(decoded).equals(Buffer.from(bytes))).toBe(true);
    });

    it("throw when the stream is cut off", () => {
        const stream = encodeLzma(randomBytes(50_000, 20));

        for (const kept of [0, 4, 100, stream.length >> 1]) expect(() => decodeLzma(stream.subarray(0, kept), 50_000)).toThrow(/damaged/);
    });
});

import { describe, expect, it } from "vitest";
import { NumberReader } from "./number-coder.js";
import { NumberWriter } from "./number-writer.mjs";

const KINDS = 3;

/** Numbers of every size, with long runs of likely ones, in an order that never changes. */
function numbers(count) {
    let state = 7;
    const next = () => (state = (Math.imul(state, 1103515245) + 12345) >>> 0) / 2 ** 32;
    return Array.from({ length: count }, (_, i) => {
        const size = i % 1000 < 700 ? 1 : 2 ** Math.floor(next() * 23);
        const value = Math.floor(next() * size);
        return { kind: Math.floor(next() * KINDS), value, signed: next() < 0.5 ? -value : value, even: Math.floor(next() * 256) };
    });
}

describe("NumberWriter and NumberReader", () => {
    it("give every number back", () => {
        const written = numbers(50_000);
        const writer = new NumberWriter(KINDS);
        for (const { kind, value, signed, even } of written) {
            writer.number(kind, value);
            writer.signed(kind, signed);
            writer.evenBits(8, even);
        }

        const reader = new NumberReader(writer.finish(), KINDS);

        const wrong = written.filter(({ kind, value, signed, even }) => {
            const read = [reader.number(kind), reader.signed(kind), reader.evenBits(8)];
            return read[0] !== value || read[1] !== signed + 0 || read[2] !== even;
        });
        expect(wrong).toEqual([]);
    });

    it("take next to nothing for what is always the same", () => {
        const writer = new NumberWriter(1);
        for (let i = 0; i < 100_000; i++) writer.number(0, 0);

        expect(writer.finish().length).toBeLessThan(200);
    });
});

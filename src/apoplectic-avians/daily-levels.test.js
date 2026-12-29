import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { dailyLevel, checkLevel, DAILY_DAYS } from "./daily-levels.js";
import { replay, settleCheck } from "./daily-bake.mjs";

const here = dirname(fileURLToPath(import.meta.url));

// Pinned hash of JSON.stringify of all 1098 daily levels. The seeds in daily-data.js only give these
// levels while the generator in daily-levels.js is unchanged. If you change the generator on purpose,
// re-bake (daily-bake.mjs), run daily-verify.mjs, and update this constant.
const PINNED_SHA256 = "b7bd198394cf39244c9b3e518180953e842790f0a9c692fda711b6f4db33b31d";

// slot ranges from the spec: birds, cats, blocks
const RANGES = [
    { birds: [3, 4], cats: [2, 3], blocks: [6, 14] },
    { birds: [4, 5], cats: [3, 4], blocks: [10, 20] },
    { birds: [4, 6], cats: [4, 6], blocks: [14, 30] },
];

function allLevels() {
    const out = [];
    for (let d = 0; d < DAILY_DAYS; d++) for (let s = 0; s < 3; s++) out.push(dailyLevel(d, s));
    return out;
}

describe("daily levels format", () => {
    it("every level has the right shape, ranges and stars for its slot", () => {
        for (let d = 0; d < DAILY_DAYS; d++) {
            for (let s = 0; s < 3; s++) {
                const l = dailyLevel(d, s);
                const r = RANGES[s];
                expect(typeof l.name).toBe("string");
                expect(l.birds.length >= r.birds[0] && l.birds.length <= r.birds[1], `day ${d} slot ${s} birds`).toBe(true);
                expect(l.cats.length >= r.cats[0] && l.cats.length <= r.cats[1], `day ${d} slot ${s} cats`).toBe(true);
                expect(l.blocks.length >= r.blocks[0] && l.blocks.length <= r.blocks[1], `day ${d} slot ${s} blocks`).toBe(true);
                expect(l.stars[0]).toBe(1);
                expect(Number.isInteger(l.stars[1]) && Number.isInteger(l.stars[2])).toBe(true);
                expect(l.stars[1]).toBeGreaterThan(1);
                expect(l.stars[2]).toBeGreaterThan(l.stars[1]);
                expect(checkLevel(l, s), `day ${d} slot ${s}`).toBe(null);
            }
        }
    });

    it("names are unique across all 1098 levels", () => {
        const names = allLevels().map((l) => l.name);
        expect(new Set(names).size).toBe(DAILY_DAYS * 3);
    });

    it("wraps the day mod 366, negatives included", () => {
        expect(dailyLevel(-1, 0)).toEqual(dailyLevel(365, 0));
        expect(dailyLevel(366, 1)).toEqual(dailyLevel(0, 1));
        expect(dailyLevel(-367, 2)).toEqual(dailyLevel(365, 2));
        expect(dailyLevel(732, 0)).toEqual(dailyLevel(0, 0));
    });

    it("rejects slots other than 0, 1 and 2", () => {
        expect(() => dailyLevel(0, 3)).toThrow();
        expect(() => dailyLevel(0, -1)).toThrow();
        expect(() => dailyLevel(0, 1.5)).toThrow();
    });

    it("keeps the generator pinned, so the baked seeds still give the same levels", () => {
        const hash = createHash("sha256").update(JSON.stringify(allLevels())).digest("hex");
        expect(hash).toBe(PINNED_SHA256);
    });
});

describe("daily levels physics", () => {
    it("replays a sample of stored solutions to a win that rests quietly first", () => {
        const sols = JSON.parse(readFileSync(join(here, "daily-solutions.json"), "utf8"));
        for (let k = 0; k < 12; k++) {
            const i = (k * 91) % (DAILY_DAYS * 3);
            const level = dailyLevel(Math.floor(i / 3), i % 3);
            const st = settleCheck(level);
            expect(st.drift, `level ${i} drift`).toBeLessThan(0.1);
            expect(st.damage, `level ${i} damage`).toBe(0);
            const r = replay(level, sols[i].shots);
            expect(r.won, `level ${i} does not win`).toBe(true);
            expect(r.stars).toBeGreaterThanOrEqual(1);
        }
    });
});

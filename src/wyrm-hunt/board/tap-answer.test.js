import { describe, expect, it } from "vitest";
import { asideFor, boxAt, redness } from "./tap-answer.js";

/** How red a hex is in every frame of a 60 Hz screen for three seconds after the tap. */
const overTime = (isCalm) => Array.from({ length: 180 }, (_, frame) => redness(frame / 60, isCalm));

describe("the red of a hex on which a tap does nothing", () => {
    it("flashes once and is gone", () => {
        const all = overTime(false);
        const peak = all.indexOf(Math.max(...all));
        expect(all[peak]).toBeGreaterThan(0.9);
        expect(peak / 60).toBeLessThan(0.1);
        expect(all.slice(peak).every((x, k, left) => !k || x <= left[k - 1]), "it only sinks after that").toBe(true);
        expect(all.at(-1)).toBe(0);
    });

    it("comes and goes softly for less motion", () => {
        const all = overTime(true);
        expect(Math.max(...all)).toBeLessThan(0.7);
        expect(Math.max(...all.slice(1).map((x, k) => Math.abs(x - all[k]))), "the largest change from one frame to the next").toBeLessThan(0.05);
        expect(all.at(-1)).toBe(0);
    });
});

describe("the tag over that hex", () => {
    const nowhere = { left: 0, top: 0, right: 0, bottom: 0 };
    const areas = { board: { left: 0, top: 100, right: 400, bottom: 500 }, actions: nowhere, handCount: nowhere, deck: { left: 340, top: 400, right: 400, bottom: 500 } };
    const anchor = { x: 200, foot: 300, rise: 30, tagRise: 0 };
    /** How far aside a tag 100 px wide stands over a hex in the middle of the board, unless `hex` says otherwise, with these `labels` around. */
    const aside = (labels = [], hex = {}) => asideFor(100, { ...anchor, ...hex }, areas, labels);

    it("stands over its middle when nothing is in the way", () => {
        expect(aside()).toBe(0);
        expect(aside([{ left: 10, top: 110, right: 50, bottom: 130 }])).toBe(0);
    });

    it("stays inside the board's area, and near the hex however close the player looks", () => {
        const over = (hex) => boxAt(0, 100, { ...anchor, ...hex }, areas);
        expect(over({ x: 5 }).left).toBe(0);
        expect(over({ x: 390 }).right).toBe(400);
        expect(over({ foot: 105 }).top).toBe(100);
        expect(300 - over({ rise: 190 }).bottom).toBeLessThan(120);
        expect(300 - over({ rise: 120, tagRise: 180 }).bottom).toBeLessThan(120);
    });

    it("moves aside from the tag of a figure", () => {
        expect(aside([{ left: 215, top: 245, right: 260, bottom: 268 }])).toBeLessThan(0);
        expect(aside([{ left: 140, top: 245, right: 185, bottom: 268 }])).toBeGreaterThan(0);
    });

    it("moves aside at the upper edge of the board, where it would hide its hex", () => {
        expect(Math.abs(aside([], { foot: 130 }))).toBeGreaterThan(0.5);
    });

    it("does not slide under the deck", () => {
        const { right } = boxAt(aside([], { x: 330, foot: 460 }), 100, { ...anchor, x: 330, foot: 460 }, areas);
        expect(right).toBeLessThanOrEqual(340);
    });
});

import { describe, expect, it } from "vitest";
import recorded from "./clips.json";
import { DWARF_STRIKES, LONGEST_REACH, SHORTEST_REACH, STRUCK, boltStop, strikeReach } from "./strikes.js";

const radians = (degrees) => (degrees * Math.PI) / 180;

describe("strikeReach", () => {
    it("finds a reach within a leap, and one of his turns, for every dwarf, side and moment", () => {
        for (const [clip, { sides, times }] of Object.entries(STRUCK))
            DWARF_STRIKES.forEach(({ turns }, i) => {
                for (const side of sides)
                    for (const time of times) {
                        const { reach, turn } = strikeReach(i, clip, time, radians(side));
                        expect(reach).toBeGreaterThanOrEqual(SHORTEST_REACH);
                        expect(reach).toBeLessThan(LONGEST_REACH + 0.05);
                        expect(turns).toContain(turn);
                    }
            });
    });

    it("goes round with the clip and with the dragon", () => {
        const { loop } = STRUCK.idle;
        for (const side of [60, 120, 180]) {
            const here = strikeReach(1, "idle", 1.5, radians(side));
            expect(strikeReach(1, "idle", 1.5 + 3 * loop, radians(side))).toEqual(here);
            expect(strikeReach(1, "idle", 1.5, radians(side - 360))).toEqual(here);
        }
    });

    it("takes the side and the moment closest to those it is asked for", () => {
        const [reach, turn] = recorded.strikes.idle[2][1][4];
        const found = strikeReach(2, "idle", 1.04, radians(52));
        expect(found.reach).toBeCloseTo(reach / 100, 1);
        expect(found.turn).toBe(DWARF_STRIKES[2].turns[turn]);
    });
});

describe("boltStop", () => {
    it("aims a bolt from any side and at any moment at the dragon's body", () => {
        for (const [clip, { times }] of Object.entries(STRUCK))
            for (let side = 0; side < 360; side += 30)
                for (const time of times) {
                    const { out, up } = boltStop(clip, time, radians(side));
                    expect(Math.abs(out)).toBeLessThan(1.6);
                    expect(up).toBeGreaterThan(0.45);
                    expect(up).toBeLessThanOrEqual(1);
                }
    });

    it("ends a bolt further out when the dragon guards than when it looks on", () => {
        expect(boltStop("guard", 0, 0).out).toBeGreaterThan(boltStop("idle", 0, 0).out + 0.3);
    });
});

import { describe, expect, it } from "vitest";
import { ALL_HEXES } from "../rules.js";
import { areasOf } from "./areas.js";
import { hexCentre } from "./geometry.js";
import { fitBoard } from "./layout.js";

/** A camera straight above the board. */
const fromAbove = (x, z, unit) => ({ x: x * unit, y: z * unit });

/** The middle of every board hex on a screen of w by h pixels. */
function hexCentres(w, h) {
    const { unit, y } = fitBoard(areasOf(w, h).areas, fromAbove);
    return ALL_HEXES.map(([q, r]) => {
        const { x, z } = hexCentre(q, r);
        return { x: w / 2 + x * unit, y: y + z * unit, radius: unit * 0.85 };
    });
}

// screens the game does not promise large hexes on (see areas.test.js for those), but a board all the same
const ODD_SCREENS = [[320, 568], [400, 400], [667, 375], [844, 390], [540, 900], [2560, 1080]];

describe("fitBoard", () => {
    it.each(ODD_SCREENS)("keeps the board on a %i by %i screen", (w, h) => {
        for (const hex of hexCentres(w, h)) {
            expect(hex.x - hex.radius).toBeGreaterThan(0);
            expect(hex.x + hex.radius).toBeLessThan(w);
            expect(hex.y - hex.radius).toBeGreaterThan(0);
            expect(hex.y + hex.radius).toBeLessThan(h);
        }
    });

    it("makes the board larger on a larger screen", () => {
        const unitOn = (w, h) => fitBoard(areasOf(w, h).areas, fromAbove).unit;
        expect(unitOn(1920, 1080)).toBeGreaterThan(unitOn(1280, 720));
    });
});

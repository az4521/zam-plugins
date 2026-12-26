import { describe, expect, it } from "vitest";
import { project as projectFlat } from "../flat/camera.js";
import { SIZES } from "../jig.mjs";
import { ALL_HEXES } from "../rules.js";
import { areasOf, shapeOf } from "./areas.js";
import { projectGround } from "./camera.js";
import { hexCentre } from "./geometry.js";
import { fitBoard } from "./layout.js";

const sizes = SIZES.map((size) => size.split("x").map(Number));
/** A phone's notch and home bar, upright and on its side. */
const NOTCH = { top: 47, right: 0, bottom: 34, left: 0 };
const NOTCH_LEFT = { top: 0, right: 0, bottom: 21, left: 47 };
const SCREENS = [
    ...sizes.map(([w, h]) => [w, h, undefined]),
    // in between the served sizes, and phones with what their systems cover
    ...[[1280, 720], [1024, 768], [1000, 700], [1000, 800], [660, 820], [768, 1024], [390, 844]].map(([w, h]) => [w, h, undefined]),
    [412, 915, NOTCH],
    [390, 844, NOTCH],
    [1440, 810, NOTCH_LEFT],
];

/** In pixels: a hex may touch the edge of its area. */
const ROUNDING = 0.001;

/** Each board's camera, as fitBoard takes it. */
function camerasFor(w, h) {
    const tilt = ((shapeOf(w, h) === "tall" ? 66 : 58) * Math.PI) / 180;
    const distance = (unit) => h / 2 / Math.tan((16 * Math.PI) / 180) / unit;
    return {
        "3D": (x, z, unit) => projectGround(x, z, tilt, distance(unit), unit),
        flat: (x, z, unit) => {
            const at = projectFlat(x, 0, z);
            return { x: at.x * unit, y: at.y * unit };
        },
    };
}

/** The corners of every hex on the screen, for one of the cameras. */
function hexesOn({ areas }, project) {
    const { unit, y } = fitBoard(areas, project);
    const middle = (areas.board.left + areas.board.right) / 2;
    return ALL_HEXES.map(([q, r]) => {
        const { x, z } = hexCentre(q, r);
        return Array.from({ length: 6 }, (_, k) => {
            const at = project(x + Math.cos((k * Math.PI) / 3), z + Math.sin((k * Math.PI) / 3), unit);
            return { x: middle + at.x, y: y + at.y };
        });
    });
}

const spread = (values) => Math.max(...values) - Math.min(...values);
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Points all along the outline of a hex. */
const outlineOf = (corners) =>
    corners.flatMap((a, k) => {
        const b = corners[(k + 1) % 6];
        return Array.from({ length: 12 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 12, y: a.y + ((b.y - a.y) * i) / 12 }));
    });

describe("areasOf", () => {
    it.each(SCREENS)("lets no two areas overlap at %i by %i", (w, h, insets) => {
        const { shape, areas } = areasOf(w, h, insets);
        const all = Object.entries(areas);
        for (const [i, [name, a]] of all.entries()) {
            for (const [other, b] of all.slice(i + 1)) {
                // on a tall screen the board goes round the corners; that no hex touches them is tested below
                const isCorner = shape === "tall" && name === "board" && ["actions", "handCount", "deck", "recentre"].includes(other);
                if (!isCorner) expect(overlap(a, b), `${name} and ${other}`).toBe(false);
            }
        }
    });

    it.each(SCREENS)("keeps every area on the screen and clear of the system's at %i by %i", (w, h, insets = { top: 0, right: 0, bottom: 0, left: 0 }) => {
        for (const [name, { left, top, right, bottom }] of Object.entries(areasOf(w, h, insets).areas)) {
            expect(right - left, name + " width").toBeGreaterThan(20);
            expect(bottom - top, name + " height").toBeGreaterThan(20);
            expect(left, name).toBeGreaterThanOrEqual(insets.left);
            expect(top, name).toBeGreaterThanOrEqual(insets.top);
            expect(right, name).toBeLessThanOrEqual(w - insets.right);
            expect(bottom, name).toBeLessThanOrEqual(h - insets.bottom);
        }
    });

    it.each(SCREENS)("leaves every hex free on both boards at %i by %i", (w, h, insets) => {
        const layout = areasOf(w, h, insets);
        const { board, ...others } = layout.areas;
        // on a tall screen this button shows only once the hexes have been slid away
        if (layout.shape === "tall") delete others.recentre;
        const isIn = ({ x, y }, { left, top, right, bottom }, margin) => x > left - margin && x < right + margin && y > top - margin && y < bottom + margin;
        for (const [name, project] of Object.entries(camerasFor(w, h))) {
            const points = hexesOn(layout, project).flatMap(outlineOf);
            expect(points.filter((p) => !isIn(p, board, ROUNDING)), `${name}: outside the board's area`).toEqual([]);
            for (const [other, area] of Object.entries(others)) expect(points.filter((p) => isIn(p, area, 0)), `${name}: under ${other}`).toEqual([]);
        }
    });

    it.each(sizes)("gives a finger 44 pixels of every hex at %i by %i", (w, h) => {
        for (const [name, project] of Object.entries(camerasFor(w, h))) {
            for (const corners of hexesOn(areasOf(w, h), project)) {
                expect(spread(corners.map((p) => p.x)), name + " width").toBeGreaterThanOrEqual(44);
                expect(spread(corners.map((p) => p.y)), name + " height").toBeGreaterThanOrEqual(44);
            }
        }
    });

    it("takes the shape from the proportions, not from the width", () => {
        expect(shapeOf(1440, 810)).toBe("wide");
        expect(shapeOf(600, 600)).toBe("square");
        expect(shapeOf(1000, 1000)).toBe("square");
        expect(shapeOf(412, 915)).toBe("tall");
        expect(shapeOf(768, 1024)).toBe("tall");
        expect(shapeOf(844, 390)).toBe("short");
    });
});

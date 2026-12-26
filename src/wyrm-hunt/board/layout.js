// How large the board is and where it stands in its area of the screen (see areas.js). Both boards use this, so
// each stands in the middle of the screen with every hex free to tap.

import { ALL_HEXES } from "../rules.js";
import { hexCentre } from "./geometry.js";

/** How much smaller the board gets with each try, until it fits. */
const SHRINK = 0.995;
/** The smallest board, in pixels per unit: on a screen too small for any. */
const SMALLEST = 8;
/** The board's width in units, a little less than it really is: the first try is always too large. */
const WIDTH = 8;
/** The gap between a hex and an area that reaches into the board's. */
const GAP = 4;

/** The corners and edge middles of every board hex, as points [x, z] on the ground. */
const HEX_OUTLINES = ALL_HEXES.flatMap(([q, r]) => {
    const centre = hexCentre(q, r);
    const points = [];
    for (let k = 0; k < 6; k++) {
        const angle = (Math.PI / 3) * k;
        const next = angle + Math.PI / 3;
        const corner = [centre.x + Math.cos(angle), centre.z + Math.sin(angle)];
        const middle = [centre.x + (Math.cos(angle) + Math.cos(next)) / 2, centre.z + (Math.sin(angle) + Math.sin(next)) / 2];
        points.push(corner, middle);
    }
    return points;
});

/**
 * Fits the board into its area: as large as it can be with every hex inside, clear of the areas in its corners,
 * and the middle hex halfway across. Returns the pixels per unit at the middle hex (`unit`), and how far down the
 * screen that hex shows (`y`).
 *
 * @param {ReturnType<import("./areas.js").areasOf>["areas"]} areas
 * @param {(x: number, z: number, unit: number) => { x: number, y: number }} project where a point
 *   of the ground shows from the board's camera, in pixels from the middle hex
 */
export function fitBoard(areas, project) {
    const { left, top, right, bottom } = areas.board;
    const middle = (left + right) / 2;
    const corners = [areas.actions, areas.handCount, areas.deck];

    for (let unit = (right - left) / WIDTH; unit > SMALLEST; unit *= SHRINK) {
        const points = HEX_OUTLINES.map(([x, z]) => project(x, z, unit));
        const y = clearHeight(points);
        if (y !== null) return { unit, y };
    }
    return { unit: SMALLEST, y: (top + bottom) / 2 };

    /** Where the middle hex can stand with every point inside and clear: halfway if possible, else as little higher as will do. */
    function clearHeight(points) {
        if (Math.max(...points.map((p) => p.x)) > right - middle) return null;

        const highest = top - Math.min(...points.map((p) => p.y));
        const lowest = bottom - Math.max(...points.map((p) => p.y));
        if (highest > lowest) return null;

        const isInCorner = (p, y) =>
            corners.some((c) => middle + p.x > c.left - GAP && middle + p.x < c.right + GAP && y + p.y > c.top - GAP && y + p.y < c.bottom + GAP);
        const steps = 8;
        for (let step = 0; step <= steps; step++) {
            const y = lowest + ((highest - lowest) * (steps + step)) / (2 * steps);
            if (!points.some((p) => isInCorner(p, y))) return y;
        }
        return null;
    }
}

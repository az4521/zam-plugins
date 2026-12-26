import { afterEach, describe, expect, it, vi } from "vitest";
import { HURT_TIME, figureMethods, newState } from "./figures.js";

const motion = vi.hoisted(() => ({ isLess: false }));
vi.mock("../motion.js", () => ({ lessMotion: () => motion.isLess }));

/** How far aside a figure that was hurt at 0 is shown, all through the blow. */
function shakes() {
    const board = { ...figureMethods, time: 0 };
    const figure = { ...newState(), at: { x: 1, y: 0, z: 2 }, hurtAt: 0 };
    return Array.from({ length: 27 }, (_, f) => {
        board.time = (f / 27) * HURT_TIME;
        return board.shownAt(figure).x - 1;
    });
}

describe("a figure that is hurt", () => {
    afterEach(() => (motion.isLess = false));

    it("is shaken by the blow", () => expect(Math.max(...shakes())).toBeGreaterThan(0.05));

    it("stands still for less motion", () => {
        motion.isLess = true;

        expect(new Set(shakes())).toEqual(new Set([0]));
    });
});

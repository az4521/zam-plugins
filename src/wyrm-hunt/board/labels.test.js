import { describe, expect, it } from "vitest";
import { noteNeighbours, tagTransform, woundWords } from "./labels.js";

/** Where a tag stands over a figure at `x` whose foot is 60 px under the top of the board's area; the board's middle is at 200. */
const at = (label, x, over = {}) => tagTransform(label, { x, y: 90, foot: 160, top: 100, middle: 200, ...over });
/** How far across the screen a transform puts a tag. */
const across = (transform) => parseFloat(transform.match(/translate\(([-\d.]+)px/)[1]);

it("the wounds of one blow show as one word for each part of the dragon", () => {
    expect(woundWords([0, 0])).toEqual(["-2 Armour", ""]);
    expect(woundWords([0, 2, 1])).toEqual(["-1 Armour", "-1 Fire", "-1 Flight"]);
});

describe("the tag of a figure on the farthest hex", () => {
    it("stands beside him, away from the middle, and over him where there is room", () => {
        expect(across(at({}, 300))).toBeGreaterThan(320);
        expect(across(at({}, 100))).toBeLessThan(80);
        expect(at({}, 300, { y: 140, foot: 210 })).toBe("translate(300.0px, 140.0px) translate(-50.0%, -100%)");
        expect(across(at({}, 300, { staysOver: true }))).toBe(300);
    });

    /** Where the tag of the dragon on the farthest middle hex stands, with dwarves on `hexes`: 1 on the right of him, -1 on the left, 0 over him. */
    const sideWith = (hexes, over) => {
        const label = {};
        noteNeighbours([{ label, hex: [0, -2] }, ...hexes.map((hex) => ({ label: {}, hex }))]);
        return Math.sign(across(at(label, 200, over)) - 200);
    };
    it("changes to the other side when somebody stands there, and stays over him between two", () => {
        expect(sideWith([])).toBe(1);
        // in front of him, and two hexes away
        expect(sideWith([[0, -1], [2, -2]])).toBe(1);
        expect(sideWith([[1, -2]])).toBe(-1);
        expect(sideWith([[-1, -1]])).toBe(1);
        expect(sideWith([[1, -2], [-1, -1]])).toBe(0);
        // a dead dwarf has no tag
        expect(sideWith([null])).toBe(1);
    });

    it("goes aside for a dwarf right behind a tall dragon, whom it would hide", () => {
        const low = { y: 200, foot: 260 };
        const sideOf = (hexes, over, isTall = true, x = 200) => {
            const label = {};
            noteNeighbours([{ label, hex: [0, 0], isTall }, ...hexes.map((hex) => ({ label: {}, hex }))]);
            return Math.sign(across(at(label, x, { ...low, ...over })) - x);
        };
        expect(sideOf([[0, -1]])).toBe(-1);
        expect(sideOf([[0, -1], [-1, 0]])).toBe(1);
        // lower than over him, clear of the tag of the one behind
        const down = (transform) => parseFloat(transform.match(/px, ([-\d.]+)px/)[1]);
        const beside = {};
        noteNeighbours([{ label: beside, hex: [0, 0], isTall: true }, { label: {}, hex: [0, -1] }]);
        expect([down(at({}, 200, low)), down(at(beside, 200, low))]).toEqual([200, 226]);
        // the flat board holds it over the head, which may be on either side of the foot
        const label = {};
        noteNeighbours([{ label, hex: [0, 0], isTall: true }, { label: {}, hex: [0, -1] }]);
        expect(across(at(label, 230, { ...low, footX: 200 }))).toBeLessThan(180);
        // at the edge of the screen it goes inwards, or stays
        expect(sideOf([[0, -1]], {}, true, 360)).toBe(-1);
        expect(sideOf([[0, -1]], {}, true, 40)).toBe(1);
        expect(sideOf([[0, -1], [-1, 0]], {}, true, 360)).toBe(0);
        expect(sideOf([[0, -1], [1, -1], [-1, 0]])).toBe(0);
        // in front of it or beside it he is not hidden, nor by a tag that hangs as low as a dwarf's
        expect(sideOf([[0, 1], [1, -1]])).toBe(0);
        expect(sideOf([[0, -1]], {}, false)).toBe(0);
        // seen from the other side, who stood behind it stands in front
        expect(sideOf([[0, -1]], { right: { x: -1, z: 0 } })).toBe(0);
        expect(sideOf([[0, 1]], { right: { x: -1, z: 0 } })).toBe(-1);
    });

    it("goes by where they stand on the screen when the camera has been turned", () => {
        // seen from the other side, who stood on his right is on his left
        expect(sideWith([[1, -2]], { right: { x: -1, z: 0 } })).toBe(1);
        expect(sideWith([[-1, -1]], { right: { x: -1, z: 0 } })).toBe(-1);
    });

    it("keeps its side while the camera shakes around the middle, and changes it when he goes across", () => {
        const label = {};
        for (const shake of [0, -8, 8, -5, 3, -8]) expect(across(at(label, 200 + shake))).toBeGreaterThan(200 + shake + 20);

        expect(across(at(label, 150))).toBeLessThan(130);
        for (const shake of [0, 8, -8]) expect(across(at(label, 200 + shake))).toBeLessThan(200 + shake - 20);
    });
});

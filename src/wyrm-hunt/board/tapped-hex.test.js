// Which hex a tap means when a tall dragon stands in front of what the player wants.
import { describe, expect, it } from "vitest";
import { tappedHex } from "./tapped-hex.js";

const DRAGON = { number: -1, hex: [0, 0] };
const NETTER = { number: 2, hex: [0, -1] };
/** The Netter right behind the dragon, and the Archer to its right. */
const view = (over) => ({
    dwarves: [{ pos: [1, -1], alive: true }, { pos: [0, 2], alive: true }, { pos: NETTER.hex, alive: true }],
    targetHexes: [],
    targetDwarves: [],
    dragonRing: null,
    threats: [],
    ...over,
});

describe("a tap on the dragon in front of a dwarf", () => {
    it("means the dwarf when he can be bitten, by his body and by his hex", () => {
        const biting = view({ targetDwarves: [0, 2] });
        expect(tappedHex(biting, [DRAGON, NETTER], [1, -2])).toEqual([0, -1]);
        expect(tappedHex(biting, [DRAGON], [0, -1])).toEqual([0, -1]);
        expect(tappedHex(biting, [DRAGON], [0, 0])).toEqual([0, 0]);
    });

    it("means the dwarf when the attack that waits for an answer hits him", () => {
        expect(tappedHex(view({ threats: [{ target: 2, dmg: 1 }] }), [DRAGON, NETTER], [0, -1])).toEqual([0, -1]);
    });

    it("means the dragon when it is the target, or nothing is", () => {
        const rallying = view({ targetDwarves: [2], dragonRing: "target" });
        expect(tappedHex(rallying, [DRAGON], [0, -1])).toEqual([0, 0]);
        // over his head the ground belongs to a hex further back
        expect(tappedHex(rallying, [DRAGON, NETTER], [0, -2])).toEqual([0, 0]);
        expect(tappedHex(view(), [DRAGON, NETTER], [0, -1])).toEqual([0, 0]);
    });

    it("means the dwarf where he stands, when both are targets as in a Rally", () => {
        expect(tappedHex(view({ targetDwarves: [2], dragonRing: "target" }), [DRAGON, NETTER], [0, -1])).toEqual([0, -1]);
    });

    it("means the dwarf in front of another one, wherever he is tapped", () => {
        expect(tappedHex(view({ targetDwarves: [1, 2] }), [{ number: 1, hex: [0, 0] }, NETTER], [0, -1])).toEqual([0, 0]);
    });

    it("means the dwarf who could move instead of the one who is up, though only the hexes for that one glow", () => {
        const moving = view({ targetHexes: [[2, -1]], pickedDwarves: [0], pickableHexes: [[2, -1], [1, -1], [0, 2], [0, -1]] });
        expect(tappedHex(moving, [DRAGON, NETTER], [0, -1])).toEqual([0, -1]);
        expect(tappedHex(moving, [DRAGON], [0, -1])).toEqual([0, -1]);
        // what glows comes first, also behind the one who is up himself
        expect(tappedHex(moving, [{ number: 0, hex: [1, -1] }], [2, -1])).toEqual([2, -1]);
        expect(tappedHex(moving, [DRAGON], [0, 0])).toEqual([0, 0]);
    });

    it("means the glowing hex behind it", () => {
        expect(tappedHex(view({ targetHexes: [[-1, 0]] }), [DRAGON], [-1, 0])).toEqual([-1, 0]);
        // a dwarf in front who is no target hides it no more than the dragon does
        expect(tappedHex(view({ targetHexes: [[-1, 0]] }), [{ number: 1, hex: [0, 2] }], [-1, 0])).toEqual([-1, 0]);
    });

    it("means the ground beside everybody", () => {
        expect(tappedHex(view(), [], [2, 0])).toEqual([2, 0]);
        expect(tappedHex(null, [], null)).toBe(null);
    });
});

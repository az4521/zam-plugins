import { describe, expect, it } from "vitest";
import { AREAS, DWARVES, SIDE_DRAGON, SIDE_DWARVES, initialState } from "../rules.js";
import { isBlaze, tideOf } from "./tide.js";

const SPENDABLE = [0, 1, 12, 25, 36];

/** A running game in which the dragon has these wounds per area and the dwarves this health and `spent` cards fewer. */
function game({ wounds = [0, 0, 0, 0], health = DWARVES.map((d) => d.hp), spent = 0 } = {}) {
    const st = initialState("a game");
    st.dragon.w = wounds;
    st.dwarves.forEach((d, i) => Object.assign(d, { hp: health[i], alive: health[i] > 0 }));
    st.decks[SIDE_DWARVES].splice(0, spent);
    st.hands[SIDE_DWARVES].splice(0, spent - 34);
    return st;
}

/** Games all the way from the first turn to the last, with every way the losses can lie. */
function* games() {
    for (const spent of SPENDABLE)
        for (const wounds of [[0, 0, 0, 0], [3, 0, 0, 0], [4, 1, 0, 2], [4, 2, 2, 2]])
            for (const health of [[5, 6, 4], [5, 1, 4], [0, 6, 1], [2, 3, 0], [0, 0, 1]]) yield { spent, wounds, health };
}

const lessOf = (list, i, by) => list.with(i, list[i] + by);

describe("isBlaze", () => {
    it("waits for the answer to the dwarves' last card, which may still kill the dragon", () => {
        // no card is left, so the tide is wholly the dragon's already
        const st = game({ spent: 40 });
        expect(tideOf(st)).toEqual({ tide: 1, progress: 1 });
        expect(isBlaze({ ...tideOf(st), over: false })).toBe(false);
        expect(isBlaze({ ...tideOf({ ...st, winner: SIDE_DRAGON }), over: true })).toBe(true);
        expect(isBlaze({ ...tideOf({ ...st, winner: SIDE_DWARVES }), over: true })).toBe(false);
    });
});

describe("tideOf", () => {
    it("starts with nobody ahead", () => {
        expect(tideOf(game())).toEqual({ tide: 0, progress: 0 });
    });

    it("moves away from the side that loses something, with every single loss", () => {
        for (const now of games()) {
            const { tide, progress } = tideOf(game(now));
            const after = (loss) => tideOf(game({ ...now, ...loss }));
            const losses = [
                ...AREAS.flatMap(({ cap }, i) => (now.wounds[i] < cap ? [["dragon", { wounds: lessOf(now.wounds, i, 1) }]] : [])),
                ...now.health.flatMap((hp, i) => (hp > 0 ? [["dwarves", { health: lessOf(now.health, i, -1) }]] : [])),
                ["dwarves", { spent: now.spent + 1 }],
            ];
            for (const [loser, loss] of losses) {
                const next = after(loss);
                const towardsDragon = next.tide - tide;
                expect(loser === "dragon" ? -towardsDragon : towardsDragon, `${loser} lose ${JSON.stringify(loss)} at ${JSON.stringify(now)}`).toBeGreaterThan(0);
                expect(next.progress).toBeGreaterThanOrEqual(progress);
            }
            expect(Math.abs(tide)).toBeLessThanOrEqual(1);
        }
    });

    it("shows the dragon ahead when the dwarves run out of cards without harming it", () => {
        expect(tideOf(game({ spent: 36 })).tide).toBeGreaterThan(0.6);
    });

    it.each([
        ["the dragon", SIDE_DRAGON, 1],
        ["the dwarves", SIDE_DWARVES, -1],
    ])("belongs wholly to %s once they have won, however close it was", (_, winner, tide) => {
        const st = game({ wounds: [4, 2, 2, 2], health: [0, 0, 1], spent: 30 });
        expect(tideOf({ ...st, winner })).toEqual({ tide, progress: 1 });
    });
});

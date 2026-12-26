// Mistakes the turn machine once made while the player picked a move, one test each.
import { beforeEach, describe, expect, it } from "vitest";
import { ALL_HEXES, CARDS, applyAct, hk, initialState, sha256 } from "../rules.js";
import { game } from "./turn-fixture.js";
import { pickableHexes, picks, syncTurn, targetsNow, turnSend, turnState } from "./turn.js";

const PLACES = [[2, 0], [0, 2], [-2, 0]];
const MOVE = 3; // the dragon's area for wounds that cost him his legs

const cardWith = (side, ...kinds) => CARDS.findIndex((c) => c.side === side && c.opts.map((o) => o.k).join() === kinds.join());
const tap = ([q, r]) => turnSend({ type: "tap", q, r });

/** The dwarves' turn in a new game, after `change` has set the scene. */
function dwarvesTurn(change) {
    const kept = applyAct(initialState(sha256("bugs")), { t: "keep" });
    const st = structuredClone(applyAct(kept, { t: "place", pos: PLACES }));
    Object.assign(st, { turn: 1, actionsUsed: 0, actionsMax: 2 });
    change(st);
    syncTurn(game(st), 1);
}

beforeEach(() => syncTurn(null, -1, true));

describe("picking a move", () => {
    it("keeps the wound where the player put it when the dragon is tapped after that", () => {
        const strike = cardWith(1, "strike");
        dwarvesTurn((st) => {
            st.dwarves[0].pos = [1, 0];
            st.dragon.w = [4, 0, 0, 0];
            st.hands[1] = [strike];
        });
        turnSend({ type: "card", id: strike });
        turnSend({ type: "area", a: MOVE });

        tap([0, 0]);

        expect(picks().alloc).toEqual([MOVE]);
    });

    it("lights no hex that does nothing once all three dwarves are placed", () => {
        const st = applyAct(initialState(sha256("placed")), { t: "keep" });
        const placeAll = () => {
            syncTurn(null, -1, true);
            syncTurn(game(st), 1);
            PLACES.forEach(tap);
        };
        placeAll();
        const lit = [...targetsNow().hexes];

        const idle = ALL_HEXES.filter(([q, r]) => lit.includes(hk(q, r))).filter((hex) => {
            placeAll();
            tap(hex);
            return JSON.stringify(picks().place) === JSON.stringify(PLACES);
        });

        expect(idle).toEqual([]);
    });

    it("does not offer Play while a second marching dwarf is up", () => {
        const march = cardWith(1, "march");
        dwarvesTurn((st) => (st.hands[1] = [march]));
        turnSend({ type: "card", id: march });
        tap([2, 0]);
        tap([1, 0]);
        expect(picks().chosen.moves).toEqual([[0, 1, 0]]);

        tap([0, 2]);

        expect(picks()).toMatchObject({ cur: 1, chosen: null });
        expect(turnState()).toBe("target");
        // putting him down again leaves the first one's move, which can be played
        tap([0, 2]);
        expect(picks().chosen.moves).toEqual([[0, 1, 0]]);
    });

    it("drops a play that could not be sent, and lets the player go on", () => {
        const step = cardWith(1, "step", "shield");
        dwarvesTurn((st) => (st.hands[1] = [step]));
        const pickStep = () => {
            turnSend({ type: "card", id: step });
            tap([2, 0]);
            tap([1, 0]);
        };
        pickStep();
        expect(turnState()).not.toBe("ready");

        expect(turnSend("cancel")).toBe(true);

        expect(turnState()).toBe("ready");
        expect(picks()).toMatchObject({ card: -1, chosen: null });
    });

    it("forgets a block that was taken back", () => {
        const [fire, shield] = [cardWith(0, "fire"), cardWith(1, "shield")];
        const st = structuredClone(applyAct(applyAct(initialState(sha256("blocks")), { t: "keep" }), { t: "place", pos: PLACES }));
        st.dragon.pos = [-2, 0];
        st.dwarves.forEach((d, i) => (d.pos = [i - 1, 0]));
        st.hands = [[fire], [shield, shield + 1]];
        syncTurn(game(applyAct(st, { t: "play", card: fire, opt: 0, dir: 0 })), 1);

        for (const i of [0, 0, 1]) turnSend({ type: "block", i });

        expect(picks().blocks).toEqual([1]);
    });

    it("puts a dwarf who has nowhere to go under no glowing hex", () => {
        const step = cardWith(1, "step", "shield");
        // the Archer stands in the corner behind the dragon and the other two
        dwarvesTurn((st) => {
            st.dragon.pos = [1, 0];
            st.dwarves.forEach((d, i) => (d.pos = [[2, 0], [2, -1], [1, 1]][i]));
            st.hands[1] = [step];
        });
        turnSend({ type: "card", id: step });

        expect(pickableHexes().has(hk(2, 0))).toBe(false);
        expect(tap([2, 0])).toBe(false);
        expect(picks().cur).toBe(-1);
    });
});

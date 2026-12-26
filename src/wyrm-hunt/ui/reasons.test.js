import { describe, expect, it } from "vitest";
import { CARDS, initialState } from "../rules.js";
import { refusalOf, unplayableReason } from "./reasons.js";
import { NO_PLAY } from "./turn-plays.js";

/** The id of the first card with exactly these options. */
const cardWith = (...kinds) => CARDS.findIndex(({ opts }) => opts.map((o) => o.k).join() === kinds.join());

/** A position with the dragon in the middle and the dwarves on these hexes. */
function position(...hexes) {
    const state = initialState("reasons");
    state.dwarves.forEach((dwarf, i) => (dwarf.pos = hexes[i]));
    return state;
}

const FAR_AWAY = [[1, 1], [-1, 2], [-2, 1]];

describe("unplayableReason for the dragon's cards", () => {
    it("says which part of the dragon is wounded, and what it can't do", () => {
        const state = position(...FAR_AWAY);
        state.dragon.w = [4, 2, 2, 3];

        expect(unplayableReason(state, cardWith("fire")).text).toBe("Fire 1: your dragon's throat is fully wounded, so it can't breathe fire.");
        expect(unplayableReason(state, cardWith("flight")).text).toBe("Flight: your dragon's wings are fully wounded, so it can't fly.");
        expect(unplayableReason(state, cardWith("move")).text).toBe("Move 2: your dragon's legs are fully wounded, so it can't move.");
    });

    it("says that the net holds the dragon", () => {
        const state = position(...FAR_AWAY);
        state.dragon.netted = true;

        expect(unplayableReason(state, cardWith("flight")).text).toBe("Flight: your dragon is caught in a net, so it can't fly.");
    });

    it("gives a reason for each option of a card, by its name", () => {
        const state = position(...FAR_AWAY);
        state.dragon.netted = true;

        expect(unplayableReason(state, cardWith("bite", "move")).text).toBe("Bite 2: no dwarf is next to your dragon. Move 2: your dragon is caught in a net, so it can't move.");
    });
});

describe("unplayableReason for the dwarves' cards", () => {
    it("says when a dwarf the card needs is dead", () => {
        const state = position(...FAR_AWAY);
        state.dwarves[0].alive = false;
        state.dwarves[2].alive = false;

        expect(unplayableReason(state, cardWith("crossbow")).text).toBe("Crossbow 1: your Archer is dead, so nobody can shoot the crossbow.");
        expect(unplayableReason(state, cardWith("net")).text).toBe("Net: your Netter is dead, so nobody can throw the net.");
    });

    it("says when a dwarf stands between the Archer and the dragon", () => {
        const state = position([0, 2], [0, 1], [-2, 0]);

        expect(unplayableReason(state, cardWith("crossbow")).text).toBe("Crossbow 1: another dwarf stands between your Archer and the dragon.");
    });

    it("says when the Archer is not in line with the dragon", () => {
        const state = position([1, 1], [0, 1], [-2, 0]);

        expect(unplayableReason(state, cardWith("crossbow")).text).toBe("Crossbow 1: your Archer isn't in a straight line with the dragon.");
    });

    it("says that a Shield only answers an attack", () => {
        expect(unplayableReason(position(...FAR_AWAY), cardWith("shield")).text).toBe("Shield: you can only use it to block an attack.");
    });
});

describe("a figure tapped with nothing picked", () => {
    /** The answer to a tap on hex (q, r) for side `slot` with these cards in hand. The dragon is at [0, 0]. */
    function answerAt([q, r], slot, hand, hexes) {
        const st = position(...hexes);
        st.dragon.pos = [0, 0];
        st.hands[slot] = hand;
        return refusalOf("ready", { st, slot, ...NO_PLAY }, { type: "tap", q, r });
    }
    const [bite, fire, flight] = [cardWith("bite"), cardWith("fire"), cardWith("flight")];
    const [strike, strikeOrStep, crossbow, net, shield] = [cardWith("strike"), cardWith("strike", "step"), cardWith("crossbow"), cardWith("net"), cardWith("shield")];
    // the Archer next to the dragon, the Warden in line with it, the Netter neither
    const SPREAD = [[1, 0], [0, 2], [-1, 2]];

    it("names the cards that can reach a foe", () => {
        expect(answerAt([1, 0], 0, [bite, fire, flight], SPREAD)).toMatchObject({ cards: [bite, fire], isQuestion: true, text: "Bite and Fire can reach the Archer. Pick one of the raised cards." });
        expect(answerAt([0, 2], 0, [bite, fire, flight], SPREAD)).toMatchObject({ cards: [fire], text: "Fire can reach the Warden. Pick the raised card." });
        expect(answerAt([0, 0], 1, [strike, strikeOrStep, crossbow, net, shield], SPREAD).cards).toEqual([strike, strikeOrStep, crossbow, net]);
    });

    it("names the cards that one of the player's own can use, and only for what he can do", () => {
        const hand = [strike, strikeOrStep, crossbow, net, shield];
        expect(answerAt([1, 0], 1, hand, SPREAD)).toMatchObject({ cards: [strike, strikeOrStep, crossbow], text: "The Archer can use Step, Strike and Crossbow. Pick one of the raised cards." });
        expect(answerAt([0, 2], 1, hand, SPREAD)).toMatchObject({ cards: [strikeOrStep], text: "The Warden can use Step. Pick the raised card." });
        expect(answerAt([-1, 2], 1, hand, SPREAD).cards).toEqual([strikeOrStep, net]);
        expect(answerAt([0, 0], 0, [bite, fire, flight], SPREAD).cards).toEqual([bite, fire, flight]);
    });

    it("says why no card has a use for it", () => {
        const far = answerAt([-1, 2], 0, [bite, fire], SPREAD);
        expect(far).toEqual({ tag: "Out of reach", text: "Bite needs the Netter next to your dragon. Fire needs the Netter in a straight line from your dragon." });
        expect(answerAt([1, 0], 0, [flight], SPREAD).text).toBe("You hold no card to attack the Archer with.");
        expect(answerAt([0, 2], 1, [strike, shield], SPREAD).text).toBe("The Warden is not next to the dragon, so he can't strike it.");
        expect(answerAt([0, 2], 1, [crossbow], SPREAD).text).toBe("You hold no card that the Warden can use now.");
        expect(answerAt([0, 0], 1, [strike, cardWith("rally"), crossbow], [[1, 1], [0, 2], [-1, 2]]).text).toBe("Strike and Rally: none of your dwarves is next to the dragon. Crossbow: your Archer isn't in a straight line with the dragon.");
        // each of the dragon's cards has a tag of its own
        expect(answerAt([0, 0], 0, [bite, fire], [[1, 1], [-1, 2], [-2, 1]]).text).toBe("None of your cards can be played now. Each one says why.");
        expect(answerAt([0, 0], 0, [], SPREAD).text).toBe("You hold no cards.");
    });
});

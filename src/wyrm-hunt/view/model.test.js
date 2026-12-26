import "../ui/room-stubs.js";
import { describe, expect, it, vi } from "vitest";
import { ALL_HEXES, CARDS, actorOf, applyAct, initialState, legalActions, rng, sha256, wireAct } from "../rules.js";
import { me } from "../ui/state.js";
import { game } from "../ui/turn-fixture.js";
import { picks, pickableHexes, syncTurn, turnSend, turnState, whyNot } from "../ui/turn.js";
import { UNDEALT, actionsText, areaText, deckText, dragonText, dwarfText, dwarvesText, hintOf, playLabel, promptOf, woundParts } from "./model.js";

vi.mock("../sfx.js", () => ({ Sfx: { cancel() {}, play() {} } }));
vi.mock("./store.js", () => ({ say() {}, refreshView() {} }));
vi.mock("../ui/screens.js", () => ({ refresh() {} }));

/** `state` as a game in which the player has seat `slot`. */
function seat(state, slot) {
    const players = ["@other:x", "@other:x"];
    players[slot] = me;
    syncTurn(game(state), slot);
    return { gid: "g", players, state, joins: [], outbox: [] };
}

/** What a prompt says the player can do, and whether they can. */
const PROMISES = [
    [/break free/i, () => !whyNot({ type: "breakfree" })],
    [/draw two/, () => !whyNot({ type: "draw" })],
    [/swap them all/, () => !whyNot({ type: "redraw" }) && !whyNot({ type: "keep" })],
    [/Confirm the placement/, () => !whyNot({ type: "place" })],
    [/Block another hit/, () => !whyNot({ type: "respond" }) && picks().st.pending.hits.some((_, i) => !picks().blocks.includes(i) && !whyNot({ type: "block", i }))],
    [/Confirm the block/, () => !whyNot({ type: "respond" })],
    [/^Discard/, () => !whyNot({ type: "discard" })],
    [/press Play|place one wound/, () => !whyNot({ type: "play" })],
    [/place one wound/, () => playLabel() === "Place wound"],
    [/press Play/, () => playLabel() === "Play"],
    [/tap (a|the|another)( glowing| second)? (hex|line|dwarf|dwarves|dragon)/i, () => pickableHexes().size > 0],
    [/second dwarf/, () => turnState() === "more"],
    [/Tap the card again/, () => !whyNot({ type: "card", id: picks().card })],
    [/draw two( and discard (one|two))?[.]$/, (hint) => {
        const { st, slot } = picks();
        const over = st.hands[slot].length + 2 - 6;
        return (slot === 0 && st.dragon.netted) || over <= 0 ? !hint.includes("discard") : hint.includes("discard " + ["one", "two"][over - 1]);
    }],
    [/^Your first turn has 1 action:/, () => picks().slot === 0 && !picks().st.dragonFirstDone],
    [/^\d actions? left/, (hint) => parseInt(hint) === picks().st.actionsMax - picks().st.actionsUsed],
    [/(glowing|bright) target/, () => pickableHexes().size > 0],
    [/play a card/i, () => picks().st.hands[picks().slot].some((id) => !whyNot({ type: "card", id }))],
];

describe("the wound choice", () => {
    /** The Warden strikes for two a dragon with the wounds `w`. */
    function strikes(w) {
        const kept = applyAct(initialState(sha256("wounds")), { t: "keep" });
        const st = structuredClone(applyAct(kept, { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
        const id = CARDS.findIndex(({ opts }) => opts.length === 1 && opts[0].k === "strike" && opts[0].n === 2);
        Object.assign(st, { turn: 1, actionsUsed: 0, actionsMax: 2 });
        st.hands[1] = [id];
        st.dragon.w = w;
        const [q, r] = st.dragon.pos;
        st.dwarves[1].pos = [q, r + 1];
        seat(st, 1);
        turnSend({ type: "card", id });
        expect(turnState()).toBe("wounds");
        return woundParts(st).map(({ coming, left, isPicked, isLocked }) => [coming, left, isPicked, isLocked]);
    }

    it("shuts the armour and the full parts, and never the part that takes the wound", () => {
        // [coming, left, isPicked, isLocked]: one wound fills the armour, the other one goes on
        expect(strikes([3, 0, 2, 0])).toEqual([[1, 0, false, true], [1, 1, true, false], [0, 0, false, true], [0, 3, false, false]]);
        // with one space in each, both take a wound: there is nothing to shut
        expect(strikes([4, 1, 1, 2])).toEqual([[0, 0, false, true], [1, 0, true, false], [1, 0, true, false], [0, 1, false, false]]);
    });
});

describe("the prompt", () => {
    it("names only what the player can do, in random games", () => {
        const kept = new Set();
        for (let s = 0; s < 60; s++) {
            const random = rng(sha256("prompt" + s).slice(0, 32));
            const oneOf = (list) => list[random() % list.length];
            let st = initialState(sha256("prompts" + s));
            for (let m = 0; m < 60 && st.winner === -1; m++) {
                const slot = actorOf(st);
                const g = seat(st, slot);
                for (let e = 0; e < 8 && turnState() !== "sent"; e++) {
                    const hint = hintOf(g);
                    PROMISES.forEach(([words, isTrue], i) => {
                        if (!words.test(hint)) return;
                        kept.add(i);
                        if (!isTrue(hint)) expect.fail(`game ${s}, move ${m}, ${turnState()}: ${hint}`);
                    });
                    const taps = [
                        ...ALL_HEXES.map(([q, r]) => ({ type: "tap", q, r })),
                        ...st.hands[slot].map((id) => ({ type: "card", id })),
                        ...(picks().card === -1 ? [] : CARDS[picks().card].opts).map((_, oi) => ({ type: "option", oi })),
                        ...(st.pending ? st.pending.hits : []).map((_, i) => ({ type: "block", i })),
                        { type: "play" },
                    ].filter((event) => !whyNot(event));
                    if (taps.length) turnSend(oneOf(taps));
                }
                const legal = oneOf(legalActions(st));
                st = applyAct(st, legal.t === "play" ? wireAct(legal) : legal);
            }
        }
        expect(kept.size).toBe(PROMISES.length);
    }, 30000);

    it("says why the other option of a card is out, until something is picked for the one that is left", () => {
        const kept = applyAct(initialState(sha256("other")), { t: "keep" });
        const st = structuredClone(applyAct(kept, { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
        const card = (...kinds) => CARDS.findIndex(({ opts }) => opts.map((o) => o.k).join() === kinds.join());
        const [strikeOrStep, stepOrShield] = [card("strike", "step"), card("step", "shield")];
        Object.assign(st, { turn: 1, actionsUsed: 0, actionsMax: 2 });
        st.hands[1] = [strikeOrStep, stepOrShield];
        const g = seat(st, 1);
        expect(promptOf(g).note).toBe("");
        turnSend({ type: "card", id: strikeOrStep });
        expect(promptOf(g)).toEqual({ title: "", text: "Tap a dwarf to move.", note: "Strike 1: none of your dwarves is next to the dragon." });
        turnSend({ type: "cancel" });
        // that a Shield only blocks is on the card
        turnSend({ type: "card", id: stepOrShield });
        expect(promptOf(g).note).toBe("");
    });

    it("names the attack that waits for an answer", () => {
        const kept = applyAct(initialState(sha256("bites")), { t: "keep" });
        const st = structuredClone(applyAct(kept, { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
        st.hands[1] = [CARDS.findIndex(({ opts }) => opts[0].k === "shield")];
        st.pending = { attacker: 0, defender: 1, k: "bite", by: [], hits: [{ target: 1, dmg: 2 }], alloc: [] };
        expect(promptOf(seat(st, 1)).title).toBe("Incoming Bite!");
    });

    it("does not speak of cards to a player who holds none", () => {
        const st = applyAct(applyAct(initialState(sha256("none")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] });
        expect(promptOf(seat({ ...st, turn: 1, actionsUsed: 0, actionsMax: 2, hands: [st.hands[0], []] }, 1)).text).toBe("2 actions left. You hold no cards: draw two.");
    });

    it("does not offer to break free once an action is used", () => {
        const kept = applyAct(initialState(sha256("net")), { t: "keep" });
        const st = structuredClone(applyAct(kept, { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
        st.hands[0] = [CARDS.findIndex(({ opts }) => opts[0].k === "fire")];
        st.dragon.netted = true;
        Object.assign(st, { actionsUsed: 0, actionsMax: 2 });
        expect(promptOf(seat(st, 0)).text).toBe("2 actions left. Your dragon is netted: break free, play a card or draw two.");

        expect(promptOf(seat({ ...st, actionsUsed: 1 }, 0)).text).toBe("1 action left. Your dragon is netted: play a card or draw two.");
    });
});

describe("what the readouts say", () => {
    const start = () => structuredClone(applyAct(applyAct(initialState(sha256("words")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));

    it("tells a full row, a dead dwarf and a used Fury from the others", () => {
        const st = start();
        st.dragon.w = [4, 1, 2, 0];
        expect([0, 1, 2].map((a) => areaText(st, a))).toEqual([
            "Armour: 4 of 4 wounds. The dragon's first 4 wounds go here.",
            "Flight: 1 of 2 wounds. When full, the dragon can't fly.",
            "Fire is full of wounds: the dragon can't breathe fire.",
        ]);
        st.dwarves[0] = { ...st.dwarves[0], hp: 0, alive: false };
        st.furyUsed = true;
        expect([dwarfText(st, 0), dwarfText(st, 1)]).toEqual(["The Archer is dead, so nobody can shoot the Crossbow.", "Warden: 6 of 6 health. The dwarves have used their Fury."]);
    });

    it("promises no Fury from a Warden who would die of it", () => {
        const st = start();
        expect(dwarfText(st, 1)).toBe("Warden: 6 of 6 health. Fury costs him 1 and gives an action.");
        st.dwarves[1].hp = 1;
        expect(dwarfText(st, 1)).toBe("Warden: 1 of 6 health. Fury costs 1, so he has too little left for it.");
    });

    it("tells of the figures before the cards are dealt, too", () => {
        expect([dragonText(UNDEALT), dwarvesText(UNDEALT), areaText(UNDEALT, 1), dwarfText(UNDEALT, 2)]).toEqual([
            "The dragon has 11 of 11 health left. At zero, the dwarves win.",
            "The dwarves have 15 health left. At zero, the dragon wins.",
            "Flight: 0 of 2 wounds. When full, the dragon can't fly.",
            "Netter: 4 of 4 health. Only he can throw the Net.",
        ]);
    });

    it("counts the actions of whoever has the turn, and what a draw brings and costs", () => {
        const st = Object.assign(start(), { turn: 1, actionsUsed: 1, actionsMax: 2 });
        expect([actionsText(st, 1), actionsText(st, 0)]).toEqual(["You have 1 action left. A card or a draw costs one.", "The dwarves have 1 action left. A card or a draw costs one."]);
        expect(actionsText({ ...st, pending: {} }, 1)).toBe("You have 1 action left after this.");
        st.hands[1] = [...st.hands[1], ...st.decks[1].splice(0, 5 - st.hands[1].length)];
        expect(deckText(st, 1)).toBe(`Draw two for one action. ${st.decks[1].length} cards left. You hold 5 cards, so you then discard one.`);
        st.decks[1].length = 1;
        expect(deckText(st, 1)).toBe("Draw one for one action. 1 card left.");
    });
});

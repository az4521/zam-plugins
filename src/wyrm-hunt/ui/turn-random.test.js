// Random games played through the turn machine, with fixed seeds: after every event, what the game
// offers is exactly what it takes, and everything else has a reason.
import { describe, expect, it } from "vitest";
import { ALL_HEXES, CARDS, actorOf, applyAct, hk, initialState, legalActions, playOptions, rng, sha256, wireAct } from "../rules.js";
import { game } from "./turn-fixture.js";
import { PICKING, pickableHexes, picks, syncTurn, targetsNow, turnSend, turnState, whyNot } from "./turn.js";

const GAMES = 120;
const PICKS_PER_MOVE = 12;
const BUTTONS = ["keep", "redraw", "place", "respond", "discard", "draw", "breakfree", "fury", "play", "cancel"];
const WITH_PLAY = new Set(["more", "confirm", "wounds"]);

/** Everything the player could tap or press now, whether it does something or not. */
function everything(st, slot) {
    const { card } = picks();
    return [
        ...ALL_HEXES.map(([q, r]) => ({ type: "tap", q, r })),
        ...(slot === -1 ? [] : st.hands[slot]).map((id) => ({ type: "card", id })),
        ...(card === -1 ? [] : CARDS[card].opts).map((_, oi) => ({ type: "option", oi })),
        ...(st.pending ? st.pending.hits : []).map((_, i) => ({ type: "block", i })),
        ...[0, 1, 2, 3].map((a) => ({ type: "area", a })),
        ...BUTTONS.map((type) => ({ type })),
    ];
}

/** What is wrong with the reason `no`, or "". */
function flawOf(no) {
    if (!no.tag || no.tag.length > 26) return "tag";
    if (!/^[A-Z].*[.!?]$/.test(no.text) || /—|undefined|NaN/.test(no.text + no.tag)) return "text";
    return "";
}

/** The picks as text, to compare them. */
const written = () => JSON.stringify([turnState(), { ...picks(), st: null }]);

/** What is wrong with the picks in the current state, or "". */
function flawOfPicks() {
    const state = turnState();
    const { card, opt, chosen, cur, act, woundOrder, blocks, discard, place, st, slot } = picks();
    if (!["ready", "option", "target", "more", "confirm", "wounds", "sent", "watching", "hands", "placing", "placed", "blocking", "discarding"].includes(state)) return "a state to pass through";
    if ((state === "sent") !== !!act) return "a move to send";
    if ((WITH_PLAY.has(state) || act?.t === "play") !== !!chosen) return "a complete play";
    if (cur !== -1 && state !== "target") return "a dwarf is up";
    if (PICKING.has(state) && state !== "ready" ? card === -1 : state !== "sent" && card !== -1) return "a card";
    if (PICKING.has(state) && (state === "ready" || state === "option") !== (opt === -1)) return "an option";
    if (woundOrder.length && state !== "wounds" && state !== "sent") return "wounds";
    if (blocks.length && state !== "blocking" && state !== "sent") return "blocks";
    if (new Set(blocks).size !== blocks.length) return "a block twice";
    if (state === "discarding" && discard.length > st.needDiscard) return "discards";
    if (state === "placed" && place.includes(null)) return "a dwarf to place";
    if (state === "blocking" && blocks.length > st.hands[slot].length) return "more blocks than cards";
    return "";
}

describe("random games", () => {
    it("offer exactly what they take, and say why not for the rest", () => {
        let events = 0;
        const seen = new Set();
        for (let s = 0; s < GAMES; s++) {
            const random = rng(sha256("events" + s).slice(0, 32));
            const oneOf = (list) => list[random() % list.length];
            let st = initialState(sha256("random" + s));
            for (let m = 0; m < 60 && st.winner === -1; m++) {
                const slot = actorOf(st);
                const where = () => `game ${s}, move ${m}, ${turnState()}: `;
                // the other side and a spectator can do nothing, and hear why
                for (const other of [1 - slot, -1]) {
                    syncTurn(game(st), other);
                    for (const event of everything(st, other)) {
                        const no = whyNot(event);
                        if (!no || flawOf(no)) expect.fail(where() + JSON.stringify([other, event, no]));
                    }
                }

                syncTurn(game(st), slot);
                let act = null;
                for (let e = 0; e < PICKS_PER_MOVE && !act; e++) {
                    const state = turnState();
                    seen.add(state);
                    const all = everything(st, slot);
                    const refusals = all.map(whyNot);
                    const allowed = all.filter((_, i) => !refusals[i]);
                    for (const [i, no] of refusals.entries()) if (no && flawOf(no)) expect.fail(where() + JSON.stringify([all[i], no]));

                    // the hexes and figures on offer are those that take a tap, and the lit ones are among them
                    const taps = allowed.filter(({ type }) => type === "tap").map(({ q, r }) => hk(q, r));
                    const offered = [...pickableHexes()].sort();
                    if (offered.join() !== taps.sort().join()) expect.fail(where() + `offers ${offered}, takes ${taps}`);
                    const lit = targetsNow();
                    for (const key of [...lit.hexes, ...[...lit.dwarves].map((i) => hk(...st.dwarves[i].pos))]) if (!offered.includes(key)) expect.fail(where() + `lights ${key}`);

                    // cards and buttons are free when the rules have a use for them
                    if (state === "ready") {
                        const kinds = new Set(legalActions(st).map(({ t }) => t));
                        for (const type of ["draw", "breakfree", "fury"]) expect([where() + type, !whyNot({ type })]).toEqual([where() + type, kinds.has(type)]);
                        for (const id of st.hands[slot]) expect([where() + id, !whyNot({ type: "card", id })]).toEqual([where() + id, playOptions(st, slot, id).length > 0]);
                    }

                    // whatever is picked can be put back
                    const { card, blocks, discard } = picks();
                    if ((card !== -1 || blocks.length || discard.length) && whyNot({ type: "cancel" })) expect.fail(where() + "Cancel is refused");

                    // one event at random: mostly one that is allowed, picks before buttons
                    const helpful = allowed.filter(({ type }) => type !== "cancel" && type !== "draw" && type !== "fury");
                    const event = random() % 4 && helpful.length ? oneOf(helpful) : oneOf(random() % 2 ? allowed : all);
                    const isAllowed = allowed.includes(event);
                    const before = written();
                    const picked = picks();
                    events++;
                    expect(turnSend(event)).toBe(isAllowed);
                    if (isAllowed === (written() === before)) expect.fail(where() + JSON.stringify(event) + (isAllowed ? " does nothing" : " changes the picks"));
                    if (!isAllowed) expect(picks()).toBe(picked);
                    if (flawOfPicks()) expect.fail(where() + flawOfPicks() + " after " + JSON.stringify(event));
                    if (event.type === "cancel" && isAllowed) expect(turnState()).toBe(PICKING.has(state) ? "ready" : state);
                    if (event.type === "play" && isAllowed) expect(["wounds", "sent"]).toContain(turnState());

                    if (turnState() !== "sent") continue;
                    seen.add("sent");
                    const next = applyAct(st, picks().act);
                    if (!next) expect.fail(where() + "sends " + JSON.stringify(picks().act));
                    if (random() % 2) act = picks().act;
                    else {
                        // a move that could not be sent can be taken back
                        expect(turnSend("cancel")).toBe(true);
                        if (["sent", "watching"].includes(turnState()) || picks().act) expect.fail(where() + "after a cancel");
                    }
                }
                if (!act) {
                    const legal = oneOf(legalActions(st));
                    act = legal.t === "play" ? wireAct(legal) : legal;
                }
                st = applyAct(st, act);
            }
        }
        expect(events).toBeGreaterThan(20000);
        expect([...seen].sort()).toEqual(["blocking", "confirm", "discarding", "hands", "more", "option", "placed", "placing", "ready", "sent", "target", "wounds"]);
    }, 60000);
});

import { describe, expect, it } from "vitest";
import { CARDS, DIRS, actorOf, applyAct, initialState, keyOf, legalActions, playOptions, rng, sha256, wireAct } from "../rules.js";
import { picks, syncTurn, turnSend, turnState } from "./turn.js";

const game = (st, gid = "g") => ({ gid, state: st });

/** A game after `moves` random legal moves from seed `seed`, stopped early when the game ends. */
function playedState(seed, moves) {
    const random = rng(sha256(seed + ":moves").slice(0, 32));
    let st = initialState(sha256(seed));
    for (let i = 0; i < moves && st.winner === -1; i++) {
        const acts = legalActions(st);
        const a = acts[random() % acts.length];
        st = applyAct(st, a.t === "play" ? wireAct(a) : a);
    }
    return st;
}
/** The first state from seed `seed`, after at least `moves` moves, in which the player to move picks a play. */
function pickingState(seed, moves) {
    for (let n = moves; n < moves + 60; n++) {
        const st = playedState(seed, n);
        if (st.winner === -1 && st.phase === "play" && !st.pending && !st.needDiscard) return st;
    }
    throw new Error("no state to pick a play in");
}

/** The taps that pick play `o` on the board: its dwarves and hexes in order. */
function tapsFor(st, o) {
    const at = (p) => ({ type: "tap", q: p[0], r: p[1] });
    switch (o.k) {
        case "move":
        case "flight":
            return [at(o.to)];
        case "fire":
            return [at([st.dragon.pos[0] + DIRS[o.dir][0], st.dragon.pos[1] + DIRS[o.dir][1]])];
        case "bite":
            return [at(st.dwarves[o.target].pos)];
        case "strike":
        case "crossbow":
        case "rally":
            return o.dwarves.map((i) => at(st.dwarves[i].pos));
        case "step":
        case "march":
            return o.moves.flatMap(([i, q, r]) => [at(st.dwarves[i].pos), at([q, r])]);
        default:
            return [];
    }
}

describe("turn machine", () => {
    it("follows the rules: hand decision, placing, then the dragon's first move", () => {
        let st = initialState(sha256("phases"));
        syncTurn(game(st), 0);
        expect(turnState()).toBe("hands");
        syncTurn(game(st), 1);
        expect(turnState()).toBe("watching");

        st = applyAct(st, { t: "keep" });
        syncTurn(game(st), 1);
        expect(turnState()).toBe("placing");
        turnSend({ type: "tap", q: 2, r: 0 });
        turnSend({ type: "tap", q: 0, r: 0 }); // the dragon's hex is too close
        expect(picks().place).toEqual([[2, 0], null, null]);
        turnSend({ type: "tap", q: 2, r: 0 }); // picks the Archer up again
        expect(picks().place).toEqual([null, null, null]);

        st = applyAct(st, { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] });
        syncTurn(game(st), 0);
        expect(turnState()).toBe("ready");
        syncTurn(game(st), 0, true); // the game was resigned
        expect(turnState()).toBe("watching");
    });

    it("keeps the picks while the game state stays the same, and drops them when it changes", () => {
        const st = pickingState("keep", 6);
        const slot = actorOf(st);
        syncTurn(game(st), slot);
        expect(turnState()).toBe("ready");
        const id = st.hands[slot].find((c) => playOptions(st, slot, c).length);
        turnSend({ type: "card", id });
        expect(picks().card).toBe(id);
        syncTurn(game(st), slot);
        expect(picks().card).toBe(id);
        syncTurn(game({ ...st }), slot);
        expect(turnState()).toBe("ready");
        expect(picks().card).toBe(-1);
    });

    it("ignores picks that do not fit the state", () => {
        const st = initialState(sha256("ignore"));
        syncTurn(game(st), 1);
        expect(turnSend({ type: "card", id: st.hands[1][0] })).toBe(false);
        expect(turnSend({ type: "tap", q: 1, r: 1 })).toBe(false);
        expect(turnState()).toBe("watching");
    });

    it("blocks no more hits than the player holds defence cards for, swapping the oldest pick", () => {
        // the dragon breathes fire along a line of three dwarves
        let st = applyAct(applyAct(initialState(sha256("block")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] });
        st = JSON.parse(JSON.stringify(st));
        st.dragon.pos = [-2, 0];
        st.dwarves.forEach((d, i) => (d.pos = [i - 1, 0]));
        const fire = CARDS.findIndex((c) => c.opts[0].k === "fire");
        const shield = CARDS.findIndex((c) => c.opts.length === 1 && c.opts[0].k === "shield");
        st.hands[0] = [fire];
        st.hands[1] = [shield, shield + 1];
        st = applyAct(st, { t: "play", card: fire, opt: 0, dir: 0 });
        syncTurn(game(st), 1);
        expect(turnState()).toBe("blocking");
        turnSend({ type: "block", i: 0 });
        turnSend({ type: "block", i: 1 });
        expect(picks().blocks).toEqual([0, 1]);
        // with both Shields in use, a third pick replaces the oldest
        turnSend({ type: "block", i: 2 });
        expect(picks().blocks).toEqual([1, 2]);
        turnSend({ type: "block", i: 1 });
        turnSend({ type: "block", i: 0 });
        expect(picks().blocks).toEqual([0, 2]);
    });

    it("lets a second dwarf join Rally before placing wounds, or finishes with one", () => {
        const st = structuredClone(applyAct(applyAct(initialState(sha256("rally")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
        const card = CARDS.findIndex((c) => c.opts[0].k === "rally");
        st.turn = 1;
        st.hands[1] = [card];
        st.dragon.w = [4, 2, 0, 0];
        st.dwarves[0].pos = [1, 0];
        st.dwarves[1].pos = [0, 1];
        syncTurn(game(st), 1);
        turnSend({ type: "card", id: card });
        turnSend({ type: "tap", q: 1, r: 0 });
        expect(picks().rallyOpen).toBe(true);
        turnSend("finishRally");
        expect(picks().rallyOpen).toBe(false);
        turnSend({ type: "area", a: 3 });
        expect(picks().alloc).toEqual([3]);

        turnSend("cancel");
        turnSend({ type: "card", id: card });
        turnSend({ type: "tap", q: 1, r: 0 });
        turnSend({ type: "tap", q: 0, r: 1 });
        expect(picks().rallyOpen).toBe(false);
        expect(picks().chosen.dwarves).toEqual([0, 1]);
        expect(picks().alloc).toEqual([2, 2]);
        turnSend({ type: "area", a: 3 });
        expect(picks().alloc).toEqual([3, 2]);
    });

    it("makes the picks that have only one answer", () => {
        const base = applyAct(applyAct(initialState(sha256("auto")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] });
        const dwarvesTurn = (setup) => {
            const st = JSON.parse(JSON.stringify(base));
            Object.assign(st, { turn: 1, actionsUsed: 0, actionsMax: 2 });
            setup(st);
            syncTurn(game(st, "auto:" + Math.random()), 1);
            return st;
        };
        const card = (k) => CARDS.findIndex((c) => c.side === 1 && c.opts.length === 1 && c.opts[0].k === k);

        // one dwarf beside the dragon: Strike strikes with him at once
        dwarvesTurn((st) => {
            st.dwarves.forEach((d, i) => (d.pos = [[1, 0], [0, 2], [-2, 2]][i]));
            st.hands[1] = [card("strike")];
        });
        turnSend({ type: "card", id: card("strike") });
        expect(turnState()).toBe("submit");
        expect(picks().chosen.dwarves).toEqual([0]);

        // the Archer in line with the dragon: Crossbow shoots at once
        dwarvesTurn((st) => {
            st.dwarves.forEach((d, i) => (d.pos = [[2, 0], [0, 2], [-2, 2]][i]));
            st.hands[1] = [card("crossbow")];
        });
        turnSend({ type: "card", id: card("crossbow") });
        expect(turnState()).toBe("submit");

        // one dwarf alive: March picks him, and only his hex is left to choose
        dwarvesTurn((st) => {
            st.dwarves.forEach((d, i) => ((d.alive = i === 1), (d.pos = [[2, 0], [0, 2], [-2, 2]][i])));
            st.hands[1] = [card("march")];
        });
        turnSend({ type: "card", id: card("march") });
        expect(turnState()).toBe("target");
        expect(picks().cur).toBe(1);
    });

    // every play the rules allow can be picked with taps, and nothing else gets sent
    it("picks every legal play with cards, options and taps", () => {
        let checked = 0;
        for (let s = 0; s < 30; s++) {
            const st = pickingState("plays" + s, 4 + s * 2);
            const slot = actorOf(st);
            for (const o of legalActions(st)) {
                if (o.t !== "play") continue;
                // tapping the dwarf being moved puts him down, so staying put is not a tap
                if (o.moves && o.moves.some(([i, q, r]) => st.dwarves[i].pos[0] === q && st.dwarves[i].pos[1] === r)) continue;
                syncTurn(game(st, "plays" + s + ":" + checked), slot);
                expect(turnState()).toBe("ready");
                turnSend({ type: "card", id: o.card });
                if (turnState() === "option") turnSend({ type: "option", oi: o.opt });
                // a pick with one possible answer is made for the player: tap only what is still open
                for (const tap of tapsFor(st, o)) {
                    if (turnState() === "submit" || turnState() === "confirm" && keyOf(picks().chosen) === keyOf(o)) break;
                    const mover = picks().cur !== -1 && st.dwarves[picks().cur].pos;
                    if (mover && mover[0] === tap.q && mover[1] === tap.r) continue;
                    turnSend(tap);
                }
                expect(["submit", "confirm"]).toContain(turnState());
                expect(keyOf(picks().chosen)).toBe(keyOf(o));
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(200);
    });
});

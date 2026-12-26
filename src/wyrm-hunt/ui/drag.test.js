import { describe, expect, it } from "vitest";
import { ALL_HEXES, CARDS, actorOf, applyAct, hk, initialState, keyOf, playOptions, sha256 } from "../rules.js";
import { dropTargets, picksOfDrop, takesDrop } from "./drag.js";
import { game, pickingState, staysPut, tapsFor } from "./turn-fixture.js";
import { picks, syncTurn, turnSend, turnState } from "./turn.js";

describe("letting a card go", () => {
    /** The dwarves' or the dragon's turn, with one card in hand and the pieces where `setup` puts them. */
    function holding(side, spec, setup = () => {}) {
        const st = structuredClone(applyAct(applyAct(initialState(sha256("drag")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
        const id = CARDS.findIndex((c) => c.side === side && c.opts.map((o) => o.k).join() === spec);
        Object.assign(st, { turn: side, actionsUsed: 0, actionsMax: 2 });
        st.hands[side] = [id];
        setup(st);
        syncTurn(game(st, "drag:" + Math.random()), side);
        turnSend({ type: "card", id });
        return id;
    }
    const drop = (hex) => {
        const events = picksOfDrop(turnState(), picks(), hex);
        events?.forEach((event) => turnSend(event));
        return events;
    };
    const besideDragon = (st) => (st.dwarves[0].pos = [1, 0]);

    it("puts a card back beside the board and on a hex it can't use", () => {
        holding(0, "bite", besideDragon);
        expect(drop(null)).toBe(null);
        expect(drop([-2, 2])).toBe(null);
    });

    it("plays a card without a target anywhere on the board, and only there", () => {
        const id = holding(1, "net");
        expect(picksOfDrop(turnState(), picks(), null)).toBe(null);
        expect(drop([-1, 2])).toEqual([{ type: "card", id }]);
        expect(turnState()).toBe("sent");
    });

    it("uses the one option the target fits", () => {
        holding(0, "bite,move", besideDragon);
        expect(turnState()).toBe("option");
        drop([1, 0]);
        expect(turnState()).toBe("sent");
        expect(picks().chosen).toMatchObject({ k: "bite", target: 0 });

        holding(0, "bite,move", besideDragon);
        drop([-1, 0]);
        expect(picks().chosen).toMatchObject({ k: "move", to: [-1, 0] });
    });

    it("asks for the option when both fit the target, or none does", () => {
        holding(1, "strike,step", besideDragon);
        // the dwarf beside the dragon can strike and step
        expect(drop([1, 0])).toEqual([{ type: "aim", q: 1, r: 0 }]);
        expect(turnState()).toBe("option");
        expect(drop([-1, -1])).toEqual([]);
        expect(turnState()).toBe("option");
        // only a strike goes to the dragon
        drop([0, 0]);
        expect(picks().chosen).toMatchObject({ k: "strike", dwarves: [0] });
    });

    it("makes the first pick of a Step; a tap makes the second", () => {
        holding(1, "march");
        drop([2, 0]);
        expect(turnState()).toBe("target");
        expect(picks().cur).toBe(0);
        turnSend({ type: "tap", q: 1, r: 0 });
        expect(picks().chosen.moves).toEqual([[0, 1, 0]]);
    });

    it("lets the last dwarf take a card, and asks what for when he could also strike", () => {
        const alone = (st) => {
            besideDragon(st);
            st.dwarves[1].alive = st.dwarves[2].alive = false;
        };
        holding(1, "strike,step", alone);
        expect(drop([1, 0])).toEqual([{ type: "aim", q: 1, r: 0 }]);
        expect(turnState()).toBe("option");

        holding(1, "step,shield", alone);
        expect(drop([1, 0])).toEqual([]);
        expect(turnState()).toBe("target");
        expect(picks().cur).toBe(0);
    });

    it("leaves the wounds past the armour to the player", () => {
        holding(1, "strike", (st) => {
            besideDragon(st);
            st.dragon.w = [4, 0, 0, 0];
        });
        drop([0, 0]);
        expect(turnState()).toBe("wounds");
        expect(picks().alloc).toHaveLength(1);
    });

    // for every card on both sides, in many positions: a drop and the taps after it pick every
    // play that taps alone pick, and the board lights exactly the hexes that take the card
    it("picks the same plays as taps do, and lights what takes the card", () => {
        const played = new Set();
        for (let s = 0; s < 40; s++) {
            const st = pickingState("drag" + s, 4 + s * 2);
            const slot = actorOf(st);
            const pickUp = (id) => {
                turnSend("cancel");
                turnSend({ type: "card", id });
            };
            syncTurn(game(st, "drag" + s), slot);
            CARDS.forEach((card, id) => {
                if (card.side !== slot) return;
                const plays = playOptions(st, slot, id);
                if (!plays.length) return;
                pickUp(id);
                const { hexes, dwarves } = dropTargets(turnState(), picks());
                const lit = new Set([...hexes, ...[...dwarves].map((i) => hk(...st.dwarves[i].pos))]);
                // a Net lights the dragon, and may be let go anywhere
                const isNet = picks().chosen?.k === "net";
                for (const hex of ALL_HEXES) {
                    expect([hex, isNet || lit.has(hk(...hex))]).toEqual([hex, takesDrop(turnState(), picks(), hex)]);
                }

                for (const o of plays) {
                    if (staysPut(st, o)) continue;
                    const isDone = () => !!picks().chosen && keyOf(picks().chosen) === keyOf(o);
                    const finish = (taps) => {
                        if (turnState() === "option") turnSend({ type: "option", oi: o.opt });
                        for (const tap of taps) {
                            if (isDone()) return;
                            const mover = picks().cur !== -1 && st.dwarves[picks().cur].pos;
                            if (!mover || mover[0] !== tap.q || mover[1] !== tap.r) turnSend(tap);
                        }
                    };
                    syncTurn(game(st, "tapped" + s + keyOf(o)), slot);
                    pickUp(id);
                    finish(tapsFor(st, o));
                    const tapped = keyOf(picks().chosen);

                    syncTurn(game(st, "dragged" + s + keyOf(o)), slot);
                    pickUp(id);
                    const taps = tapsFor(st, o);
                    // the dwarf who is the only one that can move is picked already: the card goes to his hex
                    const isForced = picks().cur !== -1 || (turnState() === "confirm" && o.moves);
                    const [target, ...rest] = isForced ? taps.slice(1) : taps;
                    // a Net goes to the dragon's hex, which nothing else of its card can use
                    const events = drop(target ? [target.q, target.r] : st.dragon.pos);
                    expect(events).not.toBe(null);
                    // asked for the option, the player goes on with taps
                    finish(events.length ? rest : taps);
                    expect(keyOf(picks().chosen)).toBe(tapped);
                    expect(tapped).toBe(keyOf(o));
                    played.add(id);
                }
                syncTurn(game(st, "drag" + s), slot);
            });
        }
        // every card but the ones that only block
        const wanted = CARDS.map((_, id) => id).filter((id) => !CARDS[id].opts.every((o) => o.k === "guard" || o.k === "shield"));
        expect([...played].sort((a, b) => a - b)).toEqual(wanted);
    }, 30000);
});

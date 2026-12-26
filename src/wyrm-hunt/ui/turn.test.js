import { describe, expect, it } from "vitest";
import { CARDS, actorOf, applyAct, hk, initialState, keyOf, legalActions, playOptions, sha256 } from "../rules.js";
import { game, pickingState, staysPut, tapsFor } from "./turn-fixture.js";
import { cardReach, fireOver, pickableHexes, picks, syncTurn, targetsNow, turnSend, turnState, whyNot } from "./turn.js";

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
        expect(picks().blocks).toEqual([2, 0]);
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
        expect(turnState()).toBe("more");
        turnSend("play");
        expect(turnState()).toBe("wounds");
        turnSend({ type: "area", a: 3 });
        expect(picks().alloc).toEqual([3]);

        turnSend("cancel");
        turnSend({ type: "card", id: card });
        turnSend({ type: "tap", q: 1, r: 0 });
        turnSend({ type: "tap", q: 0, r: 1 });
        expect(turnState()).toBe("wounds");
        expect(picks().chosen.dwarves).toEqual([0, 1]);
        expect(picks().alloc).toEqual([2, 2]);
        turnSend({ type: "area", a: 3 });
        expect(picks().alloc).toEqual([3, 2]);
    });

    describe("what the board marks", () => {
        /** The turn of `slot` with one card, whose options are `kinds`, and the pieces where `pos` puts them. */
        function holding(slot, kinds, pos) {
            const st = structuredClone(applyAct(applyAct(initialState(sha256("marks")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
            const card = CARDS.findIndex((c) => c.side === slot && c.opts.map((o) => o.k).join() === kinds);
            Object.assign(st, { turn: slot, actionsUsed: 0, actionsMax: 2 });
            st.hands[slot] = [card];
            st.dwarves.forEach((d, i) => (d.pos = pos[i]));
            syncTurn(game(st), slot);
            turnSend({ type: "card", id: card });
        }
        const TWO_NEAR = [[1, 0], [0, 1], [-2, 0]];

        it("the dragon, for every card that goes at him and no other", () => {
            for (const [kinds, isAtDragon] of [["strike", true], ["rally", true], ["crossbow", true], ["net", true], ["step,shield", false], ["march", false]]) {
                holding(1, kinds, TWO_NEAR);
                expect(targetsNow().dragon, kinds).toBe(isAtDragon);
            }
        });

        it("lets a tap on the dragon throw the net, but on no other hex", () => {
            holding(1, "net", TWO_NEAR);
            expect([...pickableHexes()]).toEqual([hk(0, 0)]);
            expect(turnSend({ type: "tap", q: -1, r: 0 })).toBe(false);
            expect(turnSend({ type: "tap", q: 0, r: 0 })).toBe(true);
            expect(picks().chosen.k).toBe("net");
        });

        it("the targets of both options while the player chooses between them", () => {
            holding(1, "strike,step", TWO_NEAR);
            expect(turnState()).toBe("option");
            const both = cardReach(-1);
            expect(both.dragon).toBe(true);
            expect([...both.dwarves].sort()).toEqual([0, 1, 2]);
            // the Archer and the Warden could strike as well as step: a tap on them would not be clear
            expect(targetsNow()).toEqual({ hexes: new Set(), dwarves: new Set([2]), dragon: true });
            expect([...pickableHexes()].sort()).toEqual([hk(-2, 0), hk(0, 0)].sort());
        });

        it("the whole line of the fire that a hex stands for", () => {
            holding(0, "fire", [[0, 2], [0, 1], [2, 0]]);
            expect(fireOver(0, 1)).toEqual([[0, 1], [0, 2]]);
            expect(fireOver(2, 0)).toEqual([[1, 0], [2, 0]]);
            expect(fireOver(-1, 0)).toEqual([]);
        });
    });

    describe("a tap on the board while a card waits for its option", () => {
        /** The turn of `slot` with one card, whose options are `kinds`, picked, and the dwarves on the hexes `pos`. */
        function choosing(slot, kinds, pos, wounds = [0, 0, 0, 0]) {
            const st = structuredClone(applyAct(applyAct(initialState(sha256("either")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
            const card = CARDS.findIndex((c) => c.side === slot && c.opts.map((o) => o.k).join() === kinds);
            Object.assign(st, { turn: slot, actionsUsed: 0, actionsMax: 2 });
            st.hands[slot] = [card];
            st.dragon.w = wounds;
            st.dwarves.forEach((d, i) => (d.pos = pos[i]));
            syncTurn(game(st, "either:" + Math.random()), slot);
            turnSend({ type: "card", id: card });
            expect(turnState()).toBe("option");
        }
        const tap = (q, r) => turnSend({ type: "tap", q, r });

        it("on the dragon itself plays no Move that stays where it is", () => {
            choosing(0, "bite,move", [[1, 0], [0, 2], [-2, 0]]);
            expect(tap(0, 0)).toBe(false);
            expect(turnState()).toBe("option");
            expect(whyNot({ type: "tap", q: 0, r: 0 })).toEqual({ tag: "Already there", text: "Move 2: your dragon is there already. It moves to another hex." });
        });

        it("does not ask for a wound while the option is open", () => {
            // the armour is full, the crossbow's way is clear, and the hex is too far for a Step
            choosing(1, "crossbow,step", [[2, 0], [0, 2], [-2, 0]], [4, 0, 0, 0]);
            expect(whyNot({ type: "tap", q: 1, r: -2 })).toEqual({ tag: "No use there", text: "Neither use of this card works there." });
        });

        it("plays the one option that has a use for the target", () => {
            choosing(0, "bite,move", [[1, 0], [0, 2], [-2, 0]]);
            tap(1, 0);
            expect([turnState(), picks().chosen]).toMatchObject(["sent", { k: "bite", target: 0 }]);

            choosing(0, "bite,move", [[1, 0], [0, 2], [-2, 0]]);
            tap(-1, 0);
            expect([turnState(), picks().chosen]).toMatchObject(["sent", { k: "move", to: [-1, 0] }]);
        });

        it("goes on with what the option still needs", () => {
            // only a Step moves the Netter, who is then up
            choosing(1, "strike,step", [[1, 0], [0, 1], [-2, 0]]);
            tap(-2, 0);
            expect([turnState(), picks().cands[0].k, picks().cur]).toEqual(["target", "step", 2]);

            // only a strike goes at the dragon, and two could make it
            choosing(1, "strike,step", [[1, 0], [0, 1], [-2, 0]]);
            tap(0, 0);
            expect([turnState(), picks().cands[0].k]).toEqual(["target", "strike"]);
            expect(whyNot({ type: "tap", q: 0, r: 0 })).toMatchObject({ isQuestion: true, dwarves: [0, 1] });

            // one can, and the armour is full
            choosing(1, "strike,step", [[1, 0], [0, 2], [-2, 0]], [4, 0, 0, 0]);
            tap(0, 0);
            expect([turnState(), picks().chosen.k]).toEqual(["wounds", "strike"]);
        });

        it("asks when both could be meant, and says so when none is", () => {
            choosing(1, "strike,step", [[1, 0], [0, 1], [-2, 0]]);
            expect(whyNot({ type: "tap", q: 1, r: 0 })).toMatchObject({ tag: "Pick a use", isQuestion: true });
            expect(whyNot({ type: "tap", q: 2, r: -2 })).toEqual({ tag: "No use there", text: "Neither use of this card works there." });
            // where a use has a reason of its own, that is said
            choosing(1, "strike,step", [[1, 0], [0, 2], [-2, 0]]);
            expect(whyNot({ type: "tap", q: 0, r: 2 })).toBe(null);
            choosing(0, "bite,move", [[1, 0], [0, 2], [-2, 0]]);
            expect(whyNot({ type: "tap", q: 0, r: 2 })).toEqual({ tag: "No use there", text: "Bite 2: the Warden is not next to your dragon, so it can't bite there. Move 2: the Warden stands there." });
            choosing(1, "strike,step", [[1, 0], [0, 1], [-2, 0]]);
            // the Archer could step there, but nobody has said yet that he goes
            expect(whyNot({ type: "tap", q: 2, r: 0 })).toMatchObject({ tag: "Pick a dwarf", text: "First tap the dwarf who should move." });
            expect(tap(1, 0)).toBe(false);
            expect(turnState()).toBe("option");
        });
    });

    describe("a tap on the board during an attack", () => {
        const tap = (q, r) => turnSend({ type: "tap", q, r });
        const cardWith = (kind) => CARDS.findIndex((c) => c.opts.length === 1 && c.opts[0].k === kind);
        /** The dragon at [0, 0], the Archer, Warden and Netter around him, and an attack by the side that does not hold `hand`. */
        function attack(slot, hand, hits) {
            const st = structuredClone(applyAct(applyAct(initialState(sha256("tap")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
            st.dwarves.forEach((d, i) => (d.pos = [[0, 2], [0, 1], [1, 0]][i]));
            st.hands[slot] = hand;
            st.turn = 1 - slot;
            st.pending = { attacker: 1 - slot, defender: slot, k: slot ? "fire" : "rally", by: slot ? [] : [1, 2], hits, alloc: [] };
            syncTurn(game(st), slot);
        }

        it("blocks the hit on a dwarf, and answers when he is tapped again", () => {
            attack(1, [cardWith("shield")], [{ target: 1, dmg: 2 }, { target: 0, dmg: 2 }]);
            expect([...pickableHexes()].sort()).toEqual([hk(0, 1), hk(0, 2)].sort());

            tap(0, 2);
            expect([turnState(), picks().blocks]).toEqual(["blocking", [1]]);
            tap(0, 1); // the one Shield goes to the Warden instead
            expect(picks().blocks).toEqual([0]);
            tap(0, 1);
            expect(picks().act).toEqual({ t: "respond", block: [0] });
        });

        it("blocks one hit on the dragon after another, and answers when no Guard is left", () => {
            attack(0, [cardWith("guard"), cardWith("bite")], [{ target: -1, dmg: 1 }, { target: -1, dmg: 1 }]);

            tap(0, 0);
            expect([turnState(), picks().blocks]).toEqual(["blocking", [0]]);
            tap(0, 0);
            expect(picks().act).toEqual({ t: "respond", block: [0] });
        });

        it("says why it blocks nothing", () => {
            attack(1, [cardWith("shield")], [{ target: 1, dmg: 2 }]);
            expect(whyNot({ type: "tap", q: 1, r: 0 }).text).toBe("The Netter is not hit by this attack.");
            expect(whyNot({ type: "tap", q: 0, r: 0 }).text).toBe("The dragon is not hit by this attack.");
            expect(whyNot({ type: "tap", q: 2, r: 0 }).text).toBe("First answer the attack.");

            attack(1, [cardWith("strike")], [{ target: 1, dmg: 2 }]);
            expect(whyNot({ type: "tap", q: 0, r: 1 }).text).toBe("You have no Shield to block with.");
            expect(pickableHexes().size).toBe(0);
        });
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
        expect(turnState()).toBe("confirm");
        expect(picks().chosen.dwarves).toEqual([0]);

        // the Archer in line with the dragon: Crossbow shoots at once
        dwarvesTurn((st) => {
            st.dwarves.forEach((d, i) => (d.pos = [[2, 0], [0, 2], [-2, 2]][i]));
            st.hands[1] = [card("crossbow")];
        });
        turnSend({ type: "card", id: card("crossbow") });
        expect(turnState()).toBe("confirm");

        // one dwarf alive: March picks him, and only his hex is left to choose
        dwarvesTurn((st) => {
            st.dwarves.forEach((d, i) => ((d.alive = i === 1), (d.pos = [[2, 0], [0, 2], [-2, 2]][i])));
            st.hands[1] = [card("march")];
        });
        turnSend({ type: "card", id: card("march") });
        expect(turnState()).toBe("target");
        expect(picks().cur).toBe(1);
    });

    /** The dragon to move, one dwarf beside it, holding a card with `spec` as its only options. */
    function dragonHolding(spec) {
        const st = JSON.parse(JSON.stringify(applyAct(applyAct(initialState(sha256("confirm")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] })));
        const id = CARDS.findIndex((c) => c.side === 0 && c.opts.map((o) => o.k).join() === spec);
        st.dwarves[0].pos = [1, 0];
        st.hands[0] = [id];
        syncTurn(game(st, "confirm:" + Math.random()), 0);
        return id;
    }

    it("waits for confirmation when the card tap alone completes a play", () => {
        const id = dragonHolding("bite");

        turnSend({ type: "card", id });

        expect(turnState()).toBe("confirm");
        expect(picks().chosen.target).toBe(0);
        expect([...targetsNow().dwarves]).toEqual([0]);
        turnSend({ type: "tap", q: 0, r: 2 }); // a dwarf it does not aim at
        expect(turnState()).toBe("confirm");
    });

    it("plays the waiting card when it is tapped again", () => {
        const id = dragonHolding("bite");
        turnSend({ type: "card", id });

        turnSend({ type: "card", id });

        expect(turnState()).toBe("sent");
        expect(picks().chosen.target).toBe(0);
    });

    it("plays the waiting card when its target is tapped", () => {
        const id = dragonHolding("bite");
        turnSend({ type: "card", id });

        turnSend({ type: "tap", q: 1, r: 0 });

        expect(turnState()).toBe("sent");
    });

    it("leaves the waiting card in hand when cancelled", () => {
        const id = dragonHolding("bite");
        turnSend({ type: "card", id });

        turnSend("cancel");

        expect(turnState()).toBe("ready");
        expect(picks().card).toBe(-1);
    });

    it("sends at once when a hex or an option completes the play", () => {
        const flight = dragonHolding("flight");
        turnSend({ type: "card", id: flight });
        turnSend({ type: "tap", q: -1, r: 0 });
        expect(turnState()).toBe("sent");

        const bite = dragonHolding("bite,move");
        turnSend({ type: "card", id: bite });
        turnSend({ type: "option", oi: 0 });

        expect(turnState()).toBe("sent");
    });

    it("puts the card back on a second tap when its wounds still need a row", () => {
        const st = structuredClone(applyAct(applyAct(initialState(sha256("wound")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
        const id = CARDS.findIndex((c) => c.opts.length === 1 && c.opts[0].k === "strike");
        Object.assign(st, { turn: 1, actionsUsed: 0 });
        st.hands[1] = [id];
        st.dragon.w = [4, 0, 0, 0];
        st.dwarves[0].pos = [1, 0];
        syncTurn(game(st, "wound"), 1);
        turnSend({ type: "card", id });
        expect(turnState()).toBe("wounds");

        turnSend({ type: "card", id });

        expect(turnState()).toBe("ready");
        expect(picks().card).toBe(-1);
    });

    // every play the rules allow can be picked with taps, and nothing else gets sent
    it("picks every legal play with cards, options and taps", () => {
        let checked = 0;
        for (let s = 0; s < 30; s++) {
            const st = pickingState("plays" + s, 4 + s * 2);
            const slot = actorOf(st);
            for (const o of legalActions(st)) {
                if (o.t !== "play") continue;
                if (staysPut(st, o)) continue;
                syncTurn(game(st, "plays" + s + ":" + checked), slot);
                expect(turnState()).toBe("ready");
                turnSend({ type: "card", id: o.card });
                if (turnState() === "option") turnSend({ type: "option", oi: o.opt });
                // a pick with one possible answer is made for the player: tap only what is still open
                for (const tap of tapsFor(st, o)) {
                    if (picks().chosen && keyOf(picks().chosen) === keyOf(o)) break;
                    const mover = picks().cur !== -1 && st.dwarves[picks().cur].pos;
                    if (mover && mover[0] === tap.q && mover[1] === tap.r) continue;
                    turnSend(tap);
                }
                expect(["sent", "confirm", "more", "wounds"]).toContain(turnState());
                expect(keyOf(picks().chosen)).toBe(keyOf(o));
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(200);
    });
});

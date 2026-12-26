import { describe, expect, it } from "vitest";
import { dwarfStates } from "./dwarf-states.js";
import { rng, sha256 } from "../rules.js";

/** A dwarf's state machine that has gone through `events`, and the states it began. */
function track(...events) {
    const begun = [];
    const states = dwarfStates((to) => begun.push(to));
    for (const event of events) if (!states.send(event)) throw new Error("he did not " + event);
    return { states, begun };
}

/** How to get a dwarf into each state from idle. */
const WAYS = { shoved: ["guard", "shove"], shoot: ["aim", "shoot"] };
const into = (state) => track(...(state === "idle" ? [] : WAYS[state] || [state]));

/** Everything a dwarf can start while he stands on his feet, and what he can start at any time as long as he lives. */
const STARTS = ["run", "ready", "strike", "aim", "cast", "guard", "duck", "bitten", "thrown"];
const ANY_TIME = ["meet", "cheer", "fall"];
const ON_HIS_FEET = ["idle", "turn", "shoot", "cast", "guard", "shoved"];
const BUSY = ["run", "ready", "strike", "aim", "duck", "bitten", "thrown"];
/** Nothing but a reset, or its own end, takes him out of these. */
const LAST = ["meet", "cheer", "fall"];
const ALL = [...ON_HIS_FEET, ...BUSY, ...LAST];
/** What follows only from one state. */
const FOLLOWS = { turn: "idle", shoot: "aim", shove: "guard", strike: "ready", thrown: "bitten" };
/** Those in which he waits for somebody else, or stays. */
const WAITS = ["idle", "ready", "aim", "bitten", "meet", "fall"];

/** Whether a dwarf in `state` should do what `event` asks for. */
function fits(state, event) {
    if (event === "reset") return true;
    if (event === "finished") return !WAITS.includes(state);
    if (FOLLOWS[event] === state) return true;
    if (ANY_TIME.includes(event)) return !LAST.includes(state);
    return STARTS.includes(event) && ON_HIS_FEET.includes(state);
}

describe("dwarf states", () => {
    it.each(ALL)("takes what fits him in the state %s, and nothing else", (state) => {
        for (const event of [...STARTS, ...ANY_TIME, "turn", "shoot", "shove", "finished", "reset"]) {
            const { states } = into(state);
            expect(states.current).toBe(state);
            const { doing } = states;
            const isTaken = states.send(event);
            expect(isTaken, `${event} in ${state}`).toBe(fits(state, event));
            if (!isTaken) expect({ is: states.current, same: states.doing === doing }).toEqual({ is: state, same: true });
        }
    });

    it("keeps his guard, and how far he is in it, as he is shoved back", () => {
        const { states, begun } = track();
        states.send("guard", { length: 1, lowers: 0.9 });
        states.tick(0.3);
        states.send("shove", { length: 1.2, met: 0.3 });
        expect(states.doing).toMatchObject({ t: 0.3, length: 1.2, lowers: 0.9, met: 0.3 });
        states.tick(0.8);
        expect(states.current).toBe("shoved");
        states.tick(0.2);
        expect(begun).toEqual(["guard", "shoved", "idle"]);
    });

    it("does what is due in its order, and no longer once he does something else", () => {
        const { states } = track();
        const done = [];
        const due = (at, then) => ({ at, run: () => (done.push(at), then?.()) });
        states.send("run", { length: 1, events: [due(0.6), due(0.2), due(1)] });
        states.tick(0.7);
        expect(done).toEqual([0.2, 0.6]);
        states.tick(0.7);
        // he has arrived before he stands
        expect(done).toEqual([0.2, 0.6, 1]);
        expect(states.current).toBe("idle");

        states.send("guard", { length: 1, events: [due(2, () => states.send("duck", { length: 1 })), due(2.1)].map((e) => ({ ...e, at: e.at - 1.5 })) });
        states.tick(0.9);
        expect(done.slice(3)).toEqual([2]);
        expect(states.current).toBe("duck");
        expect(states.doing.t).toBe(0);
    });

    it("lies where he fell in a game that is opened again, without falling once more", () => {
        const { states } = track();
        const done = [];
        states.send("fall", { at: 2, length: 2, events: [{ at: 0.8, run: () => done.push("slams") }] });
        states.tick(1);
        expect(done).toEqual([]);
        expect(states.current).toBe("fall");
    });

    it("never does two things at once, nor one with what is left of another", () => {
        const random = rng(sha256("dwarf bodies").slice(0, 32));
        const EVENTS = [...STARTS, ...ANY_TIME, "turn", "shoot", "shove", "finished", "reset", ...STARTS, "shoot", "shove", "turn", "reset"];
        const seen = new Set();
        let begun = 0;
        const states = dwarfStates(() => begun++);
        // what he should be doing, as the test has followed it: { id, state, t, length, due }
        let should = { id: 0, state: "idle", t: 0, length: 0, due: [] };
        let id = 0;
        // how many acts had an event that sent another
        let cutShort = 0;
        let step = 0;
        const fail = (what) => expect.fail(`step ${step}, ${states.current}: ${what}`);

        /** Sends any event, and follows what he should do then. */
        const send = () => {
            const type = EVENTS[random() % EVENTS.length];
            const from = states.current;
            const mine = ++id;
            const length = random() % 5 ? (random() % 30) / 10 : Infinity;
            const at = random() % 4 ? 0 : (random() % 10) / 10;
            const events = [0, 1, 2].map(() => ({ at: (random() % 100) / 50 }));
            for (const event of events)
                event.run = () => {
                    if (should.id !== mine) fail(`an event of ${type} happens without it`);
                    if (event.at !== Math.min(...should.due)) fail("an event is out of turn");
                    should.due.splice(should.due.indexOf(event.at), 1);
                    if (random() % 4 === 0) send();
                };
            const { doing } = states;
            const before = begun;
            const isTaken = states.send(type, { at, length, events, id: mine });
            if (isTaken !== fits(from, type)) fail(`${type} was ${isTaken ? "taken" : "refused"} in ${from}`);
            if (!isTaken) {
                if (begun !== before || states.current !== from || states.doing !== doing) fail(`${type} was refused and changed something`);
                return;
            }
            if (begun !== before + 1) fail("a state began without its clip");
            // a shove goes on with the guard, whose events are still due
            if (type === "shove") should = { ...should, state: "shoved", length };
            else if (type === "finished" || type === "reset") should = { id: 0, state: "idle", t: 0, length: 0, due: [] };
            else should = { id: mine, state: type, t: at, length, due: events.map((e) => e.at).filter((due) => due >= at) };
            seen.add(from + ">" + states.current);
        };

        for (; step < 100_000; step++) {
            if (random() % 2) {
                const dt = (random() % 40) / 100;
                const was = should;
                const goesOn = should.t < should.length;
                const latest = id;
                should.t += dt;
                states.tick(dt);
                // unless one of its events began something else, or ended it
                if (should === was) {
                    if (should.due.some((at) => at <= should.t)) fail("something due has not happened");
                    if (goesOn && should.t >= should.length && !WAITS.includes(should.state)) should = { id: 0, state: "idle", t: 0, length: 0, due: [] };
                } else if (id > latest) cutShort++;
            } else send();
            const { current, doing } = states;
            if (current !== should.state) fail(`he should be in ${should.state}`);
            if (Math.abs(doing.t - should.t) > 1e-9 || doing.length !== should.length || doing.events.length !== should.due.length) fail("he does something else than his state says");
        }
        expect(cutShort).toBeGreaterThan(300);
        // every way from one state to another that there is
        const ways = ALL.flatMap((from) => [...STARTS, ...ANY_TIME, "turn", "shoot"].filter((to) => fits(from, to)).map((to) => from + ">" + to));
        expect([...ways, "guard>shoved", ...ALL.map((from) => from + ">idle")].filter((way) => !seen.has(way))).toEqual([]);
    });
});

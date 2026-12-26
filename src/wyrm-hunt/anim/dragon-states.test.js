import { describe, expect, it } from "vitest";
import { RESTING, dragonStates } from "./dragon-states.js";
import { rng, sha256 } from "../rules.js";

/** A dragon state machine with the clip changes it asked for, as "from>to". */
function track() {
    const changes = [];
    const states = dragonStates((to, from) => changes.push(from + ">" + to));
    return { states, changes };
}

describe("dragon states", () => {
    it("flies through take-off, flight and landing back to the stance", () => {
        const { states, changes } = track();
        states.send("takeoff");
        states.send("finished");
        states.send("land");
        states.send("finished");
        expect(changes).toEqual(["idle>takeoff", "takeoff>fly", "fly>land", "land>idle"]);
    });

    it("lands straight from the take-off when the flight is too short to beat its wings", () => {
        const { states } = track();
        states.send("takeoff");
        states.send("land");
        expect(states.current).toBe("land");
    });

    it("bites from the rear, then returns to the stance", () => {
        const { states, changes } = track();
        states.send("rear");
        states.send("biteBlocked");
        states.send("finished");
        expect(changes).toEqual(["idle>rear", "rear>biteBlocked", "biteBlocked>idle"]);
    });

    it.each(["walk", "turn", "netted"])("starts an attack or a flight out of %s", (rest) => {
        for (const event of ["rear", "takeoff", "guard", "fall"]) {
            const { states } = track();
            states.send(rest);
            expect(states.send(event)).toBe(true);
        }
    });

    it("goes on biting when the board asks it to rest", () => {
        const { states } = track();
        states.send("bite");
        for (const rest of RESTING) expect(states.send(rest)).toBe(false);
        expect(states.current).toBe("bite");
    });

    it("ignores moves that do not fit, like guarding in the air", () => {
        const { states } = track();
        states.send("takeoff");
        states.send("finished");
        expect(states.send("guard")).toBe(false);
        expect(states.current).toBe("fly");
    });

    it("leaves the valley with a take-off, and keeps flying once in the air", () => {
        const { states, changes } = track();
        states.send("leave");
        expect(states.send("leave")).toBe(false);
        states.send("finished");
        expect(states.send("leave")).toBe(false);
        expect(changes).toEqual(["idle>takeoff", "takeoff>fly"]);
    });

    it("returns to the stance on reset from anywhere", () => {
        const { states } = track();
        states.send("leave");
        states.send("reset");
        expect(states.current).toBe("idle");
    });

    it("starts a bite anew that is asked for while the last one ends", () => {
        const { states, changes } = track();
        states.send("bite", { length: 2 });
        states.tick(1.8);
        expect(states.send("bite", { length: 2 })).toBe(true);
        expect(changes).toEqual(["idle>bite", "bite>bite"]);
        expect(states.act.t).toBe(0);
    });

    it("goes on reeling from a wound when the next one follows", () => {
        const { states } = track();
        states.send("hurt", { length: 0.8 });
        states.tick(0.3);
        expect(states.send("hurt", { length: 0.8 })).toBe(false);
        expect(states.act.t).toBe(0.3);
    });

    it("breathes on from its brace, and only does what is left of it", () => {
        const { states } = track();
        const done = [];
        const stomps = () => [0.4, 0.2].map((at) => ({ at, run: () => done.push(at) }));
        states.send("inhale", { events: stomps() });
        states.tick(0.3);
        expect(states.startOf("breathe")).toBe(0.3);
        states.send("breathe", { length: 2, events: stomps() });
        expect(states.act.t).toBe(0.3);
        states.tick(0.3);
        expect(done).toEqual([0.2, 0.4]);
    });

    it("never has an act without its state, nor a state with another's act", () => {
        const random = rng(sha256("dragon body").slice(0, 32));
        const ACTS = ["rear", "bite", "biteBlocked", "inhale", "breathe", "guard", "roar", "fall", "hurt", "braced"];
        const OTHERS = [...RESTING, "takeoff", "land", "leave", "finished", "reset"];
        // the state that an event leads to, where it is not called like it
        const LEADS_TO = { inhale: "brace", braced: "inhale", leave: "takeoff", reset: "idle" };
        const seen = new Set();

        let begun = 0;
        // how many acts had an event that sent another
        let cutShort = 0;
        const states = dragonStates(() => begun++);
        // what the dragon should be doing, as the test has followed it: { state, id, t, length, due }
        let doing = null;
        let id = 0;
        const fail = (what) => expect.fail(`step ${step}, ${states.current}: ${what}`);
        let step = 0;

        /** Sends any event, and follows what the dragon should do then. */
        const send = () => {
            const isAct = random() % 3 > 0;
            const type = (isAct ? ACTS : OTHERS)[random() % (isAct ? ACTS : OTHERS).length];
            // the dead stay down
            const length = type === "fall" ? Infinity : 0.2 + (random() % 30) / 10;
            const mine = ++id;
            const events = [0, 1, 2].map(() => ({ at: (random() % 100) / 50 })).filter(({ at }) => at < length);
            for (const event of events)
                event.run = () => {
                    if (doing?.id !== mine) fail(`an event of ${type} happens without it`);
                    if (event.at !== Math.min(...doing.due)) fail("an event is out of turn");
                    doing.due.splice(doing.due.indexOf(event.at), 1);
                    // some have the dragon do something else, as the end of the brace does
                    if (random() % 4 === 0) send();
                };
            const from = states.current;
            const at = states.startOf(type);
            const before = begun;
            const { act } = states;
            if (states.send(type, isAct ? { length, events } : undefined)) {
                if (begun !== before + 1) fail("a state began without its clip");
                if (type !== "finished" && states.current !== (LEADS_TO[type] ?? type)) fail(`${type} led there`);
                doing = isAct ? { state: states.current, id: mine, t: at, length, due: events.map((e) => e.at).filter((due) => due >= at) } : null;
                seen.add(from + ">" + states.current);
            } else if (begun !== before || states.current !== from || states.act !== act) fail(`${type} was refused and changed something`);
        };

        for (; step < 100_000; step++) {
            const from = states.current;
            if (random() % 2) {
                const dt = (random() % 40) / 100;
                const was = doing;
                const latest = id;
                if (doing) doing.t += dt;
                states.tick(dt);
                if (!was && states.current !== from) fail("time alone changed what the dragon does");
                // unless one of its events began something else, or ended it
                if (was && doing === was) {
                    if (doing.due.some((at) => at <= doing.t)) fail("something due has not happened");
                    if (doing.t >= doing.length) {
                        if (states.current !== "idle") fail("the act does not end");
                        doing = null;
                    }
                }
                if (id > latest) cutShort++;
            } else send();
            if (!!states.act !== !!doing) fail(doing ? "its act is gone" : "an act is left over");
            if (doing && (doing.state !== states.current || Math.abs(states.act.t - doing.t) > 1e-9)) fail("another act runs");
        }
        expect(cutShort).toBeGreaterThan(1000);
        expect(seen.size).toBeGreaterThan(130);
    });
});

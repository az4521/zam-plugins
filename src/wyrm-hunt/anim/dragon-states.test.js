import { describe, expect, it } from "vitest";
import { dragonStates } from "./dragon-states.js";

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
});

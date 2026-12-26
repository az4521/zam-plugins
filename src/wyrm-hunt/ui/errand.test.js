import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rng, sha256 } from "../rules.js";
import { createErrand, RETRY_AFTER } from "./errand.js";

/** An errand whose tries the test answers by hand, with a list of what it did. */
function errandByHand(options = {}) {
    const tries = []; // { content, resolve, reject }
    const calls = [];
    let count = 0;
    const errand = createErrand({
        prepare: () => ({ nr: ++count }),
        send: (content) => new Promise((resolve, reject) => tries.push({ content, resolve, reject })),
        onTaken: (eventId) => calls.push("taken " + eventId),
        onFailed: () => calls.push("failed"),
        ...options,
    });
    return { errand, tries, calls };
}
const seconds = (n) => vi.advanceTimersByTimeAsync(n * 1000);
const offline = () => Promise.reject(new Error("offline"));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("an errand", () => {
    it("sends nothing before it is asked to, and one try at a time", async () => {
        const { errand, tries } = errandByHand();
        await seconds(60);
        expect([errand.state, tries.length]).toEqual(["idle", 0]);
        errand.go();
        errand.go();
        expect([errand.state, tries.length]).toEqual(["sending", 1]);
    });

    it("ends as failed when the last try has failed, and can be sent anew", async () => {
        const send = vi.fn(offline);
        const { errand, calls } = errandByHand({ send });
        const outcome = errand.go();
        await seconds(120);
        expect(await outcome).toBe("failed");
        expect([send.mock.calls.length, calls]).toEqual([RETRY_AFTER.length + 1, ["failed"]]);
        // every try sent the same message
        expect(new Set(send.mock.calls.map(([content]) => content.nr)).size).toBe(1);

        send.mockResolvedValue("$1");
        expect(await errand.go()).toBe("done");
        expect([errand.eventId, calls]).toEqual(["$1", ["failed", "taken $1"]]);
    });

    it("tells when it takes long, and when it is being tried again", async () => {
        const { errand, tries } = errandByHand();
        errand.go();
        expect(errand.trouble).toBe(null);
        await seconds(3);
        expect(errand.trouble).toBe("slow");
        tries[0].reject(new Error("offline"));
        await seconds(0);
        expect([errand.state, errand.trouble]).toEqual(["waiting", "retrying"]);
        await seconds(1);
        tries[1].resolve("$1");
        await seconds(0);
        expect([errand.state, errand.trouble]).toEqual(["done", null]);
    });

    it("is done when the message comes back from the room, and tries no more", async () => {
        const { errand, tries, calls } = errandByHand();
        const outcome = errand.go();
        tries[0].reject(new Error("timeout"));
        await seconds(0);
        errand.arrived();
        await seconds(60);
        expect([await outcome, errand.state, tries.length, calls]).toEqual(["done", "done", 1, []]);
    });

    it("takes no notice of the answer to a try from before it was dropped", async () => {
        const { errand, tries, calls } = errandByHand();
        const first = errand.go();
        errand.drop();
        expect(await first).toBe("idle");
        errand.go();
        tries[0].reject(new Error("offline"));
        await seconds(0);
        expect([errand.state, calls]).toEqual(["sending", []]);
    });

    it("always comes to an end, whatever happens in whatever order", async () => {
        const random = rng(sha256("errand").slice(0, 32));
        const pick = (list) => list[random() % list.length];
        const ends = { done: 0, failed: 0, idle: 0 };
        for (let round = 0; round < 400; round++) {
            const { errand, tries, calls } = errandByHand({ retryAfter: RETRY_AFTER.slice(0, random() % 6) });
            const open = new Set(); // tries without an answer
            let known = 0;
            let isAsked = false; // whether go() was called since it last ended
            let outcomes = 0;
            const steps = {
                go() {
                    if (errand.state === "idle" || errand.state === "failed") {
                        isAsked = true;
                        errand.go().then((state) => (ends[state]++, outcomes++));
                    } else errand.go();
                },
                drop: () => errand.drop(),
                arrived: () => errand.arrived(),
                answer() {
                    if (!open.size) return;
                    const one = pick([...open]);
                    open.delete(one);
                    if (random() % 4) one.reject(new Error("offline"));
                    else one.resolve("$" + random());
                },
                wait: () => seconds(pick([0.5, 2, 10, 31])),
            };
            const names = ["go", "drop", "arrived", ...Array(8).fill("answer"), ...Array(8).fill("wait")];
            for (let i = 0; i < 40; i++) {
                const name = pick(names);
                const before = { state: errand.state, calls: calls.length };
                await steps[name]();
                await seconds(0);
                for (; known < tries.length; known++) open.add(tries[known]);
                const place = `round ${round}, step ${i}: ${name} in ${before.state}`;

                if (errand.isRunning && !isAsked) throw new Error(place + ": it runs without being asked");
                if (before.state === "done" && errand.state !== "done") throw new Error(place + ": it does not stay done");
                if (errand.state === "sending" && !open.has(tries.at(-1))) throw new Error(place + ": it waits for an answer that has come");
                if (calls.length > before.calls + 1) throw new Error(place + ": it told its end twice");
                if (!errand.isRunning && errand.trouble) throw new Error(place + ": trouble with a message that is not on its way");
                if (!errand.isRunning) isAsked = false;
            }
            // the room answers every try in the end
            for (let i = 0; i < 10 && errand.isRunning; i++) {
                for (const one of tries) one.reject(new Error("offline"));
                await seconds(31);
            }
            expect(errand.isRunning).toBe(false);
            const { length } = calls;
            await seconds(120);
            expect(calls.length).toBe(length);
        }
        for (const state in ends) expect(ends[state], state).toBeGreaterThan(50);
    });
});

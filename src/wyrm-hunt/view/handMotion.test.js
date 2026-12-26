import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arriveFrom, forget, leaveHand, moveCard, onCardStep, pull } from "./handMotion.js";

/** Where a part that starts at 0 is after each of `count` frames of `dt` seconds on its way to 100. */
function way(spring, dt, count) {
    const now = { x: 0 };
    const speed = { x: 0 };
    return Array.from({ length: count }, () => {
        pull(now, speed, "x", 100, spring, dt);
        return now.x;
    });
}

describe("pull", () => {
    it("moves a card the same way on a slow and on a fast screen", () => {
        for (const damping of [0.72, 1]) {
            const slow = way({ rate: 17, damping }, 1 / 30, 15);
            const fast = way({ rate: 17, damping }, 1 / 120, 60);
            slow.forEach((x, i) => expect(fast[i * 4 + 3]).toBeCloseTo(x, 6));
        }
    });

    it("goes past the goal once and a little, or not at all without overshoot", () => {
        const settled = way({ rate: 17, damping: 0.72 }, 1 / 60, 60);
        expect(Math.max(...settled)).toBeGreaterThan(101);
        expect(Math.max(...settled)).toBeLessThan(106);
        const peak = settled.indexOf(Math.max(...settled));
        expect(Math.min(...settled.slice(peak))).toBeGreaterThan(99.5);
        expect(Math.max(...way({ rate: 17, damping: 1 }, 1 / 60, 120))).toBeLessThanOrEqual(100);
    });
});

describe("onCardStep", () => {
    const place = (more) => ({ x: 0, y: 0, turn: 0, size: 1, height: 0, flip: 0, show: 1, ...more });
    const deck = place({ x: 600, flip: 1 });
    let frames;
    let time;
    let steps; // the steps told so far, as [frame time in ms, step, speed]
    let cards;

    /** A card as far as the springs know it. */
    function newCard() {
        const card = { style: {}, classList: { toggle() {} }, querySelector: () => ({ style: {} }), remove() {} };
        cards.push(card);
        return card;
    }
    function run(ms) {
        for (const end = time + ms; time < end; ) {
            time += 1000 / 60;
            for (const frame of frames.splice(0)) frame(time);
        }
    }
    const lay = (card, options, more) => moveCard(card, place(more), { order: 1, isRaised: false, isPicked: false, isTaken: false, ...options });
    const names = () => steps.map(([, step]) => step);

    beforeEach(() => {
        frames = [];
        time = 0;
        steps = [];
        cards = [];
        vi.stubGlobal("requestAnimationFrame", (frame) => frames.push(frame));
        onCardStep((step, speed) => steps.push([time, step, speed]));
    });
    afterEach(() => {
        run(3000);
        cards.forEach(forget);
        onCardStep(null);
        vi.unstubAllGlobals();
    });

    it("tells each step of a card once: drawn, picked, put back, picked and played", () => {
        const card = newCard();
        arriveFrom(card, deck, 0);
        lay(card);
        run(1500);
        for (const isTaken of [true, true, false, false, true]) {
            lay(card, { isTaken, isPicked: isTaken, isRaised: isTaken }, { y: isTaken ? -30 : 0 });
            run(100);
        }
        leaveHand(card, "play", { y: -300 }, 0);
        run(2000);
        expect(names()).toEqual(["draw", "pick", "putBack", "pick", "play"]);
        expect(steps.every(([, , speed]) => speed > 0)).toBe(true);
    });

    it("tells drawn and thrown cards one after another, as each sets off", () => {
        const hand = [0, 1, 2].map((nth) => {
            const card = newCard();
            arriveFrom(card, deck, nth);
            lay(card);
            return card;
        });
        run(1500);
        hand.forEach((card, nth) => leaveHand(card, "discard", { y: 400 }, nth));
        run(1500);
        expect(names()).toEqual(["draw", "draw", "draw", "discard", "discard", "discard"]);
        for (const i of [1, 2, 4, 5]) expect(steps[i][0] - steps[i - 1][0]).toBeGreaterThan(60);
    });

    it("tells the draw first when a card is chosen before it has set off", () => {
        for (const options of [{ isTaken: true }, { isTaken: true, isPicked: true, isRaised: true }]) {
            steps = [];
            const card = newCard();
            arriveFrom(card, deck, 5);
            lay(card);
            run(50);
            lay(card, options);
            run(1500);
            expect(names()).toEqual(["draw", "pick"]);
        }
    });

    it("tells nothing of a card that fades away, nor a draw that never set off", () => {
        const card = newCard();
        arriveFrom(card, deck, 5);
        lay(card);
        run(100);
        leaveHand(card, "fade", {}, 0);
        run(1000);
        expect(names()).toEqual([]);
    });
});

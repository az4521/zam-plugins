import { describe, expect, it } from "vitest";
import { Resolution, firstRatio } from "./resolution.js";

/** The CSS pixels of a phone's screen, in millions. */
const MEGAPIXELS = (461 * 874) / 1e6;
/** A graphics card that needs `fixed` ms for a frame and `each` more per million pixels. */
const card = (fixed, each) => (ratio) => fixed + each * MEGAPIXELS * ratio * ratio;

/**
 * A screen with `hz` refreshes a second, of which the browser offers `rested` while nothing moves on it. It shows a
 * frame at the first refresh after the graphics card, which needs `cost(ratio)` ms for each, has drawn it, one after
 * the other. The board on it works as in board3d.js.
 */
class Screen {
    constructor({ hz, rested = hz, cost, pixelRatio = 2.34, first, hitch = () => 0 }) {
        Object.assign(this, { hz, rested, cost, hitch });
        this.res = new Resolution(pixelRatio, first);
        this.time = 0;
        this.freeAt = 0;
        /** Every resolution so far, with when it came (ms). */
        this.changes = [];
        this.refreshes = 0;
        this.missed = 0;
        this.unseen = 0;
    }

    /** The player moves the camera, or not, for so many `seconds`. */
    play(seconds, isMoved = true) {
        const interval = 1000 / (isMoved ? this.hz : this.rested);
        const until = this.time + seconds * 1000;
        this.missed = this.refreshes = 0;
        while (this.time < until) {
            // the browser lets one more frame wait than the graphics card works on
            const at = Math.max(this.time + interval, this.freeAt - interval);
            const next = Math.ceil(at / interval - 1e-6) * interval;
            const gap = next - this.time;
            this.time = next;
            this.refreshes++;
            if (gap > interval * 1.5) this.missed++;
            if (this.res.peek(gap, isMoved)) {
                this.unseen++;
                continue;
            }
            const ratio = this.res.sample(gap, isMoved);
            if (ratio) this.changes.push([Math.round(this.time), ratio]);
            this.freeAt = Math.max(this.time, this.freeAt) + this.cost(this.res.ratio) + this.hitch(this.refreshes);
        }
        return this;
    }

    get ratio() {
        return this.res.ratio;
    }

    get share() {
        return 1 - this.missed / this.refreshes;
    }
}

/** What the CMF Phone 1 needs, early and late in a game. */
const EVEN = card(4.4, 6.4);
const LATE = card(4.5, 8.8);

describe("the board's resolution", () => {
    it("starts as sharp as the screen, up to 2 device pixels per CSS pixel", () => {
        expect(new Resolution(2.625).ratio).toBe(2);
        expect(new Resolution(1.25).ratio).toBe(1.25);
    });

    it("starts where it held the last time, or a phone lower than its screen", () => {
        const first = (next, isPhone) => new Resolution(2.34, firstRatio(next, isPhone)).ratio;

        expect(first(1.15, true)).toBe(1.15);
        expect(first(0, true)).toBe(1.3);
        expect(first(1.7, false)).toBe(1.7);
        expect(first(0, false)).toBe(2);
        // what an old or another screen held
        expect(new Resolution(1, firstRatio(1.7, false)).ratio).toBe(1);
        expect(new Resolution(2.34, firstRatio(0.2, false)).ratio).toBe(1);
    });

    it("misses hardly a frame of a slow phone from its first turn on, whether or not it knows what held", () => {
        for (const cost of [EVEN, LATE]) {
            const known = new Screen({ hz: 120, rested: 60, cost }).play(20).res.next;
            for (const first of [known, firstRatio(0, true)]) {
                const phone = new Screen({ hz: 120, rested: 60, cost, first }).play(10);
                expect(phone.share).toBeGreaterThan(0.93);
                expect(phone.changes.length).toBeLessThanOrEqual(4);
            }
        }
    });

    it("is as sharp as the screen after some seconds of turning on a phone that holds that", () => {
        const phone = new Screen({ hz: 120, rested: 60, cost: () => 4, first: firstRatio(0, true) });

        // while nobody touches it nothing shows how much more it holds
        phone.play(60, false);
        expect(phone.changes).toEqual([]);
        phone.play(20);
        expect([phone.ratio, phone.share, phone.res.next]).toEqual([2, 1, Infinity]);
    });

    it("gets sharp again over a few short games after one that something else had slowed down", () => {
        // two seconds of turning in each
        const play = (screen, next, isPhone) => new Screen({ rested: 60, ...screen, first: firstRatio(next, isPhone) }).play(2).res;
        for (const [screen, isPhone] of [[{ hz: 120, cost: () => 2 }, true], [{ hz: 165, cost: () => 2 }, false], [{ hz: 60, cost: () => 5 }, true]]) {
            let next = 1;
            for (let game = 0; game < 6; game++) next = play(screen, next, isPhone).next;
            expect(next).toBe(Infinity);
        }
    });

    it("keeps to what a slow phone holds over many short games", () => {
        for (const seconds of [1, 5]) {
            let next = 0;
            let changes = 0;
            for (let game = 0; game < 12; game++) {
                const phone = new Screen({ hz: 120, rested: 60, cost: EVEN, first: firstRatio(next, true) }).play(seconds);
                ({ next } = phone.res);
                changes += phone.changes.length;
                expect(phone.share).toBeGreaterThan(seconds === 5 ? 0.9 : 0.75);
            }
            expect(next).toBeLessThan(1.5);
            expect(changes).toBeLessThanOrEqual(12);
        }
    });

    it("does not take the dealing of the cards for a slow board, at whatever sharpness it opens", () => {
        for (const first of [1.15, 1.3, 2]) {
            // two seconds in which the page's own work holds up most frames, as on the CMF Phone 1
            const phone = new Screen({ hz: 120, rested: 60, cost: () => 5, first, hitch: (n) => (n < 80 && n % 3 ? 30 : 0) });
            phone.play(4, false);
            expect(phone.missed).toBeGreaterThan(30);
            expect([phone.changes, phone.res.next]).toEqual([[], null]);
            // and it rises from there as soon as ever
            phone.hitch = () => 0;
            phone.play(7);
            expect(phone.ratio).toBeGreaterThan(Math.min(1.9, first));
        }
    });

    it("stays sharp when the page is busy for a moment between smooth turns, again and again", () => {
        for (const hz of [60, 120, 165]) {
            const screen = new Screen({ hz, rested: 60, cost: () => 3 });
            for (let i = 0; i < 12; i++) {
                screen.hitch = () => 0;
                screen.play(3);
                screen.hitch = (n) => (n % 3 ? 30 : 0);
                screen.play(1.3, false);
            }
            expect([screen.changes, screen.res.next]).toEqual([[], Infinity]);
        }
    });

    it("goes on down when the camera turns on a phone that was slow at rest already", () => {
        const phone = new Screen({ hz: 120, rested: 60, cost: card(8, 10), first: Infinity }).play(25, false);
        const { ratio } = phone;
        phone.play(20);

        expect(ratio).toBeLessThan(1.6);
        expect(phone.ratio).toBeLessThan(ratio);
        expect(phone.res.next).toBeLessThan(1.4);
    });

    it("hands nothing on from a game in which the camera has not moved, or it could never get sharp again", () => {
        const screen = new Screen({ hz: 120, rested: 60, cost: () => 30 }).play(8, false);
        expect(screen.ratio).toBeLessThan(2);
        screen.cost = () => 2;
        expect(screen.play(20, false).res.next).toBe(null);
    });

    it("does not hand on a low resolution that has not helped", () => {
        // every fifth frame waits for the page's own work
        const page = { hz: 120, cost: () => 5, hitch: (n) => (n % 5 ? 0 : 14) };
        expect(new Screen({ ...page, first: 1 }).play(10).res.next).toBe(0);
        const { ratio, res } = new Screen({ ...page, first: firstRatio(0, false) }).play(20);
        expect([ratio, res.next]).toEqual([2, Infinity]);
    });

    it("finds what holds 120 Hz on a slow phone within three seconds and three changes", () => {
        for (const cost of [EVEN, LATE, card(3.5, 4)]) {
            const phone = new Screen({ hz: 120, rested: 60, cost }).play(3);
            const { ratio } = phone;
            expect(phone.changes.length).toBeLessThanOrEqual(3);
            phone.play(5);
            expect(phone.share).toBeGreaterThan(0.94);
            expect(phone.ratio).toBe(ratio);
        }
    });

    it("finds it in quick flicks too, with a finger that hardly rests on the screen", () => {
        for (const cost of [EVEN, LATE]) {
            const phone = new Screen({ hz: 120, rested: 60, cost });
            const flick = () => {
                phone.play(0.25);
                phone.play(0.1, false);
            };
            for (let i = 0; i < 8; i++) flick();
            const { ratio } = phone;
            expect(phone.changes.length).toBeGreaterThan(0);
            for (let i = 0; i < 20; i++) flick();
            expect(phone.changes.length).toBeLessThanOrEqual(2);
            expect(phone.ratio).toBeCloseTo(ratio, 0);
            expect(phone.play(2).share).toBeGreaterThan(0.94);
        }
    });

    it("tells a phone that shows every second refresh from a screen with 60 Hz", () => {
        // both show a frame every 16.7 ms
        const phone = new Screen({ hz: 120, rested: 60, cost: () => 14 }).play(1);
        const sixty = new Screen({ hz: 60, cost: () => 14 }).play(1);

        expect(phone.ratio).toBeLessThan(2);
        expect(sixty.ratio).toBe(2);
    });

    it("does not take the 60 Hz of a phone that nobody touches for missed frames", () => {
        const phone = new Screen({ hz: 120, rested: 60, cost: card(3, 1.5) }).play(3);
        phone.play(20, false);
        phone.play(3);

        expect(phone.changes).toEqual([]);
    });

    it("keeps what holds 120 Hz while nobody touches the phone, where more would fit", () => {
        const phone = new Screen({ hz: 120, rested: 60, cost: EVEN }).play(4);
        const { ratio } = phone;
        phone.play(120, false);

        expect(phone.ratio).toBe(ratio);
    });

    it("goes down on a phone that does not even hold 60 Hz, also when nobody touches it", () => {
        const phone = new Screen({ hz: 120, rested: 60, cost: card(5, 18) }).play(10, false);

        expect(phone.ratio).toBeLessThan(1.3);
        expect(phone.play(5, false).share).toBeGreaterThan(0.95);
    });

    it("leaves a 60 Hz screen that keeps up alone, but for one look at its pace", () => {
        const screen = new Screen({ hz: 60, cost: card(4, 5) }).play(60);

        expect(screen.changes).toEqual([]);
        expect(screen.unseen).toBe(3);
    });

    it("goes down on a 60 Hz screen that does not keep up", () => {
        const screen = new Screen({ hz: 60, cost: card(6, 11) }).play(6);

        expect(screen.ratio).toBeLessThan(1.6);
        expect(screen.play(5).share).toBeGreaterThan(0.95);
    });

    it("holds 165 Hz on a desktop", () => {
        const fast = new Screen({ hz: 165, cost: () => 3 }).play(20);
        expect(fast.changes).toEqual([]);

        const slower = new Screen({ hz: 165, cost: card(2, 5) }).play(5);
        expect(slower.ratio).toBeLessThan(2);
        expect(slower.play(5).share).toBeGreaterThan(0.95);
    });

    it("never goes below 1, nor above the screen's own", () => {
        const slow = new Screen({ hz: 120, cost: card(1, 40) }).play(30);
        expect(Math.min(...slow.changes.map(([, ratio]) => ratio))).toBeGreaterThanOrEqual(1);

        const plain = new Screen({ hz: 60, cost: () => 40, pixelRatio: 1 }).play(30);
        expect([plain.ratio, plain.unseen]).toEqual([1, 0]);
    });

    it("hardly ever leaves out a picture to look at the screen's pace, also on a phone that is only just too slow", () => {
        const phone = new Screen({ hz: 120, rested: 60, cost: card(7.8, 3) }).play(120);

        expect(phone.unseen).toBeLessThanOrEqual(12);
    });

    it("does not go back and forth between two levels", () => {
        // every way to be just too slow, for two minutes in which the camera never rests
        for (let each = 3; each <= 9; each += 0.5) {
            const phone = new Screen({ hz: 120, rested: 60, cost: card(4.4, each) }).play(120);
            expect(phone.changes.length).toBeLessThanOrEqual(7);
            // those at the end are far apart
            const later = phone.changes.filter(([at]) => at > 60_000);
            expect(later.length).toBeLessThanOrEqual(2);
        }
    });

    it("rises again once the board has got cheaper", () => {
        const phone = new Screen({ hz: 120, rested: 60, cost: LATE }).play(5);
        const { ratio } = phone;
        phone.cost = card(3, 1);
        phone.play(90);

        expect(ratio).toBeLessThan(1.2);
        expect(phone.ratio).toBe(2);
    });

    it("stays sharp when a lower resolution does not help", () => {
        // every third frame waits for the page's own work
        const page = new Screen({ hz: 120, cost: () => 5, hitch: (n) => (n % 3 ? 0 : 9) }).play(20);

        expect(page.ratio).toBe(2);
        expect(page.changes.length).toBeLessThanOrEqual(4);
    });

    it("moves on to another screen's pace", () => {
        const window = new Screen({ hz: 60, cost: () => 5 }).play(5);
        window.hz = window.rested = 165;
        window.play(5);
        window.hz = window.rested = 60;
        window.play(5);

        expect(window.changes).toEqual([]);
    });

    it("still watches a phone at rest after a drag that ended in the middle of a look at the screen's pace", () => {
        for (let refreshes = 8; refreshes < 24; refreshes++) {
            const phone = new Screen({ hz: 120, rested: 60, cost: card(5, 18) });
            phone.play(refreshes / 120).play(20, false);
            expect(phone.play(5, false).share).toBeGreaterThan(0.95);
        }
    });

    it("rises again on a slower screen that it would hold with ease", () => {
        const laptop = new Screen({ hz: 165, cost: card(5.5, 6) }).play(10);
        expect(laptop.ratio).toBe(1);
        laptop.hz = laptop.rested = 60;
        laptop.play(180);

        expect(laptop.ratio).toBe(2);
    });

    it("ignores pauses such as a hidden tab, and a few long stalls of the page", () => {
        const res = new Resolution(2);
        for (let i = 0; i < 400; i++) if (!res.peek(8.3, true)) expect(res.sample(i % 10 === 9 ? 45 : i % 77 === 5 ? 500 : 8.3, true)).toBe(null);
    });

    it("learns nothing from idle motion, which lets refreshes pass", () => {
        const phone = new Screen({ hz: 120, cost: LATE }).play(5);
        const { ratio } = phone;
        for (let i = 0; i < 5000; i++) expect(phone.res.sample(16.7, false, true)).toBe(null);

        expect(phone.ratio).toBe(ratio);
    });
});

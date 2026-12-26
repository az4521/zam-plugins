import { describe, expect, it } from "vitest";
import { AT_EASE, Stance, guardStance, runStance, strikeStance } from "./stance.js";

const FRAME = 1 / 60;
/** The stances of `at(t)` for every frame from `from` to `to`. */
const frames = (from, to, at) => Array.from({ length: Math.round((to - from) / FRAME) + 1 }, (_, f) => at(from + f * FRAME));
/** The furthest any part of a stance moves from one frame to the next. */
const steepest = (stances) => Math.max(...stances.slice(1).flatMap((now, f) => Object.keys(now).map((part) => Math.abs(now[part] - stances[f][part]))));
const isAtEase = ({ dip, lean, twist }) => {
    expect(dip).toBeCloseTo(0, 6);
    expect(lean).toBeCloseTo(0, 6);
    expect(twist).toBeCloseTo(0, 6);
};

describe("strikeStance", () => {
    const strike = (left, more) => strikeStance({ drawn: 0.5 - left, left, twist: 0.2, blocked: false, ...more });

    it("leaves nothing over the clip while the blow lands, so the weapon is where the leap was measured for", () => {
        for (const blocked of [false, true]) for (const left of [0.03, FRAME, 0, -FRAME]) isAtEase(strike(left, { blocked }));
    });

    it("draws him back before the blow and sinks and turns him into it afterwards", () => {
        const before = strike(0.2);
        expect(before.lean).toBeLessThan(-0.05);
        expect(before.twist).toBeLessThan(-0.05);
        const after = strike(-0.12);
        expect(after.lean).toBeGreaterThan(0.05);
        expect(after.twist).toBeGreaterThan(0.05);
        expect(after.dip).toBeGreaterThan(0.015);
    });

    it("holds him drawn back for as long as he waits", () => {
        const waits = strikeStance({ drawn: 9, left: Infinity, twist: 0.2, blocked: false });
        expect(waits.lean).toBeLessThan(-0.05);
        expect(strikeStance({ drawn: 9, left: 0.5, twist: 0.2, blocked: false }).lean).toBeCloseTo(waits.lean, 2);
    });

    it("does not lean him into wings that throw him back", () => {
        for (const stance of frames(0, 0.5, (t) => strike(-t, { blocked: true }))) expect(stance.lean).toBeLessThanOrEqual(0);
    });
});

describe("guardStance", () => {
    it("is over as the jaws or the flames arrive, and only flames push on", () => {
        for (const holds of [0, 1.3]) for (const left of [0.03, 0, -FRAME]) isAtEase(guardStance({ raised: 0.26 - left, left, holds }));
        expect(guardStance({ raised: 0.6, left: -0.3, holds: 1.3 }).lean).toBeLessThan(-0.05);
        isAtEase(guardStance({ raised: 0.6, left: -0.3, holds: 0 }));
        isAtEase(guardStance({ raised: 2, left: -1.5, holds: 1.3 }));
    });
});

describe("runStance", () => {
    it("starts and ends as the clip has him", () => {
        isAtEase(runStance(0, 0.8));
        isAtEase(runStance(0.8, 0.8));
    });
});

describe("Stance", () => {
    it("is at ease before he has done anything", () => {
        expect(new Stance().at(3, null, AT_EASE)).toEqual(AT_EASE);
    });

    it("goes over smoothly when one thing cuts another short", () => {
        const stance = new Stance();
        const [blow, hit] = [{}, {}];
        const waits = strikeStance({ drawn: 9, left: Infinity, twist: 0.2, blocked: false });
        stance.at(0, blow, waits);
        const shown = frames(0.2, 1, (t) => stance.at(t, t < 0.3 ? blow : hit, t < 0.3 ? waits : AT_EASE));
        expect(shown[0]).toEqual(waits);
        expect(steepest(shown)).toBeLessThan(0.035);
        isAtEase(shown.at(-1));
    });

    it("lets a dwarf rest once he does nothing any more", () => {
        const stance = new Stance();
        stance.at(0, {}, { dip: 0.04, lean: 0, twist: 0 });
        expect(stance.isActive(0)).toBe(true);
        stance.at(0.1, null, AT_EASE);
        expect(stance.isActive(0.15)).toBe(true);
        expect(stance.isActive(0.4)).toBe(false);
    });
});

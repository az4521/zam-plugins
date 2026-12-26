import { beforeAll, describe, expect, it } from "vitest";
import { CARDS, applyAct, initialState, legalActions, sha256 } from "../rules.js";
import * as THREE from "three";
import { COUNT, FIRE_FRONT, FLAT_CLEAR, FireJet, MOUTH_AHEAD, POUR_TIME, fireReactions, jetSpeed, passing } from "./fire.js";

const FIRE = CARDS.findIndex((c) => c.opts.length === 1 && c.opts[0].k === "fire");
const SHIELD = CARDS.findIndex((c) => c.opts.length === 1 && c.opts[0].k === "shield");

/** The dragon at the west edge about to breathe fire east, with `lined` dwarves in the line and `shields` Shield cards in the dwarves' hand. */
function fireAt(lined, shields) {
    let st = applyAct(applyAct(initialState(sha256("fire")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 2]] });
    st = JSON.parse(JSON.stringify(st));
    st.dragon.pos = [-2, 0];
    // the dwarves not in the line stand off it, south of the board's centre row
    st.dwarves.forEach((d, i) => (d.pos = i < lined ? [i - 1, 0] : [i - 2, 2]));
    st.hands[0] = [FIRE];
    st.hands[1] = Array.from({ length: shields }, (_, k) => SHIELD + k);
    return applyAct(st, { t: "play", card: FIRE, opt: 0, dir: 0 });
}

describe("fire through a line of dwarves", () => {
    it("ducks every blocking dwarf with someone behind him, and the last blocker turns the fire aside", () => {
        // every combination of one to three dwarves in a row and which of them block
        const cases = {
            "-": ["hit"],
            B: ["deflect"],
            "--": ["hit", "hit"],
            "B-": ["duck", "hit"],
            "-B": ["hit", "deflect"],
            BB: ["duck", "deflect"],
            "---": ["hit", "hit", "hit"],
            "B--": ["duck", "hit", "hit"],
            "-B-": ["hit", "duck", "hit"],
            "--B": ["hit", "hit", "deflect"],
            "BB-": ["duck", "duck", "hit"],
            "B-B": ["duck", "hit", "deflect"],
            "-BB": ["hit", "duck", "deflect"],
            BBB: ["duck", "duck", "deflect"],
        };
        for (const [line, want] of Object.entries(cases)) expect(fireReactions([...line].map((c) => c === "B")), line).toEqual(want);
    });

    it("lets the dwarves block any of the hits, as many as they hold Shields, nearest dwarf first", () => {
        for (let lined = 1; lined <= 3; lined++) {
            for (let shields = 0; shields <= 3; shields++) {
                const st = fireAt(lined, shields);
                if (shields === 0) {
                    // nothing to block with: every dwarf in the line is hit at once
                    expect(st.pending).toBe(null);
                    expect(st.fx.filter((f) => f.t === "hit").map((f) => f.target)).toEqual([0, 1, 2].slice(0, lined));
                    continue;
                }
                expect(st.pending.hits.map((h) => h.target)).toEqual([0, 1, 2].slice(0, lined));
                const answers = legalActions(st).map((a) => a.block.join(""));
                const masks = [];
                for (let mask = 0; mask < 1 << lined; mask++) {
                    const block = [0, 1, 2].filter((i) => mask & (1 << i));
                    if (block.length <= shields) masks.push(block.join(""));
                }
                expect(answers.sort()).toEqual(masks.sort());
                for (const a of legalActions(st)) {
                    const next = applyAct(st, a);
                    const outcome = next.fx.filter((f) => f.t === "hit" || f.t === "block");
                    expect(outcome.map((f) => f.target)).toEqual([0, 1, 2].slice(0, lined));
                    expect(outcome.map((f) => f.t === "block")).toEqual([0, 1, 2].slice(0, lined).map((i) => a.block.includes(i)));
                }
            }
        }
    });
});

const HEX = Math.sqrt(3);
/** The size of a dwarf lying flat, about the middle of his hex: half his length, half his width, and the height of the highest of the three. */
const FLAT = { long: 0.6, wide: 0.35, top: 0.74 };
/** How far before the dwarf his guard's face is, or the chest of one who has none, and their heights. */
const FACE = { deflect: [0.4, 0.75], hit: [0.18, 0.66] };

/** Every way that one to three dwarves can stand in the line and block: how each meets the fire, and how many hexes away he is. */
function lineUps() {
    const found = [{ name: "nobody", how: [], hexes: [] }];
    for (let mask = 1; mask < 16; mask++) {
        const hexes = [1, 2, 3, 4].filter((n) => mask & (1 << (n - 1)));
        if (hexes.length > 3) continue;
        for (let blocks = 0; blocks < 1 << hexes.length; blocks++) {
            const how = fireReactions(hexes.map((_, k) => !!(blocks & (1 << k))));
            found.push({ name: hexes.map((n, k) => how[k] + " at " + n).join(", "), how, hexes });
        }
    }
    return found;
}

/** The angle between the directions a and b, in degrees. */
const degrees = (a, b) => {
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    return (Math.acos(Math.min(1, dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b)))) * 180) / Math.PI;
};

/**
 * Plays the jet down the line of +Z at 60 frames a second, with the head still or swinging about as it breathes, and
 * measures it. Until a flame strikes a guard or the ground: how far its way turns from one frame to the next
 * (`perFrame`) and in all (`inAll`). The `lowest` that one is over a dwarf who lies flat; for each who stands the middle
 * height and the number of the flames that strike him, and how many go through his guard (`through`); the widest `gap` in the stream while it pours; and when it `ends`.
 */
function measure({ name, how, hexes }, turns) {
    // it breathes from close at one on the next hex who stands
    const close = hexes[0] === 1 && how[0] !== "duck";
    const [out, high] = close ? [MOUTH_AHEAD.close, 0.98] : [MOUTH_AHEAD.far, 1.0];
    let now = 0;
    const mouth = (at) => at.set(turns ? 0.25 * Math.sin(now * 5) : 0, high + (turns ? 0.05 * Math.sin(now * 7) : 0), out + (turns ? 0.05 * Math.sin(now * 9) : 0));
    const line = hexes.map((n, k) => ({ pos: new THREE.Vector3(0, 0, n * HEX), how: how[k], top: FLAT.top, strike: how[k] === "duck" ? null : new THREE.Vector3(0, FACE[how[k]][1], n * HEX - FACE[how[k]][0]) }));
    const last = line.at(-1);
    const guard = last?.how === "deflect" ? last.strike.z : Infinity;
    const at = hexes.length ? hexes.at(-1) * HEX : 3 * HEX;
    const speed = jetSpeed((last?.strike.z ?? at) - out, (close && hexes.length === 1 ? last.strike.z - out : at) / FIRE_FRONT);
    const jet = new FireJet();
    jet.start({ mouth, end: new THREE.Vector3(0, 0, 3 * HEX), line, speed });

    const found = { name, turns, flights: new Map(), perFrame: 0, inAll: 0, lowest: Infinity, struck: line.filter((x) => x.how !== "duck").map((x) => ({ x, heights: new Map() })), through: 0, gap: 0 };
    // it is aimed at most this high at the last of them
    if (last) found.aim = jet.from.y + jet.slope * (last.pos.z - jet.from.z);
    const flats = line.filter((x) => x.how === "duck").map(({ pos }) => ({ pos, lies: passing(pos.z - FLAT.long - out, pos.z + FLAT.long - out, speed), missed: 0 }));
    found.flats = flats;
    while (jet.t >= 0 && now < 5) {
        now += 1 / 60;
        jet.tick(1 / 60);
        const spans = [];
        for (let i = 0; jet.t >= 0 && i < jet.mesh.geometry.instanceCount; i++) {
            const { data } = jet;
            const o = i * 12;
            const [tx, ty, tz] = [data[o], data[o + 1], data[o + 2]];
            const [hx, hy, hz] = [data[o + 4], data[o + 5], data[o + 6]];
            const [form, own] = [data[o + 7], data[o + 11]];
            const middle = [(tx + hx) / 2, (ty + hy) / 2, (tz + hz) / 2];
            const flight = found.flights.get(own) || {};
            found.flights.set(own, flight);
            // it comes to the ground or to his guard now, or will before the next frame
            flight.struck ||= hy < 0.16 || (Math.abs(hx) < 0.5 && hz > guard - 0.12 && hy < 1.3);
            if (!flight.struck) {
                if (flight.at) {
                    const way = middle.map((v, k) => v - flight.at[k]);
                    if (flight.way) {
                        found.perFrame = Math.max(found.perFrame, degrees(way, flight.way));
                        found.inAll = Math.max(found.inAll, degrees(way, flight.first));
                    }
                    flight.first ??= way;
                    flight.way = way;
                }
                flight.at = middle;
            }
            for (const flat of flats)
                for (const [x, y, z] of [[tx, ty, tz], middle, [hx, hy, hz]]) {
                    if (Math.abs(z - flat.pos.z) > FLAT.long || Math.abs(x) > FLAT.wide) continue;
                    found.lowest = Math.min(found.lowest, y);
                    // embers and smoke may still be about above him as he gets up
                    if (form === 0) flat.missed = Math.max(flat.missed, flat.lies[0] - now, now - flat.lies[1]);
                }
            if (form !== 0) continue;
            for (const { x, heights } of found.struck) {
                if (Math.abs(hx) < 0.3 && tz <= x.strike.z && hz >= x.strike.z - 0.001) heights.set(own, hy);
                // the splash flies up and to the sides
                if (x.how === "deflect" && Math.abs(middle[0]) < 0.2 && tz > x.pos.z && hy < 1) found.through++;
            }
            spans.push([tz, hz]);
        }
        if (now < 0.05 || now > POUR_TIME) continue;
        // the tip of the jet may tear off
        const front = spans.map(([, to]) => to).sort((a, b) => b - a)[2];
        let reached = jet.from.z;
        for (const [from, to] of spans.sort((a, b) => a[0] - b[0])) {
            if (from >= front) break;
            found.gap = Math.max(found.gap, from - reached);
            reached = Math.max(reached, to);
        }
    }
    return { ...found, flights: found.flights.size, ends: now };
}

describe("the jet of fire", () => {
    let bursts;
    beforeAll(() => {
        bursts = lineUps().flatMap((lineUp) => [measure(lineUp, false), measure(lineUp, true)]);
    }, 60000);
    /** Expects `check` of the measurements of every burst. */
    const each = (check) => bursts.forEach((burst) => check(burst, burst.name + (burst.turns ? ", the head turning" : "")));

    it("flies straight from the jaws to what stops it, whoever stands in the line and however the head turns", () => {
        each(({ flights, perFrame, inAll }, label) => {
            expect(flights, label).toBeGreaterThan(150);
            expect(perFrame, label).toBeLessThan(3);
            expect(inAll, label).toBeLessThan(12);
        });
    });

    it("passes clear over everyone who lies flat, and only while he does", () => {
        each(({ lowest, flats, turns }, label) => {
            expect(lowest, label).toBeGreaterThan(FLAT.top + FLAT_CLEAR - 0.001);
            // resolveFire has him flat 0.04 s before and after these times
            if (!turns) for (const { missed } of flats) expect(missed, label).toBeLessThan(0.04);
        });
    });

    it("strikes everyone who stands, before it gets to the ground, and goes through no guard", () => {
        each(({ struck, aim, through }, label) => {
            if (struck.length) expect(aim, label).toBeLessThan(0.95);
            for (const { heights } of struck) {
                expect(heights.size, label).toBeGreaterThan(30);
                const middle = [...heights.values()].sort((a, b) => a - b)[heights.size >> 1];
                expect(middle, label).toBeGreaterThan(0.25);
                expect(middle, label).toBeLessThan(1.05);
            }
            expect(through, label).toBe(0);
        });
    });

    it("is one stream without a gap from the jaws to its front for as long as it pours", () => {
        each(({ gap }, label) => expect(gap, label).toBeLessThan(0.12));
    });

    it("needs no more than 300 particles, and ends", () => {
        expect(COUNT).toBeLessThanOrEqual(300);
        each(({ ends }, label) => expect(ends, label).toBeLessThan(2.6));
    });
});

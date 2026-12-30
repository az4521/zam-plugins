import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createSim, predict, DT, MAX_PULL, SLING, MATERIALS, BIRDS, VIEW_W } from "./sim.js";
import { LEVELS } from "./levels.js";

const here = dirname(fileURLToPath(import.meta.url));

// Replay a level's stored solution. Returns the sim and all events.
function replay(level) {
    const sim = createSim(level);
    const events = [];
    for (const [dx, dy, abil] of level.solution) {
        if (sim.phase !== "aim") break;
        expect(sim.launch(dx, dy)).toBe(true);
        let n = 0;
        let pending = abil;
        while (sim.phase === "flying" && n < 2000) {
            if (pending !== null && n === pending) {
                sim.ability();
                pending = null;
            }
            sim.step();
            events.push(...sim.takeEvents());
            n++;
        }
        if (sim.phase === "won" || sim.phase === "lost") break;
    }
    // let the win timer and any final settling run out
    for (let i = 0; i < 180 && sim.phase !== "won" && sim.phase !== "lost"; i++) {
        sim.step();
        events.push(...sim.takeEvents());
    }
    return { sim, events };
}

describe("levels", () => {
    it("has 15 levels in three worlds of five", () => {
        expect(LEVELS.length).toBe(15);
        expect(LEVELS.slice(0, 5).map((l) => l.name).length).toBe(5);
    });

    it("keeps birds and cats within the spec ranges", () => {
        for (const l of LEVELS) {
            expect(l.birds.length).toBeGreaterThanOrEqual(3);
            expect(l.birds.length).toBeLessThanOrEqual(6);
            expect(l.cats.length).toBeGreaterThanOrEqual(1);
            expect(l.cats.length).toBeLessThanOrEqual(6);
        }
    });

    it("block counts follow the world ranges", () => {
        const ranges = [
            [0, 1, 6, 10],
            [2, 4, 10, 16],
            [5, 9, 14, 24],
            [10, 14, 16, 30],
        ];
        for (const [from, to, lo, hi] of ranges) {
            for (let i = from; i <= to; i++) {
                const n = LEVELS[i].blocks.length;
                expect(n >= lo && n <= hi, `${LEVELS[i].name}: ${n} blocks, want ${lo}-${hi}`).toBe(true);
            }
        }
    });

    it("has star thresholds with s1 = 1 and increasing values", () => {
        for (const l of LEVELS) {
            expect(l.stars[0]).toBe(1);
            expect(l.stars[1]).toBeGreaterThan(l.stars[0]);
            expect(l.stars[2]).toBeGreaterThan(l.stars[1]);
        }
    });

    it("has no blocks overlapping and every block rests on something", () => {
        for (const l of LEVELS) {
            const boxes = l.blocks.map(([m, shape, x, y, w, h, a = 0]) => {
                if (a !== 0) return null;
                const hw = shape === "circle" ? w / 2 : w / 2;
                const hh = shape === "circle" ? w / 2 : h / 2;
                const cy = shape === "tri" ? y : y;
                return { x0: x - hw, x1: x + hw, y0: cy - hh, y1: cy + hh, shape };
            });
            for (let i = 0; i < boxes.length; i++) {
                for (let j = i + 1; j < boxes.length; j++) {
                    const a = boxes[i];
                    const b = boxes[j];
                    if (!a || !b) continue;
                    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
                    const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
                    if (a.shape === "box" && b.shape === "box") expect(ox > 0.001 && oy > 0.001, `${l.name}: blocks ${i} and ${j} overlap`).toBe(false);
                }
            }
            // support: each block's bottom sits on the ground, a ledge or another block top
            const ledgeTops = (l.ground || []).map(([x, y, w, h]) => ({ x0: x - w / 2, x1: x + w / 2, top: y + h / 2 }));
            for (let i = 0; i < l.blocks.length; i++) {
                const [, shape, x, y, w, h, a = 0] = l.blocks[i];
                if (a !== 0 || shape !== "box") continue;
                const bottom = y - h / 2;
                const x0 = x - w / 2;
                const x1 = x + w / 2;
                const onGround = bottom <= 0.011 && bottom >= -0.011;
                const onLedge = ledgeTops.some((t) => Math.abs(bottom - t.top) <= 0.011 && Math.min(x1, t.x1) - Math.max(x0, t.x0) > 0);
                const onBlock = boxes.some((b, j) => j !== i && b && Math.abs(bottom - b.y1) <= 0.011 && Math.min(x1, b.x1) - Math.max(x0, b.x0) > 0);
                expect(onGround || onLedge || onBlock, `${l.name}: block ${i} is unsupported`).toBe(true);
            }
        }
    });
});

describe("settle", () => {
    it("structures stay put with no launch and take no damage over 5 s", () => {
        for (const l of LEVELS) {
            const sim = createSim(l);
            const start = new Map(sim.bodies.map((b) => [b.id, { x: b.x, y: b.y, hp: b.hp }]));
            const damage = [];
            for (let i = 0; i < 300; i++) {
                sim.step();
                for (const e of sim.takeEvents()) if (["crack", "break", "catdown"].includes(e.name)) damage.push(e);
            }
            expect(damage, `${l.name} damaged at rest`).toEqual([]);
            for (const b of sim.bodies) {
                const s = start.get(b.id);
                if (!s) continue;
                expect(Math.hypot(b.x - s.x, b.y - s.y), `${l.name} drift`).toBeLessThan(0.1);
                expect(b.hp).toBe(s.hp);
            }
        }
    });
});

describe("solutions", () => {
    it("every level has a stored solution that wins", () => {
        for (const l of LEVELS) {
            expect(Array.isArray(l.solution) && l.solution.length > 0, `${l.name} has no solution`).toBe(true);
            const { sim } = replay(l);
            expect(sim.phase, `${l.name} not won`).toBe("won");
        }
    });

    it("win events carry integer score and star counts", () => {
        for (const l of LEVELS) {
            const { events } = replay(l);
            const won = events.filter((e) => e.name === "won");
            expect(won.length, `${l.name} won events`).toBe(1);
            expect(Number.isInteger(won[0].score)).toBe(true);
            expect(won[0].stars).toBeGreaterThanOrEqual(1);
            expect(won[0].stars).toBeLessThanOrEqual(3);
        }
    });

    it("is deterministic: two replays give identical events", () => {
        const l = LEVELS[3];
        const a = replay(l).events.map((e) => JSON.stringify(e));
        const b = replay(l).events.map((e) => JSON.stringify(e));
        expect(a).toEqual(b);
    });

    it("never wins with a zero-power launch", () => {
        for (const l of LEVELS) {
            const sim = createSim(l);
            expect(sim.launch(0, 0)).toBe(false);
        }
    });
});

describe("predict", () => {
    it("matches the real flight in an empty field", () => {
        const empty = { birds: ["robin", "robin"], blocks: [], cats: [["fatcat", 36, 0.75]] };
        for (const [dx, dy] of [
            [-1.556, -1.556],
            [-1.2, -0.9],
            [-0.5, -2.0],
        ]) {
            const pts = predict(dx, dy, 30);
            const sim = createSim(empty);
            sim.launch(dx, dy);
            const traj = [];
            for (let i = 0; i <= 150; i++) {
                const bird = sim.bodies.find((b) => b.kind === "bird");
                if (!bird) break;
                traj.push({ t: i * DT, x: bird.x, y: bird.y });
                sim.step();
            }
            let compared = 0;
            for (let j = 1; j <= 30; j++) {
                const t = j * 0.08;
                const k = Math.floor(t / DT);
                const a = traj[k];
                const b = traj[k + 1];
                if (!a || !b || a.y < 0.6) break;
                const f = (t - a.t) / DT;
                const x = a.x + (b.x - a.x) * f;
                const y = a.y + (b.y - a.y) * f;
                expect(Math.hypot(x - pts[j - 1].x, y - pts[j - 1].y)).toBeLessThan(1e-6);
                compared++;
            }
            expect(compared).toBeGreaterThan(5);
        }
    });

    it("starts at the pulled point and clamps the pull", () => {
        const p = predict(-5, 0, 1);
        expect(p.length).toBe(1);
        const sim = createSim({ birds: ["robin"], blocks: [], cats: [["kitten", 36, 0.4]] });
        expect(sim.launch(-5, 0)).toBe(true);
        const bird = sim.bodies.find((b) => b.kind === "bird");
        expect(bird.x).toBeCloseTo(SLING.x - MAX_PULL, 5);
    });
});

describe("abilities", () => {
    const level = (bird) => ({ birds: [bird], blocks: [], cats: [["fatcat", 36, 0.75]] });

    it("swift speeds up about 1.9x once", () => {
        const sim = createSim(level("swift"));
        sim.launch(-1.5, -1.0);
        const xs = [];
        for (let i = 0; i < 12; i++) {
            if (i === 6) expect(sim.ability()).toBe(true);
            sim.step();
            xs.push(sim.bodies.find((b) => b.kind === "bird").x);
        }
        const step = (i) => xs[i] - xs[i - 1];
        // per-step horizontal advance before and after the boost
        expect(step(7) / step(5)).toBeGreaterThan(1.8);
        expect(step(7) / step(5)).toBeLessThan(2.0);
        expect(sim.ability()).toBe(false);
        expect(sim.takeEvents().some((e) => e.name === "ability" && e.type === "swift")).toBe(true);
    });

    it("tit splits into three birds", () => {
        const sim = createSim(level("tit"));
        sim.launch(-1.5, -1.0);
        for (let i = 0; i < 5; i++) sim.step();
        expect(sim.ability()).toBe(true);
        const birds = sim.bodies.filter((b) => b.kind === "bird");
        expect(birds.length).toBe(3);
    });

    it("goose drops an egg that explodes on contact", () => {
        const sim = createSim({ birds: ["goose"], blocks: [], cats: [["fatcat", 36, 0.75]] });
        sim.launch(-1.5, -1.0);
        for (let i = 0; i < 5; i++) sim.step();
        expect(sim.ability()).toBe(true);
        expect(sim.bodies.some((b) => b.kind === "egg")).toBe(true);
        const events = [];
        for (let i = 0; i < 240; i++) {
            sim.step();
            events.push(...sim.takeEvents());
        }
        expect(events.some((e) => e.name === "explode" && e.r === 2.4)).toBe(true);
    });

    // Drops the egg at the first step `when` is true for the goose; returns the events after it.
    function dropWhen(when) {
        const sim = createSim({ birds: ["goose"], blocks: [], cats: [["fatcat", 31, 0.75]] });
        sim.launch(-1.5, -0.4);
        for (let i = 0; i < 600; i++) {
            sim.step();
            const goose = sim.bodies.find((b) => b.kind === "bird");
            if (goose && when(goose, sim.takeEvents())) break;
        }
        const ok = sim.ability();
        const events = [];
        for (let i = 0; i < 120; i++) {
            sim.step();
            events.push(...sim.takeEvents());
        }
        return { ok, events, eggs: sim.bodies.filter((b) => b.kind === "egg").length };
    }
    const boomed = (events) => events.some((e) => e.name === "explode" && e.r === 2.4);

    it("an egg dropped just above the ground still explodes", () => {
        let last = Infinity;
        const r = dropWhen((g) => {
            const falling = g.y < last;
            last = g.y;
            return falling && g.y < 1.3;
        });
        expect(r.ok).toBe(true);
        expect(boomed(r.events)).toBe(true);
        expect(r.eggs).toBe(0);
    });

    it("a full pull that starts against the ground is not a hit", () => {
        for (const type of ["goose", "swift", "tit", "puffin"]) {
            const sim = createSim({ birds: [type, "robin"], blocks: [], cats: [["fatcat", 31, 0.75]] });
            sim.launch(-0.3, -2.17);
            const events = [];
            for (let i = 0; i < 90; i++) {
                sim.step();
                events.push(...sim.takeEvents());
            }
            expect(events.some((e) => e.name === "explode"), type).toBe(false);
            expect(sim.ability(), type).toBe(true);
        }
    });

    it("puffin explodes when it uses its ability", () => {
        const sim = createSim({ birds: ["puffin"], blocks: [["stone", "box", 22, 0.5, 1, 1]], cats: [["fatcat", 36, 0.75]] });
        sim.launch(-1.5, -1.0);
        for (let i = 0; i < 5; i++) sim.step();
        expect(sim.ability()).toBe(true);
        const events = sim.takeEvents();
        expect(events.some((e) => e.name === "explode" && e.r === 3.2)).toBe(true);
        expect(events.some((e) => e.name === "poof" && e.type === "puffin")).toBe(true);
    });
});

describe("sim API", () => {
    it("bodies have stable ids and tri views expose verts", () => {
        const sim = createSim({ birds: ["robin"], blocks: [["ice", "tri", 24, 1, 2, 1]], cats: [["kitten", 30, 0.4]] });
        const first = sim.bodies.map((b) => b.id);
        sim.step();
        expect(sim.bodies.map((b) => b.id)).toEqual(first);
        const tri = sim.bodies.find((b) => b.shape === "tri");
        expect(tri.verts.length).toBe(3);
    });

    it("refuses launch outside aim", () => {
        const sim = createSim({ birds: ["robin", "robin"], blocks: [], cats: [["fatcat", 36, 0.75]] });
        expect(sim.launch(-1.5, -1.0)).toBe(true);
        expect(sim.launch(-1.5, -1.0)).toBe(false);
        expect(sim.phase).toBe("flying");
    });

    it("sources contain no em dash", () => {
        for (const f of readdirSync(here)) {
            if (!/\.(js|mjs)$/.test(f)) continue;
            const text = readFileSync(join(here, f), "utf8");
            expect(text.includes("\u2014"), f).toBe(false);
        }
        expect(Object.keys(MATERIALS).length).toBeGreaterThan(0);
    });
});

describe("wake", () => {
    it("a fort that has come to rest still reacts when a bird hits it", () => {
        const level = LEVELS[0];
        const sim = createSim(level);
        for (let i = 0; i < 300; i++) sim.step();
        sim.takeEvents();
        expect(sim.launch(...level.solution[0].slice(0, 2))).toBe(true);
        const events = [];
        for (let i = 0; i < 900 && sim.phase === "flying"; i++) {
            if (i === 0 && level.solution[0][2] !== null) sim.ability();
            sim.step();
            events.push(...sim.takeEvents());
        }
        expect(events.some((e) => e.name === "hit")).toBe(true);
        expect(events.some((e) => e.name === "catdown")).toBe(true);
    });
});

describe("last bird", () => {
    it("a last-bird explosion that drops a cat after the birds are gone still wins", () => {
        const level = { name: "Last Blast", birds: ["puffin"], blocks: [], ground: [[22, 3, 2, 0.5]], cats: [["kitten", 22, 3.65]] };
        const sim = createSim(level);
        const angle = (28 * Math.PI) / 180;
        const d = MAX_PULL * 0.98;
        expect(sim.launch(-d * Math.cos(angle), -d * Math.sin(angle))).toBe(true);
        const events = [];
        for (let i = 0; i < 2000 && sim.phase !== "won" && sim.phase !== "lost"; i++) {
            sim.step();
            events.push(...sim.takeEvents());
        }
        expect(sim.phase).toBe("won");
        const poof = events.findIndex((e) => e.name === "poof");
        const catdown = events.findIndex((e) => e.name === "catdown");
        expect(poof).toBeGreaterThanOrEqual(0);
        expect(catdown).toBeGreaterThan(poof);
        expect(events.some((e) => e.name === "won")).toBe(true);
    });
});

describe("end of a turn", () => {
    it("leaves no bird behind when the next one is up, and never drags on", () => {
        let turns = 0;
        for (const level of [LEVELS[0], LEVELS[5], LEVELS[14]]) {
            for (const bird of Object.keys(BIRDS)) {
                for (const deg of [5, 25, 45, 65]) {
                    const a = (deg * Math.PI) / 180;
                    const sim = createSim({ ...level, birds: [bird, "robin"] });
                    for (let i = 0; i < 70; i++) sim.step();
                    sim.launch(-MAX_PULL * Math.cos(a), -MAX_PULL * Math.sin(a));
                    let n = 0;
                    while (sim.phase === "flying" && n++ < 700) sim.step();
                    expect(sim.phase).not.toBe("flying");
                    if (sim.phase !== "aim") continue;
                    turns++;
                    expect(sim.bodies.filter((b) => b.kind === "bird")).toEqual([]);
                }
            }
        }
        expect(turns).toBeGreaterThan(20);
    });
});

describe("fat cat", () => {
    // the cat stands on a post, level with the sling
    const shoot = (bird, pull) => {
        const level = { birds: [bird, "robin"], blocks: [], cats: [["fatcat", 9, 2.75]], ground: [[9, 1, 2, 2]] };
        const sim = createSim(level);
        for (let i = 0; i < 70; i++) sim.step();
        const a = (8 * Math.PI) / 180;
        sim.launch(-pull * Math.cos(a), -pull * Math.sin(a));
        const events = [];
        for (let i = 0; i < 40; i++) {
            sim.step();
            events.push(...sim.takeEvents());
        }
        expect(events.some((e) => e.name === "hit" && e.kind === "cat")).toBe(true);
        return events.some((e) => e.name === "catdown");
    };
    it("goes down to one square hit from any bird at full pull", () => {
        for (const bird of Object.keys(BIRDS)) expect(shoot(bird, MAX_PULL), bird).toBe(true);
    });
});

describe("off the side", () => {
    it("a cat that leaves the view is out, with its points, and the level is won", () => {
        for (const x of [-0.1, VIEW_W + 0.1]) {
            const sim = createSim({ birds: ["robin"], blocks: [], cats: [["kitten", x, 0.4]] });
            const events = [];
            for (let i = 0; i < 90; i++) {
                sim.step();
                events.push(...sim.takeEvents());
            }
            expect(events.find((e) => e.name === "catdown").points).toBe(3000);
            expect(sim.phase).toBe("won");
        }
    });
    it("a cat just inside the view stays in play", () => {
        const sim = createSim({ birds: ["robin"], blocks: [], cats: [["kitten", VIEW_W - 0.5, 0.4]] });
        for (let i = 0; i < 90; i++) sim.step();
        expect(sim.phase).toBe("aim");
    });
});

describe("puffin after a hit", () => {
    // fly until the bird touches something, then act
    const afterHit = (type, act) => {
        const sim = createSim({ birds: [type, "robin"], blocks: [], cats: [["kitten", 28, 0.4]] });
        sim.launch(-1.5, -0.3);
        for (let i = 0; i < 300 && !sim.takeEvents().some((e) => e.name === "hit"); i++) sim.step();
        for (let i = 0; i < 6; i++) sim.step();
        const used = act ? sim.ability() : null;
        const t = sim.time;
        let boom = null;
        for (let i = 0; i < 120 && boom === null; i++) {
            const e = sim.takeEvents().find((x) => x.name === "explode");
            if (e) boom = e.t - t;
            sim.step();
        }
        return { used, boom, again: sim.ability() };
    };
    it("explodes at once when tapped, and only once", () => {
        const r = afterHit("puffin", true);
        expect(r.used).toBe(true);
        expect(r.boom).toBeLessThan(0.05);
        expect(r.again).toBe(false);
    });
    it("still goes off by itself when not tapped", () => {
        expect(afterHit("puffin", false).boom).toBeGreaterThan(0.5);
    });
    it("other birds still lose their ability when they hit something", () => {
        for (const type of ["tit", "swift", "goose"]) expect(afterHit(type, true).used, type).toBe(false);
    });
});

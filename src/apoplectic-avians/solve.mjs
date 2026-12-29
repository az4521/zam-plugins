// Headless level solver: node src/apoplectic-avians/solve.mjs [--write]
// 1. Settle check: 5 s with no launch; block drift must be < 0.1 m and no damage.
// 2. Beam search (width 3) over shots: coarse angle/power grid per bird, then a refine pass
//    on the best winning line. Each shot is replayed from scratch (deterministic).
// One worker thread per level. --write stores star thresholds and winning shots in levels.js.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createSim, MAX_PULL, BIRDS } from "./sim.js";
import { LEVELS } from "./levels.js";

const here = dirname(fileURLToPath(import.meta.url));
const BEAM = 3;
const ANGLES = [10, 20, 30, 40, 50, 60, 70, 80];
const POWERS = [0.55, 0.7, 0.85, 1.0];
const ABILITY_STEPS = [30, 70];
const SHOT_CAP = 600; // steps after launch before forcing the loop to stop
const WIN_BIRD_BONUS = 10000;

function abilityOptions(type) {
    return BIRDS[type] && BIRDS[type].ability && type !== "robin" ? [null, ...ABILITY_STEPS] : [null];
}

function round(v) {
    return Math.round(v * 1e6) / 1e6;
}

// Remaining cat HP plus a quarter of remaining block HP: how far the structure is broken down.
function progress(sim) {
    let hp = 0;
    for (const b of sim.bodies) {
        if (b.kind === "cat") hp += b.hp;
        else if (b.kind === "block" && b.maxHp < 1000) hp += 0.25 * b.hp;
    }
    return hp;
}

// Replay a list of shots from scratch. Returns the final state.
function play(level, shots) {
    const sim = createSim(level);
    let catsDown = 0;
    let used = 0;
    for (const [dx, dy, abil] of shots) {
        if (sim.phase !== "aim") break;
        if (!sim.launch(dx, dy)) break;
        used++;
        let n = 0;
        let pendingAbil = abil;
        while (sim.phase === "flying" && n <= SHOT_CAP) {
            if (pendingAbil !== null && n === pendingAbil) {
                sim.ability();
                pendingAbil = null;
            }
            sim.step();
            for (const e of sim.takeEvents()) if (e.name === "catdown") catsDown++;
            n++;
            if (level.cats.length - catsDown === 0) break;
        }
        if (level.cats.length - catsDown === 0) break;
    }
    const left = level.cats.length - catsDown;
    const birdsLeft = level.birds.length - used;
    const score = sim.score + (left === 0 ? WIN_BIRD_BONUS * Math.max(0, birdsLeft) : 0);
    return { won: left === 0, left, birdsLeft, score, used, catHp: progress(sim), phase: sim.phase };
}

function candidates(type) {
    const out = [];
    for (const a of ANGLES) {
        for (const p of POWERS) {
            const rad = (a * Math.PI) / 180;
            const d = MAX_PULL * p;
            // launch direction is (cos, sin), so the pull offset points the other way
            const dx = -d * Math.cos(rad);
            const dy = -d * Math.sin(rad);
            for (const ab of abilityOptions(type)) out.push([round(dx), round(dy), ab]);
        }
    }
    return out;
}

// lower is better: fewer cats left, then less cat HP, then higher score
function cmp(a, b) {
    if (a.left !== b.left) return a.left - b.left;
    if (a.catHp !== b.catHp) return a.catHp - b.catHp;
    return b.score - a.score;
}

function searchLevel(level) {
    let beam = [{ shots: [], res: play(level, []) }];
    let bestWin = null;
    for (let depth = 0; depth < level.birds.length && !bestWin; depth++) {
        const children = [];
        for (const state of beam) {
            const type = level.birds[state.shots.length];
            for (const c of candidates(type)) {
                const shots = [...state.shots, c];
                const res = play(level, shots);
                children.push({ shots, res });
                if (res.won && (!bestWin || res.score > bestWin.res.score)) bestWin = { shots, res };
            }
        }
        if (bestWin) break;
        // fine pass: a small neighbourhood around the best children
        children.sort((a, b) => cmp(a.res, b.res));
        for (const c of children.slice(0, BEAM)) {
            for (const shot of neighbourhood(level, c.shots)) {
                const shots = [...c.shots.slice(0, -1), shot];
                const res = play(level, shots);
                children.push({ shots, res });
                if (res.won && (!bestWin || res.score > bestWin.res.score)) bestWin = { shots, res };
            }
        }
        if (bestWin) break;
        children.sort((a, b) => cmp(a.res, b.res));
        beam = children.slice(0, BEAM);
    }
    if (!bestWin) return null;
    return refine(level, bestWin);
}

// Fine grid around the last shot of a line.
function neighbourhood(level, shots) {
    const [bx, by, ba] = shots[shots.length - 1];
    const base = Math.hypot(bx, by);
    const ang0 = Math.atan2(-by, -bx);
    const out = [];
    for (const dAng of [-3, 0, 3]) {
        for (const dPow of [-0.03, 0, 0.03]) {
            if (dAng === 0 && dPow === 0) continue;
            const ang = ang0 + (dAng * Math.PI) / 180;
            const pw = Math.min(MAX_PULL, Math.max(0.2, base + dPow * MAX_PULL));
            out.push([round(-pw * Math.cos(ang)), round(-pw * Math.sin(ang)), ba]);
        }
    }
    return out;
}

// Local refinement of a winning line: nudge each shot and keep score improvements.
function refine(level, best) {
    let cur = best;
    for (let i = 0; i < cur.shots.length; i++) {
        const [bx, by, ba] = cur.shots[i];
        const base = Math.hypot(bx, by);
        const ang0 = Math.atan2(-by, -bx);
        const tries = [];
        for (const dAng of [-2, -1, 0, 1, 2]) {
            for (const dPow of [-0.04, -0.02, 0, 0.02, 0.04]) {
                const ang = ang0 + (dAng * Math.PI) / 180;
                const pw = Math.min(MAX_PULL, base + dPow * MAX_PULL);
                tries.push([round(-pw * Math.cos(ang)), round(-pw * Math.sin(ang)), ba]);
            }
        }
        for (const ab of abilityOptions(level.birds[i])) tries.push([bx, by, ab]);
        for (const shot of tries) {
            const shots = cur.shots.map((s, j) => (j === i ? shot : s));
            const res = play(level, shots);
            if (res.won && res.score > cur.res.score) cur = { shots, res };
        }
    }
    return cur;
}

function settleCheck(level) {
    const sim = createSim(level);
    const start = new Map(sim.bodies.map((b) => [b.id, { x: b.x, y: b.y, hp: b.hp }]));
    let damage = 0;
    for (let i = 0; i < 300; i++) {
        sim.step();
        for (const e of sim.takeEvents()) if (["crack", "break", "catdown"].includes(e.name)) damage++;
    }
    let maxDrift = 0;
    for (const b of sim.bodies) {
        const s = start.get(b.id);
        if (!s) continue;
        maxDrift = Math.max(maxDrift, Math.hypot(b.x - s.x, b.y - s.y));
        if (b.hp < s.hp) damage++;
    }
    return { drift: maxDrift, damage };
}

function report(i, settle, sol, secs) {
    const level = LEVELS[i];
    const head = `${String(i).padStart(2)} ${level.name.padEnd(18)} ${String(level.birds.length).padEnd(5)} ${String(level.cats.length).padEnd(4)} ${settle.drift.toFixed(3).padStart(6)} ${String(settle.damage).padStart(4)}`;
    if (!sol) return { line: `${head}  NOT WINNABLE (${secs}s)`, stars: level.stars, shots: [] };
    const best = sol.res.score;
    const stars = [1, Math.max(2, Math.round(best * 0.6)), Math.max(3, Math.round(best * 0.85))];
    const oneBird = sol.res.used === 1 ? "YES" : "no";
    const line = `${head}  ${String(sol.res.used).padEnd(10)}  ${String(best).padStart(10)}  ${String(stars[1]).padStart(6)} ${String(stars[2]).padStart(6)}  ${oneBird} (${secs}s)`;
    return { line, stars, shots: sol.shots };
}

function writeLevels(results) {
    const file = join(here, "levels.js");
    let text = readFileSync(file, "utf8");
    let idx = 0;
    text = text.replace(/        stars: \[[^\]]*\],\n(        solution: [^\n]*\n)?/g, (match) => {
        const r = results[idx++];
        if (!r) return match;
        return `        stars: [${r.stars.join(", ")}],\n        solution: ${JSON.stringify(r.shots)},\n`;
    });
    writeFileSync(file, text, "utf8");
}

if (isMainThread) {
    const write = process.argv.includes("--write") && !process.argv.some((a) => a.startsWith("--only="));
    const only = process.argv.find((a) => a.startsWith("--only="));
    const picks = only ? only.slice(7).split(",").map(Number) : LEVELS.map((_, i) => i);
    const t0 = Date.now();
    const out = new Array(LEVELS.length);
    await Promise.all(
        picks.map(
            (i) =>
                new Promise((resolve, reject) => {
                    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { index: i } });
                    w.on("message", (msg) => {
                        out[i] = msg;
                    });
                    w.on("error", reject);
                    w.on("exit", () => (out[i] ? resolve() : reject(new Error("worker " + i + " failed"))));
                })
        )
    );
    console.log("Level                birds cats  drift   dmg  birds-used  score(best)      s2     s3   1-bird?");
    const results = picks.map((i) => report(out[i].index, out[i].settle, out[i].sol, out[i].secs));
    for (const r of results) console.log(r.line);
    console.log(`total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    if (write) writeLevels(results);
} else {
    const i = workerData.index;
    const settle = settleCheck(LEVELS[i]);
    const ts = Date.now();
    const sol = searchLevel(LEVELS[i]);
    const secs = ((Date.now() - ts) / 1000).toFixed(1);
    parentPort.postMessage({ index: i, settle, sol, secs });
}

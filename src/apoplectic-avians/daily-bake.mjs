// Bakes the daily levels: for each level index, tries seeds in a fixed order (see seedFor) until one
// passes every check, then stores its seed, star scores and a winning shot list.
// Checks, cheap first: generator invariants (checkLevel, main thread), name and near-duplicate
// rules, a 5 s settle (drift and damage), a seeded player bot, a single-bird probe, and the win band.
// Resumable: progress is saved in the OS temp dir. Run until it prints "done":
//   node src/apoplectic-avians/daily-bake.mjs [--seconds=55]
// Writes daily-data.js and daily-solutions.json when all levels are done. Result does not depend on
// timing or worker count: each level takes the first passing seed in candidate order.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir, availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createSim, MAX_PULL } from "./sim.js";
import { generateLevel, describeLevel, DAILY_DAYS } from "./daily-levels.js";

const here = dirname(fileURLToPath(import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const STATE_FILE = join(tmpdir(), "apoplectic-daily-bake.json");
const DATA_FILE = join(here, "daily-data.js");
const SOLUTION_FILE = join(here, "daily-solutions.json");

const TRIALS = 8; // bot games per level
const SHOTS_PER_BIRD = 3; // random plausible shots the bot tries for each bird
const PROBES = 24; // single random shots from the first bird, for the one-bird check
const ONE_BIRD_MAX = 1; // slots 1 and 2 reject a level if more probes than this win with one shot
// wins out of TRIALS needed per slot: easy high, medium middle, hard lower but not zero
const BAND = [
    [4, 8],
    [2, 6],
    [1, 5],
];
const SHOT_CAP = 900; // steps a shot may fly before it is cut off
const DUP_DAYS = 7; // no two levels with the same template and material order this close

// Launch a shot list from a fresh level, as the game would play it. Returns the outcome.
export function replay(level, shots) {
    const sim = createSim(level);
    let won = null;
    let used = 0;
    const note = () => {
        for (const e of sim.takeEvents()) if (e.name === "won") won = e;
    };
    for (const [dx, dy, abil] of shots) {
        if (sim.phase !== "aim") break;
        if (!sim.launch(dx, dy)) break;
        used++;
        let n = 0;
        while (sim.phase === "flying" && n < SHOT_CAP) {
            if (abil !== null && n === abil) sim.ability();
            sim.step();
            note();
            n++;
        }
        if (sim.phase === "won" || sim.phase === "lost") break;
    }
    for (let i = 0; i < 240 && sim.phase !== "won" && sim.phase !== "lost"; i++) {
        sim.step();
        note();
    }
    const cats = sim.bodies.filter((b) => b.kind === "cat");
    const v = cats.length * 200 + cats.reduce((t, b) => t + b.hp, 0);
    return { won: won !== null, score: won ? won.score : 0, stars: won ? won.stars : 0, used, v, birdsLeft: level.birds.length - used };
}

// The 5 s rest check from solve.mjs: no damage and no block or cat moves more than 0.1 m.
export function settleCheck(level) {
    const sim = createSim(level);
    const start = new Map(sim.bodies.map((b) => [b.id, { x: b.x, y: b.y, hp: b.hp }]));
    let damage = 0;
    for (let i = 0; i < 300; i++) {
        sim.step();
        for (const e of sim.takeEvents()) if (["crack", "break", "catdown"].includes(e.name)) damage++;
    }
    let drift = 0;
    for (const b of sim.bodies) {
        const s = start.get(b.id);
        if (!s) continue;
        drift = Math.max(drift, Math.hypot(b.x - s.x, b.y - s.y));
        if (b.hp < s.hp) damage++;
    }
    return { drift, damage };
}

function mulberry32(seed) {
    let a = seed | 0;
    return function () {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;

function randomShot(R, type) {
    const a = ((5 + R() * 60) * Math.PI) / 180;
    const p = Math.min(MAX_PULL, 1.2 + R());
    const ab = type === "robin" ? null : 25 + Math.floor(R() * 60);
    return [r6(-p * Math.cos(a)), r6(-p * Math.sin(a)), ab];
}

// One bot game: for each bird in order, try a few random shots and keep the one that leaves the
// fewest cat HP. Returns the winning shot list, or null.
function botTrial(level, seed, t) {
    const R = mulberry32(seed + t * 1009 + 17);
    const shots = [];
    for (let b = 0; b < level.birds.length; b++) {
        let best = null;
        for (let k = 0; k < SHOTS_PER_BIRD; k++) {
            const cand = randomShot(R, level.birds[b]);
            const r = replay(level, [...shots, cand]);
            if (r.won) {
                best = { r, cand };
                break;
            }
            if (!best || r.v < best.r.v) best = { r, cand };
        }
        shots.push(best.cand);
        if (best.r.won) return { score: best.r.score, used: shots.length, shots };
    }
    return null;
}

function checkCandidate({ seed, slot, level }) {
    const st = settleCheck(level);
    if (st.drift >= 0.1 || st.damage > 0) return { ok: false, why: "settle" };
    const [lo, hi] = BAND[slot];
    let best = null;
    let wins = 0;
    // stop early once the band is out of reach either way; the decision is the same as a full run
    for (let t = 0; t < TRIALS; t++) {
        const r = botTrial(level, seed, t);
        if (r) {
            wins++;
            if (!best || r.score > best.score) best = r;
        }
        if (wins > hi || wins + (TRIALS - t - 1) < lo) break;
    }
    if (wins < lo || wins > hi || !best) return { ok: false, why: "band" };
    const R = mulberry32(seed * 31 + 7777);
    let probeWins = 0;
    for (let p = 0; p < PROBES; p++) if (replay(level, [randomShot(R, level.birds[0])]).won) probeWins++;
    if (slot > 0 && probeWins > ONE_BIRD_MAX) return { ok: false, why: "one bird" };
    // star scores, in tens: 0.6 and 0.85 of the best winning score found
    const s2 = Math.round((best.score * 0.6) / 10);
    const s3 = Math.round((best.score * 0.85) / 10);
    return { ok: true, s2, s3, shots: best.shots, best: best.score, wins, probeWins };
}

function seedFor(i, c) {
    return (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(c + 1, 0x85ebca77) ^ 0x2545f491) >>> 0;
}

function loadState() {
    if (existsSync(STATE_FILE)) return JSON.parse(readFileSync(STATE_FILE, "utf8"));
    return { levels: [], cand: 0, stats: {} };
}

function circularDays(a, b) {
    const d = Math.abs(a - b) % DAILY_DAYS;
    return Math.min(d, DAILY_DAYS - d);
}

function writeOutputs(state) {
    const packed = state.levels.map((l) => [l.seed.toString(36), l.s2.toString(36), l.s3.toString(36)].join(".")).join(",");
    writeFileSync(DATA_FILE, `// Generated by daily-bake.mjs. Do not edit.\n// seed.s2.s3 per level in day*3+slot order, base36. Star scores are stored in tens.\nexport const DAILY_PACKED = "${packed}";\n`, "utf8");
    const sols = state.levels.map((l, i) => ({ day: Math.floor(i / 3), slot: i % 3, name: l.name, best: l.best, tpl: l.tpl, mats: l.mats, shots: l.shots }));
    writeFileSync(SOLUTION_FILE, "[\n" + sols.map((s) => "  " + JSON.stringify(s)).join(",\n") + "\n]\n", "utf8");
}

async function main() {
    const arg = process.argv.find((a) => a.startsWith("--seconds="));
    const seconds = arg ? Number(arg.slice(10)) : 55;
    const deadline = Date.now() + seconds * 1000;
    const total = DAILY_DAYS * 3;
    const state = loadState();
    const nw = Math.max(1, availableParallelism() - 2);
    const pool = Array.from({ length: nw }, () => {
        const w = new Worker(SELF, { workerData: { role: "check" } });
        w.on("error", (e) => {
            console.error(e);
            process.exit(1);
        });
        return w;
    });
    const run = (w, task) =>
        new Promise((resolve) => {
            w.once("message", resolve);
            w.postMessage(task);
        });
    try {
        while (state.levels.length < total && Date.now() < deadline) {
            const i = state.levels.length;
            const slot = i % 3;
            const day = Math.floor(i / 3);
            const names = new Set(state.levels.map((l) => l.name));
            const sigDays = new Map();
            for (let j = 0; j < state.levels.length; j++) {
                const sig = state.levels[j].sig;
                if (!sigDays.has(sig)) sigDays.set(sig, []);
                sigDays.get(sig).push(Math.floor(j / 3));
            }
            const tasks = [];
            for (let j = 0; j < nw; j++) {
                const c = state.cand + j;
                const seed = seedFor(i, c);
                const bump = (why) => (state.stats[why] = (state.stats[why] || 0) + 1);
                let level;
                let desc;
                try {
                    level = generateLevel(seed, slot);
                    desc = describeLevel(seed, slot);
                } catch {
                    bump("generate");
                    continue;
                }
                if (names.has(level.name)) {
                    bump("name");
                    continue;
                }
                const sig = desc.tpl.join(",") + "/" + desc.mats.join(",");
                const near = (sigDays.get(sig) || []).some((d) => circularDays(d, day) < DUP_DAYS);
                if (near) {
                    bump("near duplicate");
                    continue;
                }
                tasks.push({ c, seed, slot, level, sig, name: level.name, tpl: desc.tpl, mats: desc.mats });
            }
            const results = await Promise.all(tasks.map((t, k) => run(pool[k], { seed: t.seed, slot: t.slot, level: t.level })));
            let accepted = false;
            for (let k = 0; k < tasks.length; k++) {
                const r = results[k];
                if (!r.ok) {
                    state.stats[r.why] = (state.stats[r.why] || 0) + 1;
                    continue;
                }
                const t = tasks[k];
                state.levels.push({ seed: t.seed, s2: r.s2, s3: r.s3, name: t.name, sig: t.sig, tpl: t.tpl, mats: t.mats, best: r.best, shots: r.shots });
                state.cand = 0;
                accepted = true;
                break;
            }
            if (!accepted) state.cand += nw;
            writeFileSync(STATE_FILE, JSON.stringify(state), "utf8");
            if (accepted && state.levels.length % 30 === 0) console.log(`${state.levels.length}/${total} levels`);
        }
    } finally {
        for (const w of pool) await w.terminate();
    }
    if (state.levels.length < total) {
        console.log(`progress ${state.levels.length}/${total}, next candidate ${state.cand} for level ${state.levels.length}`);
        console.log("rejections", JSON.stringify(state.stats));
        return;
    }
    writeOutputs(state);
    console.log(`done: ${total} levels written`);
    console.log("rejections", JSON.stringify(state.stats));
}

const isEntry = process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url;
if (!isMainThread) {
    if (workerData && workerData.role === "check") {
        parentPort.on("message", (task) => parentPort.postMessage(checkCandidate(task)));
    }
} else if (isEntry) {
    await main();
}

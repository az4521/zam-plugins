// Player-bot difficulty check: node src/apoplectic-avians/difficulty.mjs [--levels=0,1] [--trials=12] [--k=3,8]
// A simple player: for each bird it draws K random plausible shots, keeps the one that leaves the
// fewest cat HP, and moves on. Seeded, so runs are repeatable. One worker thread per level.
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createSim } from "./sim.js";
import { LEVELS } from "./levels.js";

const SELF = fileURLToPath(import.meta.url);
const MAX_STEPS = 1500;

// Launch and let the shot play out; returns the sim state afterwards.
function playShot(sim, dx, dy, abil) {
    if (!sim.launch(dx, dy)) return false;
    let n = 0;
    while (sim.phase === "flying" && n < MAX_STEPS) {
        if (abil !== null && n === abil) sim.ability();
        sim.step();
        n++;
    }
    return true;
}

// Replay a prefix of shots from scratch, then return the outcome.
function run(level, shots) {
    const sim = createSim(level);
    for (let i = 0; i < 70; i++) sim.step();
    for (const [dx, dy, abil] of shots) {
        if (sim.phase !== "aim") break;
        if (!playShot(sim, dx, dy, abil)) break;
        for (let i = 0; i < 120 && sim.phase === "settling"; i++) sim.step();
        if (sim.phase === "won" || sim.phase === "lost") break;
    }
    // let a win fire after the last cat drops
    for (let i = 0; i < 120 && sim.phase !== "won" && sim.phase !== "lost"; i++) sim.step();
    const cats = sim.bodies.filter((b) => b.kind === "cat");
    const v = cats.length * 200 + cats.reduce((t, b) => t + b.hp, 0);
    return { won: sim.phase === "won", v };
}

// Small seeded LCG so every trial is repeatable.
function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1103515245) + 12345) >>> 0;
        return s / 4294967296;
    };
}

function winRate(levelIndex, K, trials) {
    const level = LEVELS[levelIndex];
    let wins = 0;
    for (let t = 0; t < trials; t++) {
        const R = rng(levelIndex * 7919 + K * 104729 + t * 31 + 1);
        const shots = [];
        let won = false;
        for (let b = 0; b < level.birds.length && !won; b++) {
            let best = null;
            for (let k = 0; k < K; k++) {
                const a = ((5 + R() * 60) * Math.PI) / 180;
                const p = 1.5 + R() * 0.7;
                const ab = level.birds[b] === "robin" ? null : 25 + Math.floor(R() * 60);
                const shot = [-p * Math.cos(a), -p * Math.sin(a), ab];
                const r = run(level, [...shots, shot]);
                if (!best || r.v < best.r.v) best = { r, shot };
            }
            shots.push(best.shot);
            if (best.r.won) won = true;
        }
        if (won) wins++;
    }
    return (100 * wins) / trials;
}

function target(i) {
    // 0-based level index -> {k8, k3}
    const n = i + 1;
    if (n <= 2) return { k8: 90, k3: 40 };
    if (n <= 5) return { k8: 70, k3: 15 };
    if (n <= 10) return { k8: 50, k3: null };
    if (n <= 14) return { k8: 35, k3: null };
    return { k8: 20, k3: null };
}

if (isMainThread) {
    const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
    const trials = Number(args.trials || 12);
    const ks = (args.k || "3,8").split(",").map(Number);
    const picks = args.levels ? args.levels.split(",").map(Number) : LEVELS.map((_, i) => i);
    const results = {};
    await Promise.all(
        picks.map(
            (i) =>
                new Promise((resolve, reject) => {
                    const w = new Worker(SELF, { workerData: { i, trials, ks } });
                    w.on("message", (m) => {
                        results[i] = m;
                    });
                    w.on("error", reject);
                    w.on("exit", () => (results[i] ? resolve() : reject(new Error("worker " + i))));
                })
        )
    );
    console.log("Lvl  Name                 birds  K=3%   K=8%   target K=8  target K=3  ok");
    for (const i of picks) {
        const r = results[i];
        const t = target(i);
        const k3 = r.rates[3];
        const k8 = r.rates[8];
        const ok8 = k8 >= t.k8;
        const ok3 = t.k3 === null || k3 === undefined || k3 >= t.k3;
        console.log(
            `${String(i + 1).padStart(3)}  ${LEVELS[i].name.padEnd(20)} ${String(LEVELS[i].birds.length).padStart(4)}  ${k3 === undefined ? "  -" : String(k3).padStart(4)}   ${String(k8).padStart(4)}   ${String(t.k8).padStart(6)}      ${t.k3 === null ? "  -" : String(t.k3).padStart(6)}     ${ok8 && ok3 ? "yes" : "NO"}`
        );
    }
} else {
    const { i, trials, ks } = workerData;
    const rates = {};
    for (const K of ks) rates[K] = winRate(i, K, trials);
    parentPort.postMessage({ rates });
}

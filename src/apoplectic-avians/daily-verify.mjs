// Verifies all daily levels against daily-solutions.json: invariants, the 5 s settle, that the stored
// shots win with at least one star, star order, and unique names. Prints histograms.
//   node src/apoplectic-avians/daily-verify.mjs
// Exits 1 on any failure.
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { dailyLevel, checkLevel, DAILY_DAYS } from "./daily-levels.js";
import { replay, settleCheck } from "./daily-bake.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const SOLUTIONS = join(here, "daily-solutions.json");
const SLOT_NAMES = ["easy", "medium", "hard"];

function verifyOne({ i, level, slot, shots }) {
    const fails = [];
    const st = settleCheck(level);
    if (st.drift >= 0.1) fails.push(`drift ${st.drift.toFixed(3)}`);
    if (st.damage > 0) fails.push(`damage ${st.damage}`);
    const r = replay(level, shots);
    if (!r.won) fails.push("stored solution does not win");
    else if (r.stars < 1) fails.push("stored solution has no star");
    return { i, fails, used: r.used, stars: r.stars, score: r.score };
}

function median(a) {
    const s = [...a].sort((x, y) => x - y);
    return s[Math.floor(s.length / 2)];
}

async function main() {
    const sols = JSON.parse(readFileSync(SOLUTIONS, "utf8"));
    const total = DAILY_DAYS * 3;
    const fails = [];
    if (sols.length !== total) fails.push(`solutions file has ${sols.length} entries, want ${total}`);
    const names = new Map();
    const tasks = [];
    const tpl = new Array(16).fill(0);
    const mats = {};
    const birdTypes = {};
    const perSlot = [[], [], []];
    for (let i = 0; i < total; i++) {
        const day = Math.floor(i / 3);
        const slot = i % 3;
        const sol = sols[i];
        const level = dailyLevel(day, slot);
        const bad = checkLevel(level, slot);
        if (bad) fails.push(`level ${i}: invariant ${bad}`);
        if (sol.name !== level.name) fails.push(`level ${i}: solution name differs`);
        const [one, s2, s3] = level.stars;
        if (one !== 1 || !(s2 > 1 && s2 < s3) || !Number.isInteger(s2) || !Number.isInteger(s3)) fails.push(`level ${i}: star order ${level.stars}`);
        if (s3 > sol.best) fails.push(`level ${i}: s3 above best found`);
        if (names.has(level.name)) fails.push(`level ${i}: name "${level.name}" repeats level ${names.get(level.name)}`);
        names.set(level.name, i);
        for (const t of sol.tpl) tpl[t]++;
        for (const m of sol.mats) mats[m] = (mats[m] || 0) + 1;
        for (const b of level.birds) birdTypes[b] = (birdTypes[b] || 0) + 1;
        tasks.push({ i, level, slot, shots: sol.shots });
    }
    const nw = Math.max(1, availableParallelism() - 2);
    const queue = [...tasks];
    const results = [];
    const pool = Array.from({ length: nw }, () => {
        const w = new Worker(SELF, { workerData: { role: "verify" } });
        w.on("error", (e) => {
            console.error(e);
            process.exit(1);
        });
        return w;
    });
    const t0 = Date.now();
    await Promise.all(
        pool.map(async (w) => {
            while (queue.length) {
                const task = queue.shift();
                const res = await new Promise((resolve) => {
                    w.once("message", resolve);
                    w.postMessage(task);
                });
                results.push(res);
            }
        })
    );
    for (const w of pool) await w.terminate();
    for (const r of results) {
        perSlot[tasks[r.i].slot].push(r.used);
        for (const f of r.fails) fails.push(`level ${r.i}: ${f}`);
    }
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`levels ${total}, failures ${fails.length}, check time ${secs} s`);
    console.log("templates (piece count by id):", tpl.map((c, id) => `${id}:${c}`).join(" "));
    console.log("materials (levels containing):", Object.entries(mats).map(([k, v]) => `${k}:${v}`).join(" "));
    console.log("bird types (all levels):", Object.entries(birdTypes).map(([k, v]) => `${k}:${v}`).join(" "));
    for (let s = 0; s < 3; s++) {
        const u = perSlot[s];
        console.log(`birds used by stored win, ${SLOT_NAMES[s]}: min ${Math.min(...u)} median ${median(u)} max ${Math.max(...u)}`);
    }
    if (fails.length) {
        for (const f of fails.slice(0, 30)) console.log("FAIL " + f);
        process.exitCode = 1;
    } else {
        console.log("all levels pass");
    }
}

if (!isMainThread) {
    if (workerData && workerData.role === "verify") {
        parentPort.on("message", (task) => parentPort.postMessage(verifyOne(task)));
    }
} else if (process.argv[1] !== undefined && pathToFileURL(process.argv[1]).href === import.meta.url) {
    await main();
}

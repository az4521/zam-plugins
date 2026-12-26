// How smoothly the hand follows erratic swipes, hovers and taps. Each case stages a turn
// (see jig.mjs), slows the CPU to about a phone's speed, plays a fixed burst of input and
// reports the frames the page took and the work done on its main and raster threads.
//
// Here the frames are drawn by a software GPU, which needs about 30 ms to composite a desktop
// screen whose cards move: frame gaps measure this machine as much as the page. The count of
// main-thread tasks longer than a frame is the measure to judge the page by.
//
//   node src/wyrm-hunt/handperf.mjs                 the phone wheel and the desktop fan
//   node src/wyrm-hunt/handperf.mjs wheel           the named cases
//   SLOWDOWN=2 node src/wyrm-hunt/handperf.mjs     slows the CPU twice instead of four times
//   BOARD=1 node src/wyrm-hunt/handperf.mjs wheel   with the 3D board rendering too
//   PROFILE=1 node src/wyrm-hunt/handperf.mjs fan  also lists the functions with the most own time
//                                                   (build with NOMINIFY=1 for readable names)
//   SETUP='<js>' node src/wyrm-hunt/handperf.mjs   runs the script in the page first, e.g. to try
//                                                   a change without rebuilding
//   TRACE=/tmp/t node src/wyrm-hunt/handperf.mjs    also saves each case's trace as /tmp/t-<case>.json,
//                                                   for the Performance panel of Chrome's devtools
//
// The board is stopped by default: its software-rendered frames take far longer than a
// phone's GPU would, and would hide the hand's own cost.
import { writeFileSync } from "node:fs";
import { launchBrowser } from "./browser.mjs";
import { DESKTOP, DRAGON, DRAGON_HAND, PHONE, openScene, serveWidget } from "./jig.mjs";

const CPU_SLOWDOWN = Number(process.env.SLOWDOWN || 4);
// a frame slower than this missed at least one 60 Hz refresh
const DROPPED_MS = 1000 / 60 + 4;

const CASES = {
    wheel: { device: PHONE, side: DRAGON, hand: DRAGON_HAND, play: playWheel },
    fan: { device: { ...DESKTOP, deviceScaleFactor: 1 }, side: DRAGON, hand: DRAGON_HAND, play: playFan },
    // no input: the frame rate this machine reaches with nothing to do, to compare the others with
    "fan-idle": { device: { ...DESKTOP, deviceScaleFactor: 1 }, side: DRAGON, hand: DRAGON_HAND, play: (page) => page.waitForTimeout(6000) },
    "wheel-idle": { device: PHONE, side: DRAGON, hand: DRAGON_HAND, play: (page) => page.waitForTimeout(6000) },
};

/** A fixed pseudo-random sequence, so every run plays the same input. */
function sequence(seed) {
    let x = seed;
    return () => {
        x = (Math.imul(x, 1103515245) + 12345) >>> 0;
        return x / 4294967296;
    };
}

/** The centre of the hand and of each card on screen. */
function handGeometry(page) {
    return page.evaluate(() => {
        const box = (el) => {
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        };
        const cards = [...document.querySelectorAll(".hand .card")].filter((c) => c.style.opacity !== "0");
        return { hand: box(document.querySelector(".hand")), cards: cards.map(box) };
    });
}

/** Swipes back and forth with sudden reversals, then taps cards in quick succession. */
async function playWheel(page, cdp) {
    const random = sequence(7);
    const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
    for (let round = 0; round < 4; round++) {
        const { hand } = await handGeometry(page);
        let x = hand.x;
        await touch("touchStart", x, hand.y);
        for (let i = 0; i < 50; i++) {
            x = Math.min(400, Math.max(10, x + (random() - 0.5) * 140));
            await touch("touchMove", x, hand.y + (random() - 0.5) * 20);
            await page.waitForTimeout(6);
        }
        await touch("touchEnd");
        await page.waitForTimeout(150);
        for (let i = 0; i < 6; i++) {
            const { cards } = await handGeometry(page);
            const card = cards[Math.floor(random() * cards.length)];
            await touch("touchStart", card.x, card.y);
            await touch("touchEnd");
            await page.waitForTimeout(40 + random() * 80);
        }
    }
}

/** Sweeps the mouse across the cards with sudden reversals, clicking some on the way. */
async function playFan(page) {
    const random = sequence(11);
    for (let round = 0; round < 4; round++) {
        const { cards } = await handGeometry(page);
        for (let i = 0; i < 60; i++) {
            const card = cards[Math.floor(random() * cards.length)];
            await page.mouse.move(card.x + (random() - 0.5) * 60, card.y + (random() - 0.5) * 60, { steps: 2 });
            if (random() < 0.12) await page.mouse.down().then(() => page.mouse.up());
            await page.waitForTimeout(5);
        }
        await page.mouse.move(5, 5);
        await page.waitForTimeout(150);
    }
}

/** Records the time of every animation frame until stopped. */
function recordFrames() {
    window.handperfFrames = [];
    const tick = (t) => {
        window.handperfFrames.push(t);
        if (!window.handperfStop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

/**
 * The main thread's tasks that ran longer than one 60 Hz frame: each of them holds up at
 * least one frame on any device, whatever its GPU.
 */
function longTasks(trace) {
    const events = JSON.parse(trace).traceEvents;
    const main = events.find((e) => e.name === "thread_name" && e.args.name === "CrRendererMain");
    const onMain = events
        .filter((e) => e.pid === main.pid && e.tid === main.tid && e.ph === "X" && e.dur)
        .sort((a, b) => a.ts - b.ts || b.dur - a.dur);
    // the outermost events are the tasks; the others ran inside them
    const tasks = [];
    let end = -1;
    for (const e of onMain) {
        if (e.ts < end) continue;
        tasks.push(e.dur / 1000);
        end = e.ts + e.dur;
    }
    const long = tasks.filter((ms) => ms > 1000 / 60).sort((a, b) => b - a);
    return { count: long.length, worst: long.slice(0, 5).map((ms) => ms.toFixed(0)) };
}

/** Sums the durations of the trace events with these names, per name. */
function traceTotals(trace, names) {
    const totals = Object.fromEntries(names.map((n) => [n, 0]));
    for (const e of JSON.parse(trace).traceEvents) if (e.name in totals && e.dur) totals[e.name] += e.dur / 1000;
    return totals;
}

const metric = (list, name) => list.metrics.find((m) => m.name === name).value;

async function measure(browser, url, name, scene) {
    const { context, page } = await openScene(browser, url, scene, name);
    if (!process.env.BOARD) await page.evaluate(() => window.wyrmBoard.setActive(false));
    if (process.env.SETUP) await page.evaluate(process.env.SETUP);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
    await page.waitForTimeout(300);

    const before = await cdp.send("Performance.getMetrics");
    await browser.startTracing(page, { categories: ["devtools.timeline", "disabled-by-default-devtools.timeline"] });
    if (process.env.PROFILE) {
        await cdp.send("Profiler.enable");
        await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
        await cdp.send("Profiler.start");
    }
    await page.evaluate(recordFrames);
    await scene.play(page, cdp);
    const profile = process.env.PROFILE ? (await cdp.send("Profiler.stop")).profile : null;
    await page.evaluate(() => (window.handperfStop = true));
    const trace = (await browser.stopTracing()).toString();
    if (process.env.TRACE) writeFileSync(`${process.env.TRACE}-${name}.json`, trace);
    const after = await cdp.send("Performance.getMetrics");
    const frames = await page.evaluate(() => window.handperfFrames);
    await context.close();

    const gaps = frames.slice(1).map((t, i) => t - frames[i]);
    const sorted = gaps.slice().sort((a, b) => a - b);
    const ms = (name) => ((metric(after, name) - metric(before, name)) * 1000).toFixed(0);
    const totals = traceTotals(trace, ["Paint", "RasterTask"]);
    const long = longTasks(trace);
    console.log(
        [
            `${name}: ${gaps.length} frames, ${gaps.filter((g) => g > DROPPED_MS).length} slower than ${DROPPED_MS.toFixed(1)} ms`,
            `  frame ms: median ${sorted[sorted.length >> 1].toFixed(1)}, 95th ${sorted[Math.floor(sorted.length * 0.95)].toFixed(1)}, worst ${sorted[sorted.length - 1].toFixed(1)}`,
            `  main thread ms (at ${CPU_SLOWDOWN}x slowdown): script ${ms("ScriptDuration")}, style ${ms("RecalcStyleDuration")}, layout ${ms("LayoutDuration")}, all tasks ${ms("TaskDuration")}`,
            `  layouts ${metric(after, "LayoutCount") - metric(before, "LayoutCount")}, style recalcs ${metric(after, "RecalcStyleCount") - metric(before, "RecalcStyleCount")}`,
            `  trace ms: paint ${totals.Paint.toFixed(0)}, raster ${totals.RasterTask.toFixed(0)}`,
            `  main-thread tasks longer than a frame: ${long.count}${long.count ? " (longest ms: " + long.worst.join(", ") + ")" : ""}`,
        ].join("\n"),
    );
    if (profile) console.log(topFunctions(profile));
}

/** The functions with the most own time in a CPU profile, as text lines. */
function topFunctions(profile) {
    const byNode = new Map(profile.nodes.map((n) => [n.id, n]));
    const own = new Map();
    profile.samples.forEach((id, i) => {
        const { functionName, url, lineNumber } = byNode.get(id).callFrame;
        const key = `${functionName || "(anonymous)"} ${url.split("/").pop()}:${lineNumber + 1}`;
        own.set(key, (own.get(key) || 0) + (profile.timeDeltas[i] || 0) / 1000);
    });
    const top = [...own].sort((a, b) => b[1] - a[1]).slice(0, 20);
    return top.map(([key, ms]) => `    ${ms.toFixed(0).padStart(6)} ms  ${key}`).join("\n");
}

const wanted = process.argv.slice(2);
for (const name of wanted) if (!CASES[name]) throw new Error("no case " + name + "; cases: " + Object.keys(CASES).join(", "));
const { url, close } = await serveWidget();
const browser = await launchBrowser();
try {
    for (const name of wanted.length ? wanted : Object.keys(CASES)) await measure(browser, url, name, CASES[name]);
} finally {
    await browser.close();
    close();
}

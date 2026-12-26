// How fast the built widget is and how clean its animations are, as numbers in counts.json, to hold
// against those of another build:
//
//   board    draws and triangles of one frame of the board standing still
//   start    how long the page takes until the board stands and has its pictures, and until each step of that, five times
//   frames   phoneperf.mjs `camera` and `action` on this computer with its CPU slowed, five times
//   alloc    phoneperf.mjs `action` again, with the memory it allocates, five times
//   hand     handperf.mjs `wheel` and `fan`, five times
//   jolts    the five hardest jolts of every film scene (JOLTS=5 of anim/film.mjs)
//   check    the faults of every clip of the dragon (`check` of anim/run.mjs)
//
// `jolts` and `check` always measure this checkout, whatever WIDGET_FILE says.
//
// Times mean something only next to those of another build on the same computer (WIDGET_FILE=<its
// widget.html>), taken in turn with nothing else running. `start`, `frames` and `alloc` need the
// graphics card (WYRM_GPU=1).
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { openHarness } from "../anim/run.mjs";
import { launchBrowser, usesGraphicsCard } from "../browser.mjs";
import { DESKTOP, root, serveWidget } from "../jig.mjs";
import { installRecorder } from "./speed-recorder.js";
import { startLines } from "./speed-stats.js";
import { eachStill } from "./still.mjs";

const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const RUNS = 5;
const STARTS = 5;
/** A clip takes a minute or two to check, on one core. */
const CHECKS_AT_ONCE = 6;

/** The middle and the least of a list. Whatever else runs on the machine only ever adds to a time, so the least is the steadier of the two. */
function summary(list) {
    const sorted = list.toSorted((a, b) => a - b);
    return { median: sorted[list.length >> 1], least: sorted[0] };
}

/** Runs another script of this folder with the settings `env`; returns what it prints. */
function run(script, args, env = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [join(here, script), ...args], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
        let text = "";
        child.stdout.on("data", (chunk) => (text += chunk));
        child.on("error", reject);
        child.on("close", (code) => (code ? reject(new Error(`${script} ${args.join(" ")} failed:\n${text}`)) : resolve(text)));
    });
}

/** The number that `pattern` finds in `text`. */
function numberIn(text, pattern) {
    const found = text.match(pattern);
    if (!found) throw new Error(`no ${pattern} in:\n${text}`);
    return Number(found[1]);
}

/** The part of a script's output about the case `name`, which starts with its name. */
function caseIn(text, name) {
    const lines = text.split(/\r?\n/);
    const from = lines.findIndex((line) => line.startsWith(name + ": "));
    if (from === -1) throw new Error(`no case ${name} in:\n${text}`);
    const length = lines.slice(from + 1).findIndex((line) => !line.startsWith("  "));
    return lines.slice(from, length === -1 ? undefined : from + 1 + length).join("\n");
}

async function board() {
    const browser = await launchBrowser();
    const costs = {};
    try {
        await eachStill(browser, async (page, device) => (costs[device] = await page.evaluate(() => window.look.frameCost(window.wyrmBoard))), ["dark"]);
    } finally {
        await browser.close();
    }
    return costs;
}

async function start() {
    const { url, close } = await serveWidget();
    const browser = await launchBrowser();
    const runs = [];
    try {
        for (let i = 0; i < STARTS; i++) {
            const context = await browser.newContext(DESKTOP);
            await context.addInitScript(installRecorder, { framed: false });
            const page = await context.newPage();
            // `?perf` hands the board to the page once it stands
            await page.goto(url + "?theme=dark&perf&board=3d");
            await page.waitForFunction(() => window.wyrmBoard?.artDone, null, { timeout: 240000 });
            // the last shaders may take longer than the pictures
            await page.waitForTimeout(500);
            runs.push(await page.evaluate(() => window.speed.start()));
            console.log(startLines(runs.at(-1)).join("\n"));
            await context.close();
        }
    } finally {
        await browser.close();
        close();
    }
    const times = (of) => runs.map((r) => Math.round(of(r)));
    const board = times((r) => r.board);
    const pictures = times((r) => r.art);
    // when each step of the board's start was over; builds without marks have none
    const steps = Object.fromEntries(runs[0].marks.map(([name]) => [name, summary(times((r) => r.marks.find(([n]) => n === name)?.[1]))]));
    return { ms: summary(board), runs: board, pictures: { ms: summary(pictures), runs: pictures }, steps };
}

/** Runs phoneperf.mjs on `cases` RUNS times, in a browser that draws as fast as it can; returns what each run prints. */
async function phoneRuns(cases, env) {
    const texts = [];
    for (let i = 0; i < RUNS; i++) texts.push(await run("phoneperf.mjs", cases, { EMULATE: "1", THROTTLE: "4", VSYNC: "0", ...env }));
    return texts;
}

async function frames() {
    const texts = await phoneRuns(["camera", "action"]);
    const of = (name) => {
        const runs = texts.map((text) => {
            const part = caseIn(text, name);
            return {
                resolution: numberIn(part, /at resolution ([\d.]+)/),
                medianMs: numberIn(part, /drawn frame ms: median ([\d.]+)/),
                p95Ms: numberIn(part, /drawn frame ms: .*95th ([\d.]+)/),
                draws: numberIn(part, /per drawn frame: ([\d.]+) draw calls/),
                thousandTriangles: numberIn(part, /([\d.]+)k triangles/),
                scriptMs: numberIn(part, /\(([\d.]+) per drawn frame\)/),
            };
        });
        // the board lowers its resolution when it is slow: times compare only at the same one
        const resolutions = [...new Set(runs.map((r) => r.resolution))].sort((a, b) => a - b);
        const at = (resolution) => runs.filter((r) => r.resolution === resolution).map((r) => r.medianMs);
        return { medianMs: Object.fromEntries(resolutions.map((r) => [`at resolution ${r}`, { ...summary(at(r)), runs: at(r).length }])), runs };
    };
    return { camera: of("camera"), action: of("action") };
}

async function alloc() {
    const runs = (await phoneRuns(["action"], { ALLOC: "1" })).map((text) => numberIn(text, /allocated ([\d.]+) KB per drawn frame/));
    return { action: { kbPerFrame: summary(runs), runs } };
}

async function hand() {
    const texts = [];
    // always with the software renderer, whose numbers the budgets are in
    for (let i = 0; i < RUNS; i++) texts.push(await run("handperf.mjs", ["wheel", "fan"], { WYRM_GPU: "" }));
    const of = (name) => {
        const runs = texts.map((text) => {
            const part = caseIn(text, name);
            return {
                longTasks: numberIn(part, /tasks longer than a frame: (\d+)/),
                medianMs: numberIn(part, /frame ms: median ([\d.]+)/),
                taskMs: numberIn(part, /all tasks (\d+)/),
                layouts: numberIn(part, /layouts (\d+)/),
            };
        });
        return { longTasks: summary(runs.map((r) => r.longTasks)), runs };
    };
    return { wheel: of("wheel"), fan: of("fan") };
}

async function jolts() {
    // film.mjs takes OUT for a folder of its own, and leaves its page there
    const text = await run("anim/film.mjs", [], { JOLTS: "5", OUT: join(root, "_artifacts", "film") });
    const scenes = {};
    let scene = null;
    for (const line of text.split(/\r?\n/)) {
        if (line.startsWith("== ")) scenes[line.slice(3)] = scene = [];
        const found = line.match(/^([\d.]+) {2}(\S+) (\S+) {2}at ([\d.]+)s$/);
        if (found) scene.push({ jolt: Number(found[1]), figure: found[2], bone: found[3], at: Number(found[4]) });
    }
    return scenes;
}

async function check() {
    const { browser, page } = await openHarness();
    const url = page.url();
    const names = await page.evaluate(() => Object.keys(window.harness.clips));
    await page.close();
    const faults = Object.fromEntries(names.map((name) => [name, null]));
    // a page of its own for each clip: one that checks them all runs out of memory
    const checkNext = async () => {
        while (names.length) {
            const name = names.shift();
            const context = await browser.newContext();
            const own = await context.newPage();
            await own.goto(url);
            await own.waitForFunction(() => window.harnessReady, null, { timeout: 120000 });
            faults[name] = (await own.evaluate((n) => window.harness.check(n), name)).map(({ fault, value, t }) => `${fault}  ${value}  at ${t}s`);
            await context.close();
            console.log(`${name}: ${faults[name].length} faults`);
        }
    };
    try {
        await Promise.all(Array.from({ length: CHECKS_AT_ONCE }, checkNext));
    } finally {
        await browser.close();
    }
    return faults;
}

const PARTS = { board, start, frames, alloc, hand, jolts, check };
export const COUNTS = Object.keys(PARTS);

/** Measures `parts` one after another and writes them to counts.json in `out`, beside the parts already there. */
export async function counts(out, parts) {
    const needy = parts.filter((part) => ["start", "frames", "alloc"].includes(part));
    if (needy.length && !usesGraphicsCard) throw new Error(`${needy.join(", ")}: set WYRM_GPU=1; the software renderer's times say nothing`);
    const file = join(out, "counts.json");
    for (const part of parts) {
        const result = await PARTS[part]();
        const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
        all[part] = result;
        writeFileSync(file, JSON.stringify(all, null, 1) + "\n");
        console.log(`${part}: ${file}`);
    }
}

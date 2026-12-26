// How smoothly the widget runs, and how fast it starts, in a phone's own browser or on this computer.
// Drives a tab of the browser over its devtools socket, with no extra dependency for the phone: it runs
// on Windows' node against the adb-forwarded port.
//
// Phone run, with the phone plugged in, unlocked and charging. Build the widget first
// (node src/wyrm-hunt/build.mjs), then from the repo's root:
//
//   1. python3 -m http.server 8790 --bind 127.0.0.1
//   2. adb reverse tcp:8790 tcp:8790
//   3. adb forward tcp:9222 localabstract:chrome_devtools_remote
//   4. adb shell "am start -a android.intent.action.VIEW \
//        -d 'http://127.0.0.1:8790/widgets/com.zam.wyrm-hunt/widget.html' com.android.chrome"
//   5. node src/wyrm-hunt/phoneperf.mjs idle camera action (it adds ?theme=dark&perf by itself)
//   6. close the tab, then adb forward --remove tcp:9222, adb reverse --remove tcp:8790
//      and stop the server
//
// To compare two builds, serve a folder holding each build's widget.html and set
// WIDGET to its path on the server.
//
// Desktop run: WYRM_GPU=1 EMULATE=1 node src/wyrm-hunt/phoneperf.mjs camera. It serves this checkout's
// widget (WIDGET_FILE=<path>: another build's) and starts a browser of its own.
//
// Cases (default: idle camera action): idle, camera, camera-dwarves, erratic (fast flicks, reversals and
// pinches for 15 s; a phone takes about as long between two of them as for one), erratic-dwarves, action (bites, fire, a flight, a blow on the dragon),
// wheel, wheel-dwarves, start (only loads the page). All but `action` play in a game that has just begun, where
// the dragon stands alone on the board; camera-game and erratic-game have the dwarves on it too. Every case loads the page again, and says how long the
// board took to start.
//
// Settings, as environment variables:
//   PORT, CDP      phone: the server's port and the devtools address
//   WIDGET         phone: the widget's path on the server
//   IFRAME=1       the widget runs in an iframe like the Zam app's (look/speed-frame.html). On the phone the
//                  server must have that page beside the widget, as frame.html, and the tab must show it. Long
//                  frames are only known when the browser gives the iframe a process of its own (the desktop's does).
//   EMULATE=1      without a phone: a 412x915 touch screen at 2.625 on this computer. EMULATE=2560x1440@1
//                  is a screen of that size and pixel ratio. Needs WYRM_GPU=1. Its frame times are this
//                  computer's, not a phone's.
//   VSYNC=0        with EMULATE: draws as fast as it can, not at the screen's pace. "Within one refresh"
//                  then says nothing.
//   THROTTLE=4     slows the CPU
//   FIXED=1.0      holds the board at that resolution (canvas pixels per CSS pixel), and has it draw idle motion
//                  at every refresh. Without it the board adapts both, and two builds may not compare. The figures
//                  then move twice as often on a 120 Hz screen, so its numbers do not compare with those of a run without it.
//   PARTS=a,b,c    switches one part of the board off after another (look/speed-parts.js has them; PARTS=all is
//                  every one) and plays the case without it and, before and after, with the board untouched.
//                  Prints what each part costs. A cost below the spread of the untouched runs says nothing.
//                  On a phone, count one only when two runs agree on its sign and it is larger than what
//                  PARTS=sharp1,sharp1 shows at FIXED=1.0, which changes nothing.
//                  The part sharp1.5 plays at that resolution, for any number. Implies FIXED=1.0. There a phone
//                  that keeps up with its screen shows no graphics cost at all: use FIXED=2.0 for that.
//   GPUTIME=1      times the graphics card's work on each frame, in a browser that has timer queries (the
//                  desktop's; not Chrome on a phone with a Mali chip). A card with little to do slows down its
//                  clock, so two such times do not compare unless both runs keep it equally busy.
//   ALLOC=1        samples the JavaScript heap: bytes allocated per drawn frame
//   PROFILE=1      prints the functions with the most own time
//   SETUP='<js>'   runs the script in the page once the game has started, e.g. to try a change
//                  without rebuilding, or 'wyrmBoard.setWorld(1, 1)' for the world at its busiest
//   BOARD=0        stops the 3D board, to tell its cost from the interface's
//
// Like handperf.mjs, each case stages a practice game, plays a fixed burst of
// input and reports the frames the page took, what the board drew in them
// (GPU-independent counts) and the main thread's work.
//
// Chrome on Android refreshes a page 120 times a second only while a finger moves on it, and 60 times
// otherwise, whatever the screen could do. So frames are judged by what was on offer when they were drawn: the
// cases `idle` and `action`, which nobody touches, run at 60. The browser itself moves the fingers: touches sent
// one by one from here come too unevenly to keep it at 120.
//
// The page is loaded with the jig's seeded random numbers, so every run deals the same hand.
//
// A line that starts with VOID says why the numbers before it are worth nothing; the exit code is then 1.
import { PART_NAMES, isPart, switchOff } from "./look/speed-parts.js";
import { Page, openDesktop } from "./look/speed-page.mjs";
import { installRecorder, pinBoard } from "./look/speed-recorder.js";
import { costs, gapsOf, pace, percentiles, refreshInterval, resolutions, startLines } from "./look/speed-stats.js";

const { env } = process;
const WIDGET = env.WIDGET || "widgets/com.zam.wyrm-hunt/widget.html";
const FRAMED = !!env.IFRAME;
const PARTS = env.PARTS === "all" ? PART_NAMES : env.PARTS?.split(",").map((name) => name.trim());
const FIXED = Number(env.FIXED || (PARTS ? 1 : 0));
const SCREEN = emulatedScreen(env.EMULATE);

const CASES = {
    start: {},
    wheel: { side: "dragon", play: playWheel },
    "wheel-dwarves": { side: "dwarves", play: playWheel },
    camera: { side: "dragon", play: playCamera, turns: true },
    "camera-game": { side: "dragon", setUp: stageGame, play: playCamera, turns: true },
    "camera-dwarves": { side: "dwarves", play: playCamera, turns: true },
    erratic: { side: "dragon", play: playErratic, turns: true },
    "erratic-game": { side: "dragon", setUp: stageGame, play: playErratic, turns: true },
    "erratic-dwarves": { side: "dwarves", play: playErratic, turns: true },
    idle: { side: "dragon", play: () => sleep(6000) },
    // a fight moves the pieces, so each play needs them back in their places
    action: { side: "dragon", stage: stageGame, play: playAction },
};

/** Waits here, not in the page: asking the page to wait would show up as its own work. */
async function sleep(ms) {
    const until = performance.now() + ms;
    // Windows wakes a timer up to 16 ms late
    if (ms > 40) await new Promise((r) => setTimeout(r, ms - 20));
    while (performance.now() < until) await new Promise((r) => setImmediate(r));
}

/* ---- the cases --------------------------------------------------------------- */

/** A fixed pseudo-random sequence, so every run plays the same input (as in jig.mjs). */
function sequence(seed) {
    let x = seed;
    return () => {
        x = (Math.imul(x, 1103515245) + 12345) >>> 0;
        return x / 4294967296;
    };
}

/** The centre of the hand and of each card on screen. */
function handGeometry(page) {
    return page.eval(`(() => {
        const box = (el) => {
            const r = el.getBoundingClientRect();
            return [r.left + r.width / 2, r.top + r.height / 2];
        };
        const cards = [...document.querySelectorAll(".hand .card")].filter(c => c.style.opacity !== "0");
        return { hand: box(document.querySelector(".hand")), cards: cards.map(box) };
    })()`);
}

/** Swipes back and forth across the hand with sudden reversals, then taps cards in quick succession. */
async function playWheel(page) {
    const random = sequence(7);
    const width = await page.eval("innerWidth");
    for (let round = 0; round < 4; round++) {
        const { hand } = await handGeometry(page);
        const across = () => [width * (0.1 + 0.8 * random()), hand[1] + (random() - 0.5) * 20];
        for (let i = 0; i < 4; i++) await page.swipe([hand, across(), across()], 700 + 1500 * random());
        await sleep(150);
        for (let i = 0; i < 6; i++) {
            const now = await handGeometry(page);
            const card = now.cards[Math.floor(random() * now.cards.length)];
            if (!card) continue;
            await page.touch("touchStart", [card]);
            await page.touch("touchEnd");
            await sleep(40 + random() * 80);
        }
    }
}

/** A function for places on the board that a finger can start from or go to, at the pace of `random`. */
async function boardPlaces(page, random) {
    const [w, h] = await page.eval("[innerWidth, innerHeight]");
    return { middle: [w / 2, h * 0.4], near: () => [w * (0.4 + 0.2 * random()), h * (0.35 + 0.1 * random())], far: () => [w * (0.08 + 0.84 * random()), h * (0.18 + 0.4 * random())] };
}

/** Turns the board's camera with one finger, slowly and abruptly, then pinches it in and out, with short rests. */
async function playCamera(page) {
    const random = sequence(3);
    const { middle, near, far } = await boardPlaces(page, random);
    for (let round = 0; round < 5; round++) {
        // a slow drift there and back, then a fast flick
        await page.swipe([near(), far(), far()], 450);
        await page.swipe([near(), far()], 2500);
        await sleep(100);
        await page.pinch(middle, 2, 600);
        await page.pinch(middle, 0.5, 600);
        await sleep(100);
    }
}

/** How long the case `erratic` plays. */
const ERRATIC_MS = 15_000;

/** Turns and zooms the camera as fast as fingers go: flicks let go at full speed, sudden turns back, pinches in and out. On a phone the browser pauses between two of them. */
async function playErratic(page) {
    const random = sequence(5);
    const { near, far } = await boardPlaces(page, random);
    for (const end = performance.now() + ERRATIC_MS; performance.now() < end; ) {
        const kind = random();
        const speed = 1500 + 2500 * random();
        if (kind < 0.4) await page.swipe([near(), far()], speed);
        else if (kind < 0.7) await page.swipe([near(), far(), far()], speed);
        else await page.pinch(near(), random() < 0.5 ? 0.4 : 2.5, 900 + 900 * random());
    }
}

/** Puts the practice game's pieces next to each other, in the middle of a game. Before that no dwarf stands on the board. */
async function stageGame(page) {
    await page.eval(`(() => {
        const w = window.wyrm;
        const g = w.curGame();
        // the computer must not move while the case plays
        clearTimeout(g.botTimer);
        g.botTimer = 0;
        const state = structuredClone(g.state);
        g.state = state;
        Object.assign(state, { phase: "play", turn: 1, actionsUsed: 0, actionsMax: 2, dragonFirstDone: true, pending: null, needDiscard: 0, fx: [] });
        state.dragon.pos = [0, 0];
        [[-2, 2], [0, 1], [2, -2]].forEach((pos, i) => (state.dwarves[i].pos = pos));
        w.refresh();
    })()`);
    await sleep(2000);
}

/** Bites, fire, a flight and a blow on the dragon. */
async function playAction(page) {
    // as in the game, the view after a move comes right behind it; `change` is code that makes it from the last `view`
    const play = (effects, change = "") =>
        page.eval(`(() => {
            const board = window.wyrmBoard;
            const { attack, ...view } = structuredClone(board.view);
            ${change}
            board.play(${JSON.stringify(effects)}, undefined, undefined, () => {});
            board.update(view);
        })()`);
    // a bite that lands, and one that meets a shield
    await play([{ t: "attack", k: "bite", targets: [1], by: [] }]);
    await sleep(900);
    await play([{ t: "hit", target: 1, dmg: 2 }], "view.dwarves[1].hp -= 2;");
    await sleep(2500);
    await play([{ t: "attack", k: "bite", targets: [1], by: [] }]);
    await sleep(900);
    await play([{ t: "block", target: 1 }]);
    await sleep(2500);
    // fire along the line to the Warden
    await play([{ t: "attack", k: "fire", targets: [1], by: [] }, { t: "fire", dir: 5 }]);
    await sleep(1800);
    await play([{ t: "block", target: 1 }]);
    await sleep(3000);
    // the dwarves strike and the dragon is wounded
    await play([{ t: "attack", k: "strike", targets: [-1], by: [1] }]);
    await sleep(700);
    // 1.23 and before do not show which wounds the dragon has
    await play([{ t: "wound", area: 0 }], "if (view.dragon.wounds) view.dragon.wounds[0]++; view.dragon.left--;");
    await sleep(1800);
    // a flight across the valley
    await play([{ t: "dragon", to: [-2, 0], fly: true }], "view.dragon.pos = [-2, 0];");
    await sleep(4000);
}

/* ---- measuring --------------------------------------------------------------- */

const metric = (list, name) => list.metrics.find((m) => m.name === name).value;

/** The bytes of a sampled heap profile's tree. */
const allocated = (node) => node.selfSize + node.children.reduce((n, child) => n + allocated(child), 0);

/** The screen that EMULATE asks for, or null without it. */
function emulatedScreen(text) {
    if (!text) return null;
    if (text === "1") return { width: 412, height: 915, ratio: 2.625, mobile: true };
    const [, width, height, ratio = 1] = text.match(/^(\d+)x(\d+)(?:@([\d.]+))?$/) || [];
    if (!width) throw new Error("EMULATE is 1 or a screen such as 2560x1440@1");
    return { width: Number(width), height: Number(height), ratio: Number(ratio), mobile: false };
}

/** Loads the page again, and prints what it runs on and how it started. Returns how often the page refreshes at most, in ms: `moving` while a finger moves, and `resting`. */
async function load(page, name) {
    if (SCREEN) {
        const { width, height, mobile } = SCREEN;
        // 0: the browser keeps its own pixel ratio (see openDesktop)
        await page.send("Emulation.setDeviceMetricsOverride", { width, height, mobile, deviceScaleFactor: 0 });
        await page.send("Emulation.setTouchEmulationEnabled", { enabled: true });
        await page.send("Page.bringToFront");
    }
    if (page.widget) await page.sendToWidget("Emulation.setCPUThrottlingRate", { rate: 1 });
    await page.reload();
    await page.waitFor("window.wyrmBoard && window.wyrmBoard.artDone", 120000);
    // the lobby stops the board, so the page refreshes as fast as the browser lets it
    await sleep(500);
    const start = await page.eval("window.speed.start()");
    const { renderer, width, height, ratio } = await page.eval("window.speed.screen()");
    const refreshes = async () => refreshInterval(await page.eval("window.speed.refreshes(60)", true));
    const resting = await refreshes();
    const place = [width / 2, height * 0.9];
    const swipe = page.swipe([place, [place[0] + 100, place[1]], place], 100);
    const moving = await refreshes();
    await swipe;
    console.log(`-- ${name}${FRAMED ? " in an iframe" : ""}: a page of ${(start.bytes / 1024).toFixed(0)} KB, ${width}x${height} at ${ratio.toFixed(2)}, a refresh every ${moving.toFixed(1)} ms under a moving finger and every ${resting.toFixed(1)} ms without, drawn by ${renderer}`);
    console.log(startLines(start).join("\n"));
    return { moving, resting };
}

/** Starts a practice game on the loaded page and sets it up as the settings say. */
async function startGame(page, scene) {
    // the lobby remembers the side of the last game
    await page.tapText(scene.side === "dwarves" ? "The Dwarves" : "The Dragon");
    await page.tapText("Practice");
    await page.waitFor("window.wyrm && window.wyrm.curGame() && window.wyrm.curGame().state", 20000);
    await sleep(2500);
    // BOARD=0 stops the 3D board, to tell its cost from the interface's
    if (env.BOARD === "0") await page.eval("window.wyrmBoard.setActive(false)");
    if (FIXED) await page.eval(`(${pinBoard})(${FIXED})`);
    await scene.setUp?.(page);
    if (env.SETUP) await page.eval(env.SETUP);
    // whatever that changed may need new shaders
    if (FIXED || env.SETUP) await sleep(1500);
    if (env.THROTTLE) await page.sendToWidget("Emulation.setCPUThrottlingRate", { rate: Number(env.THROTTLE) });
}

/** Plays `scene` and records it. Returns the recording (see speed-recorder.js) with the main thread's work in ms (`work`). */
async function record(page, scene) {
    await scene.stage?.(page);
    await page.sendToWidget("Performance.enable");
    if (env.PROFILE) {
        await page.sendToWidget("Profiler.enable");
        await page.sendToWidget("Profiler.setSamplingInterval", { interval: 200 });
        await page.sendToWidget("Profiler.start");
    }
    if (env.ALLOC) await page.sendToWidget("HeapProfiler.startSampling", { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    const before = await page.sendToWidget("Performance.getMetrics");
    await page.eval(`window.speed.record(${!!env.GPUTIME})`, true);
    await scene.play(page);
    const recording = await page.eval("window.speed.stop()", true);
    const after = await page.sendToWidget("Performance.getMetrics");
    const heap = env.ALLOC && (await page.sendToWidget("HeapProfiler.stopSampling")).profile;
    const profile = env.PROFILE && (await page.sendToWidget("Profiler.stop")).profile;
    const graphics = await page.eval("window.speed.graphics()", true);
    const passed = (name) => metric(after, name) - metric(before, name);
    const work = {
        ...Object.fromEntries(Object.entries({ script: "ScriptDuration", style: "RecalcStyleDuration", layout: "LayoutDuration", all: "TaskDuration" }).map(([key, name]) => [key, passed(name) * 1000])),
        layouts: passed("LayoutCount"),
        restyles: passed("RecalcStyleCount"),
    };
    return { ...recording, work, heap, profile, graphics, ownProcess: !!page.widget.sessionId };
}

/** Prints why the numbers of this page, and of a `recording` of `scene` on it, are worth nothing, if they are. Returns whether they are. */
async function isVoid(page, scene = {}, recording = null) {
    const faults = await page.eval("window.speed.faults()").catch(() => []);
    if (scene.turns && recording && recording.turned < recording.frames.length / 4) faults.push(`the fingers turned the view at ${recording.turned} of ${recording.frames.length} refreshes only`);
    if (!faults.length) return false;
    console.log("VOID: " + faults.join(", "));
    process.exitCode = 1;
    return true;
}

/** A recording as lines of text. */
function report(name, intervals, recording) {
    const { frames, drawn, long, work, graphics, heap, profile } = recording;
    const refreshes = percentiles(gapsOf(frames));
    const board = percentiles(gapsOf(drawn.map((at) => frames[at])));
    const { moving, resting } = pace(recording, intervals);
    const kept = ({ count, within, mean, heldUp }) => `${(within * 100).toFixed(1)}% of ${count}, mean ${mean.toFixed(1)} ms, ${heldUp} longer than two refreshes`;
    const steps = resolutions(recording);
    const total = (key) => long.reduce((sum, frame) => sum + frame[key], 0).toFixed(0);
    // BOARD=0 draws nothing
    const [per, count] = drawn.length ? ["drawn frame", drawn.length] : ["refresh", frames.length - 1];
    const each = (n, digits = 0) => (n / count).toFixed(digits);
    const spread = (at) => `median ${at(0.5).toFixed(1)}, 95th ${at(0.95).toFixed(1)}, worst ${at(1).toFixed(1)}`;
    return [
        `${name}: ${frames.length - 1} refreshes, board drew ${drawn.length} frames at resolution ${steps.at(-1).ratio.toFixed(2)}${FIXED ? " (held there)" : ""}`,
        moving.count && `  within one refresh of ${intervals.moving.toFixed(1)} ms, under a moving finger: ${kept(moving)}`,
        resting.count && `  within one refresh of ${intervals.resting.toFixed(1)} ms, without one: ${kept(resting)}`,
        `  resolution over time: ${steps.map(({ ratio, seconds }) => `${ratio.toFixed(2)} for ${seconds.toFixed(1)} s`).join(", ")}`,
        `  refresh ms: ${spread(refreshes)}`,
        drawn.length && `  drawn frame ms: ${spread(board)}`,
        drawn.length && `  per drawn frame: ${each(recording.draws)} draw calls, ${each(recording.triangles / 1000, 1)}k triangles, ${each(recording.passes, 1)} passes, ${each(recording.pixels / 1e6, 2)}M pixels`,
        env.GPUTIME && (graphics ? `  graphics card ms per frame: ${spread(percentiles(graphics))}` : "  graphics card: this browser has no timer for it"),
        `  main thread ms: script ${work.script.toFixed(0)} (${each(work.script, 2)} per ${per}), style ${work.style.toFixed(0)}, layout ${work.layout.toFixed(0)}, all tasks ${work.all.toFixed(0)} (${each(work.all, 2)} per ${per})`,
        `  layouts ${work.layouts}, style recalcs ${work.restyles}`,
        FRAMED && !recording.ownProcess ? "  long frames: the browser does not report those of an iframe in the page's own process" : `  long frames ${long.length}, blocking ${total("blocking")} ms (script ${total("script")}, style+layout ${total("style")}, render ${total("render")})`,
        heap && `  allocated ${each(allocated(heap.head) / 1024, 1)} KB per ${per}`,
        profile && topFunctions(profile),
    ].filter(Boolean);
}

/** Plays the scene with one of PARTS switched off after another, and the untouched board before and after each. Returns whether the numbers hold. */
async function comparePlays(page, name, intervals, scene) {
    await page.eval("window.speedView = [window.wyrmBoard.camera.position.clone(), window.wyrmBoard.controls.target.clone()]");
    /** One play from the same view as all others, as ms per drawn frame, or null when it is void. */
    const play = async () => {
        await page.eval("(({ camera, controls }) => { camera.position.copy(window.speedView[0]); controls.target.copy(window.speedView[1]); controls.update(); })(window.wyrmBoard)");
        // a part that has changed may need new shaders
        await sleep(1500);
        const recording = await record(page, scene);
        if (await isVoid(page, scene, recording)) return null;
        const { moving, resting } = pace(recording, intervals);
        const { mean, within } = moving.count ? moving : resting;
        const { graphics, work, drawn } = recording;
        return { within, ms: { script: work.script / drawn.length, frame: mean, ...(graphics && { graphics: percentiles(graphics)(0.5) }) } };
    };
    const line = (part, { ms, within }, cost) => {
        // the graphics card slows its clock down when it has less to do, so its times do not add up
        const numbers = Object.entries(ms).map(([key, value]) => `${key} ${value.toFixed(2)}${cost && key !== "graphics" ? ` (costs ${cost[key].toFixed(2)})` : ""}`);
        console.log(`  ${part.padEnd(12)} ${numbers.join(", ")}, ${(within * 100).toFixed(1)}% within one refresh`);
    };
    console.log(`${name}, one part off at a time, at resolution ${FIXED.toFixed(2)}: ms per drawn frame`);
    // the first time the page's scripts are not compiled yet
    if (!(await play())) return false;
    let before = await play();
    if (!before) return false;
    line("untouched", before);
    for (const part of PARTS) {
        try {
            await page.eval(switchOff(part, pinBoard, FIXED));
        } catch (e) {
            console.log(`  ${part.padEnd(12)} left out: ${e.message.split("\n")[0]}`);
            continue;
        }
        const without = await play();
        if (!without) return false;
        await page.eval("window.speedOn()");
        const after = await play();
        if (!after) return false;
        line(part, without, costs(before.ms, without.ms, after.ms));
        line("untouched", after);
        before = after;
    }
    return true;
}

/** Measures one case on a freshly loaded page. Returns whether its numbers hold. */
async function measure(page, name, scene) {
    const intervals = await load(page, name);
    if (!scene.play) return !(await isVoid(page));
    await startGame(page, scene);
    if (PARTS) return comparePlays(page, name, intervals, scene);
    const recording = await record(page, scene);
    console.log(report(name, intervals, recording).join("\n"));
    return !(await isVoid(page, scene, recording));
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
    const top = [...own].sort((a, b) => b[1] - a[1]).slice(0, 25);
    return top.map(([key, ms]) => `    ${ms.toFixed(0).padStart(6)} ms  ${key}`).join("\n");
}

const wanted = process.argv.length > 2 ? process.argv.slice(2) : ["idle", "camera", "action"];
for (const name of wanted) if (!CASES[name]) throw new Error("no case " + name + "; cases: " + Object.keys(CASES).join(", "));
for (const name of PARTS || []) if (!isPart(name)) throw new Error("no part " + name + "; parts: " + PART_NAMES.join(", "));
if (env.EMULATE && (env.WIDGET || env.CDP || env.PORT)) throw new Error("EMULATE serves the widget and starts a browser by itself: choose the build with WIDGET_FILE, without WIDGET, CDP and PORT");

const desktop = SCREEN ? await openDesktop({ framed: FRAMED, vsync: env.VSYNC !== "0", ratio: SCREEN.ratio }) : null;
const phone = { cdp: env.CDP || "http://127.0.0.1:9222", address: `${env.PORT || "8790"}/${FRAMED ? WIDGET.replace(/[^/]*$/, "frame.html") : WIDGET}` };
let page = null;
try {
    page = await Page.open({ ...(desktop || phone), framed: FRAMED, script: `(${installRecorder})(${JSON.stringify({ framed: FRAMED })})` });
    // after a fault the browser or the phone is in no state to go on
    for (const name of wanted) if (!(await measure(page, name, CASES[name]))) break;
} catch (e) {
    if (page?.widget) await isVoid(page);
    throw e;
} finally {
    page?.close();
    await desktop?.close();
}

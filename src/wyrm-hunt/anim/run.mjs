// Runs the animation harness: bundles anim/harness.js with the game's models, opens it in
// headless Chromium and calls one of its commands. Output goes to _artifacts/anim/.
//
//   node src/wyrm-hunt/anim/run.mjs rig [clip] [t]       bone positions in the rest pose, or in a clip at time t, as JSON
//   node src/wyrm-hunt/anim/run.mjs sheet [clip] [views]  a contact sheet PNG (views: side,front,head,top); env FRAMES=n SIZE=px, or AT=seconds for one moment
//   node src/wyrm-hunt/anim/run.mjs dwarf [clip,clip] [0-2]   a contact sheet PNG of a dwarf's clips, one per row (0 Archer, 1 Warden, 2 Netter); env FRAMES=n SIZE=px, EYE=x,y,z for where the camera stands
//   node src/wyrm-hunt/anim/run.mjs falls [0-2]           makes the dwarves' deaths (falls.js) with a contact sheet of each; without a number it also records them in dwarf-falls.json
//   node src/wyrm-hunt/anim/run.mjs record                records the dragon's clips, the Archer's reload and grip, and where the dwarves' strikes and bolts land (strikes.js) in clips.json, which the game plays; run it after changing them
//   node src/wyrm-hunt/anim/run.mjs check [clip]          clipping, ground, sliding and jerk faults, worst first (no clip: every clip; env LIMIT=n faults each)
//   node src/wyrm-hunt/anim/run.mjs blows [clip]          strikes the dragon from up to eight sides in every clip a blow can land in (reaction.js), and lists how far that turns a bone and moves a standing foot, and the clipping it adds; env SIDES=0,90,-90 (0 in front, 90 its left, -90 its right)
//   node src/wyrm-hunt/anim/run.mjs viewer                writes the live viewer page and prints its address on the dev server
//
// The game build (pnpm build:wyrm-hunt) must have run once: it caches the models.
// WYRM_GPU=1 draws on the graphics card (see ../browser.mjs).
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "../browser.mjs";
import { inlineModelSource, modelCacheName } from "../model-source.mjs";
import { fallsHash, sourceHash } from "./source-hash.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const out = join(root, "_artifacts", "anim");
mkdirSync(out, { recursive: true });

/** The model module that the build of the game in `folder` (a src/wyrm-hunt) has cached. */
export function cachedModels(folder = join(here, "..")) {
    const path = join(root, "node_modules", ".cache", "zam-plugin-build", "wyrm-hunt", modelCacheName(folder));
    if (!existsSync(path)) throw new Error(`no cached models: run node ${join(folder, "build.mjs")} once`);
    return readFileSync(path, "utf8");
}

/** Bundles the script `entry` and the game's models into a page at `file`, which it returns. */
export async function writePage(entry, file) {
    const models = cachedModels();
    const result = await build({
        entryPoints: [entry],
        bundle: true,
        write: false,
        format: "esm",
        target: "es2022",
        // the ready-made pictures of the cards
        loader: { ".avif": "dataurl" },
        plugins: [
            {
                name: "wyrm-assets",
                setup(b) {
                    // the film page (film-page.js) takes its board from film.mjs, or, in another page, this checkout's
                    b.onResolve({ filter: /^wyrm-board$/ }, () => ({ path: join(here, "..", "board3d.js") }));
                    b.onResolve({ filter: /^wyrm-assets$/ }, () => ({ path: "wyrm-assets", namespace: "wyrm-assets" }));
                    b.onLoad({ filter: /.*/, namespace: "wyrm-assets" }, () => ({ contents: inlineModelSource(models), loader: "js", resolveDir: join(here, "..") }));
                },
            },
        ],
    });
    writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module">${result.outputFiles[0].text}</script>`);
    return file;
}

/** How many blows `blows` checks at a time: each takes most of a minute, on one core. */
const BLOWS_AT_ONCE = 6;

const writeHarness = () => writePage(join(here, "harness.js"), join(out, "harness.html"));

/** Opens the harness and returns the page, once the models are built. */
export async function openHarness() {
    const file = await writeHarness();
    const browser = await launchBrowser();
    return { browser, page: await openPage(browser, "file://" + file) };
}

async function openPage(browser, url) {
    // a page in a context of its own has its own process
    const page = await (await browser.newContext()).newPage();
    page.on("pageerror", (e) => console.error("page error:", e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.harnessReady, null, { timeout: 120000 });
    return page;
}

/** Writes a PNG data URL to _artifacts/anim/<name>.png and returns its path. */
export function savePng(name, dataUrl) {
    const path = join(out, name + ".png");
    writeFileSync(path, Buffer.from(dataUrl.split(",")[1], "base64"));
    return path;
}

async function main() {
    const [command, clip, extra] = process.argv.slice(2);
    if (command === "viewer") {
        await writeHarness();
        console.log("http://127.0.0.1:8811/_artifacts/anim/harness.html?view  (serve the repo root on port 8811)");
        return;
    }
    const { browser, page } = await openHarness();
    try {
        if (command === "rig") {
            const rig = await page.evaluate(([name, t]) => (window.harness.pose(name, t), window.harness.rig()), [clip || null, Number(extra) || 0]);
            const path = join(out, "dragon-rig" + (clip ? "-" + clip : "") + ".json");
            writeFileSync(path, JSON.stringify(rig, null, 1));
            console.log(path);
        } else if (command === "sheet") {
            const views = extra ? extra.split(",") : undefined;
            const options = { views, frames: Number(process.env.FRAMES) || undefined, size: Number(process.env.SIZE) || undefined, at: process.env.AT ? Number(process.env.AT) : undefined };
            const url = await page.evaluate(([name, o]) => window.harness.sheet(name, JSON.parse(o)), [clip || null, JSON.stringify(options)]);
            console.log(savePng("sheet-" + (clip || "rest"), url));
        } else if (command === "dwarf") {
            const options = { frames: Number(process.env.FRAMES) || undefined, size: Number(process.env.SIZE) || undefined, eye: process.env.EYE?.split(",").map(Number) };
            const url = await page.evaluate(([names, i, o]) => window.harness.dwarfSheet(names, i, JSON.parse(o)), [clip.split(","), Number(extra) || 0, JSON.stringify(options)]);
            console.log(savePng("dwarf-" + clip.split(",")[0], url));
        } else if (command === "falls") {
            const falls = [];
            for (const i of clip ? [Number(clip)] : [0, 1, 2]) {
                const fall = await page.evaluate((n) => window.harness.fallSheet(n), i);
                falls.push(fall.recording);
                console.log(savePng("fall-dwarf" + i, fall.sheet), "reach", fall.reach.toFixed(2), "below ground", JSON.stringify(fall.sunk.map((s) => [s.t.toFixed(2), +s.lowest.toFixed(3)])));
            }
            if (!clip) writeFileSync(join(here, "dwarf-falls.json"), JSON.stringify({ source: fallsHash(), falls }) + "\n");
        } else if (command === "record") {
            const recording = await page.evaluate(() => window.harness.record());
            const path = join(here, "clips.json");
            writeFileSync(path, JSON.stringify({ source: sourceHash(), ...recording }) + "\n");
            console.log(path);
        } else if (command === "check") {
            const names = clip ? [clip] : await page.evaluate(() => Object.keys(window.harness.clips));
            const limit = Number(process.env.LIMIT) || Infinity;
            for (const name of names) {
                const faults = await page.evaluate((n) => window.harness.check(n), name);
                if (names.length > 1) console.log("== " + name);
                if (!faults.length) console.log("no faults");
                for (const f of faults.slice(0, limit)) console.log(`${f.fault}  ${f.value}  at ${f.t}s`);
            }
        } else if (command === "blows") {
            const struck = (await page.evaluate(() => window.harness.struck)).filter(({ name }) => !clip || name === clip);
            const sides = (process.env.SIDES || "0,45,90,135,180,-135,-90,-45").split(",").map(Number);
            // each clip also once without a blow, to compare with
            const jobs = struck.flatMap(({ name, within, glances, kinds }) =>
                glances.flatMap((glance) => [
                    { name, glance, side: 0 },
                    ...kinds.flatMap((kind) => sides.filter((side) => Math.abs(side) <= within).map((side) => ({ name, glance, kind, side }))),
                ]),
            );
            const waiting = [...jobs];
            const checkNext = async (own) => {
                for (let job; (job = waiting.shift()); ) Object.assign(job, await own.evaluate(({ name, kind, side, glance }) => window.harness.blowFaults(name, kind, side, glance), job));
            };
            await Promise.all([checkNext(page), ...Array.from({ length: BLOWS_AT_ONCE - 1 }, async () => checkNext(await openPage(browser, page.url())))]);
            for (const { name, kind, side, glance, most, faults } of jobs.filter((job) => job.kind)) {
                const unstruck = jobs.find((job) => job.name === name && job.glance === glance && !job.kind).faults;
                console.log(`== ${name} ${kind} ${side}${glance ? `, struck ${glance} s into the idle` : ""}: ${most.bone} turns ${most.turn.toFixed(1)} degrees, ${most.foot || "no foot"} drifts ${most.drift.toFixed(4)}`);
                for (const [fault, value] of Object.entries(faults)) {
                    const before = unstruck[fault] || 0;
                    if (/^(clipping|ground)/.test(fault) && value > before) console.log(`   ${fault}  ${before} -> ${value}`);
                }
            }
        } else console.error("commands: rig, sheet, dwarf, falls, record, check, blows");
    } finally {
        await browser.close();
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

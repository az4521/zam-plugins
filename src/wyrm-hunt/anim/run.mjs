// Runs the animation harness: bundles anim/harness.js with the game's models, opens it in
// headless Chromium and calls one of its commands. Output goes to _artifacts/anim/.
//
//   node src/wyrm-hunt/anim/run.mjs rig [clip] [t]       bone positions in the rest pose, or in a clip at time t, as JSON
//   node src/wyrm-hunt/anim/run.mjs sheet [clip] [views]  a contact sheet PNG (views: side,front,head,top); env FRAMES=n SIZE=px, or AT=seconds for one moment
//   node src/wyrm-hunt/anim/run.mjs check [clip]          clipping, ground, sliding and jerk faults, worst first (no clip: every clip; env LIMIT=n faults each)
//   node src/wyrm-hunt/anim/run.mjs viewer                writes the live viewer page and prints its address on the dev server
//
// The game build (pnpm build:wyrm-hunt) must have run once: it caches the models.
import { build } from "esbuild";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { inlineModelSource } from "../model-source.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const out = join(root, "_artifacts", "anim");
mkdirSync(out, { recursive: true });

/** The newest model module the game build cached. */
function cachedModels() {
    const cache = join(root, "node_modules", ".cache", "zam-plugin-build", "wyrm-hunt");
    const files = existsSync(cache) ? readdirSync(cache).filter((f) => /^assets-.*\.js$/.test(f)) : [];
    if (!files.length) throw new Error("no cached models: run pnpm build:wyrm-hunt once");
    files.sort((a, b) => statSync(join(cache, b)).mtimeMs - statSync(join(cache, a)).mtimeMs);
    return readFileSync(join(cache, files[0]), "utf8");
}

async function bundle() {
    const models = cachedModels();
    const result = await build({
        entryPoints: [join(here, "harness.js")],
        bundle: true,
        write: false,
        format: "esm",
        target: "es2022",
        plugins: [
            {
                name: "wyrm-assets",
                setup(b) {
                    b.onResolve({ filter: /^wyrm-assets$/ }, () => ({ path: "wyrm-assets", namespace: "wyrm-assets" }));
                    b.onLoad({ filter: /.*/, namespace: "wyrm-assets" }, () => ({ contents: inlineModelSource(models), loader: "js" }));
                },
            },
        ],
    });
    const page = join(out, "harness.html");
    writeFileSync(page, `<!doctype html><meta charset="utf-8"><body style="margin:0"><script type="module">${result.outputFiles[0].text}</script>`);
    return page;
}

/** The newest Chromium that Playwright has installed (any revision works for this page). */
export function chromiumPath() {
    // Off Linux, let Playwright pick its own install for this version
    if (process.platform !== "linux") return undefined;
    // Playwright installs its browsers in PLAYWRIGHT_BROWSERS_PATH when that is set
    const base = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), ".cache", "ms-playwright");
    const dirs = readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    for (const d of dirs) {
        const exe = join(base, d, "chrome-linux64", "chrome");
        if (existsSync(exe)) return exe;
    }
    throw new Error("no Playwright Chromium in " + base);
}

/** Opens the harness and returns the page, once the models are built. */
export async function openHarness() {
    const file = await bundle();
    const browser = await chromium.launch({ executablePath: chromiumPath(), args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.error("page error:", e.message));
    await page.goto("file://" + file);
    await page.waitForFunction(() => window.harnessReady, null, { timeout: 60000 });
    return { browser, page };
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
        await bundle();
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
        } else if (command === "check") {
            const names = clip ? [clip] : await page.evaluate(() => Object.keys(window.harness.clips));
            const limit = Number(process.env.LIMIT) || Infinity;
            for (const name of names) {
                const faults = await page.evaluate((n) => window.harness.check(n), name);
                if (names.length > 1) console.log("== " + name);
                if (!faults.length) console.log("no faults");
                for (const f of faults.slice(0, limit)) console.log(`${f.fault}  ${f.value}  at ${f.t}s`);
            }
        } else console.error("commands: rig, sheet, check");
    } finally {
        await browser.close();
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

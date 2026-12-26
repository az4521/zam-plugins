// Films the game's 3D board playing fixed scenes (film-scenes.js), frame by frame on a synthetic
// clock, so a slow software renderer still gives a smooth video. Output goes to _artifacts/film/.
//
//   node src/wyrm-hunt/anim/film.mjs [scene[:view] ...]   an MP4 per scene and view (no names: every scene)
//   node src/wyrm-hunt/anim/film.mjs reel [scene ...]     one captioned video of every scene, reel.mp4;
//                                                         named scenes are filmed again, the others kept from last time
//
// env FPS=n (default 30), SIZE=WxH (default 800x520, a reel 1280x720), OUT=folder,
//     PLAIN=1 shows the figures on bare ground, brightly lit: several times quicker,
//     STRIP=n also writes a contact sheet of n frames a second, FROM=s TO=s limit the strip,
//     JOLTS=n films nothing and lists each scene's n hardest jolts instead (see film-page.js),
//     PAGES=n films that many scenes of a reel at once in Playwright's Chromium (default 3),
//     SOFTWARE=1 films in Playwright's Chromium even where WSL could use Windows' browser,
//     SOURCE=folder films another checkout's src/wyrm-hunt with these same scenes, to compare,
//     WYRM_GPU=1 films on the graphics card (see ../browser.mjs).
//
// The game build (pnpm build:wyrm-hunt) must have run once: it caches the models.
import { build } from "esbuild";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchBrowser } from "../browser.mjs";
import { cachedModels } from "./run.mjs";
import { fallsHash, sourceHash } from "./source-hash.mjs";
import { hasWindowsBrowser, openInWindows } from "./windows-browser.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(process.env.SOURCE || join(here, ".."));
const out = resolve(process.env.OUT || join(here, "..", "..", "..", "_artifacts", "film"));
const fps = Number(process.env.FPS) || 30;
const isReel = process.argv[2] === "reel";
const [width, height] = (process.env.SIZE || (isReel ? "1280x720" : "800x520")).split("x").map(Number);
/** Frames fetched from the page at a time. */
const BATCH = 10;

async function writePage() {
    const models = cachedModels(source);
    // the filmed checkout's own, which gives its board the models the way it reads them
    const { inlineModelSource } = await import(pathToFileURL(join(source, "model-source.mjs")));
    const result = await build({
        entryPoints: [join(here, "film-page.js")],
        bundle: true,
        write: false,
        format: "esm",
        target: "es2022",
        // the ready-made pictures of the cards
        loader: { ".avif": "dataurl" },
        plugins: [
            {
                name: "film-assets",
                setup(b) {
                    // one three.js for the page and the board, whichever checkout that comes from
                    b.onResolve({ filter: /^three$/ }, () => ({ path: fileURLToPath(import.meta.resolve("three")) }));
                    b.onResolve({ filter: /^wyrm-board$/ }, () => ({ path: join(source, "board3d.js") }));
                    b.onResolve({ filter: /^wyrm-assets$/ }, () => ({ path: "wyrm-assets", namespace: "wyrm-assets" }));
                    b.onLoad({ filter: /.*/, namespace: "wyrm-assets" }, () => ({ contents: inlineModelSource(models), loader: "js", resolveDir: source }));
                },
            },
        ],
    });
    const font = readFileSync(fileURLToPath(import.meta.resolve("@fontsource/almendra/files/almendra-latin-700-normal.woff2"))).toString("base64");
    const style = `@font-face { font-family: Almendra; font-weight: 700; src: url(data:font/woff2;base64,${font}); }`;
    const page = join(out, "film.html");
    writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>${style}</style><body style="margin:0"><div id="stage" style="position:relative;width:${width}px;height:${height}px"></div><script type="module">${result.outputFiles[0].text}</script>`);
    return page;
}

/** An ffmpeg that turns JPEG frames written to it into an MP4 at `path`. */
function encoder(path) {
    const args = ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(fps), "-i", "-", "-c:v", "libx264", "-crf", "19", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path];
    const child = spawn("ffmpeg", args, { stdio: ["pipe", "inherit", "inherit"] });
    const done = new Promise((resolveDone, reject) => child.on("close", (code) => (code ? reject(new Error("ffmpeg failed on " + path)) : resolveDone())));
    return { write: (frame) => child.stdin.write(frame), end: () => (child.stdin.end(), done) };
}

/** A contact sheet of the film at `video`: `rate` frames a second, five in a row. */
function writeStrip(video, length, rate) {
    const from = Number(process.env.FROM) || 0;
    const to = Math.min(length, Number(process.env.TO) || length);
    const rows = Math.ceil(((to - from) * rate) / 5);
    const label = `drawtext=text='%{pts\\:flt}':x=8:y=8:fontsize=30:fontcolor=white:box=1:boxcolor=black@0.5`;
    const args = ["-y", "-loglevel", "error", "-i", video, "-vf", `${label},trim=${from}:${to},fps=${rate},scale=480:-1,tile=5x${rows}`, "-frames:v", "1", video.replace(/\.mp4$/, ".png")];
    const { status } = spawnSync("ffmpeg", args, { stdio: "inherit" });
    if (status) throw new Error("ffmpeg failed on the strip of " + video);
}

/** Films scene `name` from `view` to the MP4 at `path`, with its title on it if `caption`. Returns how long it is, in seconds. */
async function film(page, name, view, path, caption = false) {
    const length = await page.call("openScene", name, width, height, view);
    const video = encoder(path);
    const frames = Math.round(length * fps);
    for (let f = 0; f < frames; f += BATCH) {
        const batch = await page.call("record", Math.min(BATCH, frames - f), fps, caption);
        for (const url of batch) video.write(Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
    }
    await video.end();
    console.log(path);
    return length;
}

/**
 * Opens the film page at `file`, once the board on it stands: from WSL in Windows' browser, on the
 * graphics card, else `count` times in Playwright's Chromium (see ../browser.mjs).
 * Returns the pages, whose `call(name, ...args)` runs window[name], and a function that closes them.
 */
async function openPages(file, count) {
    const plain = process.env.PLAIN ? "plain" : "";
    if (hasWindowsBrowser() && !process.env.SOFTWARE) {
        try {
            const { page, close } = await openInWindows(file, "calls&" + plain);
            return { pages: [page], close };
        } catch (error) {
            console.error(error.message + "; filming with the software renderer instead");
        }
    }
    const browser = await launchBrowser();
    const open = async () => {
        const page = await browser.newPage({ viewport: { width, height } });
        page.on("pageerror", (e) => console.error("page error:", e.message));
        await page.goto("file://" + file + "?" + plain);
        await page.waitForFunction(() => window.filmReady, null, { timeout: 240000 });
        return { call: (name, ...args) => page.evaluate(([n, a]) => window[n](...a), [name, args]) };
    };
    return { pages: await Promise.all(Array.from({ length: count }, open)), close: () => browser.close() };
}

/** Films the scenes named in `args` ("scene" or "scene:view"; none: every scene), or lists their jolts. */
async function filmScenes(page, args) {
    const scenes = await page.call("listScenes");
    const jobs = (args.length ? args : Object.keys(scenes)).flatMap((arg) => {
        const [name, view] = arg.split(":");
        if (!scenes[name]) throw new Error("no scene " + name + "; scenes: " + Object.keys(scenes).join(", "));
        return (view ? [view] : scenes[name].views).map((v) => [name, v]);
    });
    if (process.env.JOLTS) {
        for (const name of new Set(jobs.map(([scene]) => scene))) {
            await page.call("openScene", name, width, height);
            const jolts = await page.call("jolts");
            console.log("== " + name);
            for (const { figure, bone, t, jolt } of jolts.slice(0, Number(process.env.JOLTS))) console.log(`${jolt.toFixed(1)}  ${figure} ${bone}  at ${t.toFixed(2)}s`);
        }
        return;
    }
    for (const [name, view] of jobs) {
        const path = join(out, `${name}-${view}.mp4`);
        const length = await film(page, name, view, path);
        if (process.env.STRIP) writeStrip(path, length, Number(process.env.STRIP));
    }
}

/**
 * Films every scene with its caption, a few at once, and joins them into reel.mp4 in the order of
 * film-scenes.js. When `args` names scenes, only those are filmed again.
 */
async function filmReel(pages, args) {
    const clips = join(out, "reel");
    mkdirSync(clips, { recursive: true });
    const scenes = Object.entries(await pages[0].call("listScenes")).filter(([, scene]) => scene.reel);
    const clipOf = (name) => join(clips, name + ".mp4");
    const names = scenes.map(([name]) => name);
    const unknown = args.filter((name) => !names.includes(name));
    if (unknown.length) throw new Error("not in the reel: " + unknown.join(", ") + "; its scenes: " + names.join(", "));

    const waiting = scenes.filter(([name]) => !args.length || args.includes(name) || !existsSync(clipOf(name)));
    const filmNext = async (page) => {
        while (waiting.length) {
            const [name, { reel }] = waiting.shift();
            await film(page, name, reel, clipOf(name), true);
        }
    };
    await Promise.all(pages.map(filmNext));

    const list = join(clips, "clips.txt");
    writeFileSync(list, names.map((name) => `file '${name}.mp4'\n`).join(""));
    const reel = join(out, "reel.mp4");
    const { status } = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-i", list, "-c", "copy", "-movflags", "+faststart", reel], { stdio: "inherit" });
    if (status) throw new Error("ffmpeg failed on the reel");
    console.log(reel);
}

// a film shows the game, which plays the recorded clips
const recordedSource = (name) => JSON.parse(readFileSync(join(here, name), "utf8")).source;
if (!process.env.SOURCE) {
    if (recordedSource("clips.json") !== sourceHash()) throw new Error("the clips have changed since they were recorded: run pnpm anim:wyrm-hunt record");
    if (recordedSource("dwarf-falls.json") !== fallsHash()) throw new Error("the deaths have changed since they were recorded: run pnpm anim:wyrm-hunt falls");
}

mkdirSync(out, { recursive: true });
const file = await writePage();
const { pages, close } = await openPages(file, isReel ? Number(process.env.PAGES) || 3 : 1);
try {
    if (isReel) await filmReel(pages, process.argv.slice(3));
    else await filmScenes(pages[0], process.argv.slice(2));
} finally {
    await close();
}

// Builds the Wyrm Hunt widget from this folder into widgets/com.zam.wyrm-hunt/widget.html.
//
//   pnpm build:wyrm-hunt         (then pnpm build:widgets)
//   pnpm build:wyrm-hunt --watch (rebuilds on every change in this folder)
//   pnpm build:wyrm-hunt --web   (the web build in _artifacts/wyrm-hunt-web/; see writeWeb)
//   pnpm build:wyrm-hunt --online (the web build with online matches, in _artifacts/wyrm-hunt-online/,
//                                  served by the Worker in online/)
//
// Zam runs a widget as one self-contained HTML file, so the build inlines everything:
// index.html is the page, style/ its styles (see STYLES), and game.js the entry of a script bundle
// (rules, computer player, 3D board, three.js). SVG files import as text.
//
// The models of the dragon and the dwarves are in models/, whose scripts also make the valley here.
// The dwarves' clips come from a free asset pack (see README.md), downloaded at a pinned revision.
// They become recordings (see anim/recording.js), because their own format needs more room to
// describe them than they take. Models and clips are cached in node_modules/.cache.
//
// What the game never uses of three.js and the other libraries is left out (see trim.mjs).
// The script, the styles and the page are minified (swc, Lightning CSS and svgo). The page's
// markup and styles go into the script. The script is compressed. The models (see
// models/pack-model.mjs), the clips (see anim/pack-recording.js), pictures and sounds, which nothing
// makes smaller, go next to it as they are, and a small loader unpacks it all (see packScript).
// NOMINIFY=1 keeps the script, styles and page readable and unpacked, for debugging.

import { build, context } from "esbuild";
import { transformAsync } from "@babel/core";
import solidPreset from "babel-preset-solid";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { NodeIO } from "@gltf-transform/core";
import { resample } from "@gltf-transform/functions";
import { minify as swcMinify } from "@swc/core";
import { Features, transform as transformCss } from "lightningcss";
import { optimize as optimizeSvg } from "svgo";
import { AnimationClip, PropertyBinding, QuaternionKeyframeTrack, VectorKeyframeTrack } from "three";
import { packRecording } from "./anim/pack-recording.js";
import { DWARF_SLACK, FPS, recordClip } from "./anim/recording.js";
import { collectCredits, creditsHtml, creditsMarkdown, packagePath } from "./attribution.mjs";
import { gzipSmallest, packScript } from "./pack.mjs";
import { cachedModelBytes, dwarfModelFiles, dwarfModelPath, fetchedModelSource, inlineModelSource, modelCacheName, packedModelSource } from "./model-source.mjs";
import { packModel, readGlb } from "./models/pack-model.mjs";
import { splitModel } from "./models/packed-model.js";
import { valleyModel } from "./models/valley.mjs";
import { toolNames, trimBundle, trimPlugin } from "./trim.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const widgetFile = join(root, "widgets", "com.zam.wyrm-hunt", "widget.html");
/** The online build is the web build, started from online/entry.js and served from the site's root. */
const ONLINE = process.argv.includes("--online");
const WEB = ONLINE || process.argv.includes("--web");
/** Whether the files the script needs go next to it, for the loader to unpack (see packScript). */
const PACKED = !WEB && !process.env.NOMINIFY;
const webDir = join(root, "_artifacts", ONLINE ? "wyrm-hunt-online" : "wyrm-hunt-web");
// match links (/m/<code>) show the same page, so its files are addressed from the site's root
const BASE = ONLINE ? "/" : "";
// the picture a chat app shows for a match link: the Matrix invite card (see online/bake-preview.mjs)
const PREVIEW_IMAGE = join(here, "online", "preview.jpg");
const webAssets = join(webDir, "assets");
const cache = join(root, "node_modules", ".cache", "zam-plugin-build", "wyrm-hunt");
mkdirSync(cache, { recursive: true });

// made by models/sculpt.mjs
const DRAGON = "models/dragon.glb";
// made by models/dwarf-body-sculpt.mjs
const DWARVES = dwarfModelFiles(here);

/** The character whose clips all three dwarves play: they are built on its skeleton. */
const CLIPS_FROM = "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/672074b73ba276876a19e8816ecdc5241817ab47/addons/kaykit_character_pack_adventures/Characters/gltf/Barbarian.glb";
/** The clips the board plays. */
const DWARF_CLIPS = [
    "Idle",
    "2H_Melee_Idle",
    "Walking_A",
    "Running_A",
    "1H_Melee_Attack_Chop",
    "2H_Melee_Attack_Slice",
    "Dualwield_Melee_Attack_Slice",
    "Dodge_Backward",
    "2H_Ranged_Aiming",
    "2H_Ranged_Shoot",
    "Throw",
    "Block",
    "Block_Hit",
    "Hit_B",
    "Jump_Land",
    "Jump_Full_Short",
    "Cheer",
];
/** The bones its animators moved the others by, which the dwarves do not have. */
const HELPER_BONES = /IK|^control-/;

async function download(url) {
    const name = createHash("sha256").update(url).digest("hex").slice(0, 16) + "-" + url.split("/").pop();
    const path = join(cache, name);
    if (existsSync(path)) return readFileSync(path);
    console.log(`Downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    writeFileSync(path, bytes);
    return bytes;
}

/** What three.js calls the part of a bone that a glTF channel moves. */
const TRACK_NAMES = { translation: "position", rotation: "quaternion", scale: "scale" };

/** A glTF channel as a track of three.js. */
function trackOf(channel) {
    const part = channel.getTargetPath();
    const sampler = channel.getSampler();
    if (sampler.getInterpolation() !== "LINEAR") throw new Error("only linear clips can be recorded");
    const times = Array.from(sampler.getInput().getArray());
    if (times.some((t) => Math.abs(Math.round(t * FPS) / FPS - t) > 1e-4)) throw new Error(`a key lies between two frames at ${FPS} a second`);
    const output = sampler.getOutput();
    const values = Array.from({ length: output.getCount() }, (_, k) => output.getElement(k, [])).flat();
    const Track = part === "rotation" ? QuaternionKeyframeTrack : VectorKeyframeTrack;
    return new Track(`${PropertyBinding.sanitizeNodeName(channel.getTargetNode().getName())}.${TRACK_NAMES[part]}`, times, values);
}

/** The dwarves' clips by name, as recordings. */
async function recordDwarfClips() {
    const doc = await new NodeIO().readBinary(await download(CLIPS_FROM));
    // drops the keys that linear interpolation between their neighbours reproduces
    await doc.transform(resample());
    const record = (clip) => {
        const duration = Math.max(...clip.listSamplers().flatMap((sampler) => [...sampler.getInput().getArray()]));
        const channels = clip.listChannels().filter((channel) => !HELPER_BONES.test(channel.getTargetNode().getName()));
        return [clip.getName(), recordClip(new AnimationClip(clip.getName(), duration, channels.map(trackOf)), DWARF_SLACK)];
    };
    const clips = doc.getRoot().listAnimations().filter((clip) => DWARF_CLIPS.includes(clip.getName()));
    return Object.fromEntries(clips.map(record));
}

/** The packed models and the dwarves' clips, gzipped, as a JS module of base64 strings, cached until this file, a model in models/ or a script that makes or packs one changes (see modelCacheName). */
async function assetModule() {
    const path = join(cache, modelCacheName(here));
    if (existsSync(path)) return readFileSync(path, "utf8");
    const models = {
        dragon: readFileSync(join(here, DRAGON)),
        ...Object.fromEntries(Object.entries(DWARVES).map(([name, file]) => [name, readFileSync(file)])),
        valley: await valleyModel(),
    };
    const assets = {
        ...Object.fromEntries(await Promise.all(Object.entries(models).map(async ([name, bytes]) => [name, packModel(await readGlb(bytes))]))),
        dwarfRecording: Buffer.from(JSON.stringify(await recordDwarfClips())),
    };
    const packed = {};
    for (const [name, bytes] of Object.entries(assets)) {
        packed[name] = await gzipSmallest(bytes);
        console.log(`${name}: ${(bytes.length / 1024).toFixed(0)} KB, gzipped ${(packed[name].length / 1024).toFixed(0)} KB`);
    }
    const code = Object.entries(packed)
        .map(([name, bytes]) => `export const ${name} = "${Buffer.from(bytes).toString("base64")}";`)
        .join("\n");
    writeFileSync(path, code);
    return code;
}

const models = await assetModule();
// the web build fetches the models as files of their own
const modelFiles = WEB ? writeModelFiles(models) : null;

/** The kinds of the pictures and sounds the script imports. */
const MEDIA_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".avif": "image/avif", ".mp3": "audio/mpeg", ".webm": "audio/webm" };

/** The files for the widget's loader to unpack (see packScript), by name; a build adds those the script imports. */
const packedFiles = { compressed: {}, stored: {} };
if (PACKED) addModels();

/** `files` sorted by name. esbuild reads them in another order each time, and the same sources should always give the same widget. */
const sorted = (files) => Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Adds the models and the dwarves' clips. A model's numbers are as small as they get; the text that says what it is made of is not. */
function addModels() {
    for (const [name, bytes] of Object.entries(cachedModelBytes(models))) {
        const contents = new Uint8Array(gunzipSync(bytes));
        if (name === "dwarfRecording") {
            packedFiles.stored["models/" + name] = packRecording(JSON.parse(Buffer.from(contents)));
            continue;
        }
        const { text, numbers } = splitModel(contents);
        packedFiles.compressed[`models/${name}.json`] = text;
        packedFiles.stored["models/" + name] = numbers;
    }
}

/** Has the script find its pictures, sounds and recorded clips among the packed files. */
const packFilesPlugin = {
    name: "pack-files",
    setup(b) {
        b.onLoad({ filter: new RegExp(`\\.(${Object.keys(MEDIA_TYPES).map((ext) => ext.slice(1)).join("|")})$`) }, ({ path }) => {
            const name = relative(here, path);
            packedFiles.stored[name] = readFileSync(path);
            return { contents: `import { fileUrl } from "./packed-files.js"; export default fileUrl(${JSON.stringify(name)}, "${MEDIA_TYPES[extname(path)]}");`, resolveDir: here };
        });
        b.onLoad({ filter: /[\\/]anim[\\/][\w-]+\.json$/ }, ({ path }) => {
            const name = relative(here, path);
            packedFiles.stored[name] = packRecording(JSON.parse(readFileSync(path, "utf8")));
            const source = `import { fileBytes } from "./packed-files.js"; import { unpackRecording } from "./anim/pack-recording.js"; export default unpackRecording(fileBytes(${JSON.stringify(name)}));`;
            return { contents: source, resolveDir: here };
        });
    },
};

function modelModule() {
    if (WEB) return fetchedModelSource(modelFiles);
    return PACKED ? packedModelSource() : inlineModelSource(models);
}

const options = {
    entryPoints: [ONLINE ? "online/entry.js" : "game.js"],
    absWorkingDir: here,
    bundle: true,
    write: false,
    format: "iife",
    // swc minifies the bundle in writeWidget and writeWeb
    minify: false,
    // the licences of bundled code reach the widget through the credits (see credits.mjs)
    legalComments: "none",
    // lists the bundled files, to check that the credits cover them
    metafile: true,
    target: "es2020",
    // sounds and pictures: files of their own for the web build, inside the readable widget's script
    loader: Object.fromEntries(Object.keys(MEDIA_TYPES).map((ext) => [ext, WEB ? "file" : "dataurl"])),
    ...(WEB ? { outdir: webAssets, entryNames: "game", assetNames: "[name]-[hash]", publicPath: BASE + "assets" } : {}),
    plugins: [
        trimPlugin(here),
        ...(PACKED ? [packFilesPlugin] : []),
        {
            // the UI is written in SolidJS: its JSX compiles to plain DOM code with babel-preset-solid
            name: "solid-jsx",
            setup(b) {
                b.onLoad({ filter: /\.jsx$/ }, async (args) => {
                    const source = readFileSync(args.path, "utf8");
                    const out = await transformAsync(source, { filename: args.path, presets: [[solidPreset, { generate: "dom" }]], babelrc: false, configFile: false });
                    return { contents: out.code, loader: "js" };
                });
            },
        },
        {
            name: "minify-svg",
            setup(b) {
                b.onLoad({ filter: /\.svg$/ }, (args) => ({ contents: readIcon(args.path), loader: "text" }));
            },
        },
        {
            name: "wyrm-assets",
            setup(b) {
                b.onResolve({ filter: /^wyrm-assets$/ }, () => ({ path: "wyrm-assets", namespace: "wyrm-assets" }));
                b.onLoad({ filter: /.*/, namespace: "wyrm-assets" }, () => ({ contents: modelModule(), loader: "js", resolveDir: here }));
            },
        },
        {
            name: "write-widget",
            setup(b) {
                b.onEnd(async (result) => {
                    if (result.errors.length) return;
                    const inputs = Object.keys(result.metafile.inputs);
                    if (WEB) await writeWeb(result.outputFiles, inputs);
                    else await writeWidget(result.outputFiles[0].text, inputs);
                });
            },
        },
    ],
};

/** An icon's minified SVG. 2 decimals is a hundredth of a unit in the icons' 512-unit view box. */
function readIcon(path) {
    return optimizeSvg(readFileSync(path, "utf8"), { multipass: true, floatPrecision: 2 }).data;
}

/** The first 10 hex digits of a SHA-256: enough to tell any two versions of a file apart. */
function contentHash(bytes) {
    return createHash("sha256").update(bytes).digest("hex").slice(0, 10);
}

/** Writes each gzipped model to the web build's assets as <name>-<hash>.bin; returns their addresses. */
function writeModelFiles(cached) {
    rmSync(webDir, { recursive: true, force: true });
    mkdirSync(webAssets, { recursive: true });
    const files = {};
    for (const [name, bytes] of Object.entries(cachedModelBytes(cached))) {
        const file = `${name}-${contentHash(bytes)}.bin`;
        writeFileSync(join(webAssets, file), bytes);
        files[name] = BASE + "assets/" + file;
    }
    return files;
}

/** The styles, by feature. A later file may change what an earlier one says, so the order counts: the page gets them as one sheet. */
const STYLES = ["base", "cards", "rail", "decisions", "lobby", ...(ONLINE ? ["online"] : []), "less-motion"].map((name) => `style/${name}.css`);

/**
 * The styles with their fonts, and the page with its credits and its loading screen, whose
 * styles go into the page itself; writes CREDITS.md.
 * `fontUrl(path)` gives the address of a font file from node_modules as STYLES need it,
 * and `pageFontUrl(path)` as the page's own styles need it.
 */
function stylesAndPage(inputs, fontUrl, pageFontUrl = fontUrl) {
    const fonts = [];
    const readStyles = (filenames, addressOf) => {
        const source = filenames.map((name) => readFileSync(join(here, name), "utf8")).join("\n").replace(/url\("font:([^"]+)"\)/g, (_, path) => {
            fonts.push(path);
            return `url("${addressOf(path)}")`;
        });
        return transformCss({ code: Buffer.from(source), filename: filenames[0], minify: true, include: Features.Nesting }).code.toString();
    };
    const css = readStyles(STYLES, fontUrl);
    const loadingCss = readStyles(["loading.css"], pageFontUrl);

    const files = inputs.filter((path) => !path.startsWith("wyrm-assets:"));
    const credits = collectCredits({
        local: [DRAGON, ...Object.keys(DWARVES).map(dwarfModelPath), ...files.filter((path) => packagePath(path) === null)],
        packages: [...files.map(packagePath).filter(Boolean), ...fonts],
        downloads: [CLIPS_FROM],
    });
    writeFileSync(join(here, "CREDITS.md"), creditsMarkdown(credits));
    // after minifyPage, which would strip the indentation of the licence texts
    const page = minifyPage(readFileSync(join(here, "index.html"), "utf8"))
        .replace("<!-- build:credits -->", () => creditsHtml(credits))
        .replace("<!-- build:emblem -->", () => readIcon(join(here, "icons", "lorc--dragon-head.svg")))
        .replace("<!-- build:style -->", () => `<style>${loadingCss}</style><!-- build:style -->`);
    return { css, page };
}

/**
 * Puts the page, its styles, the credits and the script bundle together into widget.html, and
 * writes CREDITS.md.
 *
 * The page's markup and styles travel inside the packed script, which compresses them about
 * fivefold. The script adds them before its own code runs; until then the body holds only the
 * loading screen, which stays outside the script.
 *
 * @param {string} bundle
 * @param {string[]} inputs the bundled files, relative to this folder
 */
async function writeWidget(bundle, inputs) {
    // the fonts go into the styles as data URLs
    const { css, page } = stylesAndPage(inputs, (path) => `data:font/woff2;base64,${readFileSync(join(root, "node_modules", path)).toString("base64")}`);

    let html;
    if (process.env.NOMINIFY) {
        if (bundle.includes("</script")) throw new Error("bundle contains </script");
        html = page.replace("<!-- build:style -->", () => `<style>${css}</style>`).replace("<!-- build:page -->", "").replace("<!-- build:script -->", () => `<script>${bundle}</script>`);
    } else {
        const markup = page.match(/<!-- build:page -->([\s\S]*)<!-- build:script -->/)[1];
        const addPage =
            `document.body.insertAdjacentHTML("afterbegin",${JSON.stringify(markup)});` +
            `document.head.appendChild(Object.assign(document.createElement("style"),{textContent:${JSON.stringify(css)}}));`;
        const script = packScript(await minifyScript(addPage + trimBundle(bundle, toolNames(here))), { compressed: sorted(packedFiles.compressed), stored: sorted(packedFiles.stored) });
        html = page.replace("<!-- build:style -->", "").replace("<!-- build:page -->", "").replace(markup, "").replace("<!-- build:script -->", () => script);
    }

    writeFileSync(widgetFile, html);
    console.log(`widget.html: ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB`);
}

/**
 * Writes the web build: a small index.html, and every other file in assets/ under a name
 * that carries a hash of its contents, so a file's name changes exactly when its contents do.
 * A service worker (sw.js) keeps those files in the browser's Cache Storage and serves them
 * from there: after a change, a phone downloads only the files that changed, usually just the
 * script. The page itself always comes from the network first, so a new build shows at once.
 *
 * @param {import("esbuild").OutputFile[]} outputs the script and the sounds and pictures it imports
 * @param {string[]} inputs the bundled files, relative to this folder
 */
async function writeWeb(outputs, inputs) {
    const written = new Set(readdirSync(webAssets).filter((name) => name.endsWith(".bin")));
    const write = (name, bytes) => {
        writeFileSync(join(webAssets, name), bytes);
        written.add(name);
        return name;
    };
    const hashed = (name, ext, bytes) => write(`${name}-${contentHash(bytes)}.${ext}`, bytes);

    // the fonts are copied next to the styles
    const copyFont = (path) => hashed(basename(path, ".woff2"), "woff2", readFileSync(join(root, "node_modules", path)));
    const { css, page } = stylesAndPage(inputs, copyFont, (path) => BASE + "assets/" + copyFont(path));
    const styleFile = hashed("style", "css", css);
    const previewFile = ONLINE ? hashed("preview", "jpg", readFileSync(PREVIEW_IMAGE)) : null;

    let scriptFile;
    for (const file of outputs) {
        const name = basename(file.path);
        if (name !== "game.js") write(name, file.contents);
        else scriptFile = hashed("game", "js", process.env.NOMINIFY ? file.text : await minifyScript(trimBundle(file.text, toolNames(here))));
    }

    // files of earlier builds go; the models stay, writeModelFiles wrote them for this one
    for (const name of readdirSync(webAssets)) if (!written.has(name)) rmSync(join(webAssets, name));
    const assets = [...written].sort().map((name) => "assets/" + name);
    // only browsers without WebGL need the flat board's pictures, and only chat apps the preview
    const onDemand = assets.filter((path) => path.endsWith(".avif") || path.startsWith("assets/preview-"));
    writeFileSync(join(webDir, "sw.js"), serviceWorker(assets, onDemand));

    const html = page
        .replace("<!-- build:style -->", () => (ONLINE ? previewTags(BASE + "assets/" + previewFile) : ""))
        // after the loading screen, which then shows without waiting for the styles
        .replace("<!-- build:page -->", () => `<link rel="stylesheet" href="${BASE}assets/${styleFile}">`)
        .replace(
            "<!-- build:script -->",
            () =>
                `<script src="${BASE}assets/${scriptFile}"></script><script>if("serviceWorker"in navigator)addEventListener("load",()=>navigator.serviceWorker.register("${BASE}sw.js"))</script>`,
        );
    writeFileSync(join(webDir, "index.html"), html);
    const total = assets.reduce((sum, path) => sum + readFileSync(join(webDir, path)).length, Buffer.byteLength(html));
    console.log(`web build: ${assets.length + 2} files, ${(total / 1024).toFixed(0)} KB, in ${webDir}`);
}

/**
 * The tags chat apps such as Discord and WhatsApp read for a link's preview. The Worker makes
 * the picture's address absolute and sets og:url to the link itself (see online/worker.js).
 */
function previewTags(image) {
    const description = "Play Wyrm Hunt with me: one dragon against three dwarves, in the browser.";
    return [
        `<meta name="description" content="${description}">`,
        `<meta property="og:type" content="website">`,
        `<meta property="og:title" content="Wyrm Hunt">`,
        `<meta property="og:description" content="${description}">`,
        `<meta property="og:image" content="${image}">`,
        `<meta property="og:image:width" content="1200">`,
        `<meta property="og:image:height" content="630">`,
        `<meta property="og:url" content="/">`,
        `<meta name="twitter:card" content="summary_large_image">`,
    ].join("");
}

/**
 * The web build's service worker. Files in assets/ never change under one name, so it serves
 * them from its cache and fetches only the ones it lacks. Every other file of the page (the
 * page, the worker itself) comes from the network, or from the cache when offline. Once a new
 * build's worker takes over, it drops the cached files the new build no longer lists and adds
 * the ones it lacks, except those in `onDemand`, which it keeps once the page has asked for them.
 * Every match link (m/<code>) shows the same page, so they share one cached copy.
 */
function serviceWorker(assets, onDemand) {
    return `// generated by build.mjs --web
const ASSETS = ${JSON.stringify(assets)};
const ON_DEMAND = ${JSON.stringify(onDemand)};
const CACHE = "wyrm-hunt-assets";
const PAGES = "wyrm-hunt-pages";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
    event.waitUntil((async () => {
        const keep = new Set(ASSETS.map((path) => new URL(path, self.registration.scope).href));
        const cache = await caches.open(CACHE);
        for (const request of await cache.keys()) if (!keep.has(request.url)) await cache.delete(request);
        await self.clients.claim();
        // on a first visit the page fetched its files before this worker ran: they are still in
        // the browser's HTTP cache, so "force-cache" stores them here without downloading again
        for (const path of ASSETS) {
            const url = new URL(path, self.registration.scope).href;
            if (ON_DEMAND.includes(path) || (await cache.match(url))) continue;
            const response = await fetch(url, { cache: "force-cache" }).catch(() => null);
            if (response && response.ok) await cache.put(url, response);
        }
    })());
});

self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
    const path = request.url.slice(self.registration.scope.length);
    event.respondWith(path.startsWith("assets/") ? cacheFirst(request) : networkFirst(request));
});

async function cacheFirst(request) {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
}

async function networkFirst(request) {
    const cache = await caches.open(PAGES);
    const path = request.url.slice(self.registration.scope.length);
    const key = request.mode === "navigate" && path.startsWith("m/") ? new URL("m/", self.registration.scope).href : request;
    try {
        const response = await fetch(request);
        if (response.ok) await cache.put(key, response.clone());
        return response;
    } catch (error) {
        const hit = await cache.match(key, { ignoreSearch: true });
        if (hit) return hit;
        throw error;
    }
}
`;
}

/** Minifies the bundle with swc, which compresses a few per cent smaller than esbuild's minifier. */
async function minifyScript(code) {
    const result = await swcMinify(code, {
        ecma: 2020,
        compress: { passes: 3 },
        mangle: true,
        format: { comments: false },
    });
    return result.code;
}

/**
 * Drops the page's comments (except the build markers) and indentation. Each line break
 * stays as a single whitespace character, so spaces between inline elements still show.
 */
function minifyPage(page) {
    return page
        .replace(/<!--(?! build:)[\s\S]*?-->/g, "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .join("\n");
}

if (process.argv.includes("--watch")) {
    const ctx = await context(options);
    await ctx.watch();
    console.log("Watching src/wyrm-hunt for changes");
} else await build(options);

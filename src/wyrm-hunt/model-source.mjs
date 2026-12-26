// The source of the "wyrm-assets" module that board/models.js imports. It has
//   loadModel(name)   a model as models/packed-model.js describes it: "dragon", "valley" or one of DWARF_MODELS
//   dwarfClips()      the dwarves' clips, by name, as recordings (see anim/recording.js)
// The widget's loader has the files unpacked already. The web build fetches them as files of
// their own. The animation tools and the readable widget carry them in the script as base64.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DWARF_MODELS } from "./board/dwarf-model.js";

/** The scripts whose valley the build makes and caches. */
const VALLEY_SOURCES = ["models/valley.mjs", "models/valley-land.mjs", "models/valley-remains.mjs", "models/field.mjs"];

/** What decides how the models and the dwarves' clips are packed. */
const PACKERS = ["anim/recording.js", "number-coder.js", "number-writer.mjs", "models/mesh-coder.js", "models/pack-model.mjs", "models/packed-model.js"];

/** Where the model `name` (one of DWARF_MODELS) lies in the game's folder. */
export const dwarfModelPath = (name) => `models/dwarf-${name.slice("dwarf".length).toLowerCase()}.glb`;

/**
 * The files of the dwarves' models in `folder` (a src/wyrm-hunt), by model name.
 * WYRM_DWARF=<file.glb> dresses all three in that one model instead, to try out the shared body.
 */
export function dwarfModelFiles(folder) {
    const tried = process.env.WYRM_DWARF && resolve(process.env.WYRM_DWARF);
    if (tried && !existsSync(tried)) throw new Error("WYRM_DWARF: no file " + tried);
    return Object.fromEntries(DWARF_MODELS.map((name) => [name, tried || join(folder, dwarfModelPath(name))]));
}

/**
 * The name of the file in which the build in `folder` caches its models. It changes with the build
 * script, with every model in models/, with the scripts that make the valley and with those that pack them all, so a changed model never shows its old self.
 */
export function modelCacheName(folder) {
    const hash = createHash("sha256");
    for (const file of ["build.mjs", "models/dragon.glb"]) hash.update(readFileSync(join(folder, file)));
    // film.mjs can show an older game, whose valley had fewer scripts or none, whose models were not packed, and whose dwarves had none of their own
    const valley = existsSync(join(folder, VALLEY_SOURCES[0])) ? VALLEY_SOURCES : [];
    const packers = existsSync(join(folder, "models/pack-model.mjs")) ? PACKERS : [];
    for (const file of [...valley, ...packers]) if (existsSync(join(folder, file))) hash.update(readFileSync(join(folder, file)));
    for (const [name, file] of Object.entries(dwarfModelFiles(folder))) if (existsSync(file)) hash.update(name).update(readFileSync(file));
    return `assets-${hash.digest("hex").slice(0, 16)}.js`;
}

/** Unpacks a gzipped file. */
const UNZIP = `const unzip = (bytes) => new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")));`;

/**
 * The module for the packed widget, whose loader has unpacked the files. Reading a model takes a phone up to a tenth of a
 * second, so each is a task of its own: the page paints in between, and the graphics card has that behind it when the board asks for it.
 */
export function packedModelSource() {
    return `import { fileBytes } from "./packed-files.js";
import { unpackRecording } from "./anim/pack-recording.js";
import { readModel } from "./models/packed-model.js";
const nextTask = () => new Promise((done) => setTimeout(done));
export const loadModel = async (name) => {
    await nextTask();
    return readModel(JSON.parse(new TextDecoder().decode(fileBytes("models/" + name + ".json"))), fileBytes("models/" + name));
};
export const dwarfClips = async () => {
    await nextTask();
    return unpackRecording(fileBytes("models/dwarfRecording"));
};`;
}

/**
 * The module with the files inside. `cached` is the build cache's module of base64 strings, one
 * per gzipped file (`export const dragon = "..."`). It imports from this folder.
 */
export function inlineModelSource(cached) {
    return `import { unpackModel } from "./models/packed-model.js";
${cached}
const DATA = { ${Object.keys(cachedModelBytes(cached)).join(", ")} };
${UNZIP}
const unzipFile = (name) => unzip(Uint8Array.from(atob(DATA[name]), (c) => c.charCodeAt(0)));
export const loadModel = async (name) => unpackModel(new Uint8Array(await unzipFile(name).arrayBuffer()));
export const dwarfClips = () => unzipFile("dwarfRecording").json();`;
}

/** The module for the web build. `files` maps each file's name to its address, relative to the page. */
export function fetchedModelSource(files) {
    return `import { unpackModel } from "./models/packed-model.js";
const FILES = ${JSON.stringify(files)};
${UNZIP}
async function fetchFile(name) {
    const response = await fetch(FILES[name]);
    if (!response.ok) throw new Error("HTTP " + response.status + " for " + FILES[name]);
    return unzip(await response.arrayBuffer());
}
export const loadModel = async (name) => unpackModel(new Uint8Array(await (await fetchFile(name)).arrayBuffer()));
export const dwarfClips = async () => (await fetchFile("dwarfRecording")).json();`;
}

/** The gzipped bytes of each file, read back from the build cache's module of base64 strings. */
export function cachedModelBytes(cached) {
    const out = {};
    for (const [, name, base64] of cached.matchAll(/export const (\w+) = "([^"]*)";/g)) out[name] = Buffer.from(base64, "base64");
    return out;
}

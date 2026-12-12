// Builds the Wyrm Hunt widget from this folder into widgets/com.zam.wyrm-hunt/widget.html.
//
//   npm run build:wyrm-hunt            (then npm run build:widgets)
//   npm run build:wyrm-hunt -- --watch (rebuilds on every change in this folder)
//
// Zam runs a widget as one self-contained HTML file, so the build inlines everything:
// index.html is the page, style.css its styles, and game.js the entry of a script bundle
// (rules, computer player, 3D board, three.js). SVG files import as text.
//
// The models come from free asset packs (see README.md). They are downloaded at pinned
// revisions, cached in node_modules/.cache, trimmed to the parts the board uses,
// compressed (meshopt, then gzip, which the browser undoes with DecompressionStream), and
// inlined as base64 strings. The music, sounds and fonts are already compressed formats,
// which gzip shrinks by a few per cent at most, so they go in as they are.
//
// The script, the styles and the page are minified (swc, Lightning CSS and svgo). The page's
// markup and styles go into the script, which, with the models and sounds also inside, is
// gzipped once more and stored as 7-bit text behind a small loader (see packScript).
// NOMINIFY=1 keeps the script, styles and page readable and unpacked, for debugging.

import { build, context } from "esbuild";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, mergeDocuments, meshopt, prune, quantize, resample, unpartition, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import { minify as swcMinify } from "@swc/core";
import { transform as transformCss } from "lightningcss";
import { optimize as optimizeSvg } from "svgo";
import { gzipSmallest, packScript } from "./pack.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const widgetFile = join(root, "widgets", "com.zam.wyrm-hunt", "widget.html");
const cache = join(root, "node_modules", ".cache", "zam-plugin-build", "wyrm-hunt");
mkdirSync(cache, { recursive: true });

const KAYKIT = "https://raw.githubusercontent.com/KayKit-Game-Assets";
const ADVENTURERS = `${KAYKIT}/KayKit-Character-Pack-Adventures-1.0/672074b73ba276876a19e8816ecdc5241817ab47/addons/kaykit_character_pack_adventures/Characters/gltf`;
const HEXAGONS = `${KAYKIT}/KayKit-Medieval-Hexagon-Pack-1.0/84fa4e91af6a88989be7c99e0891cede11f2ca38/addons/kaykit_medieval_hexagon_pack/Assets/gltf`;
// poly.pizza serves this file at a fixed address, so its hash pins the version
const DRAGON = {
    url: "https://static.poly.pizza/7523af18-fbad-4f98-a1e4-e88a8dacd4ff.glb",
    sha256: "0cd6af8839fb47442a7ecc5528391ec40513664913c20aedd65ede1295af9e20",
};

/** Dwarf clips the board plays; the Barbarian file carries them for all three dwarves (they share one skeleton). */
const DWARF_CLIPS = [
    "Idle",
    "Walking_A",
    "1H_Melee_Attack_Chop",
    "Dualwield_Melee_Attack_Chop",
    "2H_Ranged_Shoot",
    "Throw",
    "Block",
    "Hit_A",
    "Death_A",
    "Death_A_Pose",
    "Cheer",
    "2H_Melee_Idle",
    "2H_Ranged_Aiming",
    "Jump_Full_Short",
];
/** Meshes each character file contributes. The board assembles the dwarves from these parts. */
const CHARACTER_PARTS = {
    Barbarian: [
        "Barbarian_ArmLeft",
        "Barbarian_ArmRight",
        "Barbarian_Body",
        "Barbarian_Head",
        "Barbarian_LegLeft",
        "Barbarian_LegRight",
        "Barbarian_Cape",
        "Barbarian_Round_Shield",
        "1H_Axe",
        "1H_Axe_Offhand",
        "Barbarian_Hat",
    ],
    Knight: ["Knight_ArmLeft", "Knight_ArmRight", "Knight_Body", "Knight_LegLeft", "Knight_LegRight", "Knight_Helmet"],
    Rogue: ["2H_Crossbow"],
};
/** Hexagon pack pieces for the valley around the board, by folder. */
const SCENERY = {
    "tiles/base": ["hex_grass", "hex_water"],
    "decoration/nature": [
        "hills_A",
        "hills_A_trees",
        "hills_B_trees",
        "hills_C",
        "hills_C_trees",
        "mountain_A",
        "mountain_A_grass",
        "mountain_A_grass_trees",
        "mountain_B",
        "mountain_B_grass_trees",
        "mountain_C",
        "mountain_C_grass",
        "rock_single_A",
        "rock_single_B",
        "rock_single_C",
        "rock_single_D",
        "rock_single_E",
        "tree_single_A",
        "tree_single_B",
        "trees_A_medium",
        "trees_B_large",
        "trees_B_small",
    ],
};

async function download(url, sha256) {
    const name = createHash("sha256").update(url).digest("hex").slice(0, 16) + "-" + url.split("/").pop();
    const path = join(cache, name);
    const sum = (b) => createHash("sha256").update(b).digest("hex");
    if (existsSync(path) && (!sha256 || sum(readFileSync(path)) === sha256)) return readFileSync(path);
    console.log(`Downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (sha256 && sum(bytes) !== sha256) throw new Error(`${url}: SHA-256 mismatch`);
    writeFileSync(path, bytes);
    return bytes;
}

/** Reads a .gltf with its .bin and texture from the hexagon pack. */
async function readHexPiece(io, folder, name) {
    const base = `${HEXAGONS}/${folder}/`;
    const json = JSON.parse((await download(base + name + ".gltf")).toString("utf8"));
    const resources = {};
    for (const entry of [...(json.buffers || []), ...(json.images || [])]) {
        if (entry.uri) resources[entry.uri] = new Uint8Array(await download(base + entry.uri));
    }
    return io.readJSON({ json, resources });
}

async function compress(doc) {
    // resample drops keyframes that linear interpolation between their neighbours reproduces
    await doc.transform(resample(), prune(), dedup(), weld(), quantize(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
    return doc;
}

async function buildCharacter(io, name) {
    const doc = await io.readBinary(await download(`${ADVENTURERS}/${name}.glb`));
    const keep = new Set(CHARACTER_PARTS[name]);
    for (const node of doc.getRoot().listNodes()) {
        if (node.getMesh() && !keep.has(node.getName())) node.dispose();
    }
    for (const clip of doc.getRoot().listAnimations()) {
        if (name === "Barbarian" && DWARF_CLIPS.includes(clip.getName())) continue;
        // disposing the clip alone leaves its samplers holding the keyframe data
        clip.listSamplers().forEach((s) => s.dispose());
        clip.listChannels().forEach((c) => c.dispose());
        clip.dispose();
    }
    return io.writeBinary(await compress(doc));
}

async function buildDragon(io) {
    const doc = await io.readBinary(await download(DRAGON.url, DRAGON.sha256));
    return io.writeBinary(await compress(doc));
}

/** One file with every scenery piece as a top-level node named after the piece. */
async function buildScenery(io) {
    const doc = await io.readJSON({ json: { asset: { version: "2.0" } }, resources: {} });
    const scene = doc.createScene("scenery");
    for (const [folder, names] of Object.entries(SCENERY)) {
        for (const name of names) {
            const piece = await readHexPiece(io, folder, name);
            const map = mergeDocuments(doc, piece);
            for (const pieceScene of piece.getRoot().listScenes()) {
                const merged = map.get(pieceScene);
                const group = doc.createNode(name);
                for (const child of merged.listChildren()) group.addChild(child);
                scene.addChild(group);
                merged.dispose();
            }
        }
    }
    doc.getRoot().setDefaultScene(scene);
    await doc.transform(unpartition());
    return io.writeBinary(await compress(doc));
}

/** The compressed models as a JS module of base64 strings, cached until this file changes. */
async function assetModule() {
    const key = createHash("sha256").update(readFileSync(fileURLToPath(import.meta.url))).digest("hex").slice(0, 16);
    const path = join(cache, `assets-${key}.js`);
    if (existsSync(path)) return readFileSync(path, "utf8");
    await MeshoptEncoder.ready;
    const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({
        "meshopt.encoder": MeshoptEncoder,
    });
    const assets = {
        dragon: await buildDragon(io),
        barbarian: await buildCharacter(io, "Barbarian"),
        knight: await buildCharacter(io, "Knight"),
        rogue: await buildCharacter(io, "Rogue"),
        scenery: await buildScenery(io),
    };
    const packed = {};
    for (const [name, bytes] of Object.entries(assets)) {
        packed[name] = await gzipSmallest(bytes);
        console.log(`${name}.glb: ${(bytes.length / 1024).toFixed(0)} KB, gzipped ${(packed[name].length / 1024).toFixed(0)} KB`);
    }
    const code = Object.entries(packed)
        .map(([name, bytes]) => `export const ${name} = "${Buffer.from(bytes).toString("base64")}";`)
        .join("\n");
    writeFileSync(path, code);
    return code;
}

const models = await assetModule();
const options = {
    entryPoints: [join(here, "game.js")],
    bundle: true,
    write: false,
    format: "iife",
    // swc minifies the bundle in writeWidget
    minify: false,
    legalComments: "inline",
    target: "es2020",
    loader: { ".woff2": "dataurl", ".png": "dataurl", ".jpg": "dataurl", ".mp3": "dataurl", ".ogg": "dataurl" },
    plugins: [
        {
            name: "minify-svg",
            setup(b) {
                // 2 decimals is a hundredth of a unit in the icons' 512-unit view box
                b.onLoad({ filter: /\.svg$/ }, (args) => ({
                    contents: optimizeSvg(readFileSync(args.path, "utf8"), { multipass: true, floatPrecision: 2 }).data,
                    loader: "text",
                }));
            },
        },
        {
            name: "wyrm-assets",
            setup(b) {
                b.onResolve({ filter: /^wyrm-assets$/ }, () => ({ path: "wyrm-assets", namespace: "wyrm-assets" }));
                b.onLoad({ filter: /.*/, namespace: "wyrm-assets" }, () => ({ contents: models, loader: "js" }));
            },
        },
        {
            name: "write-widget",
            setup(b) {
                b.onEnd(async (result) => {
                    if (result.errors.length) return;
                    await writeWidget(result.outputFiles[0].text);
                });
            },
        },
    ],
};

/**
 * Puts the page, its styles and the script bundle together into widget.html.
 *
 * The page's markup and styles travel inside the packed script, which compresses them about
 * fivefold. The script adds them before its own code runs; until then the body is empty.
 */
async function writeWidget(bundle) {
    // url("font:<package path>") in the styles becomes the font file as a data URL
    const source = readFileSync(join(here, "style.css"), "utf8").replace(
        /url\("font:([^"]+)"\)/g,
        (_, path) => `url("data:font/woff2;base64,${readFileSync(join(root, "node_modules", path)).toString("base64")}")`,
    );
    const css = transformCss({ code: Buffer.from(source), filename: "style.css", minify: true }).code.toString();
    const page = minifyPage(readFileSync(join(here, "index.html"), "utf8"));

    let html;
    if (process.env.NOMINIFY) {
        if (bundle.includes("</script")) throw new Error("bundle contains </script");
        html = page.replace("<!-- build:style -->", () => `<style>${css}</style>`).replace("<!-- build:script -->", () => `<script>${bundle}</script>`);
    } else {
        const markup = page.match(/<body>([\s\S]*)<!-- build:script -->/)[1];
        const addPage =
            `document.body.insertAdjacentHTML("afterbegin",${JSON.stringify(markup)});` +
            `document.head.appendChild(Object.assign(document.createElement("style"),{textContent:${JSON.stringify(css)}}));`;
        const script = await packScript(await minifyScript(addPage + bundle));
        html = page.replace("<!-- build:style -->", "").replace(markup, "").replace("<!-- build:script -->", () => script);
    }

    writeFileSync(widgetFile, html);
    console.log(`widget.html: ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
}

/** Minifies the bundle with swc, which compresses a few per cent smaller than esbuild's minifier. */
async function minifyScript(code) {
    const result = await swcMinify(code, {
        ecma: 2020,
        compress: { passes: 3 },
        mangle: true,
        // keeps the licence notices for packScript to collect
        format: { comments: "some" },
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

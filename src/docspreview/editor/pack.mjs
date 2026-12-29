// Packs the ONLYOFFICE editors into plugins/es.victorewik.docspreview/editor.
// Only needed when IMAGE changes. usage, from the repo root:
//   pnpm pack:docspreview-editor
//
// They come from the ranuts/document image, which holds a build of them that
// converts documents in the browser. Its files are packed as they are.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { assetOf, isShippedFont, standIn } from "../src/packs.js";

/** Built from https://github.com/ranuts/document at commit f9ffc10a. */
const REPO = "ranuts/document";
const LAYER =
    "sha256:0e179b73673d20d4bc76a26c4c01920af2d90179333842eabac922e73d9a3f9b";
const LANGUAGES = /^(de|en|es|fr|ja|pt|pt-br|ru|uk|zh)(_desc)?\.json$/;

const here = dirname(fileURLToPath(import.meta.url));
const out = join(
    here,
    "..",
    "..",
    "..",
    "plugins",
    "es.victorewik.docspreview",
    "editor",
);

/** The unpacked image: DOCSPREVIEW_EDITOR if set, else downloaded. */
async function source() {
    if (process.env.DOCSPREVIEW_EDITOR) return process.env.DOCSPREVIEW_EDITOR;
    const auth = await fetch(
        `https://ghcr.io/token?scope=repository:${REPO}:pull`,
    );
    const { token } = await auth.json();
    const res = await fetch(`https://ghcr.io/v2/${REPO}/blobs/${LAYER}`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ghcr.io`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if ("sha256:" + createHash("sha256").update(bytes).digest("hex") !== LAYER)
        throw new Error("the layer's checksum is wrong");
    const dir = mkdtempSync(join(tmpdir(), "docspreview-editor-"));
    writeFileSync(join(dir, "layer.tgz"), bytes);
    execFileSync("tar", ["-xzf", "layer.tgz"], { cwd: dir });
    return join(dir, "public");
}

function wanted(path) {
    if (/^fonts\//.test(path)) return isShippedFont(path.slice(6));
    if (/\/(locale|formula-lang)\//.test(path))
        return LANGUAGES.test(path.split("/").pop());
    if (/^web-apps\/apps\/\w+editor\//.test(path))
        return (
            /^web-apps\/apps\/\w+editor\/main\//.test(path) &&
            !/\/index_\w+\.html$|\/resources\/help\//.test(path)
        );
    // No macros, spell checking, mail merge pages or desktop code.
    if (
        /^web-apps\/apps\/common\/(embed|index)|^web-apps\/apps\/api\/|^web-apps\/vendor\/monaco\//.test(
            path,
        )
    )
        return false;
    if (/^sdkjs\/common\/(Native|serviceworker|spell)\//.test(path))
        return false;
    if (standIn(path) !== path) return false;
    return /^(web-apps|sdkjs)\//.test(path);
}

const root = await source();
if (!existsSync(join(root, "sdkjs"))) throw new Error(`no editor in ${root}`);
const packs = new Map();
for (const entry of readdirSync(root, {
    recursive: true,
    withFileTypes: true,
})) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    const path = full.slice(root.length + 1).replaceAll("\\", "/");
    if (!wanted(path)) continue;
    let bytes = readFileSync(full);
    if (path.endsWith(".wasm.br")) bytes = gunzipSync(bytes); // gzip, whatever the name says
    const asset = assetOf(path);
    if (!packs.has(asset)) packs.set(asset, []);
    packs.get(asset).push([path, bytes]);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "fonts"), { recursive: true });
let total = 0;
for (const [asset, files] of packs) {
    let body;
    if (asset.startsWith("editor/fonts/")) body = files[0][1];
    else {
        // u32 length of the list, the list as JSON, then the files in its order
        files.sort((a, b) => (a[0] < b[0] ? -1 : 1));
        const list = Buffer.from(
            JSON.stringify(files.map(([p, b]) => [p, b.length])),
        );
        const size = Buffer.alloc(4);
        size.writeUInt32LE(list.length);
        body = Buffer.concat([size, list, ...files.map((f) => f[1])]);
    }
    const packed = gzipSync(body, { level: 9 });
    total += packed.length;
    writeFileSync(join(out, asset.slice("editor/".length)), packed);
    if (!asset.includes("/fonts"))
        console.log(
            `${asset}: ${files.length} files, ${(packed.length / 1e6).toFixed(1)} MB`,
        );
}
console.log(`${packs.size} assets, ${(total / 1e6).toFixed(0)} MB in all`);

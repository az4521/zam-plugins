// Builds the documents preview plugin into this repo, ready to commit and push:
//
//   plugins/es.victorewik.docspreview/manifest.json
//   plugins/es.victorewik.docspreview/main.js
//
// and the plugin's entry in index.json. usage, from the repo root:
//   pnpm build:docspreview

import { build } from "esbuild";
import { createHash } from "node:crypto";
import {
    copyFileSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");

const PLUGIN = {
    id: "es.victorewik.docspreview",
    name: "Documents preview",
    version: "1.1.0",
    description:
        "Cards and preview for PDF, Office, LibreOffice, and text files.",
    author: "victorewik",
};
/** widget-runner.html, the page the editor runs in. */
const MIN_APP_VERSION = "1.69.10";
const out = join(root, "plugins", PLUGIN.id);

const writeJson = (path, value, indent) =>
    writeFileSync(path, JSON.stringify(value, null, indent) + "\n");

// editor/ is written by editor/pack.mjs and stays as it is.
for (const name of readdirSync(out))
    if (name !== "editor") rmSync(join(out, name), { recursive: true });

// The script for the editor's frame goes into main.js as text.
const frame = await build({
    entryPoints: [join(here, "editor/frame/index.js")],
    bundle: true,
    minify: true,
    write: false,
    format: "iife",
    target: "es2022",
    logLevel: "warning",
});
const editorFrame = {
    name: "editor-frame",
    setup(b) {
        b.onResolve({ filter: /^editor-frame$/ }, (args) => ({
            path: args.path,
            namespace: "editor-frame",
        }));
        b.onLoad({ filter: /.*/, namespace: "editor-frame" }, () => ({
            contents: frame.outputFiles[0].text,
            loader: "text",
        }));
    },
};

await build({
    entryPoints: [join(here, "src/main.js")],
    plugins: [editorFrame],
    outfile: join(out, "main.js"),
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2020",
    legalComments: "inline",
    logLevel: "warning",
});
for (const file of ["README.md", "LICENSES.md"])
    copyFileSync(join(here, file), join(out, file));
for (const file of ["LICENSE", "NOTICE", "FONTS.md"])
    copyFileSync(join(here, "editor/vendor", file), join(out, "editor", file));

const assets = readdirSync(join(out, "editor"), { recursive: true })
    .map((file) => "editor/" + file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith(".gz"))
    .sort()
    .map((path) => {
        const bytes = readFileSync(join(out, path));
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        return { path, size: bytes.length, sha256 };
    });

writeJson(
    join(out, "manifest.json"),
    {
        ...PLUGIN,
        entry: "main.js",
        minAppVersion: MIN_APP_VERSION,
        capabilities: ["ui", "messages:read", "messages:send", "rooms:read"],
        assets,
    },
    2,
);

// this plugin's entry in the repo's index, the others left as they are
const indexPath = join(root, "index.json");
const index = JSON.parse(readFileSync(indexPath, "utf8"));
const entry = { ...PLUGIN, path: `plugins/${PLUGIN.id}` };
const position = index.plugins.findIndex((plugin) => plugin.id === PLUGIN.id);
if (position >= 0) index.plugins[position] = entry;
else index.plugins.push(entry);
writeJson(indexPath, index, 4);

console.log(
    `Built ${PLUGIN.id} ${PLUGIN.version} (min app ${MIN_APP_VERSION})`,
);

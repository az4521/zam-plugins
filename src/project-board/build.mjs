// Builds widgets/com.zam.project-board/ from the sources in this folder:
//   node src/project-board/build.mjs
// widget.html is one self-contained file: the manifest, the stylesheet, the markup, the shared
// ZAM WIDGET API CLIENT block (copied byte-identical from daily-word) and main.js with core.js and
// sync.js bundled in. Also writes preview.html and icon.png (256x256).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const src = here;
const outDir = join(root, "widgets", "com.zam.project-board");
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

// The shared client block, copied from the reference widget so it stays identical.
const ref = read(join(root, "widgets", "com.zam.daily-word", "widget.html"));
function clientBlock(html) {
    const i = html.indexOf("ZAM WIDGET API CLIENT - identical");
    if (i < 0) throw new Error("ZAM WIDGET API CLIENT marker not found");
    const start = html.lastIndexOf("/*", i);
    const end = html.indexOf("*/", html.indexOf("END ZAM WIDGET API CLIENT")) + 2;
    if (start < 0 || end < 2) throw new Error("client block bounds not found");
    return html.slice(start, end).trim();
}
const client = clientBlock(ref);

const manifest = JSON.parse(read(join(src, "manifest.json")));
if (manifest.id !== "com.zam.project-board") throw new Error("manifest id must be com.zam.project-board");
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) throw new Error("manifest version must be x.y.z");

const result = await build({
    entryPoints: [join(src, "main.js")],
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2020",
    write: false,
    legalComments: "none",
    charset: "ascii",
});
let bundle = result.outputFiles[0].text;
// keep the bundle from closing the script element early
bundle = bundle.replace(/<\/script/gi, () => "<\\/script");

const css = read(join(src, "style.css")).trimEnd();
const bodyRaw = read(join(src, "body.html"));
const body = bodyRaw.replace(/^\s*<body>\s*/, "").replace(/\s*<\/body>\s*$/, "");

const head = [
    "<!doctype html>",
    '<html lang="en" data-theme="light">',
    "    <head>",
    '        <meta charset="utf-8" />',
    '        <meta name="viewport" content="width=device-width, initial-scale=1" />',
    "        <title>Project Board</title>",
    '        <script type="application/json" id="zam-widget">',
    JSON.stringify(manifest, null, 4)
        .split("\n")
        .map((l) => "            " + l)
        .join("\n"),
    "        </script>",
    "        <style>",
    css,
    "        </style>",
    "    </head>",
].join("\n");

const html = [
    head,
    body,
    "        <script>",
    client,
    "        </script>",
    "        <script>",
    bundle,
    "        </script>",
    "    </body>",
    "</html>",
    "",
].join("\n");

if (html.includes("\u2014")) throw new Error("em dash (U+2014) found in the widget");
if (/\r/.test(html)) throw new Error("CR found in the widget; LF only");

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "widget.html"), html);
copyFileSync(join(src, "preview.html"), join(outDir, "preview.html"));
await sharp(join(src, "icon.svg")).resize(256, 256).png().toFile(join(outDir, "icon.png"));
console.log("widget.html", html.length, "bytes");

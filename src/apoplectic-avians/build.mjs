// Builds widgets/com.zam.apoplectic-avians/ from the sources in this folder:
//   node src/apoplectic-avians/build.mjs
// widget.html is one self-contained file: the manifest, the stylesheet, the markup, the shared
// SOUND EFFECTS and ZAM WIDGET API CLIENT blocks (copied byte-identical from daily-word), and
// main.js with planck bundled in. Also writes preview.html and icon.png (256x256).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const src = here;
const outDir = join(root, "widgets", "com.zam.apoplectic-avians");
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

// Shared blocks, copied from the reference widget so they stay identical.
const ref = read(join(root, "widgets", "com.zam.daily-word", "widget.html"));

function sfxBlock(html) {
    const i = html.indexOf("SOUND EFFECTS - identical");
    if (i < 0) throw new Error("SOUND EFFECTS marker not found");
    const start = html.lastIndexOf("<script>", i) + "<script>".length;
    const end = html.indexOf("</script>", i);
    return html.slice(start, end).trim();
}
function clientBlock(html) {
    const i = html.indexOf("ZAM WIDGET API CLIENT - identical");
    if (i < 0) throw new Error("ZAM WIDGET API CLIENT marker not found");
    const start = html.lastIndexOf("/*", i);
    const end = html.indexOf("*/", html.indexOf("END ZAM WIDGET API CLIENT")) + 2;
    if (start < 0 || end < 2) throw new Error("client block bounds not found");
    return html.slice(start, end).trim();
}
const sfx = sfxBlock(ref);
const client = clientBlock(ref);

// Manifest: format check and a strict version.
const manifest = JSON.parse(read(join(src, "manifest.json")));
if (manifest.id !== "com.zam.apoplectic-avians") throw new Error("manifest id must be com.zam.apoplectic-avians");
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) throw new Error("manifest version must be x.y.z");

// planck is MIT licensed: keep its notice in the bundle.
const planckLicense = read(join(root, "node_modules", "planck", "LICENSE.txt")).trim();
const notice = "/*\n * planck.js (bundled)\n" + planckLicense.split("\n").map((l) => " * " + l).join("\n") + "\n */\n";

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
// keep the bundle from closing the script element early, and keep "$" replacements literal
bundle = bundle.replace(/<\/script/gi, () => "<\\/script");
bundle = notice + bundle;

const css = read(join(src, "style.css")).trimEnd();
const bodyRaw = read(join(src, "body.html"));
const body = bodyRaw.replace(/^\s*<body>\s*/, "").replace(/\s*<\/body>\s*$/, "");

const head = [
    "<!doctype html>",
    '<html lang="en" data-theme="light">',
    "    <head>",
    '        <meta charset="utf-8" />',
    '        <meta name="viewport" content="width=device-width, initial-scale=1" />',
    "        <title>Apoplectic Avians</title>",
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
    "    <body>",
    "        <script>",
    sfx,
    "        </script>",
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

// Bakes the pictures of the flat board (board2d.js) from the 3D board of the built widget: the
// empty valley, a sheet of poses for each figure, and the card pictures.
//
//   pnpm flat:wyrm-hunt                  every picture
//   pnpm flat:wyrm-hunt dragon dwarves   only these (valley, dragon, dwarves, cards)
//
// WYRM_GPU=1 draws on the graphics card (see ../browser.mjs). How the pictures are coded is in encode.mjs.
//
// The widget must be built first, and again afterwards to take in the new pictures. Labelled
// copies of the figures' sheets go to _artifacts/flat/, to look them over, with the pictures as
// PNGs in _artifacts/flat/lossless/, to compare the AVIFs with.
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "../browser.mjs";
import { DESKTOP, DRAGON, DRAGON_HAND, openScene, root, serveWidget } from "../jig.mjs";
import { writeAvif } from "./encode.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const previewDir = join(root, "_artifacts", "flat");
/** What it can take, always in this order, whatever the order on the command line: a figure's sheet hides the valley from what comes after it. */
const GROUPS = ["valley", "dragon", "dwarves", "cards"];

/** Takes the pictures in the widget's page (see bake-page.js). */
async function takePictures(groups) {
    const script = await build({ entryPoints: [join(here, "bake-page.js")], bundle: true, write: false, format: "iife" });
    const { url, close } = await serveWidget();
    const browser = await launchBrowser();
    try {
        const scene = { device: { ...DESKTOP, deviceScaleFactor: 1 }, side: DRAGON, hand: DRAGON_HAND };
        const { page } = await openScene(browser, url, scene, "flat");
        await page.addScriptTag({ content: script.outputFiles[0].text });
        return await page.evaluate((names) => window.bakePictures(names), groups);
    } finally {
        await browser.close();
        close();
    }
}

const bytesOf = (dataUrl) => Buffer.from(dataUrl.split(",")[1], "base64");

function writePngs(folder, pictures) {
    mkdirSync(folder, { recursive: true });
    for (const [name, dataUrl] of Object.entries(pictures)) writeFileSync(join(folder, `${name}.png`), bytesOf(dataUrl));
    console.log(folder);
}

/** Writes the pictures for the widget, several at a time. */
async function writeAvifs(folder, pictures) {
    const write = async ([name, dataUrl]) => {
        const file = join(folder, `${name}.avif`);
        const size = await writeAvif(name, bytesOf(dataUrl), file);
        console.log(`${file}: ${(size / 1024).toFixed(1)} KB`);
    };
    await Promise.all(Object.entries(pictures).map(write));
}

const wanted = process.argv.slice(2);
for (const name of wanted) if (!GROUPS.includes(name)) throw new Error(`no pictures named ${name}; there are ${GROUPS.join(", ")}`);
const { pictures, previews, cutOff } = await takePictures(GROUPS.filter((name) => !wanted.length || wanted.includes(name)));
writePngs(previewDir, previews);
writePngs(join(previewDir, "lossless"), pictures);
if (cutOff.length) throw new Error(`these poses are cut off by their cell's edge; change the sheet's halfSize or lift in camera.js:\n  ${cutOff.join("\n  ")}`);
await writeAvifs(here, pictures);

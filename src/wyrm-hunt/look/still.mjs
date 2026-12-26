// The built widget's game standing still: the usual scene on each device and in each theme, stopped at
// the same moment every time. env TIDE=<-1 to 1> has the world show that the dwarves or the dragon are ahead by that much,
// and PROGRESS=<0 to 1> how far the game has come then (0.5 without it): TIDE=-1 PROGRESS=1 is the morning after the dwarves' victory.
import { build } from "esbuild";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESKTOP, DRAGON, DRAGON_HAND, PHONE, openScene, serveWidget } from "../jig.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const DEVICES = { desktop: DESKTOP, phone: PHONE };
/** A small screen with few pixels, on which a figure stands out less than on the others: `measure` looks at it too. */
const LAPTOP = { viewport: { width: 1366, height: 650 }, deviceScaleFactor: 1 };
const THEMES = ["dark", "light"];

/** Opens the game's usual scene and stops it at a fixed moment (see board-page.js); returns its page. */
async function openStill(browser, url, device, theme) {
    const { page } = await openScene(browser, url, { device: { ...DEVICES, laptop: LAPTOP }[device], theme, side: DRAGON, hand: DRAGON_HAND }, `${device} ${theme}`);
    const script = await build({ entryPoints: [join(here, "board-page.js")], bundle: true, write: false, format: "iife" });
    await page.addScriptTag({ content: script.outputFiles[0].text });
    // the pointer rests off the cards
    await page.mouse.move(5, 5);
    if (process.env.TIDE) await page.evaluate(([tide, progress]) => window.look.world(window.wyrmBoard, tide, progress), [Number(process.env.TIDE), Number(process.env.PROGRESS ?? 0.5)]);
    else await page.evaluate(() => window.look.settle(window.wyrmBoard));
    return page;
}

/** Runs `visit(page, device, theme)` on the still game for each of `devices` and `themes`, one after another. */
export async function eachStill(browser, visit, themes = THEMES, devices = Object.keys(DEVICES)) {
    const { url, close } = await serveWidget();
    try {
        for (const device of devices)
            for (const theme of themes) {
                const page = await openStill(browser, url, device, theme);
                await visit(page, device, theme);
                await page.context().close();
            }
    } finally {
        close();
    }
}

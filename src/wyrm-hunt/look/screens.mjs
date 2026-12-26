// The game at every size it has to serve, in every moment in which the player looks for something or has to tap
// something (SIZES and MOMENTS in jig.mjs), on both boards: the pictures, and the walk over all of them that
// reach.mjs and taps.mjs share.
//
// env SIZES=600x600,360x640   only these sizes,
//     MOMENTS=option,hits2    only these moments,
//     BOARD_KIND=flat or 3d   only this board,
//     THEME=light             the light theme instead of the dark one.
//
// The committed widget can be older than the sources, so without WIDGET_FILE a widget of 1.24 or before fails: it was
// not built.
import { build } from "esbuild";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DRAGON, DRAGON_HAND, DWARVES, DWARF_HAND, MOMENTS, SIZES, deviceOf, openScene, serveWidget, setDrawing, stageMoment } from "../jig.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const SIDE_NAME = { [DRAGON]: "dragon", [DWARVES]: "dwarves" };
/** So many pages are open at once. */
const PAGES = 12;

/** Fails when the page shows the committed widget of 1.24 or before instead of one built from these sources, unless WIDGET_FILE asks for it. */
async function checkIsBuilt(page) {
    if (process.env.WIDGET_FILE || (await page.evaluate(() => !!window.wyrm.whyNot))) return;
    throw new Error("build the widget first (pnpm build:wyrm-hunt): this one is of 1.24 or before");
}

/** What the variable `name` of the environment picks from `all`; everything without it. */
function wantedOf(name, all) {
    const wanted = process.env[name]?.split(",").map((part) => part.trim());
    const unknown = (wanted || []).filter((part) => !all.includes(part));
    if (unknown.length) throw new Error(`${name}: no ${unknown.join(", ")}; there are ${all.join(", ")}`);
    return all.filter((part) => !wanted || wanted.includes(part));
}

export const sizes = () => wantedOf("SIZES", SIZES);
export const boards = () => wantedOf("BOARD_KIND", ["3d", "flat"]);
const everyMoment = [...new Set([DRAGON, DWARVES].flatMap((side) => Object.keys(MOMENTS[side])))];
/** The names of the wanted moments of `side`. */
export const momentsOf = (side) => {
    const wanted = wantedOf("MOMENTS", everyMoment);
    return Object.keys(MOMENTS[side]).filter((name) => wanted.includes(name));
};

/** The script look/`file`, ready to run in the widget's page. */
export async function pageScript(file) {
    const { outputFiles } = await build({ entryPoints: [join(here, file)], bundle: true, write: false, format: "iife", minify: true });
    return outputFiles[0].text;
}

/**
 * Opens a practice game on every wanted board, size and side, several at once, and calls
 * `visit(page, { board, size, side, at, onFault })` in each; `at` names it, and `onFault(fault)` takes what went wrong
 * (see faults.mjs). `script` runs in each page first. The boards don't draw until they are told to (setDrawing). Returns the faults, those of the page itself among them, always in the same order.
 */
export async function eachScreen(browser, visit, script) {
    const { url, close } = await serveWidget();
    const screens = boards().flatMap((board) => sizes().flatMap((size) => [DRAGON, DWARVES].filter((side) => momentsOf(side).length).map((side) => ({ board, size, side }))));
    const faults = screens.map(() => []);
    let next = 0;
    const work = async () => {
        while (next < screens.length) {
            const n = next++;
            const { board, size, side } = screens[n];
            const at = `${board} ${size} ${SIDE_NAME[side]}`;
            const onFault = (fault) => faults[n].push(fault);
            const onError = (text) => onFault({ at, what: "error in the page", detail: text, isBroken: true });
            const { context, page } = await openScene(browser, url, { device: deviceOf(size), theme: process.env.THEME, board, side, hand: side === DRAGON ? DRAGON_HAND : DWARF_HAND, onError }, at);
            await checkIsBuilt(page);
            await setDrawing(page, false);
            if (script) await page.addScriptTag({ content: script });
            // the pointer rests off the cards
            await page.mouse.move(1, 1);
            await visit(page, { board, size, side, at, onFault });
            await context.close();
        }
    };
    try {
        await Promise.all(Array.from({ length: PAGES }, work));
    } finally {
        close();
    }
    return faults.flat();
}

/** Stages every wanted moment on every screen and calls `visit(page, { board, size, side, moment, at, onFault })` in it. */
export const eachMoment = (browser, visit, script) => {
    const stageAll = async (page, screen) => {
        for (const moment of momentsOf(screen.side)) {
            const at = `${screen.at} ${moment}`;
            try {
                await stageMoment(page, screen.side, MOMENTS[screen.side][moment]);
                await visit(page, { ...screen, moment, at });
            } catch (e) {
                screen.onFault({ at, what: "the moment can't be staged or measured", detail: e.message.split("\n")[0], isBroken: true });
            }
        }
    };
    return eachScreen(browser, stageAll, script);
};

export async function screens(browser, out) {
    const faults = await eachMoment(browser, async (page, { board, size, side, moment }) => {
        const file = join(out, `${board}-${size}-${SIDE_NAME[side]}-${moment}.jpg`);
        await setDrawing(page, true);
        await page.screenshot({ path: file, scale: "css", quality: 88 });
        await setDrawing(page, false);
        console.log(file);
    });
    for (const { at, what, detail } of faults) console.error(`FAIL  ${at}: ${what}: ${detail}`);
    if (faults.length) process.exitCode = 1;
}

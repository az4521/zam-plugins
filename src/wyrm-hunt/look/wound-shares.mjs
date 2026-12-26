// How clearly wounds show from the game's camera: which share of a figure's pixels they change, for
// `look.mjs wounds`. board-page.js draws and counts; here is what is measured and how much is enough.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

/** What is measured of each part: whose it is, and what he looks like from unhurt to out (the dragon's wounds by area, a dwarf's health). */
const PARTS = {
    armour: { figure: "Dragon", states: [[0, 0, 0, 0], [1, 0, 0, 0], [2, 0, 0, 0], [3, 0, 0, 0], [4, 0, 0, 0]] },
    flight: { figure: "Dragon", states: [[0, 0, 0, 0], [0, 1, 0, 0], [0, 2, 0, 0]] },
    fire: { figure: "Dragon", states: [[0, 0, 0, 0], [0, 0, 1, 0], [0, 0, 2, 0]] },
    move: { figure: "Dragon", states: [[0, 0, 0, 0], [0, 0, 0, 1], [0, 0, 0, 2], [0, 0, 0, 3]] },
    archer: { figure: "Archer", states: [5, 2, 1] },
    warden: { figure: "Warden", states: [6, 2, 1] },
    netter: { figure: "Netter", states: [4, 2, 1] },
};
/** At least this many percent of the figure's pixels must differ from unhurt: by part, then by the side the player sees, for each state after unhurt. */
const ENOUGH = {
    flight: { front: [2, 4] },
    fire: { back: [1.5] },
    move: { back: [1.5] },
    warden: { front: [6], side: [6], "other side": [6], back: [6] },
};
/** A hurt dwarf must stand out from the ground as an unhurt one does: at least this much lighter (luma, of 100). */
const CLEAR_DIFFERENCE = 15;

/**
 * Measures the still game on `page` (see still.mjs), saves a picture of every part in `out`, with a row per side
 * and unhurt at the left, and returns the shares and how the hurt dwarves stand out from the ground. The command fails when something is too faint.
 */
export async function woundShares(page, out, screen) {
    const all = {};
    for (const [part, { figure, states }] of Object.entries(PARTS)) {
        const { picture, sides } = await page.evaluate(([figure, states]) => window.look.woundRows(window.wyrmBoard, figure, states), [figure, states]);
        const file = join(out, `rows-${part}-${screen.replace(" ", "-")}.png`);
        writeFileSync(file, Buffer.from(picture.slice(picture.indexOf(",") + 1), "base64"));
        console.log(file);
        all[part] = sides;
        for (const [side, { unhurt }] of Object.entries(sides)) {
            const enough = ENOUGH[part]?.[side] ?? [];
            const faint = !enough.every((least, k) => unhurt[k] >= least);
            if (faint) process.exitCode = 1;
            console.log(`  ${part}, ${side}, ${screen}: ${unhurt.join("%, ")}% changed${enough.length ? ` (at least ${enough.join("%, ")}%)` : ""}${faint ? ", TOO FAINT" : ""}`);
        }
    }
    const luma = {};
    for (const hp of [2, 1]) {
        luma[`${hp} left`] = await page.evaluate((hp) => window.look.hurtLuma(window.wyrmBoard, hp), hp);
        const parts = Object.entries(luma[`${hp} left`]).map(([name, { difference }]) => {
            const clear = difference >= CLEAR_DIFFERENCE;
            if (!clear) process.exitCode = 1;
            return `${name} +${difference}${clear ? "" : ", UNCLEAR"}`;
        });
        console.log(`  luma with ${hp} left, ${screen}: ${parts.join(", ")}`);
    }
    return { shares: all, luma };
}

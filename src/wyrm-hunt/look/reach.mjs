// Whether the player can see and tap everything at every size (see screens.mjs for the sizes, the moments and
// how to pick some): what covers each hex, figure, button and readout, and how large the smallest ones are.
//
// A hex counts as covered from 2% of its area on. It is told apart who takes a tap there, and what the player sees
// there: a part of the interface can hide a hex and still let taps through. reach.json has it for every single hex,
// figure and button.
//
// Which controls have to be there in a moment is in its `needs` in jig.mjs. One that is missing fails in any case, also
// when it was missing in BASE.
import { CONTROLS, DRAGON, DWARVES, MOMENTS } from "../jig.mjs";
import { faultsIn, reportFaults } from "./faults.mjs";
import { SIDE_NAME, boards, eachMoment, momentsOf, pageScript, sizes } from "./screens.mjs";

/** From this share on a hex counts as covered. */
const COVERED = 0.02;
/** A figure that takes a tap may be covered by this much: its head can rise above the board's own area. */
const COVERED_FIGURE = 0.1;
/** The least share of a target hex on which a tap has to pick it, and not a figure that stands in front of it. */
const OWN = 0.5;
/** The kinds of buttons of which a screen has several, told apart by what is written on them. */
const NAMED = new Set(["button", "round button", "wound row", "option square"]);
/** The smallest thing a finger finds, in px, and the share of a button or readout that has to be free. */
const FINGER = 44;
const FREE = 0.9;

const percent = (share) => Math.round(share * 100) + "%";
const isCovered = ({ share }) => share > COVERED;
/** What covers a place, the largest part first. */
const covers = ({ by }) =>
    Object.entries(by)
        .sort((a, b) => b[1] - a[1])
        .map(([name, share]) => `${name} ${percent(share)}`)
        .join(", ");

/** The readouts that need not be there in a moment: before the first turn, and once the game is over. */
const BEFORE = ["the action orbs", "the hand count"];
const AFTER = [...BEFORE, "the deck's count"];
const ABSENT = { hands: BEFORE, placing: BEFORE, placed: BEFORE, "tip-hands": BEFORE, "tip-new-hand": BEFORE, "tip-placed": BEFORE, "dragon-wins": AFTER, "dwarves-win": AFTER, "time-out": AFTER };

/** What is wrong in one moment of `side`, as faults (see faults.mjs). */
function faultsOf(at, side, moment, { hexes, figures, buttons, controls, readouts, words, smallestHex }) {
    const faults = [];
    const fault = (what, detail, amount, kind) => faults.push({ at, what, detail, amount, kind });
    // broken, not only wrong: what is not there can't be measured, and an earlier run does not excuse it
    const isGone = (name, detail) => faults.push({ at, what: `${name} is missing`, detail, isBroken: true });
    for (const [kind, least] of Object.entries(MOMENTS[side][moment].needs)) {
        if (!(kind in controls)) isGone(kind, "CONTROLS in jig.mjs does not have it");
        else if (controls[kind] < least) isGone(kind, `${controls[kind]} of ${least}`);
    }
    /** Which share of a finger's width is missing. */
    const missing = (...sizes) => (FINGER - Math.min(...sizes)) / FINGER;
    for (const { hex, takesTap, tap, eye, own } of hexes) {
        if (isCovered(tap)) fault(`hex ${hex} can't be tapped everywhere`, covers(tap), tap.share, "a hex can't be tapped everywhere");
        else if (isCovered(eye)) fault(`hex ${hex} is hidden`, covers(eye), eye.share, "a hex is hidden");
        if (takesTap && !isCovered(tap) && own < OWN) fault(`a tap on target ${hex} mostly picks something else`, percent(own), 1 - own, "a tap on a target picks something else");
    }
    if (missing(...smallestHex) > 0) fault(`a hex is smaller than ${FINGER} px`, smallestHex.map(Math.round).join("x"), missing(...smallestHex));
    for (const { name, takesTap, tap } of figures) if (takesTap && tap.share > COVERED_FIGURE) fault(`the ${name} can't be tapped everywhere`, covers(tap), tap.share);
    // the cards of a hand lie over each other on purpose
    for (const { kind, name, width, height, free } of buttons.filter((b) => b.kind !== "card")) {
        // the texts of the others change with the game: how many cards are left, the last move
        const which = NAMED.has(kind) ? `${kind} "${name}"` : kind;
        if (missing(width, height) > 0) fault(`${which} is smaller than ${FINGER} px`, `${width}x${height}`, missing(width, height), `${kind} smaller than ${FINGER} px`);
        if (free < FREE) fault(`${which} is not free`, percent(free), 1 - free, `${kind} not free`);
    }
    for (const { name, free } of readouts) {
        if (free === null) {
            if (!ABSENT[moment]?.includes(name)) isGone(name, "");
        } else if (free < FREE) fault(`${name} can't be seen`, percent(free), 1 - free);
    }
    if (words < FREE) fault("the words in the rail can't be read", percent(words), 1 - words);
    return faults;
}

const table = (rows) => rows.map((row) => `| ${row.join(" | ")} |`).join("\n");

/** Hexes covered per moment and size: those whose taps something else takes / those the player does not see whole. */
function printCoverage(board, found) {
    const cell = (at) => {
        const hexes = found[at]?.hexes;
        if (!hexes) return "-";
        const targets = hexes.filter((h) => h.takesTap && isCovered(h.tap)).length;
        return `${hexes.filter((h) => isCovered(h.tap)).length} / ${hexes.filter((h) => isCovered(h.eye)).length}${targets ? ` (${targets} targets)` : ""}`;
    };
    const rows = [DRAGON, DWARVES].flatMap((side) => momentsOf(side).map((moment) => [`${SIDE_NAME[side]} ${moment}`, ...sizes().map((size) => cell(`${board} ${size} ${SIDE_NAME[side]} ${moment}`))]));
    console.log(`\nhexes covered, ${board} board (taps taken / hidden to the eye, of 19)\n${table([["moment", ...sizes()], ...rows])}`);
}

const KINDS = ["option square", "button", "Fury button", "round button", "attack slip", "wound row", "deck"];
/** The board, and the smallest width and height of each kind of button in any moment, with the share of it that is free at worst. */
function printSizes(board, found) {
    const rows = sizes().map((size) => {
        const moments = Object.entries(found).filter(([at]) => at.startsWith(`${board} ${size} `)).map(([, moment]) => moment);
        if (!moments.length) return [size];
        const buttons = moments.flatMap((moment) => moment.buttons);
        const least = (list, key) => Math.min(...list.map((b) => b[key]));
        const ofKind = (kind) => {
            const list = buttons.filter((b) => b.kind === kind);
            return list.length ? `${least(list, "width")}x${least(list, "height")}, ${percent(least(list, "free"))}` : "-";
        };
        const strips = buttons.filter((b) => b.kind === "card" && b.strip > 0);
        return [size, moments[0].board.join("x"), moments[0].smallestHex.map(Math.round).join("x"), strips.length ? least(strips, "strip") : "-", ...KINDS.map(ofKind)];
    });
    console.log(`\nsizes in px, ${board} board (of a card its widest free strip; of the rest also the free share)\n${table([["size", "board", "smallest hex", "card", ...KINDS], ...rows])}`);
}

export async function reach(browser, out, base) {
    const known = faultsIn(base, "reach");
    const script = await pageScript("reach-page.js");
    const found = {};
    const visit = async (page, { at, side, moment, onFault }) => {
        found[at] = await page.evaluate((controls) => window.reach(controls), CONTROLS);
        faultsOf(at, side, moment, found[at]).forEach(onFault);
    };
    const faults = await eachMoment(browser, visit, script);
    for (const board of boards()) {
        printCoverage(board, found);
        printSizes(board, found);
    }
    console.log();
    reportFaults(out, "reach", { found, faults }, known);
}

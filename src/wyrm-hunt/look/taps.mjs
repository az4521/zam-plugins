// Whether the game answers every tap that does nothing: the taps a player makes by mistake, made for real at every
// size (see screens.mjs for the sizes, the moments and how to pick some), each with what the game says to it.
//
// An answer is a text that appears on the screen within a moment of the tap: the sentence in the rail (.notice), or
// any element with the attribute data-answer, which is also how a card or figure that lights up as an answer says so.
// It counts only while the player can read it (see taps-page.js).
// A tap on a hex, or on a figure while a card is picked, needs its answer where the player looks: at most NEAR px away.
import { DRAGON, DWARVES, MOMENTS, PIECES, cardIds, deviceOf, stageMoment } from "../jig.mjs";
import { faultsIn, reportFaults } from "./faults.mjs";
import { SIDE_NAME, eachScreen, momentsOf, pageScript } from "./screens.mjs";

/** How long after a tap its answer may take to appear, in ms. */
const ANSWERS_WITHIN = 350;
/** How far from the tap the answer to a tap on the board may stand, in px. */
const NEAR = 120;

const hex = (q, r) => ({ hex: [q, r] });
const card = (spec) => ({ card: spec });
const element = (selector) => ({ element: selector });

/** Nobody stands next to the dragon or in line with it. */
const FAR = { dragon: [0, 0], dwarves: [[-2, 1], [-1, 2], [2, -1]] };
/** The Warden stands between the Archer and the dragon. */
const SHADED = { dragon: [0, 0], dwarves: [[0, 2], [0, 1], [2, -1]] };
/** The Archer and the Warden are in line with the dragon, the Netter is not. */
const TWO_LINES = { dragon: [0, 0], dwarves: [[0, -2], [0, 1], [2, -1]] };
const BITTEN = { dragon: [0, 0], dwarves: [[-1, 0], [0, 1], [2, -1]] };

/**
 * The taps by side: the moment (of MOMENTS in jig.mjs) they are made in, what is tapped by mistake, the tap itself,
 * and what differs from the moment.
 */
const TAPS = {
    [DRAGON]: [
        ["hands", "a card", card("fire 2")],
        ["hands", "a hex", hex(1, 0)],
        ["ready", "an empty hex", hex(1, 0)],
        ["ready", "the own dragon", hex(0, 0)],
        ["ready", "a dwarf next to the dragon", hex(0, 1)],
        ["ready", "a dwarf out of reach", hex(-2, 1), { pieces: FAR }],
        ["ready", "the timer", element(".fuse")],
        ["ready", "the orbs", element(".actions")],
        ["ready", "the hand count", element(".hand-count")],
        ["ready", "the Flight row", element(".ledger.dragon .lrow:nth-of-type(4)")],
        ["ready", "the Warden's row", element(".ledger.dwarves .lrow:nth-of-type(4)")],
        ["ready", "the dragon's health", element(".ledger.dragon .ledger-head")],
        ["ready", "Flight, wings full", card("flight"), { wounds: [4, 2, 0, 0] }],
        ["ready", "Move, legs full", card("move 2"), { hand: ["move 2"], wounds: [4, 0, 0, 3] }],
        ["ready", "Fire, throat full", card("fire 2"), { wounds: [4, 0, 2, 0] }],
        ["ready", "Fire, nobody in line", card("fire 2"), { pieces: FAR }],
        ["ready", "Bite, nobody next to it", card("bite 3"), { pieces: FAR }],
        ["ready", "Guard as an action", card("guard")],
        ["ready", "Bite or Move, nobody next to it (goes on as Move)", card("bite 2/move 2"), { pieces: FAR }],
        ["ready", "the empty deck", element(".deck"), { noDeck: true }],
        ["netted", "Flight", card("flight")],
        ["netted", "Move", card("move 2"), { hand: ["move 2"] }],
        ["netted", "Bite or Move (goes on as Bite)", card("bite 2/move 2")],
        ["netted", "Break free, one action used", element(".rail .btn.primary"), { rules: { actionsUsed: 1 } }],
        ["target", "Flight to a taken hex", hex(0, 1)],
        ["target", "Move to a hex out of reach", hex(2, 0), { hand: ["move 1/guard"], cards: ["move 1/guard"] }],
        ["target", "Bite at a dwarf too far away", hex(2, -1), { pieces: BITTEN, cards: ["bite 3"] }],
        ["fire", "a hex with nobody in that line", hex(-1, 0), { pieces: TWO_LINES }],
        ["fire", "a dwarf out of line", hex(2, -1), { pieces: TWO_LINES }],
        ["option", "a dwarf neither use can reach", hex(-2, 2)],
        ["hits2", "a card without a Guard", card("fire 2")],
        ["hits2", "a dwarf, who is not hit", hex(0, 1)],
        ["hits2", "the deck", element(".deck")],
        ["hits2-helpless", "the hit", element(".hit"), { hand: ["fire 2", "flight"] }],
        ["hits2-blocked", "a second hit with one Guard", element(".hit:not(.blocked)"), { hand: ["guard", "flight"] }],
        ["discard", "one card too many", card("fire 2"), { hand: [...MOMENTS[DRAGON].ready.hand, "move 2"], rules: { needDiscard: 1 } }],
        ["discard", "Discard with too few cards", element(".rail .btn.primary"), { cards: [] }],
        ["discard", "the deck", element(".deck"), { cards: [] }],
        ["tip-turn", "an empty hex, with a tip open", hex(1, 0)],
        ["tip-turn", "a greyed card, with a tip open", card("guard")],
        ["tip-net", "Flight, with a tip open", card("flight")],
        ["tip-attack", "a card that can't block, with a tip open", card("fire 2")],
        ["waiting", "a card", card("fire 2")],
        ["waiting", "a hex", hex(1, 0)],
        ["waiting", "the deck", element(".deck")],
    ],
    [DWARVES]: [
        ["placing", "a hex next to the dragon", hex(1, 0)],
        ["placing", "the dragon's hex", hex(0, 0)],
        ["placing", "a fourth hex", hex(0, -2), { taps: [[-2, 0], [2, 0], [0, 2]], state: ["placed", "placing"] }],
        ["placing", "a card", card("march 1")],
        ["ready", "an own dwarf", hex(0, 1)],
        ["ready", "the dragon", hex(0, 0)],
        ["ready", "Strike, nobody next to the dragon", card("strike 2"), { pieces: FAR }],
        ["ready", "Rally, nobody next to the dragon", card("rally 1"), { pieces: FAR }],
        ["ready", "Strike or Step, nobody next to the dragon (goes on as Step)", card("strike 1/step 1"), { pieces: FAR }],
        ["ready", "Crossbow, not in line", card("crossbow 1"), { hand: ["crossbow 1"], pieces: FAR }],
        ["ready", "Crossbow, a dwarf in between", card("crossbow 1"), { hand: ["crossbow 1"], pieces: SHADED }],
        ["ready", "Crossbow, Archer dead", card("crossbow 1"), { hand: ["crossbow 1"], health: [0, 6, 4] }],
        ["ready", "Net, dragon netted", card("net"), { hand: ["net"], netted: true }],
        ["ready", "Net, Netter dead", card("net"), { hand: ["net"], health: [5, 6, 0] }],
        ["ready", "Shield as an action", card("shield"), { hand: ["shield"] }],
        ["ready", "Fury, used", element(".btn.fury"), { rules: { furyUsed: true } }],
        ["ready", "Fury, Warden on his last health", element(".btn.fury"), { health: [5, 1, 4] }],
        ["option", "a dwarf who could strike and step", hex(0, 1)],
        ["target", "Strike with a dwarf too far away", hex(-2, 2)],
        ["target", "Strike at an empty hex", hex(-1, 0)],
        ["target", "Step onto the dragon", hex(0, 0), { cards: ["step 1/shield"] }],
        ["march-from", "Step to a hex too far away", hex(0, 2), { cards: ["step 1/shield"] }],
        ["march-from", "Step to a taken hex", hex(0, 0), { pieces: { dragon: [0, 0], dwarves: [[-1, 1], [0, 1], [2, -2]] }, cards: ["step 1/shield"], taps: [[-1, 1]] }],
        ["march-again", "March with the dwarf who has moved", hex(-1, 2)],
        ["rally", "Rally with a dwarf too far away", hex(-2, 2), { taps: [], state: "target" }],
        ["wound", "the Armour row", element(".wound-row:nth-of-type(1)"), { wounds: [3, 0, 2, 0] }],
        ["wound", "a full row", element(".wound-row:nth-of-type(3)"), { wounds: [3, 0, 2, 0] }],
        ["wound", "the row the wound goes to already", element(".wound-row[aria-pressed=true]")],
        ["wound", "an empty hex", hex(-1, 0)],
        ["wound", "the dragon", hex(0, 0)],
        ["dwarves-win", "a hex", hex(1, 0)],
        ["hit1", "a card without a Shield", card("rally 1")],
        ["hit1", "a dwarf who is not hit", hex(-2, 2)],
        ["tip-turn", "the dragon, with a tip open", hex(0, 0)],
        ["tip-turn", "the timer, with a tip open", element(".fuse")],
        ["tip-new-hand", "a hex next to the dragon, with a tip open", hex(1, 0)],
        ["tip-attack", "a card without a Shield, with a tip open", card("rally 1")],
        ["waiting", "an own dwarf", hex(0, 1)],
        ["waiting", "the timer", element(".fuse")],
        ["waiting", "the other side's orbs", element(".actions")],
    ],
};

/**
 * Taps for real, with the mouse or a finger, and returns what the player saw of the target before (`looks`), what the
 * game says, and `cover`: the part of the interface that lies over the target and takes the tap instead.
 */
async function tapAt(page, { hand }, tap, isTouch) {
    let at;
    let seen;
    let selector;
    if (tap.hex) {
        at = await page.evaluate((hex) => window.wyrmBoard.screenOf(...hex), tap.hex);
        if (!isTouch) await page.mouse.move(...at);
        seen = await page.evaluate((at) => window.lookAtBoard(at), at);
        // a finger has no cursor
        if (isTouch) seen.looks = "";
    } else {
        selector = tap.element || `.hand .card[data-id="${cardIds(hand)[hand.indexOf(tap.card)]}"] .card-press`;
        seen = await page.evaluate((selector) => window.lookAt(selector), selector);
        at = seen.point;
    }
    await page.evaluate(() => window.forgetAnswers());
    if (at) await (isTouch ? page.touchscreen.tap(...at) : page.mouse.click(...at));
    else if (seen.isAway) {
        // the player would turn the wheel first
        await page.evaluate((selector) => document.querySelector(selector).click(), selector);
        seen.looks = [seen.looks, "scrolled away"].filter(Boolean).join(", ");
    }
    const answer = await page.evaluate(([at, within]) => window.takeAnswers(at, within), [tap.hex ? at : null, ANSWERS_WITHIN]);
    // a ring around the dwarves has no place of its own
    if (tap.hex && answer.text && answer.distance === null) answer.distance = Math.max(...Object.values(page.viewportSize()));
    // what the part over the target says is no answer to this tap
    return { looks: seen.looks, cover: seen.cover, ...(seen.cover ? { text: "", distance: null } : answer) };
}

/** Whether the answer to this tap has to stand beside it: on a hex, and on a figure once a card is picked. */
function needsTag({ hex }, { pieces = PIECES, cards = [] }) {
    if (!hex) return false;
    const isOnFigure = [pieces.dragon, ...pieces.dwarves].some((at) => at.join() === hex.join());
    return !isOnFigure || cards.length > 0;
}

/** Every tap once, with what the player sees of its target before and what the game says, and where the screens differ, on how many of them. */
function printAnswers(found) {
    const shares = (texts) => {
        const all = Map.groupBy(texts, (text) => text);
        return [...all].map(([text, same]) => (all.size > 1 ? `${text} (${same.length} of ${texts.length} screens)` : text)).join("; ");
    };
    for (const side of [DRAGON, DWARVES]) {
        const screens = Object.entries(found).filter(([at]) => at.endsWith(" " + SIDE_NAME[side])).sort();
        if (!screens.length) continue;
        const all = [...new Set(screens.flatMap(([, answers]) => Object.keys(answers)))];
        for (const name of all) {
            const answers = screens.map(([, answers]) => answers[name]).filter(Boolean);
            console.log(`${SIDE_NAME[side]} ${name} | ${shares(answers.map((a) => (a.cover ? `under the ${a.cover}` : a.looks || "as usual")))} | ${shares(answers.map((a) => a.text || "NOTHING"))}`);
        }
        console.log(`\n${SIDE_NAME[side]}, taps without an answer: ${screens.map(([at, answers]) => `${at.slice(0, at.lastIndexOf(" "))} ${Object.values(answers).filter((a) => !a.text).length} of ${Object.keys(answers).length}`).join(", ")}\n`);
    }
}

export async function taps(browser, out, base) {
    const known = faultsIn(base, "taps");
    const found = {};
    const isWanted = (side) => ([moment]) => momentsOf(side).includes(moment);
    if (![DRAGON, DWARVES].some((side) => TAPS[side].some(isWanted(side)))) throw new Error("no taps are made in these moments");
    const visit = async (page, { side, size, at, onFault }) => {
        for (const [moment, what, tap, but] of TAPS[side].filter(isWanted(side))) {
            const scene = { ...MOMENTS[side][moment], ...but };
            const name = `${moment}: ${what}`;
            const which = `${SIDE_NAME[side]} ${name}`;
            try {
                await stageMoment(page, side, scene);
                const answer = await tapAt(page, scene, tap, deviceOf(size).hasTouch);
                (found[at] ??= {})[name] = answer;
                if (answer.cover) onFault({ at, what: `${which}: the tap can't reach it`, detail: `under the ${answer.cover}`, kind: "a tap that can't reach its target" });
                // every one of these taps does nothing
                if (answer.looks === "cursor pointer") onFault({ at, what: `${which}: the cursor is a hand`, kind: "a hand over what takes no tap" });
                if (!answer.text) onFault({ at, what: `${which}: no answer`, detail: answer.looks, kind: "a tap without an answer" });
                else if (needsTag(tap, scene) && !(answer.distance <= NEAR)) onFault({ at, what: `${which}: the answer is far from the tap`, detail: `${answer.distance} px`, amount: answer.distance / NEAR });
                await page.mouse.move(1, 1);
            } catch (e) {
                onFault({ at, what: `${which}: can't be staged`, detail: e.message.split("\n")[0], isBroken: true });
            }
        }
    };
    const faults = await eachScreen(browser, visit, await pageScript("taps-page.js"));
    printAnswers(found);
    reportFaults(out, "taps", { found, faults }, known);
}

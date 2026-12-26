// Plays the built widget once through: a practice game for each side on each board, from the start
// hand to one move of every kind and a victory, with real clicks. It fails on an error in the page, on
// a move that is not taken, on a board that never comes to rest, and on one that draws nothing. A browser
// without WebGL has to show the flat board by itself, and plays the same games on it.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launchBrowser } from "../browser.mjs";
import { DESKTOP, DRAGON, DWARVES, cardIds, openScene, serveWidget, stageScene } from "../jig.mjs";

/** How long a move may take to play out on the board, in ms: a software renderer is slow. */
const PLAYS_OUT_WITHIN = 60000;
const CLICK_WITHIN = 15000;

/** The Warden next to the dragon, with the Archer and the Netter in line with it. */
const NEAR = { dragon: [0, 0], dwarves: [[-2, 2], [0, 1], [2, -2]] };
/** The Warden and the Netter next to the dragon. */
const FLANKED = { dragon: [0, 0], dwarves: [[-2, 2], [0, 1], [1, 0]] };

/** A full hand draws two cards, and throws its first two away. */
const DRAW_AND_DISCARD = [".deck", ".hand .card:nth-child(1) .card-press", ".hand .card:nth-child(2) .card-press", ".rail .btn.primary"];

const strikeOnDragon = { attacker: DWARVES, defender: DRAGON, k: "strike", by: [1], hits: [{ target: -1, dmg: 1 }], alloc: [1] };
const biteOnWarden = { attacker: DRAGON, defender: DWARVES, k: "bite", by: [], hits: [{ target: 1, dmg: 2 }], alloc: [] };

/**
 * The moves of each side. `hand` is what the player holds; the first card is played, with its
 * option number `option` if it has two to choose from, on the hexes `taps`, or dragged to the hex `drag`. `press` clicks
 * buttons, or hexes, instead, one after another (a number is a pause in ms), for the move `act` of the rules, and `pending` is the attack
 * a move answers. `foeHand` is a hand for the computer with a Shield or Guard in it: it has to be
 * asked whether to block. A move that `wins` ends the game.
 */
const MOVES = {
    [DRAGON]: {
        move: { hand: ["move 2"], taps: [[1, 0]] },
        flight: { hand: ["flight"], taps: [[-2, 0]] },
        bite: { hand: ["bite 3"], taps: [[0, 1]] },
        // the Warden can be bitten only, so a tap on him picks the option too
        "bite with an answer": { hand: ["bite 2/move 2"], taps: [[0, 1]], foeHand: ["shield", "strike 2"] },
        fire: { hand: ["fire 2"], taps: [[0, 1]] },
        "fire with an answer": { hand: ["fire 1"], taps: [[1, -1]], foeHand: ["shield", "strike 2"] },
        guard: { hand: ["guard"], pending: strikeOnDragon, press: [".hit", ".hit"], act: { t: "respond", block: [0] } },
        "guard by taps on the dragon": { hand: ["guard"], pending: strikeOnDragon, press: [[0, 0], [0, 0]], act: { t: "respond", block: [0] } },
        "draw and discard": { hand: ["guard", "move 2", "flight", "bite 3", "fire 2", "fire 1"], press: DRAW_AND_DISCARD, act: { t: "discard" } },
        "break free": { hand: ["guard"], netted: true, press: [".rail .btn.primary"], act: { t: "breakfree" } },
        "the last bite": { hand: ["bite 3"], taps: [[0, 1]], health: [0, 3, 0], wins: true },
    },
    [DWARVES]: {
        step: { hand: ["step 1/shield"], taps: [[0, 1], [1, 1]] },
        march: { hand: ["march 1"], taps: [[0, 1], [1, 1], [-2, 2], [-2, 1]] },
        strike: { hand: ["strike 2"], taps: [[0, 1]] },
        // the game asks for the wounds' place, but not before the card is let go
        "strike by a drag, armour full": { hand: ["strike 1"], drag: [0, 0], wounds: [4, 0, 0, 0] },
        "strike with an answer": { hand: ["strike 1/step 1"], option: 0, taps: [[0, 1]], foeHand: ["guard", "flight"] },
        rally: { hand: ["rally 1"], pieces: FLANKED, taps: [[0, 1], [1, 0]] },
        crossbow: { hand: ["crossbow 1"], taps: [[0, 0]] },
        net: { hand: ["march 1/net"], option: 1, taps: [] },
        shield: { hand: ["shield"], pending: biteOnWarden, press: [".hit", ".hit"], act: { t: "respond", block: [0] } },
        "shield by taps on the Warden": { hand: ["shield"], pending: biteOnWarden, press: [[0, 1], [0, 1]], act: { t: "respond", block: [0] } },
        fury: { hand: ["shield"], press: [".btn.fury", 500, ".btn.fury"], act: { t: "fury" } },
        "draw and discard": { hand: ["shield", "march 1", "strike 1", "strike 2", "rally 1", "crossbow 1"], press: DRAW_AND_DISCARD, act: { t: "discard" } },
        "the last strike": { hand: ["strike 1"], taps: [[0, 1]], wounds: [4, 2, 2, 2], wins: true },
    },
};

/** The cards the computer holds when a move does not say: none of them blocks. */
const FOE_HAND = { [DRAGON]: ["strike 2", "march 1"], [DWARVES]: ["flight", "move 2"] };

const click = (page, selector) => page.click(selector, { timeout: CLICK_WITHIN });

/** Clicks the middle of hex (q, r) on the board. */
async function clickHex(page, [q, r]) {
    const [x, y] = await page.evaluate(([q, r]) => window.wyrmBoard.screenOf(q, r), [q, r]);
    await page.mouse.click(x, y);
}

/** Drags the card at `selector` onto the middle of hex (q, r). */
async function dragToHex(page, selector, [q, r]) {
    // like a click, it waits until the card has come from the deck and lies still
    await page.hover(selector, { timeout: CLICK_WITHIN });
    await page.mouse.down();
    const at = await page.evaluate(([q, r]) => window.wyrmBoard.screenOf(q, r), [q, r]);
    await page.mouse.move(...at, { steps: 8 });
    await page.mouse.up();
}

/**
 * Keeps the open game's moves from now on in window.smokeMoves, as the rules took them, with
 * whether each waited for an answer: the computer may have answered before anyone looks.
 */
const recordMoves = (page) =>
    page.evaluate(() => {
        const g = window.wyrm.curGame();
        const moves = (window.smokeMoves = []);
        let { last } = g;
        Object.defineProperty(g, "last", {
            configurable: true,
            enumerable: true,
            get: () => last,
            set(value) {
                last = value;
                moves.push({ ...value.act, asks: !!g.state.pending });
            },
        });
    });

/** Fails when a canvas of the board shows one colour only. */
async function checkPicture(page) {
    const isBlank = await page.evaluate(() => {
        const board = window.wyrmBoard;
        // the 3D board's canvas can be read only right after it is drawn; the flat board has one for the valley too
        board.composer?.render(0);
        return [board.canvas, board.valley].filter(Boolean).some((canvas) => {
            const small = Object.assign(document.createElement("canvas"), { width: 64, height: 64 }).getContext("2d");
            small.drawImage(canvas, 0, 0, 64, 64);
            const pixels = new Uint32Array(small.getImageData(0, 0, 64, 64).data.buffer);
            return new Set(pixels).size < 8;
        });
    });
    if (isBlank) throw new Error("the board draws nothing");
}

/** Waits until every attack is answered and the board has played out what happened. */
const playedOut = (page) =>
    page.waitForFunction(() => !window.wyrm.curGame().state.pending && window.wyrmBoard.hasPlayedOut(), null, { timeout: PLAYS_OUT_WITHIN });

/** Plays the start of a practice game with the buttons, up to the dragon's first turn. */
async function playOpening(page, side) {
    if (side === DRAGON) await click(page, ".rail .btn.primary");
    else {
        // the computer decides on its hand first
        await page.waitForFunction(() => window.wyrm.turnState() === "placing", null, { timeout: PLAYS_OUT_WITHIN });
        await click(page, ".rail .btn");
        for (const hex of [[-2, 2], [0, 2], [2, -2]]) await clickHex(page, hex);
        await click(page, ".rail .btn.primary");
    }
    await page.waitForFunction(() => window.wyrm.curGame().state.phase === "play", null, { timeout: PLAYS_OUT_WITHIN });
}

async function playMove(page, side, { hand, option, taps = [], drag, press, act, foeHand, wins, pieces = NEAR, ...situation }) {
    await stageScene(page, { side, hand, foeHand: foeHand || FOE_HAND[side], pieces, ...situation });
    // an attack that waits for its answer never plays out
    if (!situation.pending) await playedOut(page);
    await recordMoves(page);

    if (press) for (const what of press) await (Array.isArray(what) ? clickHex(page, what) : typeof what === "number" ? page.waitForTimeout(what) : click(page, what));
    else {
        const card = `.hand .card[data-id="${cardIds(hand)[0]}"] .card-press`;
        await (drag ? dragToHex(page, card, drag) : click(page, card));
        if (option !== undefined) await click(page, `.card.sel .choice >> nth=${option}`);
        for (const hex of taps) await clickHex(page, hex);
        // a play that leaves a choice waits for the Play button
        if (await page.evaluate(() => !window.wyrm.whyNot({ type: "play" }))) await click(page, ".rail .btn.primary");
    }
    const moves = await page.evaluate(() => window.smokeMoves);
    if (!moves.length) throw new Error(`the game did not take the move; it waits in "${await page.evaluate(() => window.wyrm.turnState())}"`);
    const meant = Object.entries(act || { t: "play", card: cardIds(hand)[0], opt: option ?? 0 });
    const taken = moves.find((move) => meant.every(([key, value]) => String(move[key]) === String(value)));
    if (!taken) throw new Error(`the game took another move: ${JSON.stringify(moves)}`);
    if (foeHand && !taken.asks) throw new Error("the computer was not asked whether to block");
    await playedOut(page);
    if (wins && (await page.evaluate(() => window.wyrm.curGame().state.winner)) !== side) throw new Error("the game is not won");
}

/** Plays `side` on the board `kind`, "auto" for the one the widget chooses in a browser without WebGL; returns what went wrong. */
async function playSide(browser, url, kind, side, out) {
    const name = `${kind === "auto" ? "no WebGL" : kind + " board"}, ${side === DRAGON ? "dragon" : "dwarves"}`;
    const faults = [];
    const onError = (text) => faults.push(`${name}: error in the page: ${text}`);
    const { context, page } = await openScene(browser, url, { device: { ...DESKTOP, deviceScaleFactor: 1 }, board: kind, side, fresh: true, onError }, name);
    const attempt = async (what, play) => {
        try {
            await play();
            console.log(`ok    ${name}: ${what}`);
        } catch (e) {
            const picture = join(out, `${name} ${what}.png`.replace(/[^\w.]+/g, "-"));
            await page.screenshot({ path: picture });
            faults.push(`${name}: ${what}: ${e.message.split("\n")[0]} (${picture})`);
        }
    };
    // Chromium could fall back to the other board without an error
    const isFlat = await page.evaluate(() => !window.wyrmBoard.renderer);
    if (isFlat !== (kind !== "3d")) faults.push(`${name}: the page shows the other board`);
    if (kind === "auto" && (await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")))) faults.push(`${name}: the browser has WebGL`);
    await attempt("opening", () => playOpening(page, side));
    await attempt("picture", () => checkPicture(page));
    for (const [move, details] of Object.entries(MOVES[side])) await attempt(move, () => playMove(page, side, details));
    // the closing scene
    await page.waitForTimeout(3000);
    await context.close();
    return faults;
}

export async function smoke(browser, out) {
    mkdirSync(out, { recursive: true });
    const { url, close } = await serveWidget();
    const withoutWebGL = await launchBrowser(["--disable-3d-apis"]);
    try {
        const browsers = { "3d": browser, flat: browser, auto: withoutWebGL };
        const games = Object.entries(browsers).flatMap(([kind, browser]) => [DRAGON, DWARVES].map((side) => playSide(browser, url, kind, side, out)));
        const faults = (await Promise.all(games)).flat();
        for (const fault of faults) console.error("FAIL  " + fault);
        console.log(faults.length ? `smoke: ${faults.length} faults` : "smoke: passed");
        if (faults.length) process.exitCode = 1;
    } finally {
        await withoutWebGL.close();
        close();
    }
}

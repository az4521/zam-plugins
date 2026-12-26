// The shared set-up of the scripts that open the built widget (shots.mjs, look.mjs, handperf.mjs,
// flat/bake.mjs): the widget on a local server, a seeded practice game, and a staged turn with a
// fixed hand and pieces. The screen checks (look.mjs screens, reach and taps) share the sizes and
// the moments of a game that are listed here.
//
// WIDGET_FILE=<path> opens that built widget instead of this checkout's, to compare two builds.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { devices } from "playwright-core";
import { CARDS, DWARVES as DWARF_INFO } from "./rules.js";

const here = dirname(fileURLToPath(import.meta.url));
export const root = join(here, "..", "..");
export const widgetFile = process.env.WIDGET_FILE || join(root, "widgets", "com.zam.wyrm-hunt", "widget.html");

export const DRAGON = 0;
export const DWARVES = 1;
export const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
export const PHONE = devices["Pixel 7"];

// The two hands used by the scenes, as card specs ("bite 2/move 2": a card with Bite 2 or Move 2).
export const DRAGON_HAND = ["bite 2/move 2", "fire 2", "flight", "move 1/guard", "bite 3", "guard"];
export const DWARF_HAND = ["strike 1/step 1", "crossbow 1/march 1", "step 1/shield", "rally 1", "march 1/net", "strike 2"];
// The dragon in the middle with the Warden next to it, so Bite and Strike can be played.
export const PIECES = { dragon: [0, 0], dwarves: [[-2, 2], [0, 1], [2, -2]] };
export const LOG = [
    { n: 1, sender: "@computer:practice", side: DWARVES, text: "played Step 1." },
    { n: 2, sender: "@computer:practice", side: DWARVES, text: "played Crossbow 1: dragon wounded (Armour).", passes: DRAGON },
    { n: 3, sender: "@you:local", side: DRAGON, text: "drew two cards." },
];

/* ---- the sizes and moments of the screen checks ------------------------------------------------- */

/** Every screen the game has to serve, by width and height: a desktop, half a window of Zam, and phones upright. */
export const SIZES = ["1920x1080", "1440x810", "900x900", "720x720", "600x600", "412x732", "412x915", "360x740", "360x640"];
/** Up to this width a size is a phone's, with a finger instead of a mouse. */
const PHONE_WIDTH = 412;

/** The device of a size: "360x640". */
export function deviceOf(size) {
    const [width, height] = size.split("x").map(Number);
    const isPhone = width <= PHONE_WIDTH;
    return { viewport: { width, height }, deviceScaleFactor: isPhone ? 2 : 1, isMobile: isPhone, hasTouch: isPhone };
}

const DWARF_CARDS = ["strike 1/step 1", "march 1", "step 1/shield", "rally 1", "march 1/net", "strike 2"];
const DWARF_CARDS_BLOCKING = ["strike 1/step 1", "march 1/shield", "step 1/shield", "rally 1", "march 1/net", "strike 2"];
/** The Warden and the Netter next to the dragon. */
const TWO_NEAR = { dragon: [0, 0], dwarves: [[-2, 2], [0, 1], [1, -1]] };

const dragonHit = (by) => ({ attacker: DWARVES, defender: DRAGON, k: by.length > 1 ? "rally" : "strike", by, hits: by.map(() => ({ target: -1, dmg: 1 })), alloc: by.map(() => 1) });
const dwarvesHit = (targets) => ({ attacker: DRAGON, defender: DWARVES, k: "fire", by: [], hits: targets.map((target) => ({ target, dmg: 2 })), alloc: [] });
/** Archer, Warden: in one line below the dragon. */
const TWO_IN_LINE = { dragon: [0, 0], dwarves: [[0, 2], [0, 1], [2, -2]] };
const THREE_IN_LINE = { dragon: [0, -2], dwarves: [[0, 1], [0, -1], [0, 0]] };

/**
 * The kinds of controls the moments below need: how to find each in the page, and with `text` only those whose
 * text begins with it. This is the one place that says what a control looks like: when it moves, changes its class or
 * its text, change its line here. When the game drops one, take out its line and its name in the moments' `needs`.
 */
export const CONTROLS = {
    "way back to the games": { selector: '[title="Back to the games"]:enabled' },
    // small screens fold the tools into a menu
    "rules or menu button": { selector: '[title="Rules"]:enabled, [title="More"]:enabled' },
    "hand card": { selector: ".hand .card-press:enabled" },
    deck: { selector: ".deck:not([aria-disabled=true])" },
    "option square": { selector: ".choice:enabled" },
    "wound row": { selector: ".wound-row:not([aria-disabled=true])" },
    "attack slip": { selector: ".hit:not([aria-disabled=true])" },
    // the player has no card to block it with
    "attack slip nobody can block": { selector: ".hit[aria-disabled=true]" },
    "Fury button": { selector: ".btn.fury:not([aria-disabled=true])" },
    "Keep button": { selector: "button:enabled", text: "Keep" },
    "New hand button": { selector: "button:enabled", text: "New hand" },
    "Cancel button": { selector: "button:enabled", text: "Cancel" },
    "Play button": { selector: "button:enabled", text: "Play" },
    "Break free button": { selector: "button:enabled", text: "Break free" },
    "Don't block button": { selector: "button:enabled", text: "Don't block" },
    "Confirm button": { selector: "button:enabled", text: "Confirm" },
    "Confirm block button": { selector: "button:enabled", text: "Confirm block" },
    "Take the hits button": { selector: "button:enabled", text: "Take the hits" },
    // it says how many cards are still to be picked, and can't be tapped before they are
    "Discard button": { selector: "button", text: "Discard" },
    "Play again button": { selector: "button:enabled", text: "Play again" },
    "Swap sides button": { selector: "button:enabled", text: "Swap sides" },
    "Exit button": { selector: "button:enabled", text: "Exit" },
    tip: { selector: ".lesson" },
    "tip's More button": { selector: ".lesson .more" },
    "tip's close button": { selector: ".lesson .close" },
};

/* What the moments need, by the names in CONTROLS, with the least number of each. */
const ALWAYS = { "way back to the games": 1, "rules or menu button": 1 };
/** Of the hand a phone's wheel shows only some cards. */
const IN_GAME = { ...ALWAYS, "hand card": 3 };
/** The player's own turn, with nothing picked, and with a card picked. */
const TURN = { [DRAGON]: { ...IN_GAME, deck: 1 }, [DWARVES]: { ...IN_GAME, deck: 1, "Fury button": 1 } };
const PICKED = { [DRAGON]: { ...TURN[DRAGON], "Cancel button": 1 }, [DWARVES]: { ...TURN[DWARVES], "Cancel button": 1 } };
/** Attacked by so many hits: none blocked yet, one blocked, and without a card to block with. */
const attacked = (hits) => ({ ...IN_GAME, "attack slip": hits, "Don't block button": 1 });
const blocked = (hits) => ({ ...IN_GAME, "attack slip": hits, "Cancel button": 1, "Confirm block button": 1 });
const helpless = (hits) => ({ ...IN_GAME, "attack slip nobody can block": hits, "Take the hits button": 1 });
const DISCARDING = { ...IN_GAME, "Discard button": 1 };
/** Asked for the place of a wound, with so many parts that take one: the hand is away until then. */
const wounding = (parts) => ({ ...ALWAYS, deck: 1, "Fury button": 1, "Cancel button": 1, "Play button": 1, "wound row": parts });
const ENDED = { ...ALWAYS, "Play again button": 1, "Swap sides button": 1, "Exit button": 1 };

/** With a lesson of ui/lessons.js open. In an attack there may be no room for its buttons. */
const withTip = (needs) => ({ ...needs, tip: 1, "tip's More button": 1, "tip's close button": 1 });

/** A finished game: the dragon has killed all three, or has all its wounds. */
const DRAGON_WINS = { health: [0, 0, 0], rules: { winner: DRAGON }, needs: ENDED };
const DWARVES_WIN = { wounds: [4, 2, 2, 3], rules: { winner: DWARVES }, needs: ENDED };

/**
 * The moments of a game in which the player looks at the screen or has to tap something, by side
 * and name. Each is a scene (see stageScene) with what the player has done since: `cards` tapped, then
 * the board's hexes `taps`, then the first hit blocked (`blocks`). `state` is where the turn machine stands then (see
 * ui/turn.js); a second name is that of builds up to 1.24. `needs` are the controls that must show then, on every
 * screen: how many at least of each kind of CONTROLS. `lesson` names the one of ui/lessons.js that shows; the others count
 * as learned.
 */
export const MOMENTS = {
    [DRAGON]: {
        // before the first turn: keep the starting hand or not
        hands: { state: "hands", hand: DRAGON_HAND.slice(0, 4), rules: { phase: "hands" }, needs: { ...IN_GAME, "Keep button": 1, "New hand button": 1 } },
        ready: { state: "ready", hand: DRAGON_HAND, needs: TURN[DRAGON] },
        target: { state: "target", hand: DRAGON_HAND, cards: ["flight"], needs: PICKED[DRAGON] },
        fire: { state: "target", hand: DRAGON_HAND, pieces: { dragon: [0, 0], dwarves: [[0, -2], [0, 1], [2, -2]] }, cards: ["fire 2"], needs: PICKED[DRAGON] },
        option: { state: "option", hand: DRAGON_HAND, cards: ["bite 2/move 2"], needs: { ...PICKED[DRAGON], "option square": 2 } },
        // nothing picked, and a dwarf tapped: the cards that can reach him stand higher
        asked: { state: "ready", hand: DRAGON_HAND, taps: [[0, 1]], needs: TURN[DRAGON] },
        netted: { state: "ready", hand: DRAGON_HAND, netted: true, needs: { ...TURN[DRAGON], "Break free button": 1 } },
        // attacked, and who can block
        hit1: { state: "blocking", hand: DRAGON_HAND, pending: dragonHit([1]), needs: attacked(1) },
        hits2: { state: "blocking", hand: DRAGON_HAND, pieces: TWO_NEAR, pending: dragonHit([1, 2]), needs: attacked(2) },
        "hits2-blocked": { state: "blocking", hand: DRAGON_HAND, pieces: TWO_NEAR, pending: dragonHit([1, 2]), blocks: true, needs: blocked(2) },
        "hits2-helpless": { state: "blocking", hand: ["bite 2/move 2", "fire 2", "flight", "bite 3"], pieces: TWO_NEAR, pending: dragonHit([1, 2]), needs: helpless(2) },
        discard: { state: "discarding", hand: [...DRAGON_HAND, "move 2", "guard"], rules: { needDiscard: 2 }, cards: ["guard"], needs: DISCARDING },
        // the player's own attack, which waits for the other side's answer
        attacking: { state: "watching", hand: DRAGON_HAND, pieces: TWO_IN_LINE, pending: dwarvesHit([1, 0]), needs: { ...IN_GAME, "attack slip nobody can block": 2 } },
        // a card that can't be played now, tapped
        refused: { state: "ready", hand: DRAGON_HAND, cards: ["guard"], needs: TURN[DRAGON] },
        // the longest reason the game gives, while a card is picked
        "refused-long": { state: "target", hand: DRAGON_HAND, pieces: { dragon: [0, 0], dwarves: [[-2, 1], [-1, 2], [2, -1]] }, wounds: [1, 0, 0, 3], cards: ["flight", "bite 2/move 2"], needs: PICKED[DRAGON] },
        // attacked, and tapped a card that can't block
        "hits2-refused": { state: "blocking", hand: DRAGON_HAND, pieces: TWO_NEAR, pending: dragonHit([1, 2]), cards: ["fire 2"], needs: attacked(2) },
        // a tip where it has the least room: the longest one in the turn, and beside each kind of button
        "tip-hands": { state: "hands", hand: DRAGON_HAND.slice(0, 4), rules: { phase: "hands" }, lesson: "card-details", needs: withTip({ ...IN_GAME, "Keep button": 1, "New hand button": 1 }) },
        "tip-turn": { state: "ready", hand: DRAGON_HAND, lesson: "goal", needs: withTip(TURN[DRAGON]) },
        "tip-net": { state: "ready", hand: DRAGON_HAND, netted: true, lesson: "net", needs: withTip({ ...TURN[DRAGON], "Break free button": 1 }) },
        "tip-fire": { state: "target", hand: DRAGON_HAND, pieces: { dragon: [0, 0], dwarves: [[0, -2], [0, 1], [2, -2]] }, cards: ["fire 2"], lesson: "fire", needs: withTip(PICKED[DRAGON]) },
        "tip-attack": { state: "blocking", hand: DRAGON_HAND, pieces: TWO_NEAR, pending: dragonHit([1, 2]), lesson: "blocking", needs: { ...attacked(2), tip: 1 } },
        "tip-discard": { state: "discarding", hand: [...DRAGON_HAND, "move 2", "guard"], rules: { needDiscard: 2 }, lesson: "hand-limit", needs: withTip(DISCARDING) },
        waiting: { state: "watching", hand: DRAGON_HAND, rules: { turn: DWARVES }, needs: IN_GAME },
        "dragon-wins": { state: "watching", hand: DRAGON_HAND, ...DRAGON_WINS },
        "dwarves-win": { state: "watching", hand: DRAGON_HAND, ...DWARVES_WIN },
    },
    [DWARVES]: {
        placing: { state: "placing", hand: DWARF_CARDS.slice(0, 4), rules: { phase: "setup" }, needs: { ...IN_GAME, "New hand button": 1 } },
        placed: { state: "placed", hand: DWARF_CARDS.slice(0, 4), rules: { phase: "setup" }, taps: [[-2, 2], [0, 2], [2, 0]], needs: { ...IN_GAME, "New hand button": 1, "Confirm button": 1 } },
        ready: { state: "ready", hand: DWARF_CARDS, pieces: TWO_NEAR, needs: TURN[DWARVES] },
        // the same with the player's own Archer, who has a use for no card but those that move him
        asked: { state: "ready", hand: DWARF_CARDS, pieces: TWO_NEAR, taps: [[-2, 2]], needs: TURN[DWARVES] },
        // Fury used: its button stays, greyed
        "fury-used": { state: "ready", hand: DWARF_CARDS, pieces: TWO_NEAR, rules: { furyUsed: true, actionsMax: 3, actionsUsed: 1 }, needs: { ...IN_GAME, deck: 1 } },
        target: { state: "target", hand: DWARF_CARDS, pieces: TWO_NEAR, cards: ["strike 2"], needs: PICKED[DWARVES] },
        option: { state: "option", hand: DWARF_CARDS, pieces: TWO_NEAR, cards: ["strike 1/step 1"], needs: { ...PICKED[DWARVES], "option square": 2 } },
        "march-from": { state: "target", hand: DWARF_CARDS, pieces: TWO_NEAR, cards: ["march 1"], taps: [[-2, 2]], needs: PICKED[DWARVES] },
        "march-again": { state: ["more", "confirm"], hand: DWARF_CARDS, pieces: TWO_NEAR, cards: ["march 1"], taps: [[-2, 2], [-1, 2]], needs: { ...PICKED[DWARVES], "Play button": 1 } },
        rally: { state: ["more", "confirm"], hand: DWARF_CARDS, pieces: TWO_NEAR, cards: ["rally 1"], taps: [[0, 1]], needs: { ...PICKED[DWARVES], "Play button": 1 } },
        hit1: { state: "blocking", hand: DWARF_CARDS, pending: dwarvesHit([1]), needs: attacked(1) },
        hits2: { state: "blocking", hand: DWARF_CARDS_BLOCKING, pieces: TWO_IN_LINE, pending: dwarvesHit([1, 0]), needs: attacked(2) },
        "hits2-blocked": { state: "blocking", hand: DWARF_CARDS_BLOCKING, pieces: TWO_IN_LINE, pending: dwarvesHit([1, 0]), blocks: true, needs: blocked(2) },
        hits3: { state: "blocking", hand: [...DWARF_CARDS_BLOCKING.slice(0, 5), "shield"], pieces: THREE_IN_LINE, pending: dwarvesHit([1, 2, 0]), needs: attacked(3) },
        "hits3-blocked": { state: "blocking", hand: [...DWARF_CARDS_BLOCKING.slice(0, 5), "shield"], pieces: THREE_IN_LINE, pending: dwarvesHit([1, 2, 0]), blocks: true, needs: blocked(3) },
        "hits3-refused": { state: "blocking", hand: [...DWARF_CARDS_BLOCKING.slice(0, 5), "shield"], pieces: THREE_IN_LINE, pending: dwarvesHit([1, 2, 0]), cards: ["rally 1"], needs: attacked(3) },
        "hits3-helpless": { state: "blocking", hand: ["strike 1/step 1", "march 1", "rally 1", "strike 2"], pieces: THREE_IN_LINE, pending: dwarvesHit([1, 2, 0]), needs: helpless(3) },
        discard: { state: "discarding", hand: [...DWARF_CARDS, "strike 1", "shield"], pieces: TWO_NEAR, rules: { needDiscard: 2 }, cards: ["shield"], needs: DISCARDING },
        // where the wound past the armour goes
        wound: { state: ["wounds", "confirm"], hand: DWARF_CARDS, pieces: TWO_NEAR, wounds: [3, 0, 1, 0], cards: ["strike 2"], taps: [[0, 1]], needs: wounding(3) },
        // two wounds, with the armour and one part full
        "wound-full": { state: ["wounds", "confirm"], hand: DWARF_CARDS, pieces: TWO_NEAR, wounds: [4, 2, 1, 1], cards: ["strike 2"], taps: [[0, 1]], needs: wounding(2) },
        refused: { state: "ready", hand: DWARF_CARDS, pieces: { dragon: [0, 0], dwarves: [[-2, 2], [0, 2], [2, -2]] }, cards: ["strike 2"], needs: TURN[DWARVES] },
        "tip-new-hand": { state: "placing", hand: DWARF_CARDS.slice(0, 4), rules: { phase: "setup" }, taps: [[-2, 2]], lesson: "new-hand", needs: withTip({ ...IN_GAME, "New hand button": 1 }) },
        "tip-placed": { state: "placed", hand: DWARF_CARDS.slice(0, 4), rules: { phase: "setup" }, taps: [[-2, 2], [0, 2], [2, 0]], lesson: "card-details", needs: withTip({ ...IN_GAME, "New hand button": 1, "Confirm button": 1 }) },
        "tip-turn": { state: "ready", hand: DWARF_CARDS.slice(0, 4), pieces: TWO_NEAR, rules: { actionsUsed: 1 }, lesson: "timer", needs: withTip(TURN[DWARVES]) },
        "tip-attack": { state: "blocking", hand: [...DWARF_CARDS_BLOCKING.slice(0, 5), "shield"], pieces: THREE_IN_LINE, pending: dwarvesHit([1, 2, 0]), lesson: "blocking", needs: { ...attacked(3), tip: 1 } },
        waiting: { state: "watching", hand: DWARF_CARDS, pieces: TWO_NEAR, rules: { turn: DRAGON }, needs: IN_GAME },
        "dragon-wins": { state: "watching", hand: DWARF_CARDS, ...DRAGON_WINS },
        // the longest reason for the end of a game
        "time-out": { state: "watching", hand: DWARF_CARDS, rules: { winner: DRAGON, reason: "time" }, needs: ENDED },
        "dwarves-win": { state: "watching", hand: DWARF_CARDS, ...DWARVES_WIN },
    },
};

/* ---- staging ------------------------------------------------------------------------------------- */

/** The ids of the cards with these specs, each id used once. */
export function cardIds(specs) {
    const used = new Set();
    return specs.map((spec) => {
        const id = CARDS.findIndex((c, i) => !used.has(i) && c.opts.map((o) => o.k + (o.n ? " " + o.n : "")).join("/") === spec);
        if (id === -1) throw new Error("no card " + spec);
        used.add(id);
        return id;
    });
}

/** Serves the built widget on a free local port. */
async function serve() {
    const html = readFileSync(widgetFile);
    const server = createServer((req, res) => {
        res.writeHead(200, { "content-type": "text/html" });
        res.end(html);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    return server;
}

/** Replaces the page's random numbers (the deal's seeds and the computer's choices) with a fixed sequence. */
function seedRandom() {
    let x = 0x2f6b1d;
    const next = () => {
        x = (Math.imul(x, 1103515245) + 12345) >>> 0;
        return x / 4294967296;
    };
    Math.random = next;
    crypto.getRandomValues = (a) => {
        for (let i = 0; i < a.length; i++) a[i] = Math.floor(next() * 256);
        return a;
    };
}

/** Puts the open practice game into the scene's situation: the player's turn, with its hand and pieces. Runs in the page (see stageScene). */
function stage({ side, hand, foeHand, pieces, log, pending, netted, wounds, health, rules, noDeck, afresh, lesson }) {
    const w = window.wyrm;
    const g = w.curGame();
    if (afresh) {
        // nothing of the scene before is left: neither its cards, nor its result, nor what moves on the board
        window.dealt ??= g.state.decks.map((deck, i) => deck.concat(g.state.hands[i]));
        // back before the first turn, where nothing has been picked: the turn machine keeps a placement as long as it is under way
        g.state = Object.assign(structuredClone(g.state), { decks: window.dealt, phase: "hands", winner: -1, pending: null, needDiscard: 0 });
        w.refresh();
        // builds up to 1.24 show the result of a game only once
        if (w.view) w.view.endFor = null;
        window.wyrmBoard.resetEnding();
        // the last warning goes at once instead of after its few seconds
        for (const el of document.querySelectorAll(".notice")) for (const animation of el.getAnimations()) animation.finish();
    }
    // the computer must not move while the scene is set up
    clearTimeout(g.botTimer);
    g.botTimer = 0;
    // a new state object: the turn machine looks again only at a state it has not seen
    const st = structuredClone(g.state);
    g.state = st;
    Object.assign(st, { phase: "play", turn: side, actionsUsed: 0, actionsMax: 2, dragonFirstDone: true, furyUsed: false, pending: null, needDiscard: 0, winner: -1, reason: null, fx: [], ...rules });
    st.hands[side] = hand;
    if (foeHand) st.hands[1 - side] = foeHand;
    // no card is in a hand and in a deck
    st.decks = st.decks.map((deck, i) => deck.filter((id) => !st.hands[i].includes(id)));
    if (noDeck) st.decks[side] = [];
    if (pending) {
        st.pending = pending;
        st.turn = pending.attacker;
    }
    st.dragon.pos = pieces.dragon;
    st.dragon.netted = !!netted;
    st.dragon.w = wounds;
    st.dwarves = pieces.dwarves.map((pos, i) => ({ pos: st.phase === "play" ? pos : null, hp: health[i], alive: health[i] > 0 }));
    g.log = log;
    // the player has learned everything but this lesson; builds up to 1.24 have none
    w.skipLessons?.(lesson);
    w.refresh();
}

/**
 * Stages `scene` in the page's open practice game: `side` plays with `hand` and the computer holds
 * `foeHand` (card specs; none: what it was dealt), the figures stand on `pieces`, the dragon has
 * `wounds` per area and may be `netted`, the dwarves have `health` left (0: dead), and `pending` is an
 * attack waiting for its answer. `rules` is whatever else differs in the state of the rules, e.g.
 * { actionsUsed: 1 }, `noDeck` empties the player's deck, and `afresh` drops all that the scenes
 * before have left in the page. No tip shows but the one with the id `lesson`, at its moment.
 */
export function stageScene(page, { side, hand, foeHand, pieces = PIECES, pending, netted, wounds = [0, 0, 0, 0], health = DWARF_INFO.map((d) => d.hp), rules, noDeck, afresh, lesson }) {
    return page.evaluate(stage, { side, hand: cardIds(hand), foeHand: foeHand && cardIds(foeHand), pieces, log: LOG, pending, netted, wounds, health, rules, noDeck, afresh, lesson });
}

/**
 * Stages a moment of MOMENTS (or one like it) for `side` in the page's open practice game, and waits
 * until everything stands still. Fails when the game does not come to that moment.
 */
export async function stageMoment(page, side, { state, cards = [], taps = [], blocks, ...scene }) {
    await stageScene(page, { side, wounds: [1, 1, 0, 0], ...scene, afresh: true });
    await atRest(page);
    const ids = cardIds(scene.hand);
    for (const card of cards) await page.evaluate((id) => window.wyrm.cardClick(id), ids[scene.hand.indexOf(card)]);
    for (const hex of taps) await page.evaluate((hex) => window.wyrm.tapHex(...hex), hex);
    if (blocks) await page.evaluate(() => document.querySelector(".hit").click());
    if (cards.length || taps.length || blocks) await atRest(page);
    const reached = await page.evaluate(() => window.wyrm.turnState());
    if (![state].flat().includes(reached)) throw new Error(`the game waits in "${reached}" instead of "${state}"`);
}

/** For how many ms nothing may move, and how long the wait for that lasts at most. */
const STILL_FOR = 250;
const STILL_WITHIN = 20000;

/**
 * Waits until the board has played out and no card or other part of the interface moves. What pulses for
 * ever does not count.
 */
export async function atRest(page) {
    const stillMoving = await page.evaluate(
        async ([stillFor, within]) => {
            const isMoving = (animation) => {
                const { progress, endTime } = animation.effect.getComputedTiming();
                return animation.playState === "running" && progress !== null && endTime !== Infinity;
            };
            const placeOf = (el) => {
                const { left, top, width } = el.getBoundingClientRect();
                return [left, top, width].map((x) => x.toFixed(1)).join();
            };
            const places = () => [...document.querySelectorAll("#app .card, #app button")].map(placeOf).join(" ");
            const start = performance.now();
            let stillSince = start;
            let before = "";
            let moving = "";
            while (performance.now() - start < within) {
                await new Promise(requestAnimationFrame);
                const now = places();
                const animation = document.getAnimations().find(isMoving);
                if (now !== before) moving = "cards or buttons";
                else if (animation) moving = `${animation.animationName || animation.transitionProperty || "an animation"} on .${animation.effect.target?.className}`;
                else if (window.wyrmBoard.hasPlayedOut?.() === false) moving = "the board";
                else if (performance.now() - stillSince > stillFor) return null;
                else moving = "";
                if (moving) stillSince = performance.now();
                before = now;
            }
            return moving || "something now and then";
        },
        [STILL_FOR, STILL_WITHIN],
    );
    if (stillMoving) throw new Error(`the screen never came to rest: ${stillMoving}`);
}

/**
 * Has the board draw its picture or not. Without it a page costs next to nothing, so that many can be open at
 * once, and everything else goes on as always: the figures move, and taps find them.
 */
export async function setDrawing(page, isOn) {
    await page.evaluate(async (isOn) => {
        const board = window.wyrmBoard;
        const { composer, scene, camera } = board;
        const [owner, draw] = composer ? [composer, "render"] : [board, "draw"];
        if (!isOn) {
            // drawing the scene also places what taps are tested against
            owner[draw] = () => {
                scene?.updateMatrixWorld();
                camera?.updateMatrixWorld();
            };
            return;
        }
        delete owner[draw];
        board.changed = board.cameraChanged = true;
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    }, isOn);
}

/**
 * Serves the built widget and returns its URL and a function that stops the server. The
 * widget must be built first (pnpm build:wyrm-hunt).
 */
export async function serveWidget() {
    const server = await serve();
    return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

/**
 * Opens a page on the scene's device, starts a practice game as the scene's side and stages
 * it (see stageScene); a scene with `lobby` stays in the lobby, one with `fresh` shows the game as it starts.
 * `theme` is "dark" (as without it) or "light", and `board` the kind of board, "3d" or "flat".
 * With `board` "auto" the widget chooses by itself.
 * `onError` gets the text of every error in the page and its console, from the start on; without
 * it, uncaught errors are printed. Returns the page and its browser context.
 */
export async function openScene(browser, url, scene, name = "page") {
    // Chromium here emulates WebGL, which the game itself would pass over for its flat board
    const board = scene.board || process.env.BOARD_KIND || "3d";
    const context = await browser.newContext(scene.device);
    await context.addInitScript(seedRandom);
    const page = await context.newPage();
    if (scene.onError) {
        page.on("pageerror", (e) => scene.onError(e.message));
        page.on("console", (m) => m.type() === "error" && scene.onError(m.text()));
    } else page.on("pageerror", (e) => console.error(name + ": " + e.message));
    await page.goto(url + `?theme=${scene.theme || "dark"}&perf` + (board === "auto" ? "" : `&board=${board}`));
    await page.waitForFunction(() => window.wyrmBoard && window.wyrmBoard.artDone, null, { timeout: 240000 });

    // a lobby scene shows the screen before any game
    if (scene.lobby) {
        await page.waitForFunction(() => !document.getElementById("loading"));
        return { context, page };
    }
    if (scene.side === DWARVES) await page.click("text=The Dwarves", { force: true });
    await page.click("text=Practice", { force: true });
    await page.waitForFunction(() => window.wyrm.curGame() && window.wyrm.curGame().state);
    // a fresh scene shows the game as it starts, before the hands are kept
    if (scene.fresh) {
        await page.waitForTimeout(2500);
        return { context, page };
    }
    await stageScene(page, scene);
    // the pieces glide to their places and the cards fly in from the deck
    await page.waitForTimeout(2500);
    return { context, page };
}

/** Fills the page with every baked card picture, side by side, and saves it at `file`. */
export async function saveArtSheet(page, file) {
    const html = await page.evaluate(() => {
        const cells = Object.entries(window.wyrmBoard.art).map(([kind, src]) => `<figure><img src="${src}"><figcaption>${kind}</figcaption></figure>`);
        return `<body style="margin:0;background:#100f0f;color:#cecdc3;font:15px sans-serif;display:grid;grid-template-columns:repeat(4,320px);gap:8px;padding:8px">${cells.join("")}<style>figure{margin:0}img{width:320px;display:block}</style>`;
    });
    await page.setContent(html);
    await page.screenshot({ path: file, fullPage: true });
}

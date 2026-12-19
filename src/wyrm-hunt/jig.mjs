// The shared set-up of the screenshot jig (shots.mjs) and the hand's frame-time check
// (handperf.mjs): the built widget on a local server, a seeded practice game, and a staged
// turn with a fixed hand and pieces.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright-core";
import { chromiumPath } from "./anim/run.mjs";
import { CARDS } from "./rules.js";

const here = dirname(fileURLToPath(import.meta.url));
export const root = join(here, "..", "..");
const widget = join(root, "widgets", "com.zam.wyrm-hunt", "widget.html");

export const DRAGON = 0;
export const DWARVES = 1;
export const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
export const PHONE = devices["Pixel 7"];

// The two hands used by the scenes, as card specs ("bite 2/move 2": a card with Bite 2 or Move 2).
export const DRAGON_HAND = ["bite 2/move 2", "fire 2", "flight", "move 1/guard", "bite 3", "guard"];
export const DWARF_HAND = ["strike 1/step 1", "crossbow 1/march 1", "step 1/shield", "rally 1", "net/step 1", "strike 2"];
// The dragon in the middle with the Warden next to it, so Bite and Strike can be played.
export const PIECES = { dragon: [0, 0], dwarves: [[-2, 2], [0, 1], [2, -2]] };
export const LOG = ["Computer played Step 1.", "Computer played Crossbow 1: dragon wounded (Armor).", "You drew two cards."];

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
    const html = readFileSync(widget);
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

/** Puts the open practice game into the scene's situation: the player's turn, with its hand and pieces. */
function stage({ side, hand, pieces, log, pending, netted, wounds }) {
    const w = window.wyrm;
    const g = w.curGame();
    // the computer must not move while the scene is set up
    clearTimeout(g.botTimer);
    g.botTimer = 0;
    // a new state object: the turn machine looks again only at a state it has not seen
    const st = structuredClone(g.state);
    g.state = st;
    Object.assign(st, { phase: "play", turn: side, actionsUsed: 0, actionsMax: 2, dragonFirstDone: true, pending: null, needDiscard: 0, fx: [] });
    st.hands[side] = hand;
    if (pending) {
        st.pending = pending;
        st.turn = pending.attacker;
    }
    st.dragon.pos = pieces.dragon;
    st.dragon.netted = !!netted;
    if (wounds) st.dragon.w = wounds;
    pieces.dwarves.forEach((pos, i) => (st.dwarves[i].pos = pos));
    g.log = log;
    w.refresh();
}

/** Starts Chromium with a software GPU, so WebGL works without a graphics card. */
export function launch() {
    return chromium.launch({ executablePath: chromiumPath(), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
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
 * it (see stage); a scene with `lobby` stays in the lobby, one with `fresh` shows the game as it starts. Returns the page and its browser context.
 */
export async function openScene(browser, url, scene, name = "page") {
    const context = await browser.newContext(scene.device);
    await context.addInitScript(seedRandom);
    const page = await context.newPage();
    page.on("pageerror", (e) => console.error(name + ": " + e.message));
    await page.goto(url + "?theme=dark&perf");
    await page.waitForFunction(() => window.wyrmBoard && window.wyrmBoard.artDone, null, { timeout: 240000 });

    // a lobby scene shows the screen before any game
    if (scene.lobby) return { context, page };
    if (scene.side === DWARVES) await page.click("text=The Dwarves", { force: true });
    await page.click("text=Practice", { force: true });
    await page.waitForFunction(() => window.wyrm.curGame() && window.wyrm.curGame().state);
    // a fresh scene shows the game as it starts, before the hands are kept
    if (scene.fresh) {
        await page.waitForTimeout(2500);
        return { context, page };
    }
    await page.evaluate(stage, { side: scene.side, hand: cardIds(scene.hand), pieces: PIECES, log: LOG, pending: scene.pending, netted: scene.netted, wounds: scene.wounds });
    // the pieces glide to their places and the cards fly in from the deck
    await page.waitForTimeout(2500);
    return { context, page };
}

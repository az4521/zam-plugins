// Plays whole practice games in the built widget as a clumsy player would: with real taps, drags and keys, some towards a
// move and some at random, while cards and figures still move, with the window changing its size, dialogs, the way back to the
// lobby and the page loaded again. After every move the screen has to show the game's state (see play-page.js):
//
//   - the game is where the rules alone lead with the same moves
//   - hand, deck, ledgers, timer, orbs, buttons, log, tags and glowing hexes say what the state says
//   - no figure slides, jumps, stands or lies where or as it should not, neither on its way nor once all is still
//   - a tap does what the game says it does, and one that does nothing is answered
//   - every move that the rules allow can be made, and the game always goes on
//   - no error, in the page or in its console
//
//   node src/wyrm-hunt/look.mjs play 200               200 games on each board
//   BOARD_KIND=flat SEED=17 node src/wyrm-hunt/look.mjs play 1     only game 17 on the flat board
//
// env BOARD_KIND=flat or 3d   only this board,
//     SEED=<number>           the first game to play; the others follow it,
//     PAGES=<number>          so many games at once (8),
//     TRACE=1                 prints each step.
//
// The number of a game fixes the side, the size, the strength of the computer, the cards and what the player tries. The
// game's own time runs as fast as the computer can (see playClock), so a game takes seconds. Most games go the same way
// each time, but in about one of three something that the browser does in its own time leads to other moves. What was
// wrong goes to play.json, with the last steps of that game, and a picture of each game with a fault.
import { join } from "node:path";
import { DESKTOP, DRAGON, SIZES, deviceOf, serveWidget, setDrawing } from "../jig.mjs";
import { rng, sha256 } from "../rules.js";
import { reportFaults } from "./faults.mjs";
import { boards, pageScript } from "./screens.mjs";

/** How often the player does something else than going on with their move. */
const CLUMSY = 0.35;
/** A move takes this many steps at most, those of the clumsy kind not counted. */
const MOST_STEPS = 60;
/** The other side moves within this much of the game's time, in ms. */
const ANSWERS_WITHIN = 30000;
/** After this long with nothing to do all is still, in ms: the longest are the sentences in the rail. */
const COMES_TO_REST = 9000;
/** How many of a game's last steps are kept with a fault, and after how many faults it ends. */
const LAST_STEPS = 25;
const MOST_FAULTS = 6;
/** The most steps of a game: far more than any needs. */
const LONGEST_GAME = 3000;
/** For how many ms of its own time the game lets a second click on the deck or on Fury pass as part of a double click. */
const DOUBLE_CLICK = 500;

/**
 * Runs in the page before all else. `window.playClock` gives the page a clock of its own from freeze() on: its timers and
 * frames come only as frame() lets time pass. Random numbers come from the seed then, those of the cards and the computer
 * apart from those of the looks, which are drawn as often as the browser happens to need them.
 */
function installClock() {
    const own = { now: performance.now.bind(performance), date: Date.now, setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame };
    let now = null;
    let dateAtZero = 0;
    // far from the browser's own numbers
    let lastId = 1e9;
    const timers = new Map();
    const frames = new Map();
    const channel = new MessageChannel();
    let goOn = null;
    channel.port1.onmessage = () => goOn();
    /** Lets everything that waits for a promise go on. */
    const breathe = () => new Promise((resolve) => ((goOn = resolve), channel.port2.postMessage(null)));

    performance.now = () => now ?? own.now();
    Date.now = () => (now === null ? own.date() : Math.round(dateAtZero + now));
    window.setTimeout = (fn, ms = 0, ...args) => {
        if (now === null) return own.setTimeout.call(window, fn, ms, ...args);
        timers.set(++lastId, { at: now + Math.max(0, ms || 0), fn, args });
        return lastId;
    };
    window.clearTimeout = (id) => timers.delete(id) || own.clearTimeout.call(window, id);
    window.requestAnimationFrame = (fn) => {
        if (now === null) return own.requestAnimationFrame.call(window, fn);
        frames.set(++lastId, fn);
        return lastId;
    };
    window.cancelAnimationFrame = (id) => frames.delete(id) || own.cancelAnimationFrame.call(window, id);

    const numbers = (seed) => () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    window.playClock = {
        get now() {
            return now;
        },
        freeze(seed) {
            now = own.now();
            dateAtZero = own.date() - now;
            Math.random = numbers(seed);
            const next = numbers(seed + 1);
            crypto.getRandomValues = (list) => {
                for (let i = 0; i < list.length; i++) list[i] = Math.floor(next() * 2 ** 32);
                return list;
            };
        },
        /** Lets `ms` pass: runs the timers due by then, and then one frame. */
        async frame(ms) {
            const to = now + ms;
            for (;;) {
                let first = null;
                for (const [id, timer] of timers) if (timer.at <= to && (!first || timer.at < first.timer.at)) first = { id, timer };
                if (!first) break;
                timers.delete(first.id);
                now = Math.max(now, first.timer.at);
                first.timer.fn(...first.timer.args);
                await breathe();
            }
            now = to;
            const due = [...frames.values()];
            frames.clear();
            for (const fn of due) fn(now);
            await breathe();
        },
        /** The browser's own next frame. */
        realFrame: () => new Promise((resolve) => own.requestAnimationFrame.call(window, resolve)),
    };
}

/** Everything there is to tap beside the cards and the hexes. */
const PARTS = [".deck", ".hand-count", ".fuse", ".ledger-head", ".lrow", ".actions", ".btn.fury", ".rail .btn", ".rail .hit", ".wound-row", ".choice", ".lesson .close", ".lesson .more", ".log", '[title="Rules"]', '[title="More"]', '[title="Show tips again"]', '[title="Recenter the view"]', '[title^="Sound"]'];

/** One game: the page it is in and the player's hands. */
class Player {
    steps = [];
    faults = [];

    constructor(browser, url, board, number, out) {
        Object.assign(this, { browser, url, board, number, out });
        const next = rng(sha256(`play ${number}`).slice(0, 32));
        this.below = (n) => next() % n;
        this.pick = (list) => list[this.below(list.length)];
        this.isLucky = (chance) => this.below(10000) < chance * 10000;

        this.side = this.below(2);
        this.size = this.pick(SIZES);
        this.device = deviceOf(this.size);
        this.level = this.pick(["Easy", "Easy", "Medium", "Hard"]);
        this.isCalm = this.isLucky(0.15);
        this.hasTips = this.isLucky(0.5);
        this.at = `${board} game ${number} (${this.side === DRAGON ? "dragon" : "dwarves"}, ${this.size}, ${this.level}${this.isCalm ? ", less motion" : ""}${this.hasTips ? ", tips" : ""})`;
        // a finger or a mouse, but the same sizes for each
        this.sizes = SIZES.filter((size) => deviceOf(size).hasTouch === this.device.hasTouch);
        this.loads = 0;
        // the page counts from 0 again after each
        this.movesBefore = 0;
    }

    fault({ what, detail }) {
        this.faults.push({ at: this.at, what, detail: `${detail}, after ${this.steps.at(-1)}`, steps: this.steps.slice(-LAST_STEPS) });
    }

    /** Notes what the player does. */
    does(what) {
        this.steps.push(what);
        if (process.env.TRACE) console.log(`  ${this.at.slice(0, this.at.indexOf(" ("))} ${this.steps.length}: ${what}`);
    }

    /** Calls the function `name` of play-page.js. */
    ask = (name, ...args) => this.page.evaluate(([name, args]) => window.play[name](...args), [name, args]);

    async open() {
        this.context = await this.browser.newContext({ ...this.device, reducedMotion: this.isCalm ? "reduce" : "no-preference" });
        await this.context.addInitScript(installClock);
        this.page = await this.context.newPage();
        this.page.on("pageerror", (e) => this.fault({ what: "error in the page", detail: e.message }));
        this.page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GPU stall|GL Driver|Multiple instances of Three/.test(m.text()) && this.fault({ what: "error in the console", detail: m.text() }));
        this.cdp = await this.context.newCDPSession(this.page);
        await this.load();
        const { page } = this;
        await page.click(this.side === DRAGON ? "text=The Dragon" : "text=The Dwarves", { force: true });
        await page.click(`.seg label:has-text("${this.level}")`, { force: true });
        await page.click('button:has-text("Practice")', { force: true });
        await this.leaveOutTips();
        await this.ask("follow");
    }

    async leaveOutTips() {
        if (!this.hasTips) await this.page.evaluate(() => (window.wyrm.skipLessons(), window.wyrm.refresh()));
    }

    /** Loads the page, and has the game's own time stand still from then on. */
    async load() {
        const { page } = this;
        await page.goto(`${this.url}?theme=${this.number % 3 ? "dark" : "light"}&perf&board=${this.board}`);
        await page.waitForFunction(() => window.wyrmBoard?.artDone && !document.getElementById("loading"), null, { timeout: 240000 });
        await page.addScriptTag({ content: this.script });
        await page.evaluate((seed) => window.playClock.freeze(seed), this.number * 1000 + this.loads++);
        await setDrawing(page, false);
    }

    /* ---- hands ---- */

    /** Taps with the mouse or a finger, `times` in a row, and holds what happens against what the game says about it. */
    async tap(at, times = 1) {
        const { width, height } = this.page.viewportSize();
        // the browser takes a finger on the outermost pixels for one beside the page
        const point = [Math.max(2, Math.min(width - 3, at[0])), Math.max(2, Math.min(height - 3, at[1]))];
        if (times === 1) await this.ask("beforeTap", point);
        if (this.device.hasTouch) {
            for (let i = 0; i < times; i++) await this.page.touchscreen.tap(...point);
            // the browser makes the click of it a little later
            for (let i = 0; i < 2; i++) await this.page.evaluate(() => window.playClock.realFrame());
        }
        else await this.page.mouse.click(...point, { clickCount: times });
        if (times === 1) await this.ask("afterTap");
    }

    /** Presses at the first point and goes on to the others, with a frame between; lets go at the last one, unless something else `ends` it. */
    async drag(points, { button = "left", ends } = {}) {
        const { hasTouch } = this.device;
        const { mouse } = this.page;
        const touch = (type, [x, y] = []) => this.cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y, id: 0 }] });
        const [first, ...others] = points;
        if (hasTouch) await touch("touchStart", first);
        else {
            await mouse.move(...first);
            await mouse.down({ button });
        }
        for (const point of others) {
            await (hasTouch ? touch("touchMove", point) : mouse.move(...point));
            await this.ask("run", 34);
        }
        await ends?.();
        await (hasTouch ? touch("touchEnd") : mouse.up({ button }));
    }
    /** So many points on the way from one to the other. */
    way = ([x, y], [toX, toY], n = 5) => Array.from({ length: n + 1 }, (_, i) => [x + ((toX - x) * i) / n, y + ((toY - y) * i) / n]);

    anywhere() {
        const { width, height } = this.page.viewportSize();
        return [this.below(width), this.below(height)];
    }
    async someCard() {
        return this.ask("pointOn", ".hand > .card .card-press", this.below(6));
    }
    async someHex() {
        const [q, r] = this.pick([[0, 0], [1, 0], [2, 0], [0, 1], [0, 2], [-1, 0], [-2, 0], [0, -1], [0, -2], [1, -1], [2, -2], [2, -1], [1, -2], [-1, 1], [-2, 2], [-1, 2], [-2, 1], [1, 1], [-1, -1]]);
        const [x, y] = await this.ask("pointOfHex", [q, r]);
        // seldom the very middle
        return [Math.round(x) + this.below(17) - 8, Math.round(y) + this.below(17) - 8];
    }
    isOnScreen([x, y]) {
        const { width, height } = this.page.viewportSize();
        return x >= 0 && y >= 0 && x < width && y < height;
    }

    /* ---- what a clumsy player does ---- */

    slips = {
        async "taps a hex"() {
            const point = await this.someHex();
            if (this.isOnScreen(point)) await this.tap(point);
        },
        async "taps a card"() {
            const point = await this.someCard();
            if (point) await this.tap(point);
        },
        async "taps a part"() {
            const selector = this.pick(PARTS);
            const point = await this.ask("pointOn", selector, this.below(8));
            this.steps[this.steps.length - 1] += ` (${selector})`;
            if (point) await this.tap(point);
        },
        async "taps anywhere"() {
            await this.tap(this.anywhere());
        },
        async "taps twice"() {
            const point = this.isLucky(0.5) ? await this.someCard() : this.isLucky(0.5) ? await this.someHex() : await this.ask("pointOn", this.pick(PARTS), this.below(8));
            if (point && this.isOnScreen(point)) await this.tap(point, 2);
        },
        async "drags a card"() {
            const from = await this.someCard();
            const to = this.isLucky(0.7) ? await this.someHex() : this.anywhere();
            if (!from) return;
            // a finger takes a card up before it goes anywhere
            await this.drag([...this.way(from, [from[0], from[1] - 60], 3), ...this.way([from[0], from[1] - 60], to)]);
        },
        async "gives up a drag"() {
            const from = await this.someCard();
            if (!from) return;
            const to = [from[0], from[1] - 120];
            await this.drag(this.way(from, to), { ends: () => this.pick([() => this.page.keyboard.press("Escape"), () => this.page.evaluate(() => window.dispatchEvent(new Event("blur"))), () => this.ask("run", 3000)])() });
        },
        async "turns the hand"() {
            const from = await this.someCard();
            if (from) await this.drag(this.way(from, [from[0] + this.below(400) - 200, from[1] + 4]));
        },
        async "holds a card"() {
            const point = await this.someCard();
            if (!point) return;
            if (this.device.hasTouch) await this.drag([point], { ends: () => this.ask("run", 700) });
            else await this.page.mouse.click(...point, { button: "right" });
        },
        async "turns the board"() {
            const from = await this.someHex();
            if (this.isOnScreen(from)) await this.drag(this.way(from, [from[0] + this.below(300) - 150, from[1] + this.below(120) - 60]), { button: "right" });
        },
        async "zooms"() {
            const at = await this.someHex();
            if (this.device.hasTouch || !this.isOnScreen(at)) return;
            await this.page.mouse.move(...at);
            await this.page.mouse.wheel(0, this.pick([-300, -100, 100, 300]));
        },
        async "changes the window"() {
            const [width, height] = this.pick(this.sizes).split("x").map(Number);
            await this.page.setViewportSize({ width, height });
            this.steps[this.steps.length - 1] += ` to ${width}x${height}`;
            await this.page.evaluate(() => window.playClock.realFrame().then(window.playClock.realFrame));
        },
        async "presses keys"() {
            for (let i = 1 + this.below(4); i > 0; i--) await this.page.keyboard.press(this.pick(["Escape", "Tab", "Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "i"]));
        },
        async "goes to the lobby"() {
            const point = await this.ask("pointOn", '[title="Back to the games"]');
            if (point) await this.tap(point);
        },
        async "loads the page again"() {
            const kept = await this.ask("state");
            this.movesBefore += (await this.ask("look")).moves;
            await this.page.mouse.move(1, 1);
            await this.load();
            await this.page.click('button:has-text("Continue")', { force: true });
            await this.leaveOutTips();
            await this.ask("follow", kept);
        },
        async "resigns"() {
            const more = await this.ask("pointOn", '[title="More"]');
            if (more) await this.tap(more);
            for (const title of ["Resign", "Tap again to resign"]) {
                const point = await this.ask("pointOn", `[title="${title}"]`);
                if (point) await this.tap(point);
            }
        },
    };
    /** How often each of them comes, among the others. */
    static OFTEN = { "taps a hex": 24, "taps a card": 18, "taps a part": 20, "taps anywhere": 8, "taps twice": 8, "drags a card": 14, "gives up a drag": 4, "turns the hand": 6, "holds a card": 3, "turns the board": 3, zooms: 2, "changes the window": 4, "presses keys": 6, "goes to the lobby": 2, "loads the page again": 1.5, resigns: 0.2 };

    async slip() {
        const total = Object.values(Player.OFTEN).reduce((sum, n) => sum + n, 0);
        let left = (this.below(1000) / 1000) * total;
        const [name] = Object.entries(Player.OFTEN).find(([, n]) => (left -= n) < 0);
        this.does(name);
        await this.slips[name].call(this);
    }

    /* ---- the game ---- */

    async leaveDialog(name) {
        this.does(`closes "${name}"`);
        if (this.isLucky(0.6)) return this.page.keyboard.press("Escape");
        const close = await this.ask("pointOn", "[aria-modal=true] [title=Close]");
        if (close) await this.tap(close);
        else await this.tap([4, this.page.viewportSize().height - 4]);
    }

    /** One tap towards the move `goal`. Returns whether it was made. */
    async stepTo(goal) {
        const step = await this.ask("stepTo", goal);
        const { what, point, swipe, hidden, problem, isMoving, pause } = step;
        this.does(`${what}${swipe ? ", which has to be turned to" : ""} (for ${describe(goal)})`);
        if (point && pause) await this.ask("run", pause);
        // dragged onto its target at once, as far as that is clear
        if (point && what === "a card" && goal.t === "play" && (goal.to ?? goal.dir) !== undefined && this.isLucky(0.4)) {
            const to = goal.to && (await this.ask("pointOfHex", goal.to));
            if (to && this.isOnScreen(to)) {
                this.steps[this.steps.length - 1] += ", by a drag";
                await this.drag([...this.way(point, [point[0], point[1] - 60], 3), ...this.way([point[0], point[1] - 60], to)]);
                return true;
            }
        }
        if (point) await this.tap(point);
        else if (swipe) {
            const { width } = this.page.viewportSize();
            const from = (await this.someCard()) ?? [width / 2, this.page.viewportSize().height - 60];
            await this.drag(this.way(from, [from[0] + swipe * 90, from[1]]));
        } else if (hidden) await this.page.evaluate((hex) => window.wyrm.tapHex(...hex), hidden);
        else {
            // something may still be on its way
            if (!isMoving && this.hasWaited) this.fault({ what: "a tap towards a move can't be made", detail: `${what}: ${problem}` });
            this.hasWaited = !this.hasWaited;
            await this.ask("run", 2500);
            return false;
        }
        this.hasWaited = false;
        return true;
    }

    async play() {
        let goal = null;
        let steps = 0;
        let isEnding = false;
        while (this.steps.length < LONGEST_GAME && this.faults.length < MOST_FAULTS) {
            for (const fault of await this.ask("takeFaults")) this.fault(fault);
            if (this.faults.length) await this.takePicture();
            const now = await this.ask("look");
            if (now.screen === "dialog") {
                await this.leaveDialog(now.dialog);
                await this.ask("run", 100);
                continue;
            }
            if (now.screen === "lobby") {
                this.does("opens the game again");
                await this.page.click(this.isLucky(0.5) && !now.isOver ? ".entry" : ".lists .entry", { force: true });
                await this.ask("follow");
                await this.ask("run", 34);
                continue;
            }
            if (now.isOver) {
                if (isEnding) break;
                isEnding = true;
                this.does("sees the end");
                await this.ask("run", 12000);
                await this.ask("checkAtRest");
                continue;
            }
            if (!now.isMine) {
                if (this.isLucky(0.12)) await this.slip();
                else {
                    this.does("waits for the computer");
                    await this.ask("untilMine", ANSWERS_WITHIN);
                    const then = await this.ask("look");
                    if (then.screen === "game" && !then.isMine && !then.isOver) {
                        this.fault({ what: "the computer never moves", detail: then.state });
                        break;
                    }
                }
                continue;
            }

            if (now.n !== goal?.n) {
                const all = await this.ask("moves");
                // cards make the better game: more happens in it
                const cards = all.filter(({ t }) => t === "play");
                const wanted = cards.length && this.isLucky(0.7) ? cards : all;
                goal = { n: now.n, act: this.pick(this.pick([...Map.groupBy(wanted, ({ t, k }) => k ?? t).values()])) };
                steps = 0;
            }
            if (this.isLucky(CLUMSY)) {
                this.hasWaited = false;
                await this.slip();
            } else {
                // the wounds may go anywhere
                if (now.wounds && this.isLucky(0.5)) {
                    const point = await this.ask("pointOn", ".wound-row:not([aria-disabled=true])", this.below(3));
                    this.does("picks a part for the wound");
                    if (point) await this.tap(point);
                }
                await this.stepTo(goal.act);
                if (++steps > MOST_STEPS) {
                    this.fault({ what: "a move that the rules allow can't be made", detail: describe(goal.act) });
                    break;
                }
            }
            if ((await this.ask("look")).screen !== "game") continue;
            await this.ask("checkScreen");
            // often at once, sometimes after a look
            await this.ask("run", this.pick([0, 0, 34, 100, 300, 700, 1500, DOUBLE_CLICK]));
            if (this.isLucky(0.12) && (await this.ask("look")).screen === "game") {
                this.does("looks on until all is still");
                await this.ask("run", COMES_TO_REST);
                await this.ask("checkAtRest");
            }
        }
        for (const fault of await this.ask("takeFaults")) this.fault(fault);
        if (this.steps.length >= LONGEST_GAME) this.fault({ what: "the game never ends", detail: `${LONGEST_GAME} steps` });
        return this.movesBefore + (await this.ask("look")).moves;
    }

    /** Takes a picture of the game at its first fault. */
    async takePicture() {
        if (this.picture) return;
        this.picture = join(this.out, `play-${this.board}-${this.number}.png`);
        try {
            await this.ask("draw");
            await this.ask("run", 34);
            await this.page.screenshot({ path: this.picture, scale: "css" });
            await setDrawing(this.page, false);
            console.log(this.picture);
        } catch (e) {
            console.log(`no picture of ${this.at}: ${e.message.split("\n")[0]}`);
        }
    }

    async run() {
        let moves = 0;
        try {
            await this.open();
            moves = await this.play();
        } catch (e) {
            this.fault({ what: "the game can't be played on", detail: e.message.split("\n")[0] });
        }
        if (this.faults.length && this.page) await this.takePicture();
        await this.context?.close();
        return { moves, steps: this.steps.length };
    }
}

/** A move in a few words. */
const describe = ({ t, k, n, ...rest }) => [k ? `${k} ${n || ""}`.trim() : t, ...["to", "target", "dir", "moves", "dwarves", "cards", "block", "pos"].filter((key) => rest[key] !== undefined).map((key) => `${key} ${JSON.stringify(rest[key])}`)].join(" ");

export async function play(browser, out, games) {
    const first = Number(process.env.SEED ?? 1);
    const jobs = Array.from({ length: games }, (_, i) => first + i).flatMap((number) => boards().map((board) => ({ board, number })));
    const { url, close } = await serveWidget();
    const script = await pageScript("play-page.js");
    const found = {};
    const faults = [];
    let done = 0;
    const work = async () => {
        while (jobs.length) {
            const { board, number } = jobs.shift();
            const player = Object.assign(new Player(browser, url, board, number, out), { script });
            const { moves, steps } = await player.run();
            found[`${board} ${String(number).padStart(4, "0")}`] = { at: player.at, moves, steps };
            faults.push(...player.faults);
            console.log(`${String(++done).padStart(4)}  ${player.at}: ${moves} moves, ${steps} steps${player.faults.length ? `, ${player.faults.length} FAULTS: ${[...new Set(player.faults.map(({ what }) => what))].join("; ")}` : ""}`);
        }
    };
    try {
        await Promise.all(Array.from({ length: Number(process.env.PAGES ?? 8) }, work));
    } finally {
        close();
    }
    const all = Object.values(found);
    const sum = (key) => all.reduce((total, game) => total + game[key], 0);
    console.log(`${all.length} games, ${sum("moves")} moves, ${sum("steps")} steps`);
    reportFaults(out, "play", { found, faults });
}

// What the first game teaches: each lesson once, at its moment, and never in the way.
import "./room-stubs.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CARDS, actorOf, applyAct, initialState, keyOf, legalActions, playOptions, rng, sha256, wireAct } from "../rules.js";
import { cancelPick, cardClick, press, setOpt, tapHex, tapHit } from "./choices.js";
import { LESSONS, closeLesson, repeatLessons, shownLesson, skipLessons, syncLessons } from "./lessons.js";
import { opened } from "./open-game.js";
import { BOT } from "./practice.js";
import { closeGame, openGame, refresh } from "./screens.js";
import { say } from "../view/store.js";
import { games, me } from "./state.js";
import { staysPut, tapsFor } from "./turn-fixture.js";
import { picks, turnState } from "./turn.js";

vi.mock("./board-view.js", () => ({ draw() {}, resize() {}, worldHex() {} }));
vi.mock("../sfx.js", () => ({ Sfx: { cancel() {}, play() {} } }));
vi.mock("../audio.js", () => ({ sound() {}, music() {} }));
vi.mock("./sound.js", () => ({ playFx() {} }));
vi.mock("./practice.js", async (original) => ({ ...(await original()), botSoon() {} }));
vi.stubGlobal("requestAnimationFrame", () => 0);

const [DRAGON, DWARVES] = [0, 1];
const cardWith = (side, ...kinds) => CARDS.findIndex((c) => c.side === side && c.opts.map((o) => o.k).join() === kinds.join());

/** Opens a practice game in which the player has seat `slot`. */
function open(state, slot) {
    closeGame();
    const players = [BOT, BOT];
    players[slot] = me;
    const g = { gid: "practice-1", local: true, creator: me, players, state, n: 0, log: [], early: [], outbox: [], ts: 0 };
    games.set(g.gid, g);
    openGame(g.gid);
    return g;
}
/** A game in its first turns, after `change` has set the scene. */
function inPlay(slot, change = () => {}) {
    const kept = applyAct(initialState(sha256("lessons")), { t: "keep" });
    const state = structuredClone(applyAct(kept, { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
    Object.assign(state, { turn: slot, actionsUsed: 0, actionsMax: 2, dragonFirstDone: true });
    change(state);
    return open(state, slot);
}
/** The player has made the first of two actions. */
const halfway = (st) => (st.actionsUsed = 1);
const shown = () => shownLesson()?.id ?? null;
/** The game goes on by one move, whoever makes it, to the state that `change` makes of it. */
function goOn(g, change = () => {}) {
    g.state = structuredClone(g.state);
    g.state.n++;
    change(g.state);
    refresh();
}

// the clock that says whether a lesson stood there long enough to be read
let clock = 0;
/** The player looks at the screen for so many seconds. */
const pass = (seconds) => (clock += seconds * 1000);
vi.spyOn(performance, "now").mockImplementation(() => clock);

beforeEach(() => {
    closeGame();
    games.clear();
    document.documentElement.dataset.shape = "wide";
});

describe("a lesson", () => {
    /** The moment of each lesson: the seat, the state of the rules, and what the player has picked since. */
    const MOMENTS = {
        "new-hand"() {
            open(applyAct(initialState(sha256("lessons")), { t: "keep" }), DWARVES);
            tapHex(2, 0);
        },
        blocking: () => inPlay(DRAGON, (st) => Object.assign(st, { turn: DWARVES, pending: { attacker: DWARVES, defender: DRAGON, k: "strike", by: [1], hits: [{ target: -1, dmg: 1 }], alloc: [1] } }) && (st.hands[DRAGON] = [cardWith(DRAGON, "guard")])),
        armour: () => inPlay(DRAGON, halfway),
        fire() {
            const fire = cardWith(DRAGON, "fire");
            inPlay(DRAGON, (st) => (st.hands[DRAGON] = [fire]));
            cardClick(fire);
        },
        goal: () => inPlay(DRAGON),
        net: () => inPlay(DRAGON, (st) => (st.dragon.netted = true)),
        "full-row": () => inPlay(DRAGON, (st) => halfway(st) && (st.dragon.w = [4, 2, 0, 0])),
        "hand-limit": () => inPlay(DRAGON, (st) => st.hands[DRAGON].push(...st.decks[DRAGON].splice(0, 7 - st.hands[DRAGON].length)) && (st.needDiscard = 1)),
        actions: () => inPlay(DRAGON, halfway),
        "no-block": () => inPlay(DWARVES, (st) => halfway(st) && (st.hands[DWARVES] = [cardWith(DWARVES, "march")])),
        timer: () => inPlay(DWARVES, (st) => halfway(st) && st.hands[DWARVES].pop()),
        "line-of-fire": () => inPlay(DWARVES, halfway),
        valley: () => inPlay(DWARVES, (st) => halfway(st) && st.dwarves.forEach((d) => (d.hp = 1))),
        fury: () => inPlay(DWARVES, halfway),
        "card-details": () => open(initialState(sha256("lessons")), DRAGON),
        swipe() {
            document.documentElement.dataset.shape = "tall";
            inPlay(DRAGON, (st) => halfway(st) && st.hands[DRAGON].push(...st.decks[DRAGON].splice(0, 5 - st.hands[DRAGON].length)));
        },
    };

    it.each(LESSONS.map(({ id }) => id))("%s comes at its moment, and once closed never again", (id) => {
        MOMENTS[id]();
        skipLessons(id);
        expect(shown()).toBe(id);
        const { cue, text } = shownLesson();
        // as much as a phone's rail has room for, together
        expect(`${cue} ${text}`.trim()).toMatch(id === "blocking" ? /^[A-Z].{30,60}\.$/ : /^[A-Z].{30,106}\.$/);

        closeLesson();
        expect(shown()).toBe(null);
        closeGame();
        games.clear();
        MOMENTS[id]();
        expect(shown()).toBe(null);
    });

    it("is not shown, nor learned, before its moment", () => {
        const g = inPlay(DRAGON);
        skipLessons("net");
        expect(shown()).toBe(null);
        goOn(g);
        goOn(g, (st) => (st.dragon.netted = true));
        expect(shown()).toBe("net");
    });

    it("makes way for a picked card, comes back when it is put back, and is learned with the next move", () => {
        const g = inPlay(DRAGON, halfway);
        skipLessons("actions");
        const card = g.state.hands[DRAGON].find((id) => CARDS[id].opts.some((o) => o.k === "move" || o.k === "flight"));
        cardClick(card);
        expect([turnState() === "ready", shown()]).toEqual([false, null]);
        cancelPick();
        expect(shown()).toBe("actions");
        pass(10);
        press("draw");
        expect(shown()).toBe(null);
        closeGame();
        inPlay(DRAGON, halfway);
        expect([turnState(), shown()]).toEqual(["ready", null]);
    });

    it("stays until it could be read, and counts only the time in which it shows", () => {
        const g = inPlay(DRAGON, halfway);
        skipLessons("actions");
        pass(1);
        goOn(g);
        expect(shown()).toBe("actions");
        const card = g.state.hands[DRAGON].find((id) => CARDS[id].opts.some((o) => o.k === "move" || o.k === "flight"));
        cardClick(card);
        pass(60);
        cancelPick();
        goOn(g);
        expect(shown()).toBe("actions");
        // it needs more than 5 seconds, and the player has had 1
        pass(4.5);
        goOn(g);
        expect(shown()).toBe(null);
    });

    it("is not read while a sentence stands in its place", () => {
        const g = inPlay(DRAGON, halfway);
        skipLessons("actions");
        // a greyed card says why for 4.5 seconds and more
        say("Guard: you can only use it to block an attack.");
        pass(6);
        goOn(g);
        expect(shown()).toBe("actions");
        pass(6);
        goOn(g);
        expect(shown()).toBe(null);
    });

    it("is not read while news of a slow move stands in its place", () => {
        const g = inPlay(DRAGON, halfway);
        skipLessons("actions");
        pass(1);
        g.outbox = [{ errand: { trouble: "slow" } }];
        syncLessons();
        pass(60);
        g.outbox = [];
        goOn(g);
        expect(shown()).toBe("actions");
        // with the second before the news it is enough
        pass(4.5);
        goOn(g);
        expect(shown()).toBe(null);
    });

    it("waits for the second action of a turn, but for what the player has to know at once", () => {
        const g = inPlay(DWARVES);
        repeatLessons();
        const inTurns = [];
        for (let turn = 0; turn < 3; turn++) {
            for (const actionsUsed of [0, 1]) {
                goOn(g, (st) => Object.assign(st, { turn: DWARVES, actionsUsed }));
                inTurns.push(shown());
                pass(10);
            }
            goOn(g, (st) => (st.turn = DRAGON));
            expect(shown()).toBe(null);
        }
        expect(inTurns).toEqual([null, "card-details", null, "line-of-fire", null, "goal"]);
    });

    it("leaves the player alone for the rest of a moment in which they closed one", () => {
        const g = inPlay(DWARVES, halfway);
        repeatLessons();
        expect(shown()).toBe("card-details");
        closeLesson();
        expect(shown()).toBe(null);
        refresh();
        expect(shown()).toBe(null);
        goOn(g);
        expect(shown()).toBe("line-of-fire");
    });

    it("about a new hand is gone once the hand is new", () => {
        open(applyAct(initialState(sha256("lessons")), { t: "keep" }), DWARVES);
        skipLessons("new-hand");
        tapHex(2, 0);
        expect(shown()).toBe("new-hand");
        press("redraw");
        expect(shown()).toBe(null);
    });

    it("does not say that a draw is free when it makes the player discard", () => {
        const g = inPlay(DWARVES, (st) => halfway(st) && st.hands[DWARVES].push(...st.decks[DWARVES].splice(0, 2)) && st.hands[DWARVES].pop());
        skipLessons("timer");
        expect([g.state.hands[DWARVES].length, shown()]).toEqual([5, null]);
        goOn(g, (st) => st.hands[DWARVES].pop());
        expect(shown()).toBe("timer");
    });

    it("speaks to the side that plays", () => {
        const texts = [DRAGON, DWARVES].map((slot) => {
            games.clear();
            inPlay(slot, halfway);
            skipLessons("goal");
            return shownLesson().text;
        });
        expect(texts[0]).toMatch(/^Kill all three dwarves/);
        expect(texts[1]).toMatch(/^Kill the dragon/);
    });

    it("does not say that a dragon without Move is stuck, nor speak of two actions beside three", () => {
        inPlay(DRAGON, (st) => halfway(st) && (st.dragon.w = [4, 0, 0, 3]));
        skipLessons("full-row");
        expect(shownLesson().text).toBe("Move is full of wounds: you can't use Move for the rest of the game.");
        games.clear();
        const g = inPlay(DWARVES, halfway);
        skipLessons("actions");
        expect(shown()).toBe("actions");
        skipLessons("actions");
        goOn(g, (st) => Object.assign(st, { actionsMax: 3, furyUsed: true }));
        expect(shown()).toBe(null);
    });

    it("does not say that a netted dragon breathes fire, which it can't with its Fire full", () => {
        const g = inPlay(DWARVES, (st) => halfway(st) && Object.assign(st.dragon, { netted: true, w: [4, 0, 2, 2] }));
        skipLessons("net");
        expect(shown()).toBe("net");
        expect(g.state.hands[DRAGON].concat(g.state.decks[DRAGON]).some((id) => playOptions(g.state, DRAGON, id).some(({ k }) => k === "fire"))).toBe(false);
        expect(shownLesson().text).toBe("A netted dragon can still attack. It needs a whole turn to break free.");
    });

    it("about anything but the net waits until the dragon is free", () => {
        const g = inPlay(DRAGON, (st) => (st.dragon.netted = true));
        repeatLessons();
        expect(shown()).toBe("net");
        pass(10);
        goOn(g, (st) => (st.actionsUsed = 1));
        expect(shown()).toBe(null);
        goOn(g, (st) => Object.assign(st, { actionsUsed: 0 }) && (st.dragon.netted = false));
        expect(shown()).toBe("goal");
    });

    it("is not for somebody who only watches", () => {
        const g = inPlay(DRAGON);
        repeatLessons();
        g.players = ["@ann:x", "@ben:x"];
        refresh();
        expect([turnState(), shown()]).toEqual(["watching", null]);
    });
});

describe("a first game", () => {
    /** Makes the move `act` as the player does, with taps, and calls `look` after each. */
    function makeMove(act, look) {
        const does = (tap) => (tap(), look());
        const { st } = picks();
        const isDue = () => st === picks().st;
        if (act.t === "place") {
            act.pos.forEach((hex) => does(() => tapHex(...hex)));
            does(() => press("place"));
        } else if (act.t === "respond") {
            act.block.forEach((i) => does(() => tapHit(i)));
            does(() => press("respond"));
        } else if (act.t === "discard") {
            act.cards.forEach((id) => does(() => cardClick(id)));
            does(() => press("discard"));
        } else if (act.t !== "play") does(() => press(act.t));
        else {
            does(() => cardClick(act.card));
            if (turnState() === "option") does(() => setOpt(act.opt));
            for (const { q, r } of tapsFor(st, act)) {
                // a pick with one possible answer is made for the player
                const { chosen, cur } = picks();
                if (!isDue() || (chosen && keyOf(chosen) === keyOf(act))) break;
                if (cur === -1 || st.dwarves[cur].pos.join() !== [q, r].join()) does(() => tapHex(q, r));
            }
            // on to the wounds, and then the play itself
            for (let i = 0; i < 2 && isDue(); i++) does(() => press("play"));
        }
        if (isDue()) throw new Error(`the move ${JSON.stringify(act)} was not made: ${turnState()}`);
    }

    /** Plays a whole game with taps, both sides at random. Returns every lesson as it came up, with the moments, and the game's states. */
    function playThrough(seed, slot) {
        const random = rng(sha256(seed).slice(0, 32));
        const g = open(initialState(sha256(seed)), slot);
        const lessons = [];
        const states = [];
        const look = () => {
            pass(10);
            const id = shown();
            if (id && id !== lessons.at(-1)?.id) lessons.push({ id, move: g.state.n });
        };
        refresh();
        look();
        for (let i = 0; i < 400 && g.state.winner === -1; i++) {
            const acts = legalActions(g.state).filter((act) => !staysPut(g.state, act));
            // cards make the better game, so that more happens in it
            const plays = acts.filter((act) => act.t === "play");
            const act = random() % 3 && plays.length ? plays[random() % plays.length] : acts[random() % acts.length];
            if (actorOf(g.state) === slot) makeMove(act, look);
            else {
                g.state = applyAct(g.state, act.t === "play" ? wireAct(act) : act);
                refresh();
                look();
            }
            states.push(JSON.stringify(g.state));
        }
        expect(g.state.winner).not.toBe(-1);
        return { lessons, states };
    }

    const FOR_BOTH = ["blocking", "armour", "goal", "net", "hand-limit", "actions", "timer", "no-block", "valley", "card-details"];
    const TAUGHT = { [DRAGON]: ["fire", "full-row", ...FOR_BOTH], [DWARVES]: ["new-hand", "line-of-fire", "fury", ...FOR_BOTH] };

    // in these games everything comes up
    it.each([["dragon", DRAGON, "first4"], ["dwarves", DWARVES, "deck28"]])("teaches the %s everything, one thing at a time and none twice", (_, slot, seed) => {
        open(initialState(sha256(seed)), slot);
        repeatLessons();
        closeGame();
        const { lessons } = playThrough(seed, slot);
        const ids = lessons.map(({ id }) => id);
        expect(ids.toSorted()).toEqual(TAUGHT[slot].toSorted());
        expect(ids[0]).toBe(slot === DRAGON ? "card-details" : "new-hand");

        // the next game, and the same one again, teach nothing any more
        for (const other of ["second", seed]) {
            closeGame();
            expect(playThrough(other, slot).lessons).toEqual([]);
        }
    });

    it("never repeats a lesson nor keeps the player from a move, whatever happens in it", () => {
        for (let i = 0; i < 40; i++) {
            const slot = i % 2;
            open(initialState(sha256("x")), slot);
            repeatLessons();
            closeGame();
            const taught = playThrough("any" + i, slot);
            const ids = taught.lessons.map(({ id }) => id);
            expect(new Set(ids).size, `game ${i}: ${ids}`).toBe(ids.length);
            closeGame();
            // the same taps without lessons make the same game
            open(initialState(sha256("x")), slot);
            skipLessons();
            closeGame();
            const plain = playThrough("any" + i, slot);
            expect(plain.lessons).toEqual([]);
            expect(taught.states).toEqual(plain.states);
        }
    });

    it("keeps what is learned on the device", () => {
        const setItem = vi.spyOn(window.localStorage, "setItem");
        inPlay(DRAGON);
        repeatLessons();
        expect(setItem).toHaveBeenLastCalledWith("wyrmhunt.lessons", "");
        closeLesson();
        expect(setItem).toHaveBeenLastCalledWith("wyrmhunt.lessons", "goal");
        expect(opened().lessons.shown).toBe(null);
    });
});

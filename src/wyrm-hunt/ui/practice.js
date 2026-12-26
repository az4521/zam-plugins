// Practice games against the computer.
import { AREAS, CARDS, DWARVES, actorOf, applyAct, hk, initialState, legalActions, onBoard, randomHex, wireAct } from "../rules.js";
import { LEVELS, thinkMove } from "../ai.js";
import { refreshView } from "../view/store.js";
import { storeGet, storeSet } from "./dom.js";
import { isOpen } from "./open-game.js";
import { describeMove, isDone, pushLog } from "./room.js";
import { refresh } from "./screens.js";
import { playFx } from "./sound.js";
import { games, me, ui } from "./state.js";

// A practice game lives only on this device: no room events. The computer plays the other
// side (ai.js). The latest unfinished one is kept in local storage, so a reload can go on.
export const BOT = "@computer:practice";
// the computer's move comes after a pause, long enough to follow what just happened; it
// starts thinking within that pause
const BOT_THINK_AFTER_MS = 700;
const BOT_MOVE_AFTER_MS = 1150;
// it also waits until the last move has played out on the board, but no longer than this
const BOT_WAITS_FOR_BOARD_MS = 6000;

function practiceGame({ gid, side, level, state, n, log, ts }) {
    const g = {
        gid,
        local: true,
        creator: me,
        players: [null, null],
        state,
        level, // the computer's strength: "easy", "medium" or "hard"
        buffer: new Map(),
        early: [],
        outbox: [],
        n,
        last: null,
        log,
        cancelled: false,
        resignedBy: -1,
        rematchOf: null,
        merged: null,
        ts,
    };
    g.players[side] = me;
    g.players[1 - side] = BOT;
    return g;
}

export function newPractice(side, level) {
    const gid = "practice-" + randomHex(8);
    const g = practiceGame({ gid, side, level, state: initialState(randomHex(32)), n: 0, log: [], ts: Date.now() });
    games.set(gid, g);
    keepPractice();
    botSoon(g);
    return gid;
}
/** Applies a move in a practice game. Returns whether it was legal. */
export function applyLocal(g, who, act) {
    const next = applyAct(g.state, act);
    if (!next) return false;
    g.state = next;
    g.n++;
    g.last = {
        n: g.n,
        sender: who,
        act,
        fx: next.fx,
        live: false,
        shown: true,
    };
    pushLog(g, describeMove(who, act, next));
    g.ts = Date.now();
    keepPractice();
    if (isOpen(g.gid)) playFx(next.fx, next.winner);
    return true;
}
/** Resolves once the board has played out the moves of game `g`, or at `deadline` (performance.now()). A game that is not on screen has nothing to wait for. */
async function boardPlayedOut(g, deadline) {
    while (isOpen(g.gid) && ui.board3d && !ui.board3d.hasPlayedOut() && performance.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 60));
}

/** Lets the computer move after a pause, for as long as it is its turn. */
export function botSoon(g) {
    if (g.botTimer || isDone(g) || g.players[actorOf(g.state)] !== BOT) return;
    const started = performance.now();
    const timer = setTimeout(async () => {
        const state = g.state;
        let act;
        try {
            act = await thinkMove(state, g.level);
        } catch (err) {
            // an error in the thinking must not stop the game: play a simple legal move instead
            console.warn("Wyrm Hunt: the computer failed to think, it plays a simple move", err);
            const legal = legalActions(state);
            const simple = legal.find((a) => a.t !== "redraw") ?? legal[0];
            act = simple && (simple.t === "play" ? wireAct(simple) : simple);
        }
        const left = started + BOT_MOVE_AFTER_MS - performance.now();
        if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
        await boardPlayedOut(g, started + BOT_WAITS_FOR_BOARD_MS);
        if (g.botTimer !== timer) return;
        g.botTimer = 0;
        // resigned, deleted or moved on while the computer was thinking: drop its answer
        if (games.get(g.gid) !== g || g.state !== state || isDone(g)) return;
        if (act) applyLocal(g, BOT, act);
        if (isOpen(g.gid)) refresh();
        else refreshView();
        if (act) botSoon(g);
    }, BOT_THINK_AFTER_MS);
    g.botTimer = timer;
}

/* ---- the saved game --------------------------------------------------------------------- */

const SAVE_KEY = "wyrmhunt.practice." + me;
const SAVE_VERSION = 1;

/** Saves the latest unfinished practice game, or forgets the saved one when none is left. */
export function keepPractice() {
    let latest = null;
    for (const g of games.values()) if (g.local && !isDone(g) && (!latest || g.ts >= latest.ts)) latest = g;
    if (!latest) return storeSet(SAVE_KEY, "");
    const { gid, level, state, n, log, ts } = latest;
    storeSet(SAVE_KEY, JSON.stringify({ v: SAVE_VERSION, gid, side: latest.players.indexOf(me), level, state, n, log, ts }));
}

/** Brings the saved practice game back into the games; a damaged or outdated one is dropped. */
export function restorePractice() {
    const text = storeGet(SAVE_KEY);
    if (!text) return;
    try {
        const saved = JSON.parse(text);
        if (isSavedGame(saved)) {
            games.set(saved.gid, practiceGame(saved));
            return;
        }
    } catch (_) {
        // damaged beyond reading: dropped below, like any other bad entry
    }
    storeSet(SAVE_KEY, "");
}

const isCount = (x, most) => Number.isInteger(x) && x >= 0 && x <= most;
const isHex = (pos) => Array.isArray(pos) && pos.length === 2 && pos.every(Number.isInteger) && onBoard(pos[0], pos[1]);

/** Whether `saved` can be played on. A missing part may throw instead, which counts as no. */
function isSavedGame(saved) {
    const { v, gid, side, level, state, n, log, ts } = saved;
    return (
        v === SAVE_VERSION &&
        typeof gid === "string" &&
        gid.startsWith("practice-") &&
        (side === 0 || side === 1) &&
        LEVELS.includes(level) &&
        isCount(n, Number.MAX_SAFE_INTEGER) &&
        Array.isArray(log) &&
        log.every((entry) => entry && typeof entry === "object") &&
        Number.isFinite(ts) &&
        isUnfinishedState(state) &&
        legalActions(state).length > 0
    );
}

function isUnfinishedState(st) {
    const { dragon, dwarves, pending } = st;
    // every card at most once, and on its own side
    const cardsFit = [0, 1].every((side) => {
        const cards = st.hands[side].concat(st.decks[side]);
        return new Set(cards).size === cards.length && cards.every((id) => CARDS[id]?.side === side);
    });
    const taken = [dragon.pos, ...dwarves.filter((d) => d.alive).map((d) => d.pos)];
    const placed = st.phase === "play" ? taken.every(isHex) && new Set(taken.map((pos) => hk(...pos))).size === taken.length : isHex(dragon.pos) && dwarves.every((d) => d.pos === null);
    const pendingFits =
        pending === null ||
        ((pending.attacker === 0 || pending.attacker === 1) &&
            pending.defender === 1 - pending.attacker &&
            Array.isArray(pending.by) &&
            Array.isArray(pending.alloc) &&
            pending.hits.length > 0 &&
            pending.hits.every((h) => (h.target === -1 || isCount(h.target, dwarves.length - 1)) && isCount(h.dmg, 3)));
    return (
        cardsFit &&
        placed &&
        pendingFits &&
        st.winner === -1 &&
        ["hands", "setup", "play"].includes(st.phase) &&
        (st.turn === 0 || st.turn === 1) &&
        isCount(st.n, Number.MAX_SAFE_INTEGER) &&
        isCount(st.actionsUsed, 3) &&
        isCount(st.actionsMax, 3) &&
        isCount(st.needDiscard, 2) &&
        st.redrawn.length === 2 &&
        Array.isArray(st.fx) &&
        dragon.w.length === AREAS.length &&
        dragon.w.every((wounds, area) => isCount(wounds, AREAS[area].cap)) &&
        dwarves.length === DWARVES.length &&
        dwarves.every((d, i) => isCount(d.hp, DWARVES[i].hp) && d.alive === d.hp > 0)
    );
}

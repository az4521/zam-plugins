// Moves that show before the room has them.
//
// A room event can take seconds to reach the other player. So a move shows at once on the device
// of the player who makes it, and on the other player's as soon as it arrives from device to
// device (see direct.js). Such a move is "early" until its room event arrives. The room's events
// are the game's record: when one differs from the early move of the same number, the game goes
// back to before that move and follows the room.
//
// `g.early` lists the open game's early moves, oldest first; they are always its latest moves.
import { actorOf, applyAct } from "../rules.js";
import { keepUnsent } from "./unsent.js";

/** The number of the last move that the room has, with every move before it. */
export function lastRecorded(g) {
    return g.early.length ? g.early[0].n - 1 : g.n;
}

/**
 * Plays a move the room does not have yet: the player's own, or with `live` the other player's.
 * Returns whether the rules allow it.
 *
 * @param {(g: object, move: { n: number, sender: string, act: object, ts: number }) => boolean} apply
 *   plays a move on the game (applyMove in room.js)
 */
export function playEarly(g, { sender, act, live }, apply) {
    const { state, n, last, ts, log } = g;
    const before = { state, n, last, ts, log };
    if (!apply(g, { n: n + 1, sender, act, ts: Date.now(), live })) return false;
    g.early.push({ n: g.n, sender, act, before, isRecorded: false });
    return true;
}

/**
 * Compares a move from the room with the early move of the same number. Returns "recorded" when
 * they are the same, "replaced" when the game went back to before that move so that the room's can
 * be played, and null when the room's move changes nothing.
 */
export function compareWithRoom(g, { n, sender, act }) {
    const early = g.early.find((move) => move.n === n);
    if (!early || early.isRecorded) return null;

    if (early.sender === sender && isSame(early.act, act)) {
        early.isRecorded = true;
        while (g.early.length && g.early[0].isRecorded) g.early.shift();
        g.outbox.find((move) => move.n === n)?.errand.arrived();
        g.outbox = g.outbox.filter((move) => move.n !== n);
        keepUnsent(g);
        return "recorded";
    }
    const { state } = early.before;
    const isPlayable = g.players[actorOf(state)] === sender && applyAct(state, act);
    if (!isPlayable) return null;
    takeBack(g, n);
    return "replaced";
}

/** Goes back to before early move `n`, dropping it and the moves after it. */
export function takeBack(g, n) {
    const early = g.early.find((move) => move.n === n);
    if (!early) return;
    Object.assign(g, early.before);
    g.early = g.early.filter((move) => move.n < n);
    for (const move of g.outbox) if (move.n >= n) move.errand.drop();
    g.outbox = g.outbox.filter((move) => move.n < n);
    // those of an earlier visit came after them
    g.unsent = [];
    keepUnsent(g);
}

/** Whether two JSON values are equal. Servers may reorder an object's keys. */
function isSame(a, b) {
    if (a === b) return true;
    if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => key in b && isSame(a[key], b[key]));
}

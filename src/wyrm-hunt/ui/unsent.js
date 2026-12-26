// The player's moves that the room does not have yet, kept in local storage, so that closing the game does not
// lose them: the next visit sends them (see outbox.js).
//
// Kept are the moves in `g.outbox` and those in `g.unsent`: moves of an earlier visit that wait until this one has
// read the game up to them. Each has its number `n`, the `content` of its room event, the result `end` if it ends the
// game, and `board`, the board it was made on (see boardOf).
import { sha256 } from "../rules.js";
import { storeGet, storeSet } from "./dom.js";
import { me } from "./state.js";

const storeKey = (gid) => "wyrmhunt.unsent." + me + "." + gid;

/** Tells one state of the rules from another. */
export const boardOf = (state) => sha256(JSON.stringify(state));

/** The moves of an earlier visit to game `g` that still wait, oldest first. */
export function unsentOf(g) {
    g.unsent ??= read(g.gid);
    return g.unsent;
}
function read(gid) {
    try {
        const moves = JSON.parse(storeGet(storeKey(gid)) || "[]");
        return Array.isArray(moves) ? moves : [];
    } catch (_) {
        return [];
    }
}

/** Brings what is kept up to date with the game. Call it whenever its outbox or its unsent moves change. */
export function keepUnsent(g) {
    const moves = [...g.outbox, ...unsentOf(g)].map(({ n, content, end, board }) => ({ n, content, end, board }));
    storeSet(storeKey(g.gid), moves.length ? JSON.stringify(moves) : "");
}

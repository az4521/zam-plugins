// Sends the player's moves to the room, in order and without making the player wait.
//
// A move waits in `g.outbox` until the room has every move before it, so the room's record never
// has a gap. Each one is an errand (errand.js), which starts when its turn has come. It leaves the
// outbox when the room has the move, or when the move is taken back (see early.js).
//
// The outbox is kept on this device too (unsent.js). When the player closes the game before a move is sent, the
// next visit makes the move again, once it has read the game up to there, and sends it.
import { ZamWidget } from "../widget-api.js";
import { ZamGames } from "../zam-games.js";
import { Sfx } from "../sfx.js";
import { reportFailure } from "../view/store.js";
import { lastRecorded } from "./early.js";
import { isOpen } from "./open-game.js";
import { isDone, playOwnMove, takeBackMove } from "./room.js";
import { roomErrand } from "./room-errand.js";
import { refresh } from "./screens.js";
import { CAP_SEND } from "./state.js";
import { boardOf, keepUnsent, unsentOf } from "./unsent.js";

/**
 * Queues the player's move, already shown on the board, for the room.
 *
 * @param {{ n: number, content: object, end: { winners: string[] } | null }} move
 *   the room event's content, and the result when the move ends the game
 */
export function queueMove(g, { n, content, end }) {
    const { before } = g.early.find((move) => move.n === n);
    // the player goes on from the board they see, so older moves that still waited are over
    g.unsent = [];
    addToOutbox(g, { n, content, end, board: boardOf(before.state) });
    sendWaiting(g);
}
function addToOutbox(g, { n, content, end, board }) {
    const errand = roomErrand({
        // linked just before the first try, so it names the latest events this device knows
        prepare: () => ZamGames.link(g.gid, content, end),
        onTaken: () => sendWaiting(g),
        onFailed: () => giveUp(g, n),
    });
    g.outbox.push({ n, content, end, board, errand });
    keepUnsent(g);
}

/** Makes the moves again that an earlier visit could not send, as far as the game has been read up to them. */
function takeUpUnsent(g) {
    const unsent = unsentOf(g);
    if (!unsent.length || !ZamWidget.hasCapability(CAP_SEND)) return;

    // the room has these after all, or others in their place
    while (unsent.length && (isDone(g) || unsent[0].n <= g.n)) unsent.shift();

    let isRefused = false;
    while (g.state && unsent[0]?.n === g.n + 1 && !isRefused) {
        const move = unsent[0];
        isRefused = boardOf(g.state) !== move.board || !playOwnMove(g, move.content.act);
        if (isRefused) g.unsent = [];
        else addToOutbox(g, unsent.shift());
    }
    keepUnsent(g);
    if (isRefused) g.takeBackNews = reportFailure(g.gid, "Your last move wasn't sent, and the game has changed since.");
}

/** Sends the next move of the game if it can go now. Call it whenever the room's record has grown. */
export function sendWaiting(g) {
    takeUpUnsent(g);
    const [next] = g.outbox;
    if (next && next.n === lastRecorded(g) + 1) next.errand.go();
}

/** The room never took move `n`: the game goes back to before it. */
function giveUp(g, n) {
    takeBackMove(g, n);
    // another game may be open by now: it goes on undisturbed
    if (isOpen(g.gid)) {
        Sfx.cancel();
        Sfx.play("error");
    }
    refresh();
    // the other player may have resigned meanwhile: then there is no move to make any more. During an attack a
    // phone's rail has room for two lines
    g.takeBackNews = reportFailure(g.gid, isDone(g) ? "Your move wasn't sent, so it was taken back." : "Your move wasn't sent. Check your connection and try again.");
}

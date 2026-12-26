// Switching between the lobby and a game, and redrawing the open game. Which one is open is up to the machine in open-game.js.
import { Sfx } from "../sfx.js";
import { music } from "../audio.js";
import { refreshView } from "../view/store.js";
import { draw, resize } from "./board-view.js";
import { syncTurn, turnState } from "./turn.js";
import { storeGet, storeSet } from "./dom.js";
import { awaitResult } from "./ending.js";
import { syncLessons } from "./lessons.js";
import { ZamGames } from "../zam-games.js";
import { joinGame } from "./moves.js";
import { gameRecord, opened, openSend } from "./open-game.js";
import { botSoon } from "./practice.js";
import { canJoin, isDone, resolveGame, seatOf } from "./room.js";
import { readWholeGame } from "./sync.js";
import { games, me, ui } from "./state.js";

export function curGame() {
    return opened() ? games.get(opened().gid) : null;
}
export function seenKey(gid) {
    return "wyrmhunt.seen." + gid;
}
/** Notes that the player has seen the open room game up to its last move. */
function markSeen(g) {
    if (g.local || seatOf(g, me) === -1 || g.n <= opened().seen) return;
    opened().seen = g.n;
    storeSet(seenKey(g.gid), String(g.n));
}
/** The record of game `g` as it opens now. */
function recordOf(g) {
    const stored = storeGet(seenKey(g.gid));
    const seen = stored === null ? -1 : Number(stored);
    // only a room game opened before and still on has news to tell
    const hasNews = stored !== null && !g.local && seatOf(g, me) !== -1 && !isDone(g);
    return gameRecord(g.gid, seen, hasNews ? seen : null);
}
/** Ends what is still under way for a game that has closed. */
function leave(record) {
    clearTimeout(record.armTimer);
    Sfx.cancel();
}
/** Opens game `gid`; with `wish` (see open-game.js), only if the player still waits for it. */
export function openGame(gid, wish) {
    const g = resolveGame(gid);
    if (!g) return;
    const before = opened();
    openSend({ type: "open", record: recordOf(g), wish });
    if (opened() === before) return;
    if (before) leave(before);
    music("game");
    if (ui.board3d) {
        ui.board3d.resetEnding();
        ui.board3d.setActive(true);
    }
    // the board shows the game as it stands: what has happened so far is no news any more
    if (g.last) g.last.shown = true;
    g.wasCorrected = false;
    // a restored practice game may be waiting for the computer
    if (g.local) botSoon(g);
    refresh();
    // A seat already held by this player (a rematch) is joined by this device, so the game can start. Only now, when
    // the turn machine knows this game, for it may have something to say in the rail
    if (canJoin(g) && seatOf(g, me) !== -1) joinGame(g);
    // the game screen is in the page now: let the board fit the space it leaves
    requestAnimationFrame(resize);
    // a v2 game may have events the room's first reads did not bring: read the whole game
    if (ZamGames.isV2Id(g.gid) && !g.local) readWholeGame(g.gid);
}
/** Sends an event that may close the open game. */
function closeWith(event) {
    const before = opened();
    openSend(event);
    if (!before || opened()) return;
    leave(before);
    music("menu");
    if (ui.board3d) ui.board3d.setActive(false);
    syncTurn(null, -1, true);
    refreshView();
}
/** Back to the lobby. */
export function closeGame() {
    closeWith("close");
}
/** Closes game `gid`, which was deleted, if it is open; the player no longer waits for it either. */
export function closeDeleted(gid) {
    closeWith({ type: "gone", gid });
}
/** Redraws the open game, after the turn machine has caught up with its state. */
export function refresh() {
    const g = curGame();
    if (g) markSeen(g);
    // an online move on its way to the server stays "sent" until the server answers, so no other one can follow it
    const isMoveOnItsWay = !!g?.sending && turnState() === "sent";
    if (!isMoveOnItsWay) syncTurn(g, g ? seatOf(g, me) : -1, g ? isDone(g) : true);
    syncLessons();
    if (g) awaitResult(g);
    refreshView();
    draw();
}

// Opening a game from a message that launched the widget.
import { ZamGames } from "../zam-games.js";
import { say, showLobbyNote } from "../view/store.js";
import { awaited, opened, stopWaiting, waitFor } from "./open-game.js";
import { openGame } from "./screens.js";
import { readWholeGame } from "./sync.js";
import { deleted, games } from "./state.js";

// a v1 game id (hex) or a v2 game id (the genesis event id, "$...")
const V1_ID = /^[0-9a-f]{8,32}$/;
const V2_ID = /^\$[A-Za-z0-9_\-+\/=.:]{4,255}$/;

export function parseLaunch(raw) {
    if (!raw) return null;
    if (typeof raw === "object")
        return typeof raw.game === "string" ? raw.game : null;
    try {
        const o = JSON.parse(raw);
        if (o && typeof o.game === "string") return o.game;
    } catch (_) {}
    return V1_ID.test(raw) || V2_ID.test(raw) ? raw : null;
}
/** Opens game `gid`, once the room has brought it. */
export function launch(gid) {
    if (!gid) return;
    if (games.has(gid)) return openGame(gid);
    if (deleted.has(gid)) {
        stopWaiting(awaited());
        if (opened()) say("That game was deleted.", { isNews: true });
        else showLobbyNote("That game was deleted.");
        return;
    }
    const wish = waitFor(gid);
    // a v2 game that is not loaded yet is read on its own, then opened if it came
    if (ZamGames.isV2Id(gid)) readWholeGame(gid).then(() => openGame(gid, wish));
}
/** Opens game `gid`, which the room has just brought, if the player still waits for it. */
export function openLaunched(gid) {
    const wish = awaited();
    if (wish && wish.gid === gid) openGame(gid, wish);
}

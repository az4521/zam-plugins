// Theme and loading the room's history.
import { ZamWidget } from "../widget-api.js";
import { ZamGames } from "../zam-games.js";
import { draw } from "./board-view.js";
import { endLobbyNote, markGamesRead, refreshView, showLobbyNote } from "../view/store.js";
import { RETRY_AFTER } from "./errand.js";
import { openLaunched } from "./launch.js";
import { revealDue } from "./moves.js";
import { ingestRedaction } from "./redact.js";
import { sendWaiting } from "./outbox.js";
import { awaited, isOpen, opened } from "./open-game.js";
import { ingest } from "./room.js";
import { refresh } from "./screens.js";
import { games, ui } from "./state.js";

export function applyTheme(name) {
    document.documentElement.setAttribute(
        "data-theme",
        name === "dark" ? "dark" : "light",
    );
    if (ui.board3d) ui.board3d.setTheme(name === "dark");
    draw();
}
const byTs = (a, b) =>
    (Number(a.origin_server_ts) || 0) - (Number(b.origin_server_ts) || 0);

// a v2 game being read on its own, by game id
const wholeReads = new Map();

/**
 * Reads one v2 game on its own (its events can sit far apart in the room's history) and
 * takes it in. The loading bar shows over the game screen while it is open, else the lobby.
 */
export function readWholeGame(gid) {
    if (!ZamGames.isV2Id(gid)) return Promise.resolve();
    const running = wholeReads.get(gid);
    if (running) return running;
    const el = opened() ? ui.gameEl : ui.lobbyEl;
    const bar = el ? ZamGames.loadingBar(el) : null;
    if (bar) bar.set("Loading game...");
    const done = ZamGames.readGame(gid)
        .then((events) => {
            events.forEach((ev) => ingest(ev, false));
        })
        .catch(() => {
            /* the game stays as far as it was read */
        })
        .then(() => {
            wholeReads.delete(gid);
            if (games.has(gid)) sendWaiting(games.get(gid));
            if (bar) bar.set(null);
            if (isOpen(gid)) refresh();
            refreshView();
        });
    wholeReads.set(gid, done);
    return done;
}

let loading = null; // the promise of the load under way
let failedLoads = 0; // how many in a row have brought nothing
let retryTimer = 0;
let failureNote = null; // what the lobby says about it

/** Loads the room's games. While a load is under way, that one is what the caller gets. */
export function loadRoom() {
    loading ??= readRoom().finally(() => (loading = null));
    return loading;
}
/** Loads the room's games anew, for an event that is missing: a load that is under way may have begun before it. */
export async function reloadRoom() {
    await loading;
    await loadRoom();
}
/**
 * Tells the player that a load brought nothing, and tries again some seconds later. A load that works takes the news
 * back. Only then, or when the tries are over, may an empty list say that there are no games.
 */
function noteLoad(hasWorked) {
    const seconds = hasWorked ? 0 : RETRY_AFTER[failedLoads++];
    if (hasWorked) {
        failedLoads = 0;
        endLobbyNote(failureNote);
    } else failureNote = showLobbyNote("The games in this room couldn't be loaded." + (seconds ? " Trying again." : " Close the game and open it again."), true);
    // this load may still wait for the redactions by then
    if (seconds) retryTimer = setTimeout(reloadRoom, seconds * 1000);
    else markGamesRead();
}
/**
 * Reads the newest events, the games those start, then the history.
 * The lobby waits for the games to be in; the redactions are applied after them.
 */
async function readRoom() {
    clearTimeout(retryTimer);
    const bar = ui.lobbyEl ? ZamGames.loadingBar(ui.lobbyEl) : null;
    const failed = new Set();
    // the redactions are read at the same time and applied after the games
    const redsRead = ZamWidget.readEvents("m.room.redaction", 400).catch(
        () => [],
    );
    try {
        await ZamGames.loadRoom({
            quickLimit: 100,
            fullLimit: 600,
            onEvents(events) {
                events.forEach((ev) => ingest(ev, false));
                refreshView();
            },
            onPhase(name) {
                if (name.indexOf("error:") === 0) {
                    failed.add(name.slice(6));
                    return;
                }
                if (!bar) return;
                if (name === "quick" || name === "games") bar.set("Loading games...");
                else if (name === "history") bar.set("Loading older games...");
                else if (name === "done") bar.set(null);
            },
        });
    } catch (_) {
        failed.add("quick");
        failed.add("history");
    }
    noteLoad(!failed.has("quick") || !failed.has("history"));
    refreshView();
    const reds = await redsRead;
    reds.slice().sort(byTs).forEach(ingestRedaction);
    revealDue();
    games.forEach(sendWaiting);
    // a game the player waits for may have come with the others
    if (awaited()) openLaunched(awaited().gid);
    if (opened()) refresh();
    else refreshView();
}

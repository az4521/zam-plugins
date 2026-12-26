// What the interface's buttons do outside of picking a play: starting, joining, resigning,
// deleting and replaying games. Taps that pick a play live in choices.js.
import { ZamGames } from "../zam-games.js";
import { refreshView, reportFailure, showLobbyNote } from "../view/store.js";
import { addMention } from "./host.js";
import { nameOf } from "./members.js";
import { joinGame, newGame } from "./moves.js";
import { awaited, opened, stopWaiting, waitFor } from "./open-game.js";
import { keepPractice, newPractice } from "./practice.js";
import { deleteGroup, dropGame, redactMine } from "./redact.js";
import { mergeRematches, seatOf } from "./room.js";
import { maySend, roomErrand } from "./room-errand.js";
import { closeGame, curGame, openGame, refresh } from "./screens.js";
import { games, me, ui } from "./state.js";

/** Starts a game against the computer on this device. */
export function startPractice(side, level) {
    openGame(newPractice(side, level));
}

/** Opens the room game that `making` posts (see newGame), if the player still waits for it by then. One that is on its way is waited for again. */
async function openWhenMade(making, side) {
    const wish = waitFor();
    if ((await making.go(side)) === "done") openGame(making.eventId, wish);
    // the room did not take it
    else stopWaiting(wish);
}

// the challenge to the room that was made last
let challenge = null;

/** Challenges the room: posts a new game for anyone to join, and opens it. */
export async function startRoomGame(side) {
    if (!maySend(null)) return;
    if (!challenge || challenge.state === "done") challenge = newGame(null, null);
    await openWhenMade(challenge, side);
}
/** Whether a challenge is on its way to the room. */
export function isChallenging() {
    return !!challenge?.isRunning;
}

export async function joinOpenGame() {
    const g = curGame();
    if (!g) return;
    // who joins here no longer waits for another game
    stopWaiting(awaited());
    // the cards were dealt to somebody else before the room had the message
    if ((await joinGame(g)) === "idle" && g.state) reportFailure(g.gid, "Another player joined first, so you can only watch this game.");
}

/**
 * A button that needs a second tap within three seconds ("resign", "delete"): the first tap
 * arms it, the second does the thing. Returns whether this was the second.
 */
function armed(button) {
    const open = opened();
    clearTimeout(open.armTimer);
    const isSecond = open.armed === button;
    open.armed = isSecond ? null : button;
    if (!isSecond) {
        open.armTimer = setTimeout(() => {
            open.armed = null;
            refreshView();
        }, 3000);
    }
    refreshView();
    return isSecond;
}

export async function resign() {
    const g = curGame();
    if (!g || !armed("resign")) return;
    if (g.online) {
        ui.online.resign();
        return;
    }
    if (g.local) {
        clearTimeout(g.botTimer);
        g.resignedBy = seatOf(g, me);
        g.state = Object.assign({}, g.state, { winner: 1 - g.resignedBy });
        keepPractice();
        refresh();
        return;
    }
    if (!maySend(g.gid)) return;
    g.errands.resign ??= roomErrand({
        prepare() {
            const other = g.players[1 - seatOf(g, me)];
            const content = addMention({ v: 1, kind: "resign" }, other, nameOf(me) + " resigned your Wyrm Hunt game.");
            // the resignation ends the game: the other player wins
            return ZamGames.link(g.gid, content, { winners: other ? [other] : [] });
        },
        // during an attack a phone's rail has room for two lines
        onFailed: () => reportFailure(g.gid, "You haven't resigned. Check your connection and try again."),
    });
    await g.errands.resign.go();
}

/**
 * Another game with the same players: a new practice game, or a rematch posted to the room.
 * The player keeps their side unless `swap`; a rematch the other player already posted keeps its own.
 */
export async function rematch(swap) {
    const g = curGame();
    if (!g) return;
    const mine = seatOf(g, me);
    const side = swap ? 1 - mine : mine;
    if (g.local) {
        openGame(newPractice(side, g.level));
        return;
    }
    const other = g.players[1 - mine];
    mergeRematches(g.gid);
    const twin = Array.from(games.values()).find((o) => o.rematchOf === g.gid && !o.merged && seatOf(o, me) !== -1 && seatOf(o, other) !== -1);
    if (twin) {
        openGame(twin.gid);
        return;
    }
    if (!maySend(g.gid)) return;
    const { rematch: last } = g.errands;
    if (!last || last.state === "done") g.errands.rematch = newGame(other, g.gid);
    await openWhenMade(g.errands.rematch, side);
}

export async function deleteGame() {
    const g = curGame();
    if (!g || seatOf(g, me) === -1 || !armed("delete")) return;
    if (g.local) {
        clearTimeout(g.botTimer);
        games.delete(g.gid);
        keepPractice();
        closeGame();
        return;
    }
    const group = deleteGroup(g.gid);
    group.forEach(dropGame);
    closeGame();
    showLobbyNote("Deleting the game...", false);
    let failed = 0;
    for (let i = 0; i < group.length; i++) {
        try {
            failed += (await redactMine(group[i], i === 0)).failed;
        } catch (e) {
            failed++;
        }
    }
    showLobbyNote(failed ? "Part of the game couldn't be deleted, so the other player may still see it." : "Game deleted.", !!failed);
}

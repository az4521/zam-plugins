// Online matches in the browser: creating one, opening its link, and turning what the match
// server sends into a game the rest of the interface already knows how to show (see state.js
// for the game's fields). The player's moves go to the server, which answers with the new board;
// nothing is played on this device first.
import { Sfx } from "../sfx.js";
import { actorOf } from "../rules.js";
import { storeGet, storeSet } from "../ui/dom.js";
import { describeMove, gameStatus } from "../ui/room.js";
import { isOpen, opened } from "../ui/open-game.js";
import { closeGame, curGame, openGame, refresh } from "../ui/screens.js";
import { playFx } from "../ui/sound.js";
import { displayNames, games, me } from "../ui/state.js";
import { refreshView, reportFailure } from "../view/store.js";
import { connect } from "./connection.js";
import { CLAIM_AFTER_MS, CODE, PROTOCOL } from "./match.js";

const NAME_KEY = "wyrmhunt.online.name";
const PASSWORD_KEY = "wyrmhunt.online.password";
const SEATS_KEY = "wyrmhunt.online.seats";
const CURRENT_KEY = "wyrmhunt.online.current";
const LINK_PATH = /^\/m\/([^/]+)\/?$/;
/** How long a move may be on its way before the player hears that it is slow. */
const SLOW_AFTER_MS = 2000;
const TITLE = document.title;

/**
 * What the interface shows about online play. `match` is the server's last view of the open
 * match (see viewFor in match.js); `status` is the connection's.
 */
export const online = {
    code: null,
    conn: null,
    status: "closed",
    match: null,
    // the time `match` arrived, to count down the 3 minutes before a claim
    matchAt: 0,
    // the match was deleted, or the page is too old for the server
    gone: false,
    reload: false,
    // the visitor chose to watch rather than take the open seat
    watching: false,
};

export function savedName() {
    return storeGet(NAME_KEY) || "";
}
export function savedPassword() {
    return storeGet(PASSWORD_KEY) || "";
}

function seats() {
    try {
        return JSON.parse(storeGet(SEATS_KEY) || "{}");
    } catch (_) {
        return {};
    }
}
function saveSeat(code, token) {
    storeSet(SEATS_KEY, JSON.stringify({ ...seats(), [code]: token }));
}

/** The match to offer under **Continue your match**, if any. */
export function currentCode() {
    const code = storeGet(CURRENT_KEY);
    return code && seats()[code] ? code : null;
}

/** Opens the match in the page's address, if it is a match link. Called once at startup. */
export function start() {
    const found = location.pathname.match(LINK_PATH);
    if (found) openMatch(found[1]);
}

/**
 * Creates a match with the player on `side`. Returns an error to show, or null once the match
 * is open.
 */
export async function createMatch(side, name, password) {
    storeSet(NAME_KEY, name);
    storeSet(PASSWORD_KEY, password);
    let res;
    try {
        res = await fetch("/api/matches", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ side, name, password }),
        });
    } catch (_) {
        return "The server can't be reached. Check your connection and try again.";
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
        // the browser asks again next time
        if (res.status === 401) storeSet(PASSWORD_KEY, "");
        return body.error || "The match couldn't be created.";
    }
    saveSeat(body.code, body.token);
    history.pushState(null, "", "/m/" + body.code);
    openMatch(body.code);
    return null;
}

/** Connects to match `code` and opens it once the server has said what it holds. */
export function openMatch(code) {
    if (!CODE.test(code)) {
        showGone();
        return;
    }
    storeSet(CURRENT_KEY, code);
    if (online.code === code && online.conn) {
        const g = online.match && games.get(gidOf(online.match));
        if (g) openGame(g.gid);
        return;
    }
    if (online.conn) online.conn.close();
    Object.assign(online, {
        code,
        match: null,
        gone: false,
        reload: false,
        watching: false,
    });
    online.conn = connect(code, {
        token: () => seats()[code] || null,
        onMessage: take,
        onStatus: (status) => {
            online.status = status;
            refreshView();
        },
    });
}

/** Leaves the match screen for the start screen, after a deleted or cancelled match. */
export function toStartScreen() {
    if (online.conn) online.conn.close();
    Object.assign(online, {
        code: null,
        conn: null,
        match: null,
        gone: false,
        status: "closed",
    });
    if (location.pathname !== "/") history.replaceState(null, "", "/");
    if (opened()) closeGame();
    document.title = TITLE;
    refreshView();
}

function showGone() {
    online.gone = true;
    if (curGame()?.online) closeGame();
    document.title = TITLE;
    refreshView();
}

/** Tells the player about their match: in its rail while it is open, else in the lobby. */
function tellAboutMatch(text) {
    reportFailure(online.match && gidOf(online.match), text);
}

/* ---- messages from the server ---------------------------------------------------------- */

function take(msg) {
    if (msg.t === "gone") return showGone();
    if (msg.t === "reload") {
        online.reload = true;
        return refreshView();
    }
    if (msg.t === "seat") {
        saveSeat(online.code, msg.token);
        return;
    }
    if (msg.t === "error") {
        if (msg.match) takeMatch(msg.match, true);
        tellAboutMatch(msg.reason);
        return;
    }
    if (msg.t === "match") takeMatch(msg.match, false);
}

const gidOf = (v) => `online:${v.code}:${v.game}`;
/** The user id the interface knows person `p` by: this player is `me`. */
const personId = (v, p) => (p === v.you ? me : "online:" + p);

/**
 * Brings the open game up to date with the server's view `v`. `force` replaces the board even
 * when no move was made, which unlocks the controls after a refused move.
 */
function takeMatch(v, force) {
    const before = online.match;
    // the player is looking at this match, perhaps at the game before a rematch
    const viewing = !!opened()?.gid.startsWith(`online:${v.code}:`);
    online.match = v;
    online.matchAt = Date.now();
    v.names.forEach(
        (name, p) => p !== v.you && displayNames.set(personId(v, p), name),
    );
    noticeDecline(before, v);

    const gid = gidOf(v);
    let g = games.get(gid);
    const isNew = !g;
    if (isNew) {
        g = newGame(v);
        // an earlier game of this match (before a rematch) goes
        for (const old of games.values())
            if (old.online && old.code === v.code && old !== g)
                games.delete(old.gid);
        games.set(gid, g);
    }
    g.players = v.seats.map((p) => (p === null ? null : personId(v, p)));
    g.creator = personId(v, 0);
    g.cancelled = v.cancelled;
    g.resignedBy = v.resignedBy;
    settleSending(v, g, force);

    const wasMyTurn = isMyTurn(g);
    const moved = v.n === g.n + 1 && !!v.last;
    if (v.moves) {
        const watched = new Set(g.log.filter((entry) => entry.watched).map((entry) => entry.n));
        g.log = v.moves.map((m) => logEntry(g, m, watched.has(m.n)));
    } else if (moved) g.log = g.log.concat(logEntry(g, v.last, isOpen(gid)));
    else if (v.n !== g.n) {
        // a move went missing on the way: ask for the whole game again
        online.conn.send({
            t: "hello",
            v: PROTOCOL,
            token: seats()[v.code] || null,
        });
    }
    const ended = !!v.state && !!g.state && v.state.winner !== g.state.winner;
    // a new state object resets the player's picks, so it is replaced only when the board changed
    if (force || isNew || v.n !== g.n || ended || !g.state !== !v.state)
        g.state = v.state;
    if (moved && !isNew)
        g.last = {
            n: v.n,
            sender: g.players[v.last.side],
            act: v.last.act,
            fx: v.last.fx,
            live: true,
            shown: false,
        };
    g.n = v.n;
    g.ts = Date.now();

    // the first view after opening the link, or a rematch that has started
    if (isNew && (before === null || viewing)) openGame(gid);
    else if (isOpen(gid)) {
        if (g.last && g.last.live && !g.last.shown) {
            g.last.shown = true;
            playFx(g.last.fx, g.state.winner);
        }
        refresh();
    } else refreshView();
    showInTitle(v, g);
    if (!wasMyTurn && isMyTurn(g) && document.hidden) Sfx.play("notify");
}

function newGame(v) {
    return {
        gid: gidOf(v),
        online: true,
        code: v.code,
        creator: null,
        players: [null, null],
        state: null,
        n: 0,
        last: null,
        log: [],
        cancelled: false,
        resignedBy: -1,
        rematchOf: null,
        merged: null,
        buffer: new Map(),
        early: [],
        outbox: [],
        // an online seat is taken through the server, never by a room event
        errands: {},
        join: null,
        joins: [],
        // the player's move on its way to the server, { n, act }: `n` is the number of the move before it
        sending: null,
        ts: Date.now(),
    };
}

/** A line of the game's log; `watched` when the move arrived while the player looked at the game. */
function logEntry(g, move, watched) {
    const { fx, netted, winner } = move;
    return {
        n: move.n,
        side: move.side,
        watched,
        ...describeMove(g.players[move.side], move.act, { fx, dragon: { netted }, winner }),
    };
}

function isMyTurn(g) {
    const st = g.state;
    return !!st && st.winner === -1 && g.players[actorOf(st)] === me;
}

/**
 * Works out from the server's view `v` what became of the player's move on its way in game `g`. The server has taken or
 * refused it, or the game is over. After a new connection, which brings all moves, one that is still missing never
 * arrived, so it goes again; its number keeps the server from playing it twice. Any other news, such as somebody who
 * comes or goes, says nothing about it.
 */
function settleSending(v, g, isRefused) {
    if (!g.sending) return;
    const isOver = v.cancelled || v.state.winner !== -1;
    if (isRefused || isOver || v.n >= g.sending.n + 1) g.sending = null;
    else if (v.moves) online.conn.send({ t: "act", ...g.sending });
}

/** The player's own offer was declined: it vanished without a new game starting. */
function noticeDecline(before, v) {
    if (!before || before.game !== v.game || !before.offer || v.offer) return;
    if (before.offer.by === v.you)
        tellAboutMatch(v.names[1 - v.you] + " declined the rematch.");
}

/**
 * Says in the page's title where the match stands, e.g. "Ben's turn", so its tab shows it too. A dot in front means
 * that the player has something to do.
 */
function showInTitle(v, g) {
    const isOffered = !!v.offer && v.you !== -1 && v.offer.by !== v.you;
    const status = isOffered ? { text: v.names[v.offer.by] + " offers a rematch", go: true } : gameStatus(g);
    document.title = (status.go ? "● " : "") + status.text + " · " + TITLE;
}

/* ---- what the player does ---------------------------------------------------------------- */

/** Sends the player's move; the board changes when the server confirms it. Without a connection it goes with the next one (see settleSending). */
export function play(g, act) {
    const sending = { n: g.n, act };
    g.sending = sending;
    g.isSlow = false;
    online.conn.send({ t: "act", ...sending });
    setTimeout(() => {
        if (g.sending !== sending) return;
        g.isSlow = true;
        refresh();
    }, SLOW_AFTER_MS);
}

export function join(name) {
    storeSet(NAME_KEY, name);
    if (!online.conn.send({ t: "join", name }))
        tellAboutMatch("You are offline. Try again once you're back.");
}

export function watchOnly() {
    online.watching = true;
    refreshView();
}

export function resign() {
    if (!online.conn.send({ t: "resign" }))
        tellAboutMatch("You are offline. Try again once you're back.");
}

export function claimWin() {
    online.conn.send({ t: "claim" });
}

export function offerRematch(keepSides) {
    online.conn.send({ t: "offer-rematch", keepSides });
}

export function answerRematch(accept) {
    online.conn.send({ t: "answer-rematch", accept });
}

/* ---- what the screen shows ---------------------------------------------------------------- */

export function matchLink(code) {
    return new URL("/m/" + code, location.origin).href;
}

/**
 * The opponent's presence, as the open match's screen shows it: null when there is nothing
 * to say, else whether they are away and the ms left before the win may be claimed.
 */
export function opponentAway(now) {
    const v = online.match;
    if (
        !v ||
        v.you < 0 ||
        v.names.length < 2 ||
        !v.state ||
        v.state.winner !== -1 ||
        v.cancelled
    )
        return null;
    if (v.present[1 - v.you]) return null;
    const waited =
        v.waited +
        (online.status === "open" ? Math.max(0, now - online.matchAt) : 0);
    return {
        name: v.names[1 - v.you],
        left: Math.max(0, CLAIM_AFTER_MS - waited),
    };
}

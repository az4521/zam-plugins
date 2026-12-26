// Room state: taking room events into the games map, replaying moves, rematch merging, and the status and result text of a game.
import {
    sha256,
    AREAS,
    DWARVES,
    CARDS,
    optName,
    actorOf,
    dealSeed,
    initialState,
    applyAct,
} from "../rules.js";
import { ZamGames } from "../zam-games.js";
import { compareWithRoom, playEarly, takeBack } from "./early.js";
import { nameOf } from "./members.js";
import { isOpen } from "./open-game.js";
import {
    deleted,
    EVENT_TYPE,
    gameEvents,
    games,
    HEX32,
    HEX64,
    me,
    newEventGame,
    seenEvents,
    SIDE_NAME,
} from "./state.js";
import { reloadRoom } from "./sync.js";
import { keepUnsent } from "./unsent.js";

const NETTER = 2;

export function recordEvent(gid, id, sender, kind) {
    if (!id) return;
    let list = gameEvents.get(gid);
    if (!list) gameEvents.set(gid, (list = []));
    if (!list.some((e) => e.id === id)) list.push({ id, sender, kind });
    if (kind === "new") newEventGame.set(id, gid);
}
export function seatOf(g, user) {
    return g.players[0] === user ? 0 : g.players[1] === user ? 1 : -1;
}
function seedOf(g, user) {
    return user === g.creator ? g.creatorSeed : g.joinSeed;
}
/**
 * Gives the seat to a player who joined. Several can join at about the same time, and devices
 * may hear of them in a different order, so the creator decides: the start names the join it
 * accepted. Until then the oldest join has the seat for now.
 */
function seatJoiner(g) {
    if (g.state) return;
    const join = g.acceptedJoin ? g.joins.find((j) => j.id === g.acceptedJoin) : g.joins[0];
    g.join = join || null;
    g.joinSeed = join ? join.seed : null;
    if (!g.invited) g.players[g.players[0] === g.creator ? 1 : 0] = join ? join.sender : null;
}
function maybeDeal(g) {
    if (
        g.state ||
        !g.creatorSeed ||
        !g.joinSeed ||
        !g.players[0] ||
        !g.players[1]
    )
        return;
    g.state = initialState(
        dealSeed(seedOf(g, g.players[0]), seedOf(g, g.players[1])),
    );
}
/** Adds the game's latest move to its log; `watched` when it arrived live in the open game. */
export function pushLog(g, move, watched) {
    g.log = g.log.concat({
        n: g.n,
        side: seatOf(g, move.sender),
        watched: !!watched,
        ...move,
    });
}
/** What a move did that led to the state `st` of the rules, without the mover's name, and the side whose turn it starts if it ends one. */
export function describeMove(sender, act, { fx, dragon, winner }) {
    const outcomes = fx.filter((f) => f.t === "hit" || f.t === "wound");
    let s;
    if (act.t === "draw") s = "drew two cards";
    else if (act.t === "discard") s = "discarded to the hand limit";
    else if (act.t === "respond")
        s =
            act.block && act.block.length
                ? "blocked " + act.block.length + (act.block.length === 1 ? " hit" : " hits") + (outcomes.length ? ", not all" : "")
                : "took the hits";
    else if (act.t === "breakfree") s = "broke free of the net";
    else if (act.t === "fury") s = "used Fury: the Warden takes 1 for a third action";
    else if (act.t === "place") s = "placed the dwarves";
    else if (act.t === "keep") s = "kept the starting hand";
    else if (act.t === "redraw") s = "exchanged the starting hand";
    // the option played is what counts; the card's other option is no news
    else s = "played " + optName(CARDS[act.card].opts[act.opt]);
    const movers = act.moves?.map(([i]) => DWARVES[i].name);
    const bits = movers ? [movers.join(" and ") + (movers.length > 1 ? " move" : " moves")] : [];
    const wounded = fx.filter((f) => f.t === "wound").map((f) => AREAS[f.area].name);
    // short, as a phone has one line for it
    if (wounded.length) bits.push(wounded.length + (wounded.length > 1 ? " wounds" : " wound") + " on " + [...new Set(wounded)].join(" and "));
    for (const f of fx) {
        if (f.t === "hit")
            bits.push(DWARVES[f.target].name + " takes " + f.dmg);
        else if (f.t === "dead")
            // players kill him to be free again
            bits.push(DWARVES[f.target].name + " dies" + (f.target === NETTER && dragon.netted && winner === -1 ? ", his net stays" : ""));
        else if (f.t === "net") bits.push("the Netter catches the dragon");
    }
    // the blow of an attack lands at once when the other side has no card to block it with. It comes last, as a phone may cut it off
    if (act.t === "play" && outcomes.length) bits.push("no card to block");
    const turn = fx.find((f) => f.t === "turn");
    return {
        sender,
        text: bits.length ? s + ": " + bits.join(", ") + "." : s + ".",
        passes: turn ? turn.side : undefined,
    };
}
/** Plays move `n` on the game; `live` when it has just arrived from the other player. Returns whether the rules allow it. */
function applyMove(g, { n, sender, act, ts, live }) {
    if (g.players[actorOf(g.state)] !== sender) return false;
    const st = applyAct(g.state, act);
    if (!st) return false;
    g.state = st;
    g.n = n;
    g.ts = Math.max(g.ts, ts);
    g.last = { n, sender, act, fx: st.fx, live: !!live, shown: !live };
    // the player has moved again, or the room has the move after all
    if (sender === me) g.takeBackNews?.();
    pushLog(g, describeMove(sender, act, st), live && isOpen(g.gid));
    return true;
}
/** Shows the player's own move at once, before the room has it. Returns whether the rules allow it. */
export function playOwnMove(g, act) {
    return playEarly(g, { sender: me, act, live: false }, applyMove);
}
/** Takes back the player's move `n`, which the room never got. What the room has said since, such as a resignation, stands. */
export function takeBackMove(g, n) {
    takeBack(g, n);
    settle(g);
}
/**
 * Takes a move that the other player's device sent straight to this one. Returns whether the
 * board has changed.
 */
export function takeDirectMove(g, sender, { n, act }) {
    const isFromOpponent = sender !== me && seatOf(g, me) !== -1 && seatOf(g, sender) !== -1;
    if (!isFromOpponent || !Number.isInteger(n) || n <= g.n || typeof act !== "object" || act === null) return false;
    g.direct.set(n, act);
    return playDirectMoves(g);
}
/** Plays the moves from the other player's device whose turn has come. Returns whether there were any. */
function playDirectMoves(g) {
    const before = g.n;
    while (g.state && g.direct.has(g.n + 1)) {
        const act = g.direct.get(g.n + 1);
        g.direct.delete(g.n + 1);
        if (!playEarly(g, { sender: g.players[1 - seatOf(g, me)], act, live: true }, applyMove)) break;
    }
    for (const n of Array.from(g.direct.keys())) if (n <= g.n) g.direct.delete(n);
    return g.n > before;
}
const byAge = (a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/**
 * Holds a move until its turn comes. Several events can claim one move number, and only the
 * rules can tell which is the move, so all of them are kept, oldest first.
 */
function bufferMove(g, move) {
    const { n } = move;
    const claims = g.buffer.get(n);
    if (!claims) g.buffer.set(n, [move]);
    else (claims.push(move), claims.sort(byAge));
}
function flushBuffer(g) {
    let claims;
    while (g.state && (claims = g.buffer.get(g.n + 1))) {
        g.buffer.delete(g.n + 1);
        if (!claims.some((move) => applyMove(g, move))) break;
    }
    for (const k of Array.from(g.buffer.keys()))
        if (k <= g.n) g.buffer.delete(k);
}
/**
 * Deals and plays as far as the events taken so far allow. A resignation is laid over the
 * result afterwards, so it never stops the moves before it, however late they arrive: one
 * sent before the deal cancels the game, and a win by the rules stands over any other.
 */
function settle(g) {
    if (g.resignedBy !== -1 && g.state && !g.cancelled)
        g.state = Object.assign({}, g.state, { winner: -1 });
    g.resignedBy = -1;
    g.cancelled = false;
    seatJoiner(g);
    maybeDeal(g);
    flushBuffer(g);
    playDirectMoves(g);
    const resign = g.resigns.find((r) => seatOf(g, r.sender) !== -1);
    if (resign) {
        const slot = seatOf(g, resign.sender);
        if (!g.state || resign.ts < g.dealTs) {
            g.cancelled = true;
            g.resignedBy = slot;
        } else if (g.state.winner === -1) {
            g.resignedBy = slot;
            g.state = Object.assign({}, g.state, { winner: 1 - slot });
        }
    }
    // which of two rematches counts depends on which of them has been played
    if (g.rematchOf) mergeRematches(g.rematchOf);
    endErrands(g);
}
/** Ends the player's messages about the game that need no sending any more: the room has them, or they come too late. */
function endErrands(g) {
    const { join, start, resign } = g.errands;
    if (hasJoined(g)) join?.arrived();
    else if (g.state || g.cancelled) join?.drop();
    if (g.creatorSeed) start?.arrived();
    else if (g.cancelled) start?.drop();
    if (g.resigns.some((r) => r.sender === me)) resign?.arrived();
    else if (isDone(g)) resign?.drop();
}
/** Ends all of the player's messages about the game, which was deleted. */
export function dropErrands(g) {
    const { join, start, resign } = g.errands;
    g.takeBackNews?.();
    for (const errand of [join, start, resign]) errand?.drop();
    for (const move of g.outbox) move.errand.drop();
    g.outbox = [];
    g.unsent = [];
    keepUnsent(g);
}
/** Whether the room has this player's join of the game. */
export function hasJoined(g) {
    return g.joins.some((join) => join.sender === me);
}
/** Whether this player may take the seat that is free, or the one that was kept for them. An online match has a form of its own for that (view/Online.jsx). */
export function canJoin(g) {
    return !g.online && !g.state && !g.cancelled && g.creator !== me && !hasJoined(g) && (seatOf(g, me) !== -1 || g.players.includes(null));
}
/** Whether this player joined the game, but the creator accepted somebody else. */
export function lostSeat(g) {
    return !!g.state && seatOf(g, me) === -1 && hasJoined(g);
}
let reloadTimer = 0;
function reloadSoon() {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(reloadRoom, 1500);
}
/** Takes one room event into the games map. Returns the game it changed. */
export function ingest(ev, live) {
    if (!ev || ev.type !== EVENT_TYPE) return null;
    const c = ev.content || {};
    if (c.v !== 1) return null;
    // every event with an id feeds the game's heads (v2 DAG), v1 and v2 alike
    if (typeof ev.event_id === "string") ZamGames.note(ev);
    // the game's id: the genesis event's own id for v2, content.game for v1 and v2 later events
    const gid = ZamGames.gameIdOf(ev);
    if (!gid) return null;
    const id = ev.event_id || gid + ":" + c.kind + ":" + c.n;
    if (seenEvents.has(id)) return null;
    // An event of a game not loaded yet stays unseen: the read that brings the game in
    // (readGame or a history read) takes it in then.
    if (c.kind !== "new" && !games.has(gid) && !deleted.has(gid)) return null;
    seenEvents.add(id);
    recordEvent(gid, ev.event_id, ev.sender, c.kind);
    if (deleted.has(gid)) return null;
    const sender = ev.sender;
    const ts = Number(ev.origin_server_ts) || Date.now();
    let g = games.get(gid);

    if (c.kind === "new") {
        if (
            g ||
            (c.side !== 0 && c.side !== 1) ||
            typeof c.seed_hash !== "string" ||
            !HEX64.test(c.seed_hash)
        )
            return null;
        g = {
            gid,
            creator: sender,
            players: [null, null],
            seedHash: c.seed_hash,
            sealed: typeof c.sealed === "string" ? c.sealed : null,
            creatorSeed: null,
            joins: [],
            join: null,
            acceptedJoin: null,
            joinSeed: null,
            invited: typeof c.opponent === "string" && c.opponent !== sender,
            dealTs: 0,
            state: null,
            buffer: new Map(),
            early: [],
            outbox: [],
            unsent: null,
            errands: {},
            direct: new Map(),
            wasCorrected: false,
            resigns: [],
            n: 0,
            last: null,
            log: [],
            cancelled: false,
            resignedBy: -1,
            rematchOf: typeof c.rematch === "string" ? c.rematch : null,
            merged: null,
            ts,
        };
        g.players[c.side] = sender;
        if (g.invited) g.players[1 - c.side] = c.opponent;
        games.set(gid, g);
        if (g.rematchOf) mergeRematches(g.rematchOf);
        return g;
    }
    if (!g) return null;
    if (c.kind === "join") {
        if (
            g.state ||
            sender === g.creator ||
            (g.invited && seatOf(g, sender) === -1) ||
            typeof c.seed !== "string" ||
            !HEX32.test(c.seed)
        )
            return null;
        g.joins.push({ sender, seed: c.seed, ts, id });
        g.joins.sort(byAge);
        g.ts = Math.max(g.ts, ts);
        settle(g);
        return g;
    }
    if (c.kind === "start") {
        if (
            g.creatorSeed ||
            sender !== g.creator ||
            typeof c.seed !== "string" ||
            !HEX32.test(c.seed) ||
            sha256(c.seed) !== g.seedHash
        )
            return null;
        g.creatorSeed = c.seed;
        g.acceptedJoin = typeof c.join === "string" ? c.join : null;
        g.dealTs = ts;
        settle(g);
        return g;
    }
    // until the deal anyone may turn out to be the player who joined, and settle decides
    const outsider = (g.state || g.invited) && seatOf(g, sender) === -1;
    if (c.kind === "resign") {
        if (outsider) return null;
        g.resigns.push({ sender, ts, id });
        g.resigns.sort(byAge);
        g.ts = Math.max(g.ts, ts);
        settle(g);
        return g;
    }
    if (c.kind === "move") {
        if (
            outsider ||
            !Number.isInteger(c.n) ||
            typeof c.act !== "object" ||
            c.act === null
        )
            return null;
        const move = { n: c.n, sender, act: c.act, ts, id, live: !!live };
        if (move.n <= g.n) {
            const outcome = compareWithRoom(g, move);
            if (outcome === null) return null;
            if (outcome === "recorded") {
                endErrands(g);
                return g;
            }
            g.wasCorrected = true;
        }
        const before = g.n;
        bufferMove(g, move);
        settle(g);
        if (g.n > before) return g;
        // something before this move is missing: an earlier move, or the deal itself
        if (g.state ? c.n > g.n + 1 : live) reloadSoon();
        return null;
    }
    return null;
}
// Both players can press Rematch before either sees the other's game: fold the rematches
// of one game between the same two players into one, and pick the same one on every device.
export function mergeRematches(prevGid) {
    const pair = (o) => [o.players[0], o.players[1]].sort().join(" ");
    const byId = (a, b) => (a.gid < b.gid ? -1 : a.gid > b.gid ? 1 : 0);
    const twins = Array.from(games.values()).filter(
        (o) =>
            o.rematchOf === prevGid &&
            o.players[0] &&
            o.players[1] &&
            !o.cancelled,
    );
    const started = (o) => o.n > 0 || (o.state && o.state.winner !== -1);
    const played = twins.filter(started).sort(byId);
    const empty = twins.filter((o) => !started(o)).sort(byId);
    const keep = played[0] || empty[0];
    if (!keep) return;
    for (const o of played) o.merged = null;
    for (const o of empty)
        o.merged = o !== keep && pair(o) === pair(keep) ? keep.gid : null;
}
export function resolveGame(gid) {
    let g = games.get(gid);
    for (let i = 0; g && g.merged && i < 4; i++) g = games.get(g.merged);
    return g || null;
}
export function isDone(g) {
    return g.cancelled || (g.state && g.state.winner !== -1);
}
export function resultText(g) {
    const st = g.state;
    const slot = seatOf(g, me);
    let base;
    if (g.cancelled) return "This game was cancelled.";
    if (g.resignedBy !== -1 && g.resignedBy !== undefined)
        base = nameOf(g.players[g.resignedBy]) + " resigned.";
    else if (st.reason === "claim")
        base = nameOf(g.players[1 - st.winner]) + " left the game.";
    else if (st.winner === 0)
        base =
            st.reason === "time"
                ? "The dragon wins. The dwarves have run out of cards."
                : "The dragon wins.";
    else base = "The dwarves killed the dragon.";
    if (slot === -1 || g.cancelled) return base;
    return (st.winner === slot ? "You win. " : "You lose. ") + base;
}
export function gameStatus(g) {
    const slot = seatOf(g, me);
    if (isDone(g))
        return {
            text: g.cancelled
                ? "Cancelled"
                : slot === -1
                  ? SIDE_NAME[g.state.winner] + " won"
                  : g.state.winner === slot
                    ? "You won"
                    : "You lost",
            go: false,
            done: true,
        };
    if (!g.state) {
        if (canJoin(g)) return { text: "Join", go: true, done: false };
        return { text: "Waiting for a player", go: false, done: false };
    }
    const actor = actorOf(g.state);
    if (g.players[actor] === me)
        return { text: "Your turn", go: true, done: false };
    return {
        text: nameOf(g.players[actor]) + "'s turn",
        go: false,
        done: false,
    };
}

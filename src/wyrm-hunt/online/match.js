// An online match as plain data and pure functions: seats, moves, claims, rematches, the score,
// and what each person may see. The match server (match-server.js) stores the match, passes it
// the clock and the connections, and sends everyone the views made here.
import { actorOf, applyAct, initialState } from "../rules.js";

/** Bumped when the messages or the cards change in a way an open page cannot follow; the page then asks to reload. */
export const PROTOCOL = 2;
/** How long a player must wait for an absent opponent before claiming the win. */
export const CLAIM_AFTER_MS = 3 * 60 * 1000;
/** A match is deleted this long after its last move. */
export const EXPIRE_AFTER_MS = 24 * 60 * 60 * 1000;
export const NAME_MAX = 24;
export const CODE = /^[a-z2-9]{16}$/;
export const TOKEN = /^[0-9a-f]{32}$/;

/**
 * A new match with its creator in seat `side`. People are numbered in the order they came:
 * 0 the creator, 1 the friend. `seats[side]` is the person playing that side, or null.
 */
export function createMatch({ code, side, name, token, now }) {
    const seats = [null, null];
    seats[side] = 0;
    return {
        code,
        people: [{ name, token, score: 0 }],
        seats,
        game: 1,
        state: null,
        n: 0,
        moves: [],
        resignedBy: -1,
        cancelled: false,
        offer: null,
        present: [false, false],
        waited: [0, 0],
        tickAt: now,
        lastMoveAt: now,
    };
}

/** A name as people typed it, trimmed to one short line; empty when nothing usable is left. */
export function cleanName(name) {
    if (typeof name !== "string") return "";
    return name.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}

/** The person holding `token`, or -1. */
export function personOf(match, token) {
    if (typeof token !== "string") return -1;
    return match.people.findIndex((p) => p.token === token);
}

export function sideOf(match, person) {
    return match.seats.indexOf(person);
}

export function isOver(match) {
    return match.cancelled || (!!match.state && match.state.winner !== -1);
}

const isRunning = (match) => !!match.state && !isOver(match);

/**
 * Counts the time each player has waited for the other, up to `now`, and then takes who is
 * connected now. Only time a player spends connected while the opponent is away counts;
 * the opponent's return starts the count again.
 */
export function updatePresence(match, connected, now) {
    const elapsed = Math.max(0, now - match.tickAt);
    if (isRunning(match) && match.people.length === 2) {
        for (const p of [0, 1]) {
            if (match.present[p] && !match.present[1 - p])
                match.waited[p] += elapsed;
        }
    }
    match.tickAt = now;
    match.present = [0, 1].map((p) => connected.has(p));
    for (const p of [0, 1]) if (match.present[1 - p]) match.waited[p] = 0;
}

/** Gives the open seat to a new person and deals. Returns their token or an error. */
export function join(match, { name, token, seed, now }) {
    const free = match.seats.indexOf(null);
    if (free === -1 || match.cancelled)
        return { error: "Both seats are taken." };
    const clean = cleanName(name);
    if (!clean) return { error: "Type a name first." };
    match.people.push({ name: clean, token, score: 0 });
    match.seats[free] = match.people.length - 1;
    match.state = initialState(seed);
    match.lastMoveAt = now;
    match.tickAt = now;
    return { token };
}

/** Plays `act` for `person`. `n` is the move number they saw, so a repeated message is refused. */
export function play(match, person, { n, act }, now) {
    if (!isRunning(match)) return { error: "The game is over." };
    const side = sideOf(match, person);
    if (side === -1) return { error: "You are watching this game." };
    if (n !== match.n)
        return { error: "The game has moved on. Here is the current board." };
    if (actorOf(match.state) !== side) return { error: "It's not your turn." };
    const next = applyAct(match.state, act);
    if (!next) return { error: "The rules don't allow that move." };
    match.state = next;
    match.n++;
    // `netted` and `winner` are for the line about the move (see describeMove in ui/room.js)
    match.moves.push({ n: match.n, side, act, fx: next.fx, netted: next.dragon.netted, winner: next.winner });
    match.lastMoveAt = now;
    if (next.winner !== -1) countWin(match);
    return {};
}

/** Resigns the game; before a friend has joined, this cancels the match. */
export function resign(match, person, now) {
    const side = sideOf(match, person);
    if (side === -1 || isOver(match))
        return { error: "There is nothing to resign." };
    if (!match.state) {
        match.cancelled = true;
        return {};
    }
    match.resignedBy = side;
    endGame(match, 1 - side, "resign", now);
    return {};
}

/** The win for a player whose opponent has been away for CLAIM_AFTER_MS while they waited. */
export function claim(match, person, now) {
    const side = sideOf(match, person);
    if (side === -1 || !isRunning(match))
        return { error: "There is nothing to claim." };
    if (match.waited[person] < CLAIM_AFTER_MS)
        return { error: "Your opponent may still come back." };
    endGame(match, side, "claim", now);
    return {};
}

function endGame(match, winner, reason, now) {
    match.state = { ...match.state, winner, reason, pending: null, fx: [] };
    match.lastMoveAt = now;
    countWin(match);
}

function countWin(match) {
    match.people[match.seats[match.state.winner]].score++;
}

/**
 * Offers another game on the same link. `keepSides` keeps everyone on their side; the default
 * swaps. Matching offers from both players start it; a different offer replaces the older one.
 */
export function offerRematch(match, person, { keepSides }, seed, now) {
    if (sideOf(match, person) === -1 || !match.state || !isOver(match))
        return { error: "The game is not over." };
    const seats = keepSides
        ? match.seats.slice()
        : [match.seats[1], match.seats[0]];
    const offer = match.offer;
    if (offer && offer.by !== person && offer.seats[0] === seats[0]) {
        startRematch(match, seats, seed, now);
        return {};
    }
    match.offer = { by: person, seats };
    return {};
}

/** The answer to the other player's offer. */
export function answerRematch(match, person, { accept }, seed, now) {
    const offer = match.offer;
    if (!offer || offer.by === person || sideOf(match, person) === -1)
        return { error: "There is no offer to answer." };
    if (!accept) {
        match.offer = null;
        return {};
    }
    startRematch(match, offer.seats, seed, now);
    return {};
}

function startRematch(match, seats, seed, now) {
    match.seats = seats;
    match.game++;
    match.state = initialState(seed);
    match.n = 0;
    match.moves = [];
    match.resignedBy = -1;
    match.offer = null;
    match.waited = [0, 0];
    match.tickAt = now;
    match.lastMoveAt = now;
}

/* ---- what each person may see ------------------------------------------------------------ */

/**
 * The game state as the player of `side` may see it (-1 for a watcher). Every card in the
 * opponent's hand and in both decks becomes null; the arrays keep their lengths.
 */
export function hideState(st, side) {
    const hidden = (cards) => cards.map(() => null);
    return {
        ...st,
        decks: st.decks.map(hidden),
        hands: st.hands.map((cards, s) =>
            s === side ? cards.slice() : hidden(cards),
        ),
    };
}

/** A move as `side` may see it: the cards an opponent discarded stay hidden. */
export function hideMove(move, side) {
    if (move.act.t !== "discard" || move.side === side) return move;
    return { ...move, act: { t: "discard" } };
}

/**
 * Everything `person` (-1 for a watcher) may see of the match. `withMoves` adds every move of
 * the current game, which a page needs when it connects; otherwise only the last move comes.
 */
export function viewFor(match, person, withMoves) {
    const side = person === -1 ? -1 : sideOf(match, person);
    const opponent = person === -1 ? -1 : 1 - person;
    const view = {
        code: match.code,
        game: match.game,
        you: person,
        names: match.people.map((p) => p.name),
        scores: match.people.map((p) => p.score),
        seats: match.seats.slice(),
        state: match.state ? hideState(match.state, side) : null,
        n: match.n,
        last: match.moves.length
            ? hideMove(match.moves[match.moves.length - 1], side)
            : null,
        resignedBy: match.resignedBy,
        cancelled: match.cancelled,
        offer: match.offer,
        present: match.present.slice(),
        // how long this player has already waited for an absent opponent
        waited:
            person === -1 || opponent >= match.people.length
                ? 0
                : match.waited[person],
    };
    if (withMoves) view.moves = match.moves.map((m) => hideMove(m, side));
    return view;
}

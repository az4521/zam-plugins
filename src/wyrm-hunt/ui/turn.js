// The player's part of a game as a state machine (robot3): what the player may do at this
// moment, and what they have picked so far.
//
// Every change to the game state reaches the machine as a "sync" event (see syncTurn), which
// moves it to the state the rules call for. Taps on cards, options, dwarves and hexes and the
// game's buttons are events too. whyNot() says for each of them whether it fits the current state,
// or why not; the machine takes only those that do.
//
//   watching    not this player's move: the other side's turn, a spectator, a finished game
//   hands       keep the starting hand or draw a new one
//   placing     setup: put the three dwarves on the board
//   placed      setup: all three stand, and wait to be confirmed or picked up again
//   blocking    answer an attack with defence cards
//   discarding  throw cards away down to the hand limit
//   ready       the player's move, nothing picked yet
//   option      a card with two usable options is picked; pick one of them, or a target that only one has.
//               A target that both have is kept (`aim`) for the option picked next
//   target      an option is picked; pick the dwarves or hexes it needs
//   more        a Rally or March that could be played, but another dwarf may still join
//   confirm     the card tap alone completed a play. It waits for Play, a second tap on the card,
//               or a tap on its target
//   wounds      a complete play; pick the parts of the dragon its wounds go to
//   sent        a move is complete and on its way to the rules (`act`), whose next state arrives as
//               a sync. A move that can't be sent ends with a sync too, or with a cancel
//
// What a pick means is in turn-plays.js, why something is refused in reasons.js.
import { createMachine, guard, immediate, interpret, reduce, state, transition } from "robot3";
import { actorOf, blockCards, hasDefence, wireAct } from "../rules.js";
import { refusalOf } from "./reasons.js";
import { NO_PLAY, aimsOf, fireAt, hitAt, pickArea, pickCard, pickOptionAtAim, pickTarget, pickThrough, pickableIn, stateAfterCard, stateAfterPick, stateAfterPlay, targetsIn } from "./turn-plays.js";

/** The states in which the player is picking a play: a card, its option, its targets and its wounds. */
export const PICKING = new Set(["ready", "option", "target", "more", "confirm", "wounds"]);
/** The states in which taps on the board place dwarves, pick targets or block hits. */
export const ON_BOARD = new Set(["placing", "placed", "option", "target", "more", "confirm", "blocking"]);

function emptyContext() {
    return {
        gid: null,
        st: null,
        slot: -1,
        done: false, // the game is over, whatever its state says
        ...NO_PLAY,
        discard: [], // cards picked to throw away
        blocks: [], // hits picked to block, the one picked first at the front
        place: [null, null, null], // setup: hex of each dwarf (Archer, Warden, Netter), null until placed
        act: null, // the move to send, in "sent"
    };
}

// ---- Sync: the rules decide the state -------------------------------------------------------

/** The state in which the player answers the rules. */
function stateForRules({ st, slot, done, place }) {
    if (!st || done || slot === -1 || st.winner !== -1 || actorOf(st) !== slot) return "watching";
    if (st.phase === "hands") return "hands";
    if (st.phase === "setup") return place.includes(null) ? "placing" : "placed";
    if (st.pending) return "blocking";
    return st.needDiscard ? "discarding" : "ready";
}
/** Whether nothing has happened since the last sync: the same game state, seat and game, still on. */
const isUnchanged = (ctx, ev) => ctx.gid === ev.gid && ctx.st === ev.st && ctx.slot === ev.slot && !ev.done;

function fresh(ctx, { gid, st, slot, done }) {
    const next = { ...emptyContext(), gid, st, slot, done };
    // a placement in progress survives the dwarves exchanging their hand
    if (ctx.gid === gid && st?.phase === "setup") next.place = ctx.place;
    return next;
}
const sync = transition("sync", "begin", reduce(fresh));
/** A sync that keeps the picks of state `name` while the game state has not changed. */
const keep = (name) => transition("sync", name, guard(isUnchanged));

// ---- Answering the rules --------------------------------------------------------------------

/** Setup: a tap places the next dwarf on a legal hex, or picks up the dwarf standing on that hex. */
function pickPlace(ctx, { q, r }) {
    const place = ctx.place.slice();
    const at = place.findIndex((p) => p && p[0] === q && p[1] === r);
    if (at === -1) place[place.indexOf(null)] = [q, r];
    else place[at] = null;
    return { ...ctx, place };
}

const toggled = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : list.concat([x]));
const toggleDiscard = (ctx, { id }) => ({ ...ctx, discard: toggled(ctx.discard, id) });

/** Toggles a block on hit i. With every defence card in use, a new pick replaces the oldest. */
function toggleBlock(ctx, { i }) {
    const avail = ctx.st.hands[ctx.slot].filter((id) => hasDefence(id, ctx.slot)).length;
    return { ...ctx, blocks: toggled(ctx.blocks, i).slice(-avail) };
}
/** A defence card blocks the next open hit. */
const blockNext = (ctx) => toggleBlock(ctx, { i: ctx.st.pending.hits.findIndex((_, i) => !ctx.blocks.includes(i)) });
/** A tap on a figure that is hit blocks the hit it stands for. */
const blockHere = (ctx, { q, r }) => toggleBlock(ctx, { i: hitAt(ctx, q, r) });
const isBlockedHere = (ctx, { q, r }) => ctx.blocks.includes(hitAt(ctx, q, r));
/** Whether the picked blocks spend card `id` already. */
const isSpent = ({ st, slot, blocks }, { id }) => blockCards(st.hands[slot], slot, blocks.length).includes(id);

// ---- The machine --------------------------------------------------------------------------------

const play = reduce((ctx) => ({ ...ctx, act: wireAct(ctx.chosen, ctx.alloc) }));
const answer = reduce((ctx) => ({ ...ctx, act: { t: "respond", block: ctx.blocks.slice().sort((a, b) => a - b) } }));

/** A state that goes on at once to one of `names`: the one `next` picks. */
const goTo = (next, ...names) => state(...names.map((name) => immediate(name, guard((ctx) => next(ctx) === name), ...(name === "sent" ? [play] : []))));
/** Buttons that make a move by themselves, by the names the rules give the moves. A picked card goes back. */
const moves = (...names) => names.map((t) => transition(t, "sent", reduce((ctx) => ({ ...ctx, ...NO_PLAY, act: { t } }))));
const picking = [
    transition("card", "afterCard", reduce(pickCard)),
    transition("cancel", "ready", reduce((ctx) => ({ ...ctx, ...NO_PLAY }))),
    ...moves("draw", "breakfree", "fury"),
];

const machine = createMachine(
    "watching",
    {
        watching: state(sync),
        hands: state(keep("hands"), sync, ...moves("keep", "redraw")),
        placing: state(keep("placing"), sync, transition("tap", "begin", reduce(pickPlace)), ...moves("redraw")),
        placed: state(
            keep("placed"),
            sync,
            transition("tap", "begin", reduce(pickPlace)),
            transition("place", "sent", reduce((ctx) => ({ ...ctx, act: { t: "place", pos: ctx.place } }))),
            ...moves("redraw"),
        ),
        blocking: state(
            keep("blocking"),
            sync,
            transition("block", "blocking", reduce(toggleBlock)),
            transition("tap", "sent", guard(isBlockedHere), answer),
            transition("tap", "blocking", reduce(blockHere)),
            transition("card", "sent", guard(isSpent), answer),
            transition("card", "blocking", reduce(blockNext)),
            transition("respond", "sent", answer),
            transition("cancel", "blocking", reduce((ctx) => ({ ...ctx, blocks: [] }))),
        ),
        discarding: state(
            keep("discarding"),
            sync,
            transition("card", "discarding", reduce(toggleDiscard)),
            transition("cancel", "discarding", reduce((ctx) => ({ ...ctx, discard: [] }))),
            transition("discard", "sent", reduce((ctx) => ({ ...ctx, act: { t: "discard", cards: ctx.discard } }))),
        ),
        ready: state(keep("ready"), sync, ...picking),
        option: state(
            keep("option"),
            sync,
            ...picking,
            transition("option", "afterPick", reduce(pickOptionAtAim)),
            transition("tap", "afterPick", reduce(pickThrough)),
            transition("aim", "option", reduce((ctx, { q, r }) => ({ ...ctx, aim: [q, r] }))),
        ),
        target: state(keep("target"), sync, ...picking, transition("tap", "afterPick", reduce(pickTarget))),
        more: state(keep("more"), sync, ...picking, transition("tap", "afterPick", reduce(pickTarget)), transition("play", "afterPlay")),
        confirm: state(
            keep("confirm"),
            sync,
            transition("card", "sent", guard((ctx, { id }) => ctx.card === id), play),
            ...picking,
            transition("tap", "sent", play),
            transition("play", "sent", play),
        ),
        wounds: state(keep("wounds"), sync, ...picking, transition("area", "wounds", reduce(pickArea)), transition("play", "sent", play)),
        sent: state(sync, transition("cancel", "begin", reduce((ctx) => ({ ...ctx, ...NO_PLAY, act: null })))),

        // passed through on the way to another state
        begin: goTo(stateForRules, "watching", "hands", "placing", "placed", "blocking", "discarding", "ready"),
        afterCard: goTo(stateAfterCard, "ready", "option", "target", "wounds", "confirm"),
        afterPick: goTo(stateAfterPick, "target", "more", "wounds", "sent"),
        afterPlay: goTo(stateAfterPlay, "wounds", "sent"),
    },
    emptyContext,
);

const service = interpret(machine, () => {});

/** The machine's state name, e.g. "ready". */
export function turnState() {
    return service.machine.current;
}
/** What the player has picked so far (see emptyContext). */
export function picks() {
    return service.context;
}

/**
 * Why the player can't do `event` now, as { tag, text }: a short tag and a full sentence. Null
 * when they can. It is the one place that decides what is allowed. The events:
 *   { type: "card", id }      a tap on a card in the hand
 *   { type: "option", oi }    a tap on an option of the picked card
 *   { type: "tap", q, r }     a tap on a hex of the board, or on the figure that stands there. A reason with
 *                             `isQuestion` asks the player to pick: from the `dwarves` it could mean, or
 *                             the `cards` of the hand that have a use for the figure
 *   { type: "aim", q, r }     a hex that both options of the picked card have a use for: the next option goes there
 *   { type: "block", i }      a tap on hit i of an attack
 *   { type: "area", a }       a tap on a wound row of the dragon
 *   { type }                  a button: keep, redraw, place, respond, discard, draw, breakfree, fury, play, cancel
 */
export function whyNot(event) {
    return refusalOf(turnState(), picks(), event);
}
/** Sends an event (see whyNot; a button by its name) to the machine. Returns whether it was allowed; if not, nothing changes. */
export function turnSend(event) {
    const wanted = typeof event === "string" ? { type: event } : event;
    if (whyNot(wanted)) return false;
    service.send(wanted);
    return true;
}
/** Moves the machine to the state game `g` (or none) calls for, for the player in seat `slot`. */
export function syncTurn(g, slot, done) {
    service.send({ type: "sync", gid: g ? g.gid : null, st: g ? g.state : null, slot, done: !!done });
}

/** The hexes and dwarves the player can pick now, for highlighting on the board. */
export function targetsNow() {
    return targetsIn(turnState(), picks());
}
/** The hexes that take a tap now, as hk keys: the targets, and the hexes of the figures that stand for one. */
export function pickableHexes() {
    return pickableIn(turnState(), picks());
}

/** The hexes, as [q, r], of the fire that a pick on hex (q, r) would breathe; empty when it picks no fire. */
export function fireOver(q, r) {
    return fireAt(turnState(), picks(), q, r);
}

/**
 * What card `id` could reach if the player picked it now: its first targets, over all its options. While the player
 * still has to choose between the picked card's options, what that one could reach. Null at any other time.
 */
export function cardReach(id) {
    if (turnState() === "option") return aimsOf("option", picks());
    if (turnState() !== "ready" || id === -1) return null;
    const picked = pickCard(picks(), { id });
    return aimsOf(stateAfterCard(picked), picked);
}

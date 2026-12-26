// What the picks towards a play mean, as plain functions of the picks so far: which plays are
// left, which hexes and dwarves take the next pick, what a pick changes, and which state of the
// turn machine (turn.js) it leads to. Dragging asks the same functions what a card could become
// before anything is picked (drag.js).
import { ALL_HEXES, AREAS, DIRS, fitAlloc, hasDefence, hk, onBoard, playOptions, setupHexOk, woundPlan } from "../rules.js";

/** What the player has picked towards a play, before the first pick. */
export const NO_PLAY = {
    card: -1,
    all: [], // every play of the picked card
    aim: null, // the hex [q, r] the player means with the card, while both its options have a use for it
    opt: -1, // option picked on that card
    cands: [], // plays with that option
    picks: [], // rally: dwarves picked so far
    seq: [], // step and march: moves picked so far, [dwarf, q, r]
    cur: -1, // step and march: dwarf picked, waiting for his hex
    chosen: null, // a complete play, in "more", "confirm", "wounds" and "sent"
    alloc: [], // area for each dragon wound point of the chosen play
    woundOrder: [], // the wound points past the armour, the one placed longest ago first
};

const isAt = (p, q, r) => !!p && p[0] === q && p[1] === r;
const keyAt = (p) => hk(p[0], p[1]);
/** The living dwarf on hex (q, r), or -1. */
export const dwarfAt = (st, q, r) => st.dwarves.findIndex((d) => d.alive && isAt(d.pos, q, r));
export const dragonAt = (st, q, r) => isAt(st.dragon.pos, q, r);

/** The hexes a fire in direction `dir` passes over, nearest first, up to the edge of the board. */
export function fireLine(st, dir) {
    const [dq, dr] = DIRS[dir];
    const line = [];
    for (let [q, r] = [st.dragon.pos[0] + dq, st.dragon.pos[1] + dr]; onBoard(q, r); q += dq, r += dr) line.push([q, r]);
    return line;
}

/**
 * The plays of card `id` the player can pick. The rules also let a dwarf "move" to the hex he
 * stands on; that is no pick, as a tap on a dwarf who is up puts him down. Nor is a Move of the dragon to its own hex,
 * which a tap beside a dwarf behind it would play: only when the card has no other use left, so nobody is ever stuck.
 */
export function playsOf(st, slot, id) {
    const plays = playOptions(st, slot, id).filter((o) => !o.moves || o.moves.every(([i, q, r]) => !isAt(st.dwarves[i].pos, q, r)));
    const real = plays.filter((o) => !o.to || !isAt(st.dragon.pos, ...o.to));
    return real.length ? real : plays;
}

/* ---- picking ------------------------------------------------------------------------------- */

const INCOMPLETE = { chosen: null, alloc: [], woundOrder: [] };

function withChosen(ctx, o) {
    const plan = woundPlan(ctx.st, o);
    return { ...ctx, chosen: o, alloc: plan ? fitAlloc(ctx.st, plan) : [], woundOrder: [] };
}

const isSameMove = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const startsWith = (moves, seq) => seq.every((m, i) => moves[i] && isSameMove(moves[i], m));
/** The next move of play `c` after the moves picked so far, or null when it has none or began otherwise. */
const nextMove = (c, seq) => (c.moves.length > seq.length && startsWith(c.moves, seq) ? c.moves[seq.length] : null);
const hasPicks = (c, picks) => picks.every((i) => c.dwarves.includes(i));

/** The dwarves who can move next in a Step or March. */
function moversOf({ cands, seq }) {
    const movers = new Set();
    for (const c of cands) {
        const move = nextMove(c, seq);
        if (move) movers.add(move[0]);
    }
    return movers;
}

/** The dwarves who strike when the dragon is tapped during a Rally, or null when that is not clear. */
function allStrikers({ cands, picks }) {
    const open = cands.filter((c) => hasPicks(c, picks));
    const most = Math.max(...open.map((c) => c.dwarves.length));
    const widest = open.filter((c) => c.dwarves.length === most);
    return widest.length === 1 ? widest[0].dwarves : null;
}

/**
 * Picks option `oi` of the card, and with it all that has only one answer, so the player is never
 * asked a question with one answer: the one play it has, or the one dwarf who can move.
 */
export function pickOption(ctx, { oi }) {
    const cands = ctx.all.filter((o) => o.opt === oi);
    const next = { ...ctx, ...NO_PLAY, card: ctx.card, all: ctx.all, opt: oi, cands };
    if (cands.length === 1) {
        const [o] = cands;
        return withChosen({ ...next, picks: o.k === "rally" ? o.dwarves : [], seq: o.moves || [] }, o);
    }
    if (!cands[0].moves) return next;
    const movers = moversOf(next);
    return movers.size === 1 ? { ...next, cur: movers.values().next().value } : next;
}

/** Picks option `oi` as the player does: a hex they have aimed the card at already is its target, if it can be. */
export function pickOptionAtAim(ctx, { oi }) {
    const next = pickOption(ctx, { oi });
    return ctx.aim ? pickOnWay({ state: stateAfterCard(next), ctx: next }, ...ctx.aim) : next;
}

/** Picks card `id` with its one usable option, or puts it back when it is the picked one. */
export function pickCard(ctx, { id }) {
    if (ctx.card === id) return { ...ctx, ...NO_PLAY };
    const all = playsOf(ctx.st, ctx.slot, id);
    const next = { ...ctx, ...NO_PLAY, card: id, all };
    return new Set(all.map((o) => o.opt)).size === 1 ? pickOption(next, { oi: all[0].opt }) : next;
}

/** A tap on hex (q, r), one of those that take a pick (see pickableIn), while the play still needs a target. */
export function pickTarget(ctx, { q, r }) {
    const { st, cands } = ctx;
    const i = dwarfAt(st, q, r);
    switch (cands[0].k) {
        case "move":
        case "flight":
            return withChosen(ctx, cands.find((c) => isAt(c.to, q, r)));
        case "fire":
            return withChosen(ctx, cands.find((c) => fireLine(st, c.dir).some((hex) => isAt(hex, q, r))));
        case "bite":
            return withChosen(ctx, cands.find((c) => c.target === i));
        case "strike":
            return withChosen(ctx, cands.find((c) => c.dwarves[0] === i));
        case "rally":
            return pickStriker(ctx, i);
        default:
            return pickMove(ctx, q, r, i);
    }
}

/** Rally: picks dwarf i to strike, or takes him out again; the dragon (-1) picks everyone who can. */
function pickStriker(ctx, i) {
    const { cands, picks } = ctx;
    const next = i === -1 ? allStrikers(ctx) : picks.includes(i) ? picks.filter((x) => x !== i) : picks.concat(i).sort();
    const o = cands.find((c) => c.dwarves.join() === next.join());
    return o ? withChosen({ ...ctx, picks: next }, o) : { ...ctx, ...INCOMPLETE, picks: next };
}

/** Step and March: moves the dwarf who is up to a glowing hex, puts him down, or picks up dwarf i. */
function pickMove(ctx, q, r, i) {
    const { cands, seq, cur } = ctx;
    if (cur !== -1) {
        const moves = seq.concat([[cur, q, r]]);
        const o = cands.find((c) => c.moves.length === moves.length && startsWith(c.moves, moves));
        if (o) return withChosen({ ...ctx, seq: moves, cur: -1 }, o);
    }
    if (i !== cur) return { ...ctx, ...INCOMPLETE, cur: i };
    // with him down again, the move before his is a play by itself
    const before = cands.find((c) => c.moves.length === seq.length && startsWith(c.moves, seq));
    return before ? withChosen({ ...ctx, cur: -1 }, before) : { ...ctx, cur: -1 };
}

/**
 * Puts a wound of the chosen play into dragon area `a` (Flight, Fire or Move). With several
 * wounds past the armour, the one placed longest ago moves.
 */
export function pickArea(ctx, { a }) {
    const { armorLeft } = woundPlan(ctx.st, ctx.chosen);
    const order = ctx.woundOrder.length ? ctx.woundOrder : ctx.alloc.map((_, k) => k).slice(armorLeft);
    const k = order.find((x) => ctx.alloc[x] !== a);
    const alloc = ctx.alloc.slice();
    alloc[k] = a;
    return { ...ctx, alloc, woundOrder: order.filter((x) => x !== k).concat([k]) };
}

/* ---- answering an attack --------------------------------------------------------------------- */

/**
 * The hit of the attack that a tap on hex (q, r) means, or -1 when nobody who is hit stands there. A figure hit
 * more than once stands for its first open hit, as long as there is a card left to block it with, then for a
 * blocked one.
 */
export function hitAt({ st, slot, blocks }, q, r) {
    const dwarf = dwarfAt(st, q, r);
    if (dwarf === -1 && !dragonAt(st, q, r)) return -1;
    // the rules call the dragon -1
    const his = st.pending.hits.flatMap((h, i) => (h.target === dwarf ? [i] : []));
    if (his.length < 2) return his[0] ?? -1;
    const cardsLeft = st.hands[slot].filter((id) => hasDefence(id, slot)).length - blocks.length;
    const open = his.find((i) => !blocks.includes(i));
    return open !== undefined && cardsLeft > 0 ? open : (his.find((i) => blocks.includes(i)) ?? his[0]);
}

/* ---- the state a pick leads to --------------------------------------------------------------- */

/** Whether another dwarf could still join the chosen Rally or March. */
function canJoin({ cands, chosen, picks, seq }) {
    if (chosen.k === "march") return cands.some((c) => nextMove(c, seq));
    return chosen.k === "rally" && cands.some((c) => c.dwarves.length > picks.length && hasPicks(c, picks));
}

/** Whether the player has to say where wounds of the chosen play go: past the armour, with more than one way to spread them. */
export function asksForWounds({ st, chosen }) {
    const plan = chosen && woundPlan(st, chosen);
    if (!plan?.choose) return false;
    const rooms = AREAS.map(({ cap }, a) => cap - st.dragon.w[a]).slice(1).filter((room) => room > 0);
    return rooms.length > 1 && rooms.reduce((sum, room) => sum + room) > plan.total - plan.armorLeft;
}

/** After a tap on a card. The player may only have meant to look, so a play this completes waits for a second tap. */
export function stateAfterCard(ctx) {
    if (ctx.card === -1) return "ready";
    if (ctx.opt === -1) return "option";
    if (!ctx.chosen) return "target";
    return asksForWounds(ctx) ? "wounds" : "confirm";
}
/** After a pick of an option or a target: a play this completes is sent, unless there is more to choose. */
export function stateAfterPick(ctx) {
    if (!ctx.chosen) return "target";
    return canJoin(ctx) ? "more" : stateAfterPlay(ctx);
}
/** After the player has said that nobody else joins. */
export function stateAfterPlay(ctx) {
    return asksForWounds(ctx) ? "wounds" : "sent";
}

/* ---- targets ----------------------------------------------------------------------------------- */

/** The states in which a play still takes a target. */
const PICKS_TARGETS = new Set(["target", "more"]);

/** The plays that go at the dragon. */
export const AT_DRAGON = new Set(["strike", "rally", "crossbow", "net"]);

/** What a complete play is aimed at. */
function aimOf(st, o) {
    const t = { hexes: new Set(), dwarves: new Set(), dragon: AT_DRAGON.has(o.k) };
    if (o.to) t.hexes.add(keyAt(o.to));
    if (o.moves) for (const [, q, r] of o.moves) t.hexes.add(hk(q, r));
    if (o.target !== undefined) t.dwarves.add(o.target);
    if (o.dir !== undefined) addFire(st, o, t);
    if (o.dwarves) o.dwarves.forEach((i) => t.dwarves.add(i));
    if (t.dragon) t.hexes.add(keyAt(st.dragon.pos));
    return t;
}
function addFire(st, o, t) {
    for (const hex of fireLine(st, o.dir)) t.hexes.add(keyAt(hex));
    for (const { target } of o.hits) t.dwarves.add(target);
}

/** The hexes, nearest first, of the fire that a pick on hex (q, r) would breathe; empty when it picks no fire. */
export function fireAt(state, ctx, q, r) {
    for (const { ctx: { st, cands } } of waysOf(state, ctx)) {
        for (const c of cands) {
            const line = c.k === "fire" ? fireLine(st, c.dir) : [];
            if (line.some((hex) => isAt(hex, q, r))) return line;
        }
    }
    return [];
}

/**
 * The hexes and dwarves to light on the board, as they take the next pick, and whether the play goes at the dragon:
 * { hexes, dwarves, dragon }, with hk keys and dwarf numbers.
 */
export function targetsIn(state, ctx) {
    if (state === "option") return clearTargets(ctx);
    const { st, cands, picks, seq, cur, chosen, place } = ctx;
    const t = { hexes: new Set(), dwarves: new Set(), dragon: (PICKS_TARGETS.has(state) || state === "wounds") && AT_DRAGON.has(cands[0].k) };
    if (state === "placing") for (const [q, r] of ALL_HEXES) if (setupHexOk(st, q, r) && !place.some((p) => isAt(p, q, r))) t.hexes.add(hk(q, r));
    if (state === "placed") place.forEach((p) => t.hexes.add(keyAt(p)));
    if (state === "confirm") return aimOf(st, chosen);
    if (!PICKS_TARGETS.has(state)) return t;

    for (const c of cands) {
        if (c.to) t.hexes.add(keyAt(c.to));
        else if (c.k === "fire") addFire(st, c, t);
        else if (c.k === "bite") t.dwarves.add(c.target);
        else if (c.dwarves) {
            if (hasPicks(c, picks)) c.dwarves.forEach((i) => t.dwarves.add(i));
        } else if (cur !== -1) {
            const move = nextMove(c, seq);
            if (move?.[0] === cur) t.hexes.add(hk(move[1], move[2]));
        }
    }
    if (cands[0].moves && cur === -1) t.dwarves = moversOf(ctx);
    return t;
}

/**
 * Every hex that takes a tap, as hk keys. While the dwarves are placed: the free ones and those of the placed. During an attack: the hexes of whoever is hit, while the player has a
 * card to block with. While a card waits for its option: those that only one option has a use for. Else: the targets,
 * the hexes the target dwarves stand on, the dragon's while it is clear who strikes it in a Rally, and, while a dwarf
 * is up, his own hex, which puts him down, and those of the others who could move instead.
 */
export function pickableIn(state, ctx) {
    if (state === "blocking") return hitHexes(ctx);
    if (state === "option") return clearHexes(ctx);
    const { hexes, dwarves } = targetsIn(state, ctx);
    const { st, cands, cur, seq, place } = ctx;
    // a dwarf who stands already can be picked up again
    if (state === "placing") for (const p of place) if (p) hexes.add(keyAt(p));
    for (const i of dwarves) hexes.add(keyAt(st.dwarves[i].pos));
    if (PICKS_TARGETS.has(state) && cands[0].k === "rally" && allStrikers(ctx)) hexes.add(keyAt(st.dragon.pos));
    if (cur === -1) return hexes;
    const movers = moversOf(ctx);
    for (const i of movers) if (i !== cur || movers.size > 1 || seq.length) hexes.add(keyAt(st.dwarves[i].pos));
    return hexes;
}

function hitHexes({ st, slot }) {
    if (!st.hands[slot].some((id) => hasDefence(id, slot))) return new Set();
    return new Set(st.pending.hits.map(({ target }) => keyAt(target === -1 ? st.dragon.pos : st.dwarves[target].pos)));
}

/* ---- the ways a card can go ------------------------------------------------------------------ */

/**
 * What the picked card can still be used as, each as the state and the picks it would lead to:
 * one way per usable option, or the picks as they are once there is no option to choose. A play
 * that is complete with its option waits for its target, as after a tap on a card.
 */
export function waysOf(state, ctx) {
    if (ctx.opt !== -1) return [{ state, ctx }];
    return Array.from(new Set(ctx.all.map((o) => o.opt)), (oi) => {
        const next = pickOption(ctx, { oi });
        return { state: stateAfterCard(next), ctx: next };
    });
}
/** What one way of the picked card is aimed at, as targetsIn() says it. A play whose wounds are being placed has its aim already. */
const aimOfWay = ({ state, ctx }) => (state === "wounds" ? aimOf(ctx.st, ctx.chosen) : targetsIn(state, ctx));

/** What the picked card can be aimed at, over all its ways. */
export function aimsOf(state, ctx) {
    const all = { hexes: new Set(), dwarves: new Set(), dragon: false };
    for (const way of waysOf(state, ctx)) {
        const { hexes, dwarves, dragon } = aimOfWay(way);
        all.dragon ||= dragon;
        hexes.forEach((key) => all.hexes.add(key));
        dwarves.forEach((i) => all.dwarves.add(i));
    }
    return all;
}

/**
 * The hexes, as hk keys, that say that this way is meant: those that take its next pick, that of the dwarf who is up
 * already, and the dragon's, also while it is open which dwarf goes at him.
 */
export function hexesOfWay(way) {
    const { st, cur } = way.ctx;
    const { hexes, dwarves, dragon } = aimOfWay(way);
    for (const i of dwarves) hexes.add(keyAt(st.dwarves[i].pos));
    if (way.state !== "wounds") for (const key of pickableIn(way.state, way.ctx)) hexes.add(key);
    if (cur !== -1) hexes.add(keyAt(st.dwarves[cur].pos));
    if (dragon) hexes.add(keyAt(st.dragon.pos));
    return hexes;
}
/** The ways of the picked card that have a use for hex (q, r). */
export const waysTo = (state, ctx, q, r) => waysOf(state, ctx).filter((way) => hexesOfWay(way).has(hk(q, r)));

/** The hexes, as hk keys, that only one of the picked card's options has a use for: a tap there picks that option. */
function clearHexes(ctx) {
    const clear = new Set();
    // a card has two options at most: a hex that comes up again goes with both
    for (const way of waysOf("option", ctx)) for (const key of hexesOfWay(way)) if (!clear.delete(key)) clear.add(key);
    return clear;
}
/** What of the options' targets those hexes are. */
function clearTargets(ctx) {
    const { st } = ctx;
    const clear = clearHexes(ctx);
    const { hexes, dwarves, dragon } = aimsOf("option", ctx);
    return {
        hexes: new Set([...hexes].filter((key) => clear.has(key))),
        dwarves: new Set([...dwarves].filter((i) => clear.has(keyAt(st.dwarves[i].pos)))),
        dragon: dragon && clear.has(keyAt(st.dragon.pos)),
    };
}
/** The picks of a way with hex (q, r) as its target, unless the option alone was enough or leaves a question open. */
function pickOnWay({ state, ctx }, q, r) {
    return PICKS_TARGETS.has(state) && pickableIn(state, ctx).has(hk(q, r)) ? pickTarget(ctx, { q, r }) : ctx;
}
/** Picks the one option that has a use for hex (q, r), and what the tap there says beyond that. */
export function pickThrough(ctx, { q, r }) {
    const [way] = waysTo("option", ctx, q, r);
    return pickOnWay(way, q, r);
}

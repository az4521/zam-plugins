// The player's part of a game as a state machine (robot3): what the player may do at this
// moment, and what they have picked so far.
//
// Every change to the game state reaches the machine as a "sync" event (see syncTurn), which
// moves it to the state the rules call for. Taps on cards, options, dwarves and hexes are
// events too, so a pick that does not fit the current state is simply ignored.
//
//   watching    not this player's move: the other side's turn, a spectator, a finished game
//   hands       keep the starting hand or draw a new one
//   placing     setup: put the three dwarves on the board
//   blocking    answer an attack with defence cards
//   discarding  throw cards away down to the hand limit
//   ready       the player's move, nothing picked yet
//   option      a card with two usable options is picked; pick one of them
//   target      an option is picked; pick the dwarves or hexes it needs
//   confirm     a complete play is picked and waits for Play (and the wound areas)
//   submit      a complete play that needs no confirmation: it is sent at once
//   sending     a move is on its way; every pick waits until it has arrived
/*! robot3, bundled into the widget: https://github.com/matthewp/robot
 *
 * BSD 2-Clause License
 *
 * Copyright (c) 2019, Matthew Phillips
 * All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 *
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the documentation
 *    and/or other materials provided with the distribution.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 * AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */
import { createMachine, guard, immediate, interpret, reduce, state, transition } from "robot3";
import { DIRS, ALL_HEXES, hk, setupHexOk, actorOf, hasDefence, playOptions, woundPlan, fitAlloc } from "../rules.js";
import { unplayableReason } from "./reasons.js";

/** The states in which the player is picking a play: a card, its option and its targets. */
export const PICKING = new Set(["ready", "option", "target", "confirm"]);

// what the player has picked towards a play
const NO_PLAY = {
    card: -1,
    all: [], // every play of the picked card
    opt: -1, // option picked on that card
    cands: [], // plays with that option
    picks: [], // rally: dwarves picked so far
    seq: [], // step and march: moves picked so far, [dwarf, q, r]
    cur: -1, // step and march: dwarf picked, waiting for its hex
    chosen: null, // a complete play
    alloc: [], // area for each dragon wound point of the chosen play
    woundOrder: [], // the wound points past the armour, the one placed longest ago first
    manual: false, // the chosen play waits for Play
};

function emptyContext() {
    return {
        gid: null,
        st: null,
        slot: -1,
        ...NO_PLAY,
        discard: [], // cards picked to throw away
        blocks: [], // hits picked to block
        picked: null, // the same hits in the order they were picked
        place: [null, null, null], // setup: hex of each dwarf (Archer, Warden, Netter), null until placed
        note: null, // a message for the player about the last pick
        pulse: null, // dwarves to pulse on the board ("pick one of us")
    };
}

// ---- Sync: the rules decide the state -------------------------------------------------------

const isMine = (ev) => !!ev.st && !ev.done && ev.slot !== -1 && ev.st.winner === -1 && actorOf(ev.st) === ev.slot;
// the same game state, seat and game still on: nothing has happened since the last sync
const unchanged = (ctx, ev) => ctx.gid === ev.gid && ctx.st === ev.st && ctx.slot === ev.slot && !ev.done;

function fresh(ctx, ev) {
    const next = { ...emptyContext(), gid: ev.gid, st: ev.st, slot: ev.slot };
    // a placement in progress survives the dwarves exchanging their hand
    if (ctx.gid === ev.gid && ev.st && ev.st.phase === "setup") next.place = ctx.place;
    return next;
}
const quiet = (ctx) => (ctx.note || ctx.pulse ? { ...ctx, note: null, pulse: null } : ctx);

const syncs = [
    transition("sync", "watching", guard((ctx, ev) => !isMine(ev)), reduce(fresh)),
    transition("sync", "hands", guard((ctx, ev) => ev.st.phase === "hands"), reduce(fresh)),
    transition("sync", "placing", guard((ctx, ev) => ev.st.phase === "setup"), reduce(fresh)),
    transition("sync", "blocking", guard((ctx, ev) => !!ev.st.pending), reduce(fresh)),
    transition("sync", "discarding", guard((ctx, ev) => !!ev.st.needDiscard), reduce(fresh)),
    transition("sync", "ready", reduce(fresh)),
];
/** A sync that keeps the picks of state `name` while the game state has not changed. */
const keep = (name) => transition("sync", name, guard(unchanged), reduce(quiet));
const sendFrom = transition("send", "sending");

// ---- Picking a play ---------------------------------------------------------------------------

function needsTarget(o) {
    return o.to !== undefined || o.target !== undefined || o.dir !== undefined || o.moves !== undefined || o.dwarves !== undefined;
}
function seqPrefix(moves, seq) {
    return seq.every((m, i) => moves[i][0] === m[0] && moves[i][1] === m[1] && moves[i][2] === m[2]);
}

/**
 * A complete play was picked. It waits for Play when the player still has a choice to make:
 * `more` (another dwarf could still join a Rally or a March), or where its wounds go.
 */
function withChosen(ctx, o, more = false) {
    const plan = woundPlan(ctx.st, o);
    const manual = more || !!(plan && plan.choose);
    return { ...ctx, chosen: o, alloc: plan ? fitAlloc(ctx.st, plan) : [], woundOrder: [], manual };
}
function withOption(ctx, oi) {
    const cands = ctx.all.filter((o) => o.opt === oi);
    return { ...ctx, ...NO_PLAY, card: ctx.card, all: ctx.all, opt: oi, cands };
}

/** Whether play `c` still fits the dwarves and moves picked so far. */
function fitsPicks(c, ctx) {
    if (c.k === "rally") return ctx.picks.every((x) => c.dwarves.includes(x));
    if (c.k !== "step" && c.k !== "march") return true;
    if (c.moves.length < ctx.seq.length || !seqPrefix(c.moves, ctx.seq)) return false;
    return ctx.cur === -1 || (c.moves.length > ctx.seq.length && c.moves[ctx.seq.length][0] === ctx.cur);
}

/**
 * Makes every pick that has only one possible answer, so the player is never asked a
 * question with one answer: the one play left is chosen (and sent at once unless its wounds
 * need an area), and the one dwarf that can move next is picked.
 */
function settle(ctx) {
    if (ctx.opt < 0 || ctx.chosen) return ctx;
    const left = ctx.cands.filter((c) => fitsPicks(c, ctx));
    if (left.length === 1) {
        const o = left[0];
        const next = o.k === "rally" ? { ...ctx, picks: o.dwarves.slice() } : o.moves ? { ...ctx, seq: o.moves.map((m) => m.slice()), cur: -1 } : ctx;
        return withChosen(next, o);
    }
    const k = ctx.cands[0].k;
    if ((k === "step" || k === "march") && ctx.cur === -1) {
        const movers = new Set(left.filter((c) => c.moves.length > ctx.seq.length).map((c) => c.moves[ctx.seq.length][0]));
        if (movers.size === 1) return { ...ctx, cur: movers.values().next().value };
    }
    return ctx;
}
function pickCard(ctx, { id }) {
    if (ctx.card === id) return { ...ctx, ...NO_PLAY };
    const all = playOptions(ctx.st, ctx.slot, id);
    if (!all.length) return { ...ctx, ...NO_PLAY, note: unplayableReason(ctx.st, ctx.slot, id) };
    const next = { ...ctx, ...NO_PLAY, card: id, all };
    const opts = new Set(all.map((o) => o.opt));
    return opts.size === 1 ? settle(withOption(next, all[0].opt)) : next;
}
function pickOption(ctx, { oi }) {
    return ctx.all.some((o) => o.opt === oi) ? settle(withOption(ctx, oi)) : ctx;
}

function pickHex(ctx, { q, r }) {
    const { st, cands } = ctx;
    const k = cands[0].k;
    const key = hk(q, r);
    if (k === "move" || k === "flight") {
        const o = cands.find((c) => hk(c.to[0], c.to[1]) === key);
        return o ? withChosen(ctx, o) : ctx;
    }
    if (k === "fire") {
        const o = cands.find((c) => {
            const d = DIRS[c.dir];
            return hk(st.dragon.pos[0] + d[0], st.dragon.pos[1] + d[1]) === key;
        });
        return o ? withChosen(ctx, o) : ctx;
    }
    if ((k !== "step" && k !== "march") || ctx.cur === -1) return ctx;
    const m = [ctx.cur, q, r];
    const fits = cands.some((c) => c.moves.length > ctx.seq.length && seqPrefix(c.moves, ctx.seq) && c.moves[ctx.seq.length].join() === m.join());
    if (!fits) return ctx;
    const seq = ctx.seq.concat([m]);
    const next = { ...ctx, seq, cur: -1, chosen: null, alloc: [], manual: false };
    const exact = cands.filter((c) => c.moves.length === seq.length && seqPrefix(c.moves, seq));
    const longer = cands.some((c) => c.moves.length > seq.length && seqPrefix(c.moves, seq));
    if (!exact.length) return next;
    // a march that could still move a second dwarf waits for Play
    return withChosen(next, exact[0], longer);
}

function pickDwarf(ctx, { i }) {
    const { cands } = ctx;
    const k = cands[0].k;
    if (k === "bite" || k === "strike" || k === "crossbow") {
        const o = cands.find((c) => (c.target !== undefined ? c.target : c.dwarves[0]) === i);
        return o ? withChosen(ctx, o) : ctx;
    }
    if (k === "fire") {
        const o = cands.find((c) => c.hits.some((h) => h.target === i));
        return o ? withChosen(ctx, o) : ctx;
    }
    if (k === "rally") {
        let picks = ctx.picks.includes(i) ? ctx.picks.filter((x) => x !== i) : ctx.picks.concat([i]);
        picks = picks.sort((a, b) => a - b);
        if (picks.length > 2) return ctx;
        if (picks.length && !cands.some((c) => picks.every((x) => c.dwarves.includes(x)))) return ctx;
        const next = { ...ctx, picks, chosen: null, alloc: [], manual: false };
        const o = cands.find((c) => c.dwarves.length === picks.length && picks.every((x) => c.dwarves.includes(x)));
        const more = cands.some((c) => c.dwarves.length > picks.length && picks.every((x) => c.dwarves.includes(x)));
        return o ? withChosen(next, o, more) : next;
    }
    if (k === "step" || k === "march") {
        if (ctx.cur === i) return { ...ctx, cur: -1 };
        const canMove = cands.some((c) => c.moves.length > ctx.seq.length && seqPrefix(c.moves, ctx.seq) && c.moves[ctx.seq.length][0] === i);
        return canMove ? { ...ctx, cur: i } : ctx;
    }
    return ctx;
}

/**
 * A tap on the dragon during a dwarf attack: it attacks when it is clear who strikes (one
 * dwarf can, or Rally with every dwarf that can); otherwise it asks for the dwarf.
 */
function pickDragon(ctx) {
    const { cands } = ctx;
    const k = cands[0].k;
    if (k !== "strike" && k !== "crossbow" && k !== "rally") return ctx;
    const most = Math.max(...cands.map((c) => c.dwarves.length));
    const widest = cands.filter((c) => c.dwarves.length === most);
    if (widest.length === 1) {
        const next = k === "rally" ? { ...ctx, picks: widest[0].dwarves.slice() } : ctx;
        return withChosen(next, widest[0]);
    }
    return {
        ...ctx,
        pulse: Array.from(new Set(cands.flatMap((c) => c.dwarves))),
        note: k === "rally" ? "Tap the dwarves who should strike." : "Tap the dwarf who should strike.",
    };
}

/**
 * A tap on hex (q, r) while picking targets. A glowing target hex wins over the figure standing
 * on it (fire towards a dwarf, a dwarf stepping where another has just left), except the hex
 * of the dwarf being moved: a second tap on him puts him down again.
 */
function pickTap(ctx, { q, r }) {
    const st = ctx.st;
    const at = (p) => p && p[0] === q && p[1] === r;
    const moving = ctx.cur !== -1 && at(st.dwarves[ctx.cur].pos);
    if (targetsOf(ctx).hexes.has(hk(q, r)) && !moving) return settle(pickHex(ctx, { q, r }));
    if (at(st.dragon.pos)) return settle(pickDragon(ctx));
    const i = st.dwarves.findIndex((d) => d.alive && at(d.pos));
    return i === -1 ? ctx : settle(pickDwarf(ctx, { i }));
}

/**
 * Puts a wound of the chosen play into dragon area `a` (Flight, Fire or Move). With several
 * wounds past the armour, the one placed longest ago moves.
 */
function pickArea(ctx, { a }) {
    const plan = ctx.chosen && woundPlan(ctx.st, ctx.chosen);
    if (!plan || !plan.choose) return ctx;
    const order = ctx.woundOrder.length ? ctx.woundOrder : ctx.alloc.map((_, k) => k).slice(plan.armorLeft);
    const k = order.find((x) => ctx.alloc[x] !== a);
    if (k === undefined) return ctx;
    const wanted = ctx.alloc.slice();
    wanted[k] = a;
    return { ...ctx, alloc: fitAlloc(ctx.st, plan, wanted), woundOrder: order.filter((x) => x !== k).concat([k]) };
}

// ---- Answering the rules --------------------------------------------------------------------

/** Setup: a tap places the next dwarf on a legal hex, or picks up the dwarf standing on that hex. */
function pickPlace(ctx, { q, r }) {
    const place = ctx.place.slice();
    const at = place.findIndex((p) => p && p[0] === q && p[1] === r);
    if (at !== -1) place[at] = null;
    else {
        const next = place.indexOf(null);
        if (next === -1 || !setupHexOk(ctx.st, q, r)) return ctx;
        place[next] = [q, r];
    }
    return { ...ctx, place };
}
function toggleDiscard(ctx, { id }) {
    if (ctx.discard.includes(id)) return { ...ctx, discard: ctx.discard.filter((x) => x !== id) };
    if (ctx.discard.length >= ctx.st.needDiscard || !ctx.st.hands[ctx.slot].includes(id)) return ctx;
    return { ...ctx, discard: ctx.discard.concat([id]) };
}
/** How many defence cards the player can block with. */
function blocksAvailable(ctx) {
    return ctx.st.hands[ctx.slot].filter((id) => hasDefence(id, ctx.slot)).length;
}
/** Toggles a block on hit i. With every defence card in use, a new pick replaces the oldest. */
function toggleBlock(ctx, { i }) {
    if (ctx.blocks.includes(i)) return { ...ctx, blocks: ctx.blocks.filter((x) => x !== i) };
    const avail = blocksAvailable(ctx);
    if (!avail || !(i >= 0 && i < ctx.st.pending.hits.length)) return ctx;
    const kept = ctx.picked ? ctx.picked.filter((x) => x !== i) : ctx.blocks;
    const order = kept.concat([i]).slice(-avail);
    return { ...ctx, picked: order, blocks: order.slice().sort((a, b) => a - b) };
}

// ---- The machine --------------------------------------------------------------------------------

// every pick towards a play passes through "route", which goes on to the state that fits it
const toRoute = (event, reducer) => transition(event, "route", reduce(reducer));
const picking = [toRoute("card", pickCard), transition("cancel", "ready", reduce((ctx) => ({ ...ctx, ...NO_PLAY }))), sendFrom];

const machine = createMachine(
    "watching",
    {
        watching: state(...syncs),
        hands: state(keep("hands"), ...syncs, sendFrom),
        placing: state(keep("placing"), ...syncs, transition("tap", "placing", reduce(pickPlace)), sendFrom),
        blocking: state(
            keep("blocking"),
            ...syncs,
            transition("block", "blocking", reduce(toggleBlock)),
            transition("cancel", "blocking", reduce((ctx) => ({ ...ctx, blocks: [], picked: null }))),
            sendFrom,
        ),
        discarding: state(keep("discarding"), ...syncs, transition("card", "discarding", reduce(toggleDiscard)), sendFrom),
        ready: state(keep("ready"), ...syncs, ...picking),
        option: state(keep("option"), ...syncs, ...picking, toRoute("option", pickOption)),
        target: state(keep("target"), ...syncs, ...picking, toRoute("tap", pickTap)),
        confirm: state(keep("confirm"), ...syncs, ...picking, toRoute("tap", pickTap), transition("area", "confirm", reduce(pickArea))),
        route: state(
            immediate("ready", guard((ctx) => ctx.card < 0)),
            immediate("option", guard((ctx) => ctx.opt < 0)),
            immediate("submit", guard((ctx) => !!ctx.chosen && !ctx.manual)),
            immediate("confirm", guard((ctx) => !!ctx.chosen)),
            immediate("target"),
        ),
        submit: state(...syncs, sendFrom),
        // the move's result arrives as a sync once it has been sent
        sending: state(transition("done", "watching", reduce((ctx) => ({ ...ctx, st: null })))),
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
/** Sends an event to the machine. Returns whether the current state takes events of that type. */
export function turnSend(event) {
    const type = typeof event === "string" ? event : event.type;
    if (!service.machine.state.value.transitions.has(type)) return false;
    service.send(event);
    return true;
}
/** Moves the machine to the state game `g` (or none) calls for, for the player in seat `slot`. */
export function syncTurn(g, slot, done) {
    turnSend({ type: "sync", gid: g ? g.gid : null, st: g ? g.state : null, slot, done: !!done });
}

/** The hexes and dwarves the player can pick now, for highlighting on the board. */
export function targetsNow() {
    const ctx = service.context;
    if (turnState() === "placing") {
        const hexes = new Set();
        for (const [q, r] of ALL_HEXES) if (setupHexOk(ctx.st, q, r)) hexes.add(hk(q, r));
        return { hexes, dwarves: new Set() };
    }
    if (!PICKING.has(turnState())) return { hexes: new Set(), dwarves: new Set() };
    return targetsOf(ctx);
}

/** What card `id` could reach if the player picked it now: its first targets, over all its options. Null outside "ready". */
export function cardReach(id) {
    const ctx = service.context;
    if (turnState() !== "ready") return null;
    return targetsOf({ ...ctx, cands: playOptions(ctx.st, ctx.slot, id) });
}

/** The hexes and dwarves that take the next pick towards the play's targets. */
function targetsOf(ctx) {
    const st = ctx.st;
    const t = { hexes: new Set(), dwarves: new Set() };
    for (const c of ctx.cands) {
        switch (c.k) {
            case "move":
            case "flight":
                t.hexes.add(hk(c.to[0], c.to[1]));
                break;
            case "fire": {
                const d = DIRS[c.dir];
                t.hexes.add(hk(st.dragon.pos[0] + d[0], st.dragon.pos[1] + d[1]));
                break;
            }
            case "bite":
            case "strike":
            case "crossbow":
                t.dwarves.add(c.target !== undefined ? c.target : c.dwarves[0]);
                break;
            case "rally":
                if (ctx.picks.every((x) => c.dwarves.includes(x))) c.dwarves.forEach((x) => t.dwarves.add(x));
                break;
            case "step":
            case "march": {
                if (c.moves.length <= ctx.seq.length || !seqPrefix(c.moves, ctx.seq)) break;
                const m = c.moves[ctx.seq.length];
                if (ctx.cur === -1) t.dwarves.add(m[0]);
                else if (m[0] === ctx.cur) t.hexes.add(hk(m[1], m[2]));
                break;
            }
        }
    }
    return t;
}

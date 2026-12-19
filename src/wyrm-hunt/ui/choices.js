// Picking a play: taps on cards, options, dwarves and hexes go to the turn machine (turn.js);
// this module adds the sounds and messages, and sends a play once it is complete.
import { blockCards, defenceKind, hasDefence, KIND_NAME, wireAct } from "../rules.js";
import { sound } from "../audio.js";
import { worldHex } from "./board-view.js";
import { flash } from "../view/store.js";
import { sendAct } from "./moves.js";
import { curGame, refresh } from "./screens.js";
import { ui } from "./state.js";
import { picks, turnSend, turnState } from "./turn.js";

/** Sends `event` to the turn machine, then shows its message and sends a finished play. */
function pick(event) {
    if (!turnSend(event)) return false;
    const ctx = picks();
    if (ctx.note) flash(ctx.note);
    if (ctx.pulse && ui.board3d) ui.board3d.pulseDwarves(ctx.pulse);
    if (turnState() === "submit") sendAct(wireAct(ctx.chosen, ctx.alloc));
    else refresh();
    return true;
}

export function clearSel() {
    turnSend("cancel");
}

export function cardClick(id) {
    const g = curGame();
    if (!g || !g.state || g.state.winner !== -1) return;
    const state = turnState();
    if (state === "hands") return flash("Keep your hand or draw a new one first.");
    if (state === "placing") return flash("Place the dwarves first.");
    if (state === "blocking") return blockWith(id);
    if (state === "watching" && g.state.phase === "hands") return flash("The dragon is looking at its hand.");
    if (state === "watching" && g.state.phase === "setup") return flash("The dwarves are taking position.");
    if (state === "discarding") {
        const had = picks().discard.length;
        pick({ type: "card", id });
        const now = picks().discard.length;
        if (now !== had) sound(now > had ? "pick" : "unpick", { v: now > had ? 0.7 : 0.6 });
        return;
    }
    const before = picks().card;
    if (!pick({ type: "card", id })) return;
    if (picks().card === id && before !== id) sound("pick", { v: 0.8 });
    else if (before === id) sound("unpick", { v: 0.6 });
}
export function setOpt(oi) {
    pick({ type: "option", oi });
}
/** The options of the picked card the player still has to choose between, as indices into its options; empty when there is no choice to make. */
export function cardOptions() {
    if (turnState() !== "option") return [];
    const options = [];
    for (const o of picks().all) if (!options.includes(o.opt)) options.push(o.opt);
    return options.length > 1 ? options : [];
}
/** A tap on hit i of the attack: blocks it, or answers the attack when it is blocked already. */
export function tapHit(i) {
    if (turnState() !== "blocking") return;
    if (picks().blocks.includes(i)) return answerAttack();
    if (pick({ type: "block", i })) sound("lock", { v: 0.7 });
}
/** Answers the attack with the blocks picked so far (none: take every hit). */
export function answerAttack() {
    if (turnState() !== "blocking") return;
    sendAct({ t: "respond", block: picks().blocks.slice() });
}
/** Drops every block picked so far. */
export function dropBlocks() {
    if (pick({ type: "cancel" })) sound("unpick", { v: 0.6 });
}
/**
 * A tap on a card while answering an attack: a Guard or Shield blocks the next open hit, and
 * a card already set to be spent on a block answers the attack.
 */
function blockWith(id) {
    const ctx = picks();
    if (!hasDefence(id, ctx.slot)) return flash("Only " + KIND_NAME[defenceKind(ctx.slot)] + "s can block.");
    if (blockCards(ctx.st.hands[ctx.slot], ctx.slot, ctx.blocks.length).includes(id)) return answerAttack();
    const open = ctx.st.pending.hits.findIndex((_, i) => !ctx.blocks.includes(i));
    if (open !== -1) tapHit(open);
}
/** Puts the next wound of the chosen play into dragon area `a`. */
export function pickArea(a) {
    if (pick({ type: "area", a })) sound("stamp", { v: 0.6 });
}
export function boardPick(clientX, clientY) {
    const state = turnState();
    if (state !== "placing" && state !== "target" && state !== "confirm") return;
    const h = worldHex(clientX, clientY);
    if (h) tapHex(h[0], h[1]);
}
/** A tap on board hex (q, r): places a dwarf, or picks a target of the play. */
export function tapHex(q, r) {
    const placedBefore = placedCount();
    if (!pick({ type: "tap", q, r }) || turnState() !== "placing") return;
    const placed = placedCount();
    // a figure set down on the table, or picked up again
    if (placed > placedBefore) sound("stamp", { v: 0.8 });
    else if (placed < placedBefore) sound("unpick", { v: 0.6 });
}
function placedCount() {
    return picks().place.filter(Boolean).length;
}
export function sendChosen() {
    const ctx = picks();
    if (turnState() !== "confirm" || !ctx.chosen) return;
    if (ctx.rallyOpen) return pick({ type: "finishRally" });
    sendAct(wireAct(ctx.chosen, ctx.alloc));
}

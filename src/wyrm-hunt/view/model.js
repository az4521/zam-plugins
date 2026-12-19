// What the game screen says and shows, worked out from the game and the turn machine.
// Plain functions of the current state: the components call them after watch().
import { DWARVES, KIND_NAME, actorOf, defenceKind, hitPreview, playOptions, woundPlan } from "../rules.js";
import { nameOf } from "../ui/members.js";
import { resultText, seatOf } from "../ui/room.js";
import { me } from "../ui/state.js";
import { picks, targetsNow, turnState } from "../ui/turn.js";

/**
 * The status line: [text, kind]. kind is "warn" when the player must answer something,
 * "turn" for a plain "whose move" line (the turn chips and the turn band already say it),
 * "mine" for the player's other turns, else "".
 */
export function statusOf(g) {
    const slot = seatOf(g, me);
    const st = g.state;
    if (g.cancelled) return ["This game was cancelled.", ""];
    if (!st) return [slot === -1 ? "This game needs a second player." : "Waiting for the other player to join.", ""];
    if (st.winner !== -1) return [resultText(g), "mine"];
    const actor = actorOf(st);
    if (st.phase === "hands") return actor === slot ? ["Keep your starting hand?", "mine"] : ["The dragon is looking at its starting hand.", ""];
    if (st.phase === "setup") return actor === slot ? ["Place your dwarves.", "mine"] : ["Waiting for the dwarves to take position.", ""];
    if (st.pending) return actor === slot ? ["Incoming attack!", "warn"] : ["Waiting for " + nameOf(g.players[actor]) + " to answer the attack.", ""];
    if (st.needDiscard) return actor === slot ? ["Your hand is over six: discard down to six.", "warn"] : [nameOf(g.players[actor]) + " is discarding.", ""];
    if (actor === slot) return ["Your move.", "turn"];
    return [nameOf(g.players[actor]) + " to move.", "turn"];
}

/**
 * The prompt above the player's buttons: an optional title for something that needs an
 * answer (an attack, a hand over six), and one line on what to do now. A plain "whose move"
 * status is left out.
 */
export function promptOf(g) {
    const [status, kind] = statusOf(g);
    const hint = hintOf(g);
    const title = kind === "warn" ? status : "";
    const text = hint || (kind === "turn" || kind === "warn" ? "" : status);
    return { title, text };
}

/** One line telling the player what they can do now. */
export function hintOf(g) {
    const st = g.state;
    const slot = seatOf(g, me);
    if (!st || st.winner !== -1 || slot === -1) return "";
    const sel = picks();
    switch (turnState()) {
        case "hands":
            return "Keep your hand, or swap it for four new cards once.";
        case "placing": {
            const next = sel.place.indexOf(null);
            return next === -1 ? "All placed. Confirm, or tap a dwarf to pick it up." : "Tap a glowing hex for the " + DWARVES[next].name + ".";
        }
        case "blocking":
            return "Tap the attacks you want to block with a " + KIND_NAME[defenceKind(slot)] + ". Tap again to confirm.";
        case "discarding":
            return "Tap " + st.needDiscard + (st.needDiscard === 1 ? " card" : " cards") + " to throw away.";
        case "ready":
            if (slot === 0 && st.dragon.netted) return "You are netted. Break free, or play a card.";
            if (!st.hands[slot].some((id) => playOptions(st, slot, id).length)) return "No card can be played now: tap your deck to draw two.";
            return "";
        case "option":
            return "Pick one of the card's options.";
        case "confirm":
            if (sel.rallyOpen) return "Tap another dwarf to join the attack, or place one wound.";
            return choosingArea(st) ? "Tap a row to place each wound." : "Press Play to confirm.";
        case "target":
            return targetHint(sel);
        default:
            return g.local && actorOf(st) !== slot ? "The computer is thinking." : "";
    }
}

function targetHint(sel) {
    const k = sel.cands[0].k;
    const T = targetsNow();
    if (T.dwarves.size && !T.hexes.size) {
        if (k === "bite") return "Tap the dwarf to bite.";
        if (k === "strike" || k === "crossbow" || k === "rally") return "Tap the dragon, or a dwarf to choose who strikes.";
        return "Tap a glowing dwarf.";
    }
    if (k === "fire") return "Tap a glowing hex to breathe fire that way.";
    if ((k === "step" || k === "march") && sel.cur === -1) return "Tap a dwarf to move.";
    return "Tap a glowing hex.";
}

/**
 * Where the attack being picked or answered would land: the wounds each dragon area gains and
 * the health each dwarf loses. Null when no attack is on.
 */
export function incomingWounds(st) {
    const state = turnState();
    const sel = picks();
    if (st.pending) return hitPreview(st, st.pending.hits, state === "blocking" ? sel.blocks : [], st.pending.alloc);
    if (state === "confirm" && sel.chosen.hits) return hitPreview(st, sel.chosen.hits, [], sel.alloc);
    return null;
}

/** Whether the player is choosing where the wounds of their attack go past the dragon's armour. */
export function choosingArea(st) {
    if (turnState() !== "confirm" || picks().rallyOpen) return false;
    const plan = woundPlan(st, picks().chosen);
    return !!(plan && plan.choose);
}

/** Whether `g` is a game the player sits in. */
export function seated(g) {
    return seatOf(g, me) !== -1;
}

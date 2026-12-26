// What the game screen says and shows, worked out from the game and the turn machine.
// Plain functions of the current state: the components call them after watch().
import { AREAS, CARDS, DWARVES, HAND_MAX, KIND_NAME, actorOf, defenceKind, hasDefence, hitPreview, hk, optName, SIDE_DRAGON, WOUNDS, totalWounds, woundPlan } from "../rules.js";
import { nameOf } from "../ui/members.js";
import { otherOptionReason } from "../ui/reasons.js";
import { canJoin, hasJoined, resultText, seatOf } from "../ui/room.js";
import { me } from "../ui/state.js";
import { aimsOf, asksForWounds } from "../ui/turn-plays.js";
import { picks, pickableHexes, turnState, whyNot } from "../ui/turn.js";

/**
 * The status line: [text, kind]. kind is "warn" when the player must answer something,
 * "turn" for a plain "whose move" line (the turn chips and the turn band already say it),
 * "mine" for the player's other turns, else "".
 */
export function statusOf(g) {
    const slot = seatOf(g, me);
    const st = g.state;
    if (g.cancelled) return ["This game was cancelled.", ""];
    if (!st) return [waitingForDeal(g, slot), ""];
    if (st.winner !== -1) return [resultText(g), "mine"];
    const actor = actorOf(st);
    if (st.phase === "hands") return actor === slot ? ["Keep your starting hand?", "mine"] : ["The dragon is choosing its starting hand.", ""];
    if (st.phase === "setup") return actor === slot ? ["Place your dwarves.", "mine"] : ["Waiting for the dwarves to be placed.", ""];
    if (st.pending) return actor === slot ? [attackName(st), "warn"] : ["Waiting for " + nameOf(g.players[actor]) + " to answer the attack.", ""];
    if (st.needDiscard) return actor === slot ? ["You have more than six cards.", "warn"] : [nameOf(g.players[actor]) + " is discarding.", ""];
    if (actor === slot) return ["Your move.", "turn"];
    return [nameOf(g.players[actor]) + " to move.", "turn"];
}

/** The attack that waits for an answer, e.g. "Incoming Bite!". */
export const attackName = ({ pending }) => `Incoming ${KIND_NAME[pending.k] ?? "attack"}!`;

/** What an undealt game waits for. The deal takes a message from each player, which can take a while. */
function waitingForDeal(g, slot) {
    const { join, start } = g.errands;
    if (g.join && g.creator === me) {
        if (start?.state === "failed") return "The cards couldn't be dealt. Check your connection and try again.";
        return nameOf(g.join.sender) + " has joined. " + (start?.trouble === "retrying" ? "The cards haven't been dealt yet. Trying again." : "The cards are being dealt.");
    }
    if (hasJoined(g)) return "You have joined. Waiting for " + nameOf(g.creator) + "'s device to deal the cards.";
    if (join?.state === "failed" && canJoin(g)) return "You haven't joined this game yet. Check your connection and try again.";
    if (join?.isRunning) return join.trouble === "retrying" ? "You haven't joined yet. Trying again." : "Joining the game...";
    if (canJoin(g)) return slot === -1 ? "This game needs a second player." : nameOf(g.creator) + " is waiting for you to join.";
    if (slot === -1 && g.join) return nameOf(g.join.sender) + " has joined. Waiting for the cards to be dealt.";
    const other = g.players[1 - slot];
    return "Waiting for " + (other ? nameOf(other) : "another player") + " to join.";
}

/** What the player should know about a resignation on its way to the room, or a move that is slow to reach it, or "" when all is well. */
export function sendingNote(g) {
    if (isResigning(g)) return g.errands.resign.trouble === "retrying" ? "Your resignation hasn't been sent yet. Trying again." : "Sending your resignation...";
    // an online match (online/client.js)
    if (g.sending && g.isSlow) return "Your last move is still being sent.";
    const moves = g.outbox.map((move) => move.errand.trouble);
    if (moves.includes("retrying")) return "Your last move hasn't been sent yet. Trying again.";
    return moves.includes("slow") ? "Your last move is still being sent." : "";
}
/** Whether the player's resignation is on its way to the room. A practice game sends nothing. */
const isResigning = (g) => !!g.errands?.resign?.isRunning;

/**
 * The prompt above the player's buttons: an optional title for something that needs an
 * answer (an attack, a hand over six, the wounds of the card that they lie over), one line
 * on what to do now, and a `note` beside it: why the card has gone on without its other option, or
 * that the last move is still on its way. A plain "whose move" status is left out.
 */
export function promptOf(g) {
    // until the room has it the game goes on, but the player is done with it
    if (isResigning(g)) return { title: "", text: sendingNote(g), note: "" };
    // the player's part is done, and an online match's server has yet to answer
    if (turnState() === "sent") return { title: "", text: sendingNote(g), note: "" };
    const [status, kind] = statusOf(g);
    const hint = hintOf(g);
    const { card, opt } = picks();
    const title = kind === "warn" ? status : turnState() === "wounds" ? optName(CARDS[card].opts[opt]) : "";
    const text = hint || sendingNote(g) || (kind === "turn" || kind === "warn" ? "" : status);
    return { title, text, note: turnState() === "ready" ? sendingNote(g) : isJustPicked() ? otherOptionReason(picks()) : "" };
}
/** Whether a card is picked, and nothing for it yet by the player. */
const isJustPicked = () => turnState() === "confirm" || (turnState() === "target" && !picks().picks.length && !picks().seq.length);

/** The name of the button that plays the picked card, or goes on to its wounds. */
export function playLabel() {
    return turnState() === "more" && asksForWounds(picks()) ? "Place wound" : "Play";
}

/** One line telling the player what they can do now, naming only what they can do. */
export function hintOf(g) {
    const st = g.state;
    const slot = seatOf(g, me);
    if (!st || st.winner !== -1 || slot === -1) return "";
    const sel = picks();
    switch (turnState()) {
        case "hands":
            return "Keep these cards, or swap them all for four new ones. You can swap once.";
        case "placing":
            return placingHint(sel.place.indexOf(null));
        case "placed":
            return "Confirm the placement, or tap a dwarf to pick him up again.";
        case "blocking": {
            // an attack only waits for an answer when there is a card to block with
            const defence = KIND_NAME[defenceKind(slot)];
            const held = st.hands[slot].filter((id) => hasDefence(id, slot)).length;
            if (!held) return "You have no " + defence + " to block with.";
            if (sel.blocks.length && sel.blocks.length < Math.min(held, st.pending.hits.length)) return "Block another hit, or confirm.";
            if (sel.blocks.length) return "Confirm the block, or cancel it.";
            return "You have " + (held === 1 ? "a " + defence : held + " " + defence + "s") + ". Tap Block to use " + (held === 1 ? "it." : "one.");
        }
        case "discarding": {
            const missing = st.needDiscard - sel.discard.length;
            if (!missing) return "Discard, or tap a picked card to keep it.";
            return "Tap " + missing + (sel.discard.length ? " more" : missing === 1 ? " card" : " cards") + " to discard.";
        }
        case "ready":
            return readyHint(st, slot);
        case "option":
            return `Pick a use above the card${WAYS_TO_TAP[clearTargets(sel)]}.`;
        case "target":
            return targetHint(st, sel);
        case "more":
            if (sel.chosen.moves) return "Tap a second dwarf to move him too, or press Play.";
            return "Tap a second dwarf to strike with both, or " + (asksForWounds(sel) ? "place one wound." : "press Play.");
        case "confirm":
            return "Tap the card again or its target to play it.";
        case "wounds":
            return woundHint(st, sel);
        default:
            if (!g.local || actorOf(st) === slot) return "";
            return st.pending ? "The computer decides whether to block." : "The computer is thinking.";
    }
}

/** What a tap on the board can do while a card waits for its option: nothing, when no target says which one is meant; where only some do, those are brighter. */
const WAYS_TO_TAP = { none: "", some: ", or tap a bright target", all: ", or tap a glowing target" };
function clearTargets(sel) {
    const clear = pickableHexes();
    const { hexes, dwarves, dragon } = aimsOf("option", sel);
    const all = [...hexes, ...[...dwarves].map((i) => hk(...sel.st.dwarves[i].pos)), ...(dragon ? [hk(...sel.st.dragon.pos)] : [])];
    return !clear.size ? "none" : all.every((key) => clear.has(key)) ? "all" : "some";
}

/** Where dwarf i goes at the start, and what he is good at, which helps to choose. */
const placingHint = (i) => `Tap a glowing hex for the ${DWARVES[i].name}. ${["He shoots in straight lines.", "He can take the most wounds.", "Only he can throw the Net."][i]}`;

const actions = (n) => n + (n === 1 ? " action" : " actions");
const cards = (n) => n + (n === 1 ? " card" : " cards");
const IN_WORDS = ["no", "one", "two"];

/** What a draw gives the player now: the number of cards, and of those to discard after it. */
function drawOf(st, slot) {
    const drawn = Math.min(2, st.decks[slot].length);
    return { drawn, over: Math.max(0, st.hands[slot].length + drawn - HAND_MAX) };
}
/** With nothing picked: how many actions are left, and what the player can do with one. */
function readyHint(st, slot) {
    const canPlay = st.hands[slot].some((id) => !whyNot({ type: "card", id }));
    const isNetted = slot === SIDE_DRAGON && st.dragon.netted;
    const ways = [];
    if (!whyNot({ type: "breakfree" })) ways.push("break free");
    if (canPlay) ways.push("play a card");
    if (!whyNot({ type: "draw" })) {
        const { drawn, over } = drawOf(st, slot);
        // beside the button that frees the dragon there is no room for more
        ways.push(`draw ${IN_WORDS[drawn]}` + (over && !isNetted ? ` and discard ${IN_WORDS[over]}` : ""));
    }
    const last = ways.at(-1);
    const what = ways.length > 1 ? ways.slice(0, -1).join(", ") + (last.includes(" and ") ? ", or " : " or ") + last : last;
    const isIdle = !canPlay && st.hands[slot].length > 0;
    const why = isNetted ? ". Your dragon is netted" + (isIdle ? ", and no card is of use" : "") : isIdle ? ". None of your cards is of use now" : canPlay ? "" : ". You hold no cards";
    // the dragon opens the game with a single action
    const left = st.actionsMax === 1 ? "Your first turn has 1 action" : `${actions(st.actionsMax - st.actionsUsed)} left`;
    return `${left}${why}: ${what}.`;
}

/* ---- what the readouts mean: for a pointer that rests on one, for a screen reader, and in the rail after a tap ----
   Under an attack a phone has one line for it, so they are short. */

/** The figures as they are before the cards are dealt, when the ledgers show already. */
export const UNDEALT = { dragon: { w: AREAS.map(() => 0), netted: false }, dwarves: DWARVES.map(({ hp }) => ({ hp, alive: true })), furyUsed: false };

/** The deck of the player in seat `slot`, on their turn. */
export function deckText(st, slot) {
    const { drawn, over } = drawOf(st, slot);
    const then = over ? ` You hold ${cards(st.hands[slot].length)}, so you then discard ${IN_WORDS[over]}.` : "";
    return `Draw ${IN_WORDS[drawn]} for one action. ${cards(st.decks[slot].length)} left.${then}`;
}
export const handText = (held) => `You hold ${cards(held)}. With more than ${HAND_MAX} you have to discard.`;

export const timerText = (left, isOver) => (isOver ? `The dwarves had ${cards(left)} left.` : `The dwarves have ${cards(left)} left. At zero, the dragon wins.`);

export function actionsText({ turn, actionsMax, actionsUsed, pending, needDiscard }, slot) {
    const who = turn === slot ? "You have" : turn === SIDE_DRAGON ? "The dragon has" : "The dwarves have";
    const left = actionsMax - actionsUsed;
    const isBusy = pending || needDiscard;
    return `${who} ${left ? actions(left) : "no actions"} left` + (isBusy ? " after this." : ". A card or a draw costs one.");
}

/** The dragon as a whole, and row `a` of its wounds. */
export const dragonText = (st) => `The dragon has ${WOUNDS - totalWounds(st)} of ${WOUNDS} health left. At zero, the dwarves win.`;
export function areaText(st, a) {
    const { name, cap } = AREAS[a];
    const wounds = st.dragon.w[a];
    if (a && wounds === cap) return `${name} is full of wounds: the dragon ${AREA_LOSS[a]}.`;
    return `${name}: ${wounds} of ${cap} wounds. ` + (a ? `When full, the dragon ${AREA_LOSS[a]}.` : `The dragon's first ${cap} wounds go here.`);
}
export const NET_TEXT = "The dragon is netted: no Move or Flight until it breaks free.";

/** The dwarves as a whole, and dwarf i. */
export const dwarvesText = (st) => `The dwarves have ${st.dwarves.reduce((sum, { hp }) => sum + hp, 0)} health left. At zero, the dragon wins.`;
export function dwarfText(st, i) {
    const { name, hp } = DWARVES[i];
    const { alive, hp: left } = st.dwarves[i];
    if (!alive) return `The ${name} is dead, so ` + ["nobody can shoot the Crossbow.", "the dwarves have no Fury.", "nobody can throw the Net."][i];
    // the rules do not let him die of it
    const fury = st.furyUsed ? "The dwarves have used their Fury." : left === 1 ? "Fury costs 1, so he has too little left for it." : "Fury costs him 1 and gives an action.";
    return `${name}: ${left} of ${hp} health. ` + ["Only he can shoot the Crossbow.", fury, "Only he can throw the Net."][i];
}

/** Where the wounds past the armour land now: they start on a part of the dragon, and a tap moves them. */
function woundHint(st, sel) {
    const wounds = sel.alloc.slice(woundPlan(st, sel.chosen).armorLeft);
    const parts = AREAS.filter((_, a) => wounds.includes(a)).map((area) => area.name);
    const open = AREAS.filter((_, a) => !whyNot({ type: "area", a })).map((area) => area.name);
    const [only] = open.length === 1 ? open : [];
    // one of the parts is called Move, so nothing is "moved" there
    if (wounds.length === 1) return `The wound goes to ${parts[0]}. Tap ${only || "another part"} to put it there.`;
    return `The wounds go to ${parts.join(" and ")}. Tap ${only || "a part"} to put one ${parts.includes(only) ? "more " : ""}there.`;
}

function targetHint(st, sel) {
    switch (sel.cands[0].k) {
        case "bite":
            return "Tap the dwarf to bite.";
        case "fire":
            return "Tap a glowing line to breathe fire along it.";
        case "strike":
            return "Tap the dwarf who should strike.";
        case "rally":
            // the dragon is a target only when it is clear who strikes
            return pickableHexes().has(hk(...st.dragon.pos)) ? "Tap the dragon to strike with both, or a dwarf to choose who strikes." : "Tap the dwarves who should strike.";
        case "step":
        case "march":
            return sel.cur === -1 ? "Tap a dwarf to move." : "Tap the hex the " + DWARVES[sel.cur].name + " should move to.";
        default:
            return "Tap a glowing hex.";
    }
}

/**
 * Where the attack being picked or answered would land: the wounds each dragon area gains and
 * the health each dwarf loses. Null when no attack is on.
 */
export function incomingWounds(st) {
    const state = turnState();
    const sel = picks();
    if (st.pending) return hitPreview(st, st.pending.hits, state === "blocking" ? sel.blocks : [], st.pending.alloc);
    if (sel.chosen?.hits) return hitPreview(st, sel.chosen.hits, [], sel.alloc);
    return null;
}

/** What the dragon can't do any more once a part is full of wounds, by the number of the part. Its armour costs it nothing. */
export const AREA_LOSS = ["", "can't fly", "can't breathe fire", "can't move"];

/**
 * The parts of the dragon as the player picks where wounds go: the wounds each has, those that are `coming`, and how
 * many more there is room for after them (`left`); whether it `isPicked` or can take none (`isLocked`); and what the
 * dragon can't do once it is full (`loss`).
 */
export function woundParts(st) {
    const { areas } = incomingWounds(st);
    return AREAS.map(({ name, cap }, a) => {
        const wounds = st.dragon.w[a];
        // the armour takes its wounds without being asked
        const isPicked = !!a && areas[a] > 0;
        return { name, cap, wounds, coming: areas[a], left: cap - wounds - areas[a], isPicked, isLocked: !isPicked && !!whyNot({ type: "area", a }), loss: AREA_LOSS[a] };
    });
}

/** Whether `g` is a game the player sits in. */
export function seated(g) {
    return seatOf(g, me) !== -1;
}

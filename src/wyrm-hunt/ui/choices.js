// Picking a move: taps on cards, options, dwarves, hexes and the game's buttons go to the turn
// machine (turn.js). This module tells the player why one is refused, adds the sounds that are not
// the cards' own (those come with their movement, see view/handMotion.js), and sends a move once
// it is complete.
import { sound } from "../audio.js";
import { worldHex } from "./board-view.js";
import { picksOfDrop, takesDrop } from "./drag.js";
import { endAnswer, refreshView, say } from "../view/store.js";
import { tookLesson } from "./lessons.js";
import { sendAct } from "./moves.js";
import { opened } from "./open-game.js";
import { draggedCard } from "./press.js";
import { dropRefusal, movedBlockText, otherBlockText } from "./reasons.js";
import { curGame, refresh } from "./screens.js";
import { ui } from "./state.js";
import { PICKING, picks, turnSend, turnState, whyNot } from "./turn.js";

/** Sends `event` to the turn machine, and a move it completes to the game. Returns whether it was allowed. */
function pick(event) {
    const before = { state: turnState(), blocks: picks().blocks };
    if (!turnSend(event)) {
        explain(whyNot(event), event.type === "tap" ? [event.q, event.r] : null);
        return false;
    }
    takeAnswerBack();
    if (turnState() === "sent") sendAct(picks().act);
    else {
        refresh();
        sayWhatFollows(event, before);
    }
    return true;
}
/** Tells the player what a pick has done that the screen does not make plain. `before` is what was picked before it. */
function sayWhatFollows(event, { state, blocks }) {
    // a tap on the dragon picked what the card is used for, and leaves open who goes at him
    if (state === "option" && event.type === "tap") {
        const open = whyNot(event);
        if (open?.isQuestion) explain(open, [event.q, event.r]);
    }
    const now = picks().blocks;
    const isMoved = now.length > 0 && now.length === blocks.length && now.some((i) => !blocks.includes(i));
    if (isMoved) tell(movedBlockText(picks()));
    else if (event.type === "card" && now.length > blocks.length) {
        const other = otherBlockText(picks(), event.id);
        if (other) tell(other);
    }
}
/**
 * Tells the player why something is refused (see whyNot): the sentence in the rail, and for a tap or a drop on the
 * board the tag over its `hex`. That turns red, unless the game only asks what is meant.
 */
function explain({ tag, text, isQuestion = false, dwarves, cards }, hex) {
    if (dwarves?.length) ui.board3d?.pulseDwarves(dwarves);
    ui.board3d?.answer(hex, tag, !isQuestion);
    say(text, { isCalm: isQuestion, cards });
}
/** Explains a part of the screen the player has tapped: a readout such as the timer. */
export function tell(text) {
    takeAnswerBack();
    say(text, { isCalm: true });
}
/** Takes away what an earlier tap was told, in the rail and on the board. */
export function takeAnswerBack() {
    endAnswer();
    ui.board3d?.answer(null);
}

/** A press on one of the game's buttons; `type` is its name in the turn machine (see whyNot in turn.js). */
export function press(type) {
    return pick({ type });
}
/** Puts back the picked card and its targets, or whatever else is picked: blocks, or cards to discard. */
export function cancelPick() {
    if (!turnSend("cancel")) return;
    takeAnswerBack();
    refresh();
}

const DOUBLE_CLICK_MS = 400;
let deckClickedAt = -Infinity;
/** A click on the deck draws two cards. The second one of a double click means nothing: it would spend the other action too. */
export function clickDeck() {
    const now = performance.now();
    const isDouble = now - deckClickedAt < DOUBLE_CLICK_MS;
    deckClickedAt = now;
    if (!isDouble) press("draw");
}
/** The state of the game in which Fury was pressed once, and when. */
let furyAsked = { st: null, at: 0 };
/** Whether the next press on Fury uses it: until something else is done. */
export const isFuryAsked = () => !!furyAsked.st && furyAsked.st === picks().st && !whyNot({ type: "fury" });
/**
 * A press on Fury, which costs health and comes once in a game: the first one says so, and the next one uses it. The
 * second one of a double click means nothing.
 */
export function pressFury() {
    const now = performance.now();
    if (whyNot({ type: "fury" })) press("fury");
    else if (!isFuryAsked()) {
        furyAsked = { st: picks().st, at: now };
        tell("Fury costs the Warden 1 health and gives a third action this turn, once in a game. Tap again to use it.");
        tookLesson("fury");
        refreshView();
    } else if (now - furyAsked.at >= DOUBLE_CLICK_MS) press("fury");
}

export function cardClick(id) {
    const g = curGame();
    if (!g || !g.state || g.state.winner !== -1) return;
    // while answering an attack, a Guard or Shield blocks the next open hit
    if (pick({ type: "card", id }) && turnState() === "blocking") sound("lock", { v: 0.7 });
}
/** Picks card `id`, whose drag begins. Returns whether it can be played; if not, the player is told why, as after a tap. */
export function takeCard(id) {
    if (!PICKING.has(turnState())) return false;
    // a card that is picked already starts over
    if (picks().card === id) turnSend("cancel");
    return pick({ type: "card", id }) && draggedCard() === id;
}
/**
 * Lets the card that was dragged go on board hex `hex` ([q, r]), or beside the board (null), where it is
 * put back. So is one that has no use for the hex. The game asks for what the drop leaves open, as it does
 * after taps, and says why a hex is no use.
 */
export function dropCard(hex) {
    const events = picksOfDrop(turnState(), picks(), hex);
    const no = !hex || takesDrop(turnState(), picks(), hex) ? null : dropRefusal(turnState(), picks(), hex[0], hex[1]);
    opened().hover = -1;
    takeAnswerBack();
    if (!events) cancelPick();
    // each pick redraws; a card that only waits for its option has to be redrawn too
    else if (!events.map(pick).includes(true)) refresh();
    if (no) explain(no, hex);
}
export function setOpt(oi) {
    // when the option completes the play, its card has just left with a sound of its own
    if (pick({ type: "option", oi }) && picks().card !== -1) sound("lock", { v: 0.7, rate: 1.15 });
}
/** The options of the picked card the player still has to choose between, as indices into its options; empty when there is no choice to make. */
export function cardOptions() {
    // a dragged card asks once it is let go
    if (turnState() !== "option" || draggedCard() !== -1) return [];
    return [...new Set(picks().all.map((o) => o.opt))];
}
/** A tap on hit i of the attack: blocks it, or answers the attack when it is blocked already. */
export function tapHit(i) {
    if (turnState() === "blocking" && picks().blocks.includes(i)) return press("respond");
    if (pick({ type: "block", i })) sound("lock", { v: 0.7 });
}
/** Puts the next wound of the chosen play into dragon area `a`. */
export function pickArea(a) {
    if (pick({ type: "area", a })) sound("stamp", { v: 0.6 });
}
/** A tap on the board at a point of the screen. The game answers it at any time: where a hex takes no tap, it says why. */
export function boardPick(clientX, clientY) {
    const h = opened() && worldHex(clientX, clientY);
    if (h) tapHex(h[0], h[1]);
}
/** A tap on board hex (q, r): places a dwarf, picks a target of the play, or blocks the hit on the figure there. */
export function tapHex(q, r) {
    if (turnState() === "blocking") {
        // a second tap answers the attack, which has a sound of its own
        if (pick({ type: "tap", q, r }) && turnState() === "blocking") sound("lock", { v: 0.7 });
        return;
    }
    const isPlacing = picks().st?.phase === "setup";
    const placedBefore = placedCount();
    if (!pick({ type: "tap", q, r })) {
        // the game asks which use of the card is meant, and then need not ask for the hex again
        if (turnSend({ type: "aim", q, r })) refresh();
        return;
    }
    if (!isPlacing) return;
    // a figure set down on the table, or picked up again
    if (placedCount() > placedBefore) sound("stamp", { v: 0.8 });
    else sound("stamp", { v: 0.4, rate: 1.2 });
}
function placedCount() {
    return picks().place.filter(Boolean).length;
}

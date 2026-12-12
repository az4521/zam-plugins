// The action orbs and the controls floating above the hand.
import { DWARVES, HAND_MAX, actorOf, canFury, defenceKind } from "../rules.js";
import { icon } from "../icons.js";
import { $, el } from "./dom.js";
import { sendAct } from "./moves.js";
import { seatOf } from "./room.js";
import { answerAttack, dropBlocks, tapHit } from "./choices.js";
import { me, DWARF_COLOUR, DWARF_LETTER, SIDE_NAME } from "./state.js";
import { PICKING, picks, turnState } from "./turn.js";

// whether the pointer is on something that costs an action (a playable card, the deck)
let costHovered = false;

/** Makes the orb that a play or draw would spend flicker, while the pointer is on it. */
export function showCost(on) {
    costHovered = on;
    $("orbs").classList.toggle("spend", on || picks().card >= 0);
}

/** The action orbs, the deck, and the actions that are not cards (break free, fury). */
export function renderActions(g) {
    const st = g.state;
    const slot = seatOf(g, me);
    const orbs = $("orbs");
    const bar = $("actions");
    const deck = $("deck");
    const free = $("break-free");
    free.hidden = true;
    orbs.textContent = "";
    bar.textContent = "";
    deck.textContent = "";
    const count = $("hand-count");
    count.hidden = slot === -1 || !st || st.phase !== "play";
    if (!count.hidden) {
        const held = st.hands[slot].length;
        count.textContent = "Hand ";
        count.appendChild(el("b", {}, held + "/" + HAND_MAX));
        count.classList.toggle("full", held >= HAND_MAX);
        count.title = "Cards in your hand, of the " + HAND_MAX + " you may keep at the end of an action";
    }
    const playing = st && st.winner === -1 && st.phase === "play";
    const mine = PICKING.has(turnState());
    if (playing) {
        const left = st.pending || st.needDiscard ? 0 : st.actionsMax - st.actionsUsed;
        for (let i = 0; i < st.actionsMax; i++) orbs.appendChild(el("i", { className: "orb" + (i < left ? " on" : "") + (i === left - 1 ? " next" : "") }));
        orbs.className = "orbs" + (actorOf(st) === slot ? "" : " theirs") + (mine && (costHovered || picks().card >= 0) ? " spend" : "");
        orbs.appendChild(el("span", { className: "label" }, st.turn === slot ? "Your actions" : SIDE_NAME[st.turn] + "'s actions"));
    }
    if (slot !== -1 && st) {
        const canDraw = mine && st.decks[slot].length > 0 && st.actionsUsed < st.actionsMax;
        deck.disabled = !canDraw;
        deck.classList.toggle("ready", canDraw);
        deck.append(icon("deck"), el("span", { className: "count" }, String(st.decks[slot].length)), el("span", { className: "gain" }, "+2"));
        deck.hidden = false;
    } else deck.hidden = true;
    if (!mine) return;
    // breaking free sits in the middle above the hand, in the same tray as Cancel and Play
    free.hidden = !(slot === 0 && st.dragon.netted && st.actionsUsed === 0 && st.actionsMax === 2);
    if (slot === 1 && canFury(st)) {
        const b = el("button", { type: "button", className: "btn" });
        b.append(el("span", { className: "cost" }, "+1"), icon("fury"), "Fury");
        b.title = "The Warden loses 1 health; the dwarves get a third action";
        b.addEventListener("click", () => sendAct({ t: "fury" }));
        bar.appendChild(b);
    }
}

export function renderPanel(g) {
    const panel = $("panel");
    const st = g.state;
    const sel = picks();
    panel.textContent = "";
    panel.hidden = true;
    switch (turnState()) {
        case "hands": {
            panel.hidden = false;
            const row = el("div", { className: "row" });
            const keep = el("button", { type: "button", className: "btn primary" }, "Keep");
            keep.addEventListener("click", () => sendAct({ t: "keep" }));
            row.append(keep, redrawButton());
            panel.appendChild(row);
            return;
        }
        case "placing": {
            // the hint line says what to do; the panel only holds the buttons
            const placed = sel.place.indexOf(null) === -1;
            const canRedraw = !st.redrawn[sel.slot];
            if (!placed && !canRedraw) return;
            panel.hidden = false;
            const row = el("div", { className: "row" });
            if (canRedraw) row.appendChild(redrawButton());
            if (placed) {
                const ok = el("button", { type: "button", className: "btn primary" }, "Confirm placement");
                ok.addEventListener("click", () => sendAct({ t: "place", pos: sel.place.map((p) => p.slice()) }));
                row.appendChild(ok);
            }
            panel.appendChild(row);
            return;
        }
        case "blocking":
            panel.hidden = false;
            renderHits(panel, st, sel.blocks, true);
            return;
        case "discarding": {
            panel.hidden = false;
            const ok = el("button", { type: "button", className: "btn primary" });
            ok.append(icon("close"), "Discard " + sel.discard.length + "/" + st.needDiscard);
            ok.disabled = sel.discard.length !== st.needDiscard;
            ok.addEventListener("click", () => sendAct({ t: "discard", cards: sel.discard.slice() }));
            panel.appendChild(ok);
            return;
        }
        case "watching":
            if (!st || st.winner !== -1 || !st.pending) return;
            panel.hidden = false;
            renderHits(panel, st, [], false);
            return;
    }
}

/**
 * The attack waiting for an answer, one round token per hit: who is hit, by what, and how hard.
 * The defender taps a token to block that hit, and taps it again to answer the attack.
 */
function renderHits(panel, st, blocks, mine) {
    const P = st.pending;
    const row = el("div", { className: "hits" + (mine ? "" : " theirs") });
    P.hits.forEach((_, i) => row.appendChild(hitToken(P, i, blocks.includes(i), mine)));
    panel.appendChild(row);
    if (!mine) return;
    // the buttons share one row, so the tokens stay put under the pointer for the second tap
    const buttons = el("div", { className: "row" });
    if (blocks.length) {
        const cancel = el("button", { type: "button", className: "btn" }, "Cancel");
        cancel.addEventListener("click", dropBlocks);
        buttons.appendChild(cancel);
    }
    const answer = el("button", { type: "button", className: "btn primary answer" });
    if (blocks.length) answer.append(icon(defenceKind(P.defender)), "Block");
    else answer.append(icon("drop"), "Take the hits");
    answer.addEventListener("click", answerAttack);
    buttons.appendChild(answer);
    panel.appendChild(buttons);
}

function hitToken(P, i, blocked, mine) {
    const h = P.hits[i];
    const target = h.target === -1 ? "Dragon" : DWARVES[h.target].name;
    const b = el("button", { type: "button", className: "hit-token" + (blocked ? " blocked" : ""), "aria-pressed": blocked ? "true" : "false" });
    b.disabled = !mine;
    if (!mine) b.title = target + " takes " + h.dmg;
    else b.title = blocked ? "Blocked. Tap again to confirm." : target + " takes " + h.dmg + ". Tap to block.";
    b.append(el("span", { className: "hit-name" }, target), portrait(h.target), attackBadge(P, i), el("span", { className: "hit-dmg" }, "-" + h.dmg));
    if (blocked) b.appendChild(el("span", { className: "stamp" })).appendChild(icon(defenceKind(P.defender)));
    b.addEventListener("click", () => tapHit(i));
    return b;
}

/** The figure a hit lands on: the dragon's head, or the dwarf's coloured letter. */
function portrait(target) {
    if (target === -1) return icon("dragon", "hit-face dragon");
    const medal = el("span", { className: "hit-face medal" }, DWARF_LETTER[target]);
    medal.style.setProperty("--dwarf", DWARF_COLOUR[target]);
    return medal;
}

/** What the hit comes from: the attack's icon, with the striking dwarf's letter on a dwarf attack. */
function attackBadge(P, i) {
    const badge = el("span", { className: "hit-by" });
    badge.appendChild(icon(P.k || (P.attacker === 0 ? "dragon" : "dwarf")));
    const by = P.by ? P.by[i] : undefined;
    if (by !== undefined) {
        const who = el("b", {}, DWARF_LETTER[by]);
        who.style.setProperty("--dwarf", DWARF_COLOUR[by]);
        badge.appendChild(who);
    }
    return badge;
}

/** The button for the advanced rule: four new cards for the whole starting hand. */
function redrawButton() {
    const b = el("button", { type: "button", className: "btn" }, "New hand");
    b.title = "Shuffle your hand back into the deck and draw four new cards (once)";
    b.addEventListener("click", () => sendAct({ t: "redraw" }));
    return b;
}

// The game screen's text and bars: status line, hint, turn timer, wound mats, and the transient status flash.
import { ZamWidget } from "../widget-api.js";
import {
    SIDE_DWARVES,
    WOUNDS,
    AREAS,
    DWARVES,
    cardIds,
    totalWounds,
    actorOf,
    defenceKind,
    hitPreview,
    KIND_NAME,
    playOptions,
    woundPlan,
} from "../rules.js";
import { icon } from "../icons.js";
import { sound } from "../audio.js";
import { pickArea } from "./choices.js";
import { $, el } from "./dom.js";
import { renderEnding } from "./ending.js";
import { renderHand } from "./hand.js";
import { nameOf } from "./members.js";
import { renderActions, renderPanel } from "./panel.js";
import { isDone, resultText, seatOf } from "./room.js";
import { curGame, refresh } from "./screens.js";
import { CAP_REDACT, DWARF_COLOUR, DWARF_LETTER, me, view } from "./state.js";
import { picks, targetsNow, turnState } from "./turn.js";

/** A message in place of the status line for a few seconds, e.g. "That move is not legal." */
let flashed = null;
export function flash(text) {
    flashed = { text, until: performance.now() + 2600 };
    $("status").textContent = text;
    $("status").className = "status warn";
    $("banner").classList.remove("hinted");
    clearTimeout(flash.timer);
    flash.timer = setTimeout(refresh, 2600);
}

function statusText(g) {
    const slot = seatOf(g, me);
    const st = g.state;
    if (g.cancelled) return ["This game was cancelled.", ""];
    if (!st)
        return [
            slot === -1
                ? "This game needs a second player."
                : "Waiting for the other player to join.",
            "",
        ];
    if (st.winner !== -1) return [resultText(g), "mine"];
    if (st.phase === "hands")
        return actorOf(st) === slot
            ? ["Keep your starting hand?", "mine"]
            : ["The dragon is looking at its starting hand.", ""];
    if (st.phase === "setup")
        return actorOf(st) === slot
            ? [
                  "Place your dwarves.",
                  "mine",
              ]
            : ["Waiting for the dwarves to take position.", ""];
    const actor = actorOf(st);
    if (st.pending)
        return actor === slot
            ? ["Incoming attack!", "mine"]
            : [
                  "Waiting for " +
                      nameOf(g.players[actor]) +
                      " to answer the attack.",
                  "",
              ];
    if (st.needDiscard)
        return actor === slot
            ? ["Your hand is over six: discard down to six.", "mine"]
            : [nameOf(g.players[actor]) + " is discarding.", ""];
    if (actor === slot) return ["Your move.", "mine"];
    return [nameOf(g.players[actor]) + " to move.", ""];
}
/** One line under the status telling the player what they can do now. */
function hintText(g) {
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
            return "Tap a hit to block it with a " + KIND_NAME[defenceKind(slot)] + ". Tap it again to confirm.";
        case "discarding":
            return "Tap " + st.needDiscard + " card(s) to throw away.";
        case "ready":
            if (slot === 0 && st.dragon.netted) return "You are netted. Break free, or play a card.";
            if (!st.hands[slot].some((id) => playOptions(st, slot, id).length)) return "No card can be played now: tap your deck to draw two.";
            return "";
        case "option":
            return "Pick one of the card's options.";
        case "confirm":
            return choosingArea(st) ? "Tap Flight, Fire or Move on the dragon's mat to place the wound." : "Press Play to confirm.";
        case "target":
            return targetHint(st, sel);
        default:
            return g.local && actorOf(st) !== slot ? "The computer is thinking." : "";
    }
}
function targetHint(st, sel) {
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
export function renderGame() {
    const g = curGame();
    if (!g) return;
    const st = g.state;
    const slot = seatOf(g, me);
    const box = $("players");
    box.textContent = "";
    for (const s of [0, 1]) {
        const u = g.players[s];
        const active = st && st.winner === -1 && actorOf(st) === s;
        const p = el("div", { className: "player side" + s + (active ? " active" : "") });
        p.appendChild(icon(s === 0 ? "dragon" : "dwarf", "side-icon"));
        p.appendChild(el("span", { className: "name" }, u ? (s === slot ? "You" : nameOf(u)) : "Open seat"));
        if (st) p.appendChild(el("span", { className: "cards" }, st.hands[s].length + " cards"));
        box.appendChild(p);
    }
    const flashing = flashed && performance.now() < flashed.until;
    const [text, cls] = flashing ? [flashed.text, "warn"] : statusText(g);
    $("status").textContent = text;
    $("status").className = "status" + (cls ? " " + cls : "");
    const hint = hintText(g);
    $("hint").textContent = hint;
    // on a phone the hint takes the status line's place (the player chips show whose turn it is)
    $("banner").classList.toggle("hinted", !!hint && !flashing);

    const finished = isDone(g);
    renderEnding(g);
    renderMat(st);
    renderTimer(st);
    renderHand(g);
    renderActions(g);
    renderPanel(g);

    const joinable = !finished && slot === -1 && g.players.indexOf(null) !== -1 && g.creator !== me && !st;
    $("join").hidden = !joinable;
    $("rematch").hidden = !(finished && slot !== -1 && g.players[0] && g.players[1] && !g.cancelled);
    $("resign").hidden = finished || slot === -1;
    $("resign").classList.toggle("armed", view.resignArmed);
    $("resign").title = view.resignArmed ? "Tap again to resign" : g.players[1] ? "Resign" : "Cancel";
    $("delete").hidden = slot === -1 || (!g.local && !ZamWidget.hasCapability(CAP_REDACT));
    $("delete").classList.toggle("armed", view.deleteArmed);
    $("delete").title = view.deleteArmed ? "Tap again to delete" : "Delete this game";
    const state = turnState();
    $("play").hidden = state !== "confirm";
    $("cancel-plan").hidden = state !== "option" && state !== "target" && state !== "confirm";
    $("after").hidden = $("join").hidden && $("rematch").hidden && $("play").hidden && $("cancel-plan").hidden;
    $("log").textContent = "";
    for (const line of (g.log || []).slice(-3)) $("log").appendChild(el("li", {}, line));
}
/**
 * The hunt timer: the dwarves' cards left in deck and hand. When it reaches zero the
 * dragon wins, so every drop sends a burst of embers off the end of the bar.
 */
const DWARF_DECK_SIZE = cardIds(SIDE_DWARVES).length;
let timerLeft = -1;
function renderTimer(st) {
    const bar = $("hunt-timer");
    bar.hidden = !st;
    if (!st) return;
    const total = DWARF_DECK_SIZE;
    const left = st.decks[SIDE_DWARVES].length + st.hands[SIDE_DWARVES].length;
    const share = left / total;
    $("timer-fill").style.width = share * 100 + "%";
    $("timer-count").textContent = String(left);
    bar.classList.toggle("low", share <= 0.25);
    if (timerLeft > left) {
        timerSparks(share, Math.min(24, 6 + (timerLeft - left) * 4));
        sound("spend", { v: 0.45 });
    }
    timerLeft = left;
}
function timerSparks(share, count) {
    const box = $("timer-sparks");
    for (let i = 0; i < count; i++) {
        const s = el("span", { className: "spark" });
        s.style.left = share * 100 + "%";
        s.style.setProperty("--dx", (Math.random() * 90 - 20).toFixed(0) + "px");
        s.style.setProperty("--dy", (-Math.random() * 46 - 8).toFixed(0) + "px");
        s.style.animationDelay = (Math.random() * 0.12).toFixed(2) + "s";
        box.appendChild(s);
        setTimeout(() => s.remove(), 1100);
    }
    const bar = $("hunt-timer");
    bar.classList.remove("hit");
    void bar.offsetWidth; // restarts the shake
    bar.classList.add("hit");
}
/**
 * A row of round wound spaces, like the ones on the original player mats. Each wound is a
 * blood token; tokens added since the last render grow in and stamp down, so it is clear
 * what was just hit. The `coming` wounds of an attack being picked or answered show as
 * pulsing see-through tokens after them.
 */
const woundsSeen = new Map(); // row key -> wounds shown last time
function woundSlots(key, wounds, total, coming = 0) {
    const row = el("span", { className: "slots" });
    const before = woundsSeen.has(key) ? woundsSeen.get(key) : wounds;
    woundsSeen.set(key, wounds);
    for (let i = 0; i < total; i++) {
        const slot = el("span", { className: "slot" });
        slot.appendChild(icon("drop"));
        if (i < wounds) {
            const token = el("span", { className: "token" + (i >= before ? " new" : "") });
            token.appendChild(icon("drop"));
            if (i >= before) {
                const delay = (i - before) * 120;
                token.style.animationDelay = delay + "ms";
                // the token lands about halfway through its animation
                setTimeout(() => sound("stamp", { v: 0.9, gap: 0 }), delay + 300);
            }
            slot.appendChild(token);
        } else if (i < wounds + coming) {
            const ghost = el("span", { className: "token ghost" });
            ghost.appendChild(icon("drop"));
            slot.appendChild(ghost);
        }
        row.appendChild(slot);
    }
    return row;
}
/**
 * Where the attack being picked or answered would land: the wounds each dragon area gains and
 * the health each dwarf loses. Null when no attack is on.
 */
function incomingWounds(st) {
    const state = turnState();
    const sel = picks();
    if (st.pending) return hitPreview(st, st.pending.hits, state === "blocking" ? sel.blocks : [], st.pending.alloc);
    if (state === "confirm" && sel.chosen.hits) return hitPreview(st, sel.chosen.hits, [], sel.alloc);
    return null;
}
/** Whether the player is choosing where the wounds of their attack go past the dragon's armour. */
function choosingArea(st) {
    if (turnState() !== "confirm") return false;
    const plan = woundPlan(st, picks().chosen);
    return !!(plan && plan.choose);
}
const AREA_ICON = ["armor", "flight", "fire", "move"];
/** What a full wound area takes from the dragon. */
const AREA_LOSS = ["", "it can no longer fly", "it can no longer breathe fire", "it can no longer move"];
function renderMat(st) {
    const incoming = st ? incomingWounds(st) : null;
    const choosing = !!st && choosingArea(st);
    const mat = $("mat");
    mat.textContent = "";
    mat.classList.toggle("choosing", choosing);
    const head = el("h3", {});
    head.append(icon("dragon"), "Dragon", el("span", { className: "big", title: "Wounds left" }, String(st ? WOUNDS - totalWounds(st) : WOUNDS)));
    mat.appendChild(head);
    AREAS.forEach((A, a) => {
        const w = st ? st.dragon.w[a] : 0;
        const coming = incoming ? incoming.areas[a] : 0;
        const pickable = choosing && a > 0 && w < A.cap;
        const row = el(pickable ? "button" : "div", {
            className: "hud-row" + (w >= A.cap ? " lost" : "") + (coming && w < A.cap && w + coming >= A.cap ? " losing" : "") + (pickable ? " pickable" : ""),
            title: a === 0 ? "Armour: the first " + A.cap + " wounds land here" : A.name + ": " + w + " of " + A.cap + " wounds. When full, " + AREA_LOSS[a] + ".",
        });
        if (pickable) {
            row.type = "button";
            row.addEventListener("click", () => pickArea(a));
        }
        row.append(icon(AREA_ICON[a]), el("span", { className: "label" }, A.name), woundSlots(view.gid + ":a" + a, w, A.cap, coming), el("span", { className: "count" }, w + "/" + A.cap));
        mat.appendChild(row);
    });
    if (st && st.dragon.netted) {
        const netted = el("div", { className: "hud-row netted", title: "Netted: the dragon can't move or fly until it breaks free" });
        netted.append(icon("net"), el("span", { className: "label" }, "Netted"));
        mat.appendChild(netted);
    }
    const dw = $("dwarves");
    dw.textContent = "";
    const dhead = el("h3", {});
    dhead.append(icon("dwarf"), "Dwarves");
    if (st && st.furyUsed) dhead.appendChild(el("span", { className: "big", title: "Fury used" }, "\u26A1"));
    dw.appendChild(dhead);
    DWARVES.forEach((info, i) => {
        const d = st ? st.dwarves[i] : { hp: info.hp, alive: true };
        const coming = incoming ? incoming.dwarves[i] : 0;
        const row = el("div", {
            className: "hud-row" + (d.alive ? "" : " down") + (coming && coming >= d.hp ? " losing" : ""),
            title: info.name + ": " + d.hp + " of " + info.hp + " health",
        });
        const medal = el("span", { className: "medal" }, DWARF_LETTER[i]);
        medal.style.setProperty("--dwarf", DWARF_COLOUR[i]);
        row.append(medal, el("span", { className: "label" }, info.name), woundSlots(view.gid + ":d" + i, info.hp - d.hp, info.hp, coming), el("span", { className: "count", title: "Health left" }, d.hp + "/" + info.hp));
        dw.appendChild(row);
    });
}

// The 3D board in the game screen: starting it, drawing the current game on it, and hex hover previews.
import {
    DWARVES,
    onBoard,
    hk,
    ALL_HEXES,
} from "../rules.js";
import { Sfx } from "../sfx.js";
import { create as createFlatBoard } from "../board2d.js";
import { create as createBoard3d } from "../board3d.js";
import { tideOf } from "../board/tide.js";
import { $ } from "./dom.js";
import { refreshView, setViewPanned, showLobbyNote } from "../view/store.js";
import { finishLoading, nextPaint, showProgress } from "./loading.js";
import { showResult } from "./ending.js";
import { opened } from "./open-game.js";
import { draggedCard } from "./press.js";
import { isDone } from "./room.js";
import { curGame, refresh } from "./screens.js";
import { dropTargets } from "./drag.js";
import { figuresOf } from "./scenes.js";
import { shakeEnabled } from "./shake.js";
import { DWARF_COLOUR, DWARF_LETTER, ui } from "./state.js";
import { cardReach, fireOver, pickableHexes, picks, targetsNow, turnState } from "./turn.js";
import { dwarfAt } from "./turn-plays.js";

/**
 * The 3D board, or the flat one where the 3D one cannot run or would crawl. `?board=flat` or
 * `?board=3d` in the page's address chooses, whatever the device.
 */
async function createBoard(stage, options) {
    const wanted = new URLSearchParams(location.search).get("board");
    if (wanted !== "flat") {
        try {
            return await createBoard3d(stage, { ...options, allowEmulated: wanted === "3d" });
        } catch (e) {
            console.info("Wyrm Hunt: showing the flat board:", e.message);
            // a board that failed halfway has left its canvas
            stage.replaceChildren();
        }
    }
    const board = await createFlatBoard(stage, options);
    if (wanted !== "flat") showLobbyNote("Your browser can't draw the 3D board, so you see a flat one. To get the 3D board, turn on graphics acceleration in the browser's settings.");
    return board;
}

let board3dGame = null;
export function startBoard() {
    const dwarves = DWARVES.map((d, i) => ({
        name: d.name,
        letter: DWARF_LETTER[i],
        colour: DWARF_COLOUR[i],
    }));
    // some pictures get sharper after a while
    const onArt = refreshView;
    const onModel = (loaded, total) => showProgress(0.4 + 0.4 * (loaded / total), "Waking the dragon");
    // building the board blocks the page for a moment: show the step before it starts
    const beforeBuild = () => {
        showProgress(0.95, "Setting the board");
        return nextPaint();
    };
    const onCue = (name, v) => Sfx.play(name, { v });
    createBoard($("stage"), { dwarves, onArt, onCue, onModel, onPan: setViewPanned, onResult: showResult, beforeBuild, canShake: shakeEnabled })
        .then((b) => {
            ui.board3d = b;
            ui.board3d.setTheme(
                document.documentElement.getAttribute("data-theme") === "dark",
            );
            // the lobby and the cards take their pictures from the board
            refreshView();
            resize();
            // ?perf exposes the board for profiling from the console
            if (new URLSearchParams(location.search).has("perf")) window.wyrmBoard = ui.board3d;
            if (opened()) refresh();
            // a frame of the valley stays behind the lobby, then the loop rests until a game opens
            // (unless a game has opened in the meantime)
            else requestAnimationFrame(() => requestAnimationFrame(() => ui.board3d.setActive(!!opened())));
            // the board's first frame is behind the loading screen by then
            nextPaint().then(finishLoading);
        })
        .catch((e) => {
            console.warn("Wyrm Hunt: no board", e);
            $("stage").classList.add("no-board");
            finishLoading();
        });
}
/* ---- the keyboard's cursor on the board: `hover` of the open game, moved between the hexes that take a pick ---- */

/** Lets the board take the keyboard focus while it has something to pick. */
export function syncBoardKeys() {
    const stage = $("stage");
    if (ui.board3d && pickableHexes().size) {
        stage.setAttribute("tabindex", "0");
        stage.setAttribute("role", "application");
        return;
    }
    if (!stage.hasAttribute("tabindex")) return;
    if (document.activeElement === stage) {
        // the pick is over: on to the wounds, to Play, or back to the hand
        const next =
            document.querySelector(".wound-row[aria-pressed=true]") ||
            (picks().chosen && document.querySelector(".rail .btn.primary")) ||
            document.querySelector(".hand .card-press[aria-pressed=true]") ||
            document.querySelector(".hand .card-press");
        if (next) next.focus();
        else stage.blur();
    }
    stage.removeAttribute("tabindex");
    stage.removeAttribute("role");
}

const pickableCells = () => {
    const keys = pickableHexes();
    return ALL_HEXES.filter(([q, r]) => keys.has(hk(q, r)));
};

/** The hex the cursor is on, when it takes a pick. */
export function cursorHex() {
    return pickableCells().find(([q, r]) => hk(q, r) === opened().hover) || null;
}

/** Puts the cursor on a hex that takes a pick: where it is, else the one nearest to it on screen. */
export function placeCursor() {
    const cells = pickableCells();
    if (!cells.length) return;
    const last = ALL_HEXES.find(([q, r]) => hk(q, r) === opened().hover) || [0, 0];
    const [x, y] = ui.board3d.screenOf(last[0], last[1]);
    const distance = ([q, r]) => {
        const at = ui.board3d.screenOf(q, r);
        return Math.hypot(at[0] - x, at[1] - y);
    };
    setCursor(cells.reduce((a, b) => (distance(b) < distance(a) ? b : a)));
}

/** Moves the cursor to the nearest pickable hex in screen direction (dx, dy), as the camera shows the board. */
export function stepCursor(dx, dy) {
    const from = cursorHex();
    if (!from) return placeCursor();
    const [x, y] = ui.board3d.screenOf(from[0], from[1]);
    let best = null;
    let least = Infinity;
    for (const cell of pickableCells()) {
        const at = ui.board3d.screenOf(cell[0], cell[1]);
        const along = (at[0] - x) * dx + (at[1] - y) * dy;
        if (along < 1) continue;
        // a hex straight ahead wins over a nearer one far to the side
        const score = along + 2 * Math.abs((at[0] - x) * dy - (at[1] - y) * dx);
        if (score < least) [best, least] = [cell, score];
    }
    if (best) setCursor(best);
}

let announcer = null;
/** Highlights hex (q, r) and reads it out. */
function setCursor([q, r]) {
    opened().hover = hk(q, r);
    draw();
    if (!announcer) {
        announcer = document.createElement("div");
        announcer.className = "sr-only";
        announcer.setAttribute("aria-live", "polite");
        document.body.append(announcer);
    }
    announcer.textContent = "Hex " + q + ", " + r + ": " + occupantOf(q, r);
}

/** The states in which the dwarves stand where the player has put them so far. */
const PLACING = new Set(["placing", "placed"]);

/** What stands on hex (q, r), in words. */
function occupantOf(q, r) {
    const st = curGame().state;
    const at = (p) => p && p[0] === q && p[1] === r;
    const isPlacing = PLACING.has(turnState());
    if (isPlacing) {
        const placed = picks().place.findIndex(at);
        if (placed !== -1) return DWARVES[placed].name;
    }
    if (at(st.dragon.pos)) return "the dragon";
    const i = isPlacing ? -1 : st.dwarves.findIndex((d) => d.alive && at(d.pos));
    return i === -1 ? "empty" : DWARVES[i].name;
}

/** Lights hex `h` ([q, r], or null for none) as the one under the pointer. */
export function hoverHex(h) {
    const open = opened();
    const key = h ? hk(h[0], h[1]) : -1;
    if (!open || key === open.hover) return;
    open.hover = key;
    draw();
}
/** The on-board hex under a pointer, or null. */
export function worldHex(clientX, clientY) {
    const h = ui.board3d ? ui.board3d.hexAt(clientX, clientY) : null;
    return h && onBoard(h[0], h[1]) ? h : null;
}
export function resize() {
    if (!ui.board3d) return;
    ui.board3d.resize();
    draw();
}
/** Shows a hand as the pointer's cursor while it is on a hex that takes a tap. */
function showCursor(isTarget) {
    const { style } = $("stage");
    const cursor = isTarget ? "pointer" : "default";
    // a style write, even of the same value, can restyle the page, and the board is drawn anew for every hex the pointer crosses
    if (style.cursor !== cursor) style.cursor = cursor;
}
/** Those who strike in a Rally, the one who is up and waits for his hex, or the one a card waits on for its option. */
function pickedDwarves(st, { cur, picks, aim }) {
    if (cur !== -1) return [cur];
    const aimedAt = aim ? dwarfAt(st, ...aim) : -1;
    return aimedAt === -1 ? picks : [aimedAt];
}
export function draw() {
    if (!ui.board3d) return;
    const g = curGame();
    const st = g && g.state;
    const snap = board3dGame !== (g && g.gid);
    board3dGame = g && g.gid;
    if (!st) {
        showCursor(false);
        ui.board3d.showHint(null);
        ui.board3d.update({
            snap,
            dragon: null,
            dwarves: DWARVES.map(() => ({ pos: null, hp: 0, alive: false })),
            targetHexes: [],
            targetDwarves: [],
            hover: null,
        });
        return;
    }
    const sel = picks();
    const { hover, handHover } = opened();
    const isDragged = draggedCard() !== -1;
    const T = isDragged ? dropTargets(turnState(), sel, hover) : targetsNow();
    const pickable = pickableHexes();
    showCursor(pickable.has(hover));
    // a hovered card, before any is picked, faintly lights what it could reach, and so does one that waits for its option
    const reach = isDragged ? null : cardReach(handHover);
    // the dwarves stay where the player has put them while the placement is on its way to an online match's server
    const setup = PLACING.has(turnState()) || picks().act?.t === "place";
    const aimed = hoveredTarget(setup ? { hexes: pickable } : T);
    const dragonKey = hk(st.dragon.pos[0], st.dragon.pos[1]);
    // while placing, a hovered dwarf can be picked up again: say so instead of showing another dwarf there
    const hovered = setup ? aimed : null;
    const onPlaced = hovered && sel.place.some((p) => p && p[0] === hovered[0] && p[1] === hovered[1]);
    ui.board3d.showHint(onPlaced ? hovered : null, "Pick up");
    const figures = figuresOf(st);
    ui.board3d.update({
        snap,
        over: !!isDone(g) && !g.cancelled,
        placing: setup,
        ...figures,
        dwarves: figures.dwarves.map((d, i) => {
            // while placing, the next dwarf shows see-through on the hovered hex
            const ghost = !onPlaced && setup && i === sel.place.indexOf(null) && hovered;
            return {
                ...d,
                pos: setup ? sel.place[i] || ghost || null : d.pos,
                ghost: !!ghost && !sel.place[i],
                preview: setup ? null : movePreview(i, T, sel),
                // his move is picked: he is as good as gone from here
                leaves: !setup && sel.seq.some(([mover]) => mover === i),
            };
        }),
        targetHexes: ALL_HEXES.filter(([q, r]) => T.hexes.has(hk(q, r))),
        targetDwarves: Array.from(T.dwarves),
        pickableHexes: ALL_HEXES.filter(([q, r]) => pickable.has(hk(q, r))),
        reachHexes: reach ? ALL_HEXES.filter(([q, r]) => reach.hexes.has(hk(q, r))) : [],
        reachDwarves: reach ? Array.from(reach.dwarves) : [],
        // a fire burns along its whole line, whichever hex of it is picked
        aimedHexes: aimed ? fireOver(aimed[0], aimed[1]) : [],
        dragonRing: T.dragon && (T.hexes.has(dragonKey) || pickable.has(dragonKey)) ? "target" : T.dragon || reach?.dragon ? "still" : null,
        pickedDwarves: pickedDwarves(st, sel),
        threats: threatsOf(st, sel),
        hover: ALL_HEXES.find(([q, r]) => hk(q, r) === hover) || null,
        ...tideOf(st),
    });
}
/** The hits of an attack waiting for an answer, each marked blocked once the defender has picked a block for it. */
function threatsOf(st, sel) {
    if (!st.pending) return [];
    const blocking = turnState() === "blocking";
    return st.pending.hits.map((h, i) => ({ target: h.target, dmg: h.dmg, blocked: blocking && sel.blocks.includes(i) }));
}
/**
 * Where a planned Step or March would take dwarf i: the hovered hex while choosing its
 * destination, or the hex already picked for it. Null when it is not moving.
 */
function movePreview(i, T, sel) {
    if (sel.cur === i) return hoveredTarget(T);
    const picked = sel.seq.filter((m) => m[0] === i).pop();
    return picked ? [picked[1], picked[2]] : null;
}
/** The hovered hex, when it is one of the current targets. */
function hoveredTarget(T) {
    const h = ALL_HEXES.find(([q, r]) => hk(q, r) === opened().hover);
    return h && T.hexes.has(hk(h[0], h[1])) ? h : null;
}

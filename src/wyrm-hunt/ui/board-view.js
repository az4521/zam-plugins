// The 3D board in the game screen: starting it, drawing the current game on it, and hex hover previews.
import {
    WOUNDS,
    DWARVES,
    onBoard,
    hk,
    ALL_HEXES,
    totalWounds,
} from "../rules.js";
import { create as createBoard3d } from "../board3d.js";
import { $ } from "./dom.js";
import { renderGame } from "./hud.js";
import { curGame, refresh } from "./screens.js";
import { DWARF_COLOUR, DWARF_LETTER, ui, view } from "./state.js";
import { cardReach, picks, targetsNow, turnState } from "./turn.js";

let board3dGame = null;
export function startBoard() {
    const dwarves = DWARVES.map((d, i) => ({
        name: d.name,
        letter: DWARF_LETTER[i],
        colour: DWARF_COLOUR[i],
    }));
    // the card pictures finish baking after the board appears; redraw the hand with them
    const onArt = () => {
        if (view.gid) renderGame();
    };
    createBoard3d($("stage"), { dwarves, onArt })
        .then((b) => {
            ui.board3d = b;
            ui.board3d.setTheme(
                document.documentElement.getAttribute("data-theme") === "dark",
            );
            for (const side of [0, 1]) $("art-side-" + side).src = ui.board3d.cardArt("side" + side) || "";
            resize();
            // ?perf exposes the board for profiling from the console
            if (new URLSearchParams(location.search).has("perf")) window.wyrmBoard = ui.board3d;
            if (view.gid) refresh();
            // a frame of the valley stays behind the lobby, then the loop rests until a game opens
            // (unless a game has opened in the meantime)
            else requestAnimationFrame(() => requestAnimationFrame(() => ui.board3d.setActive(!!view.gid)));
        })
        .catch((e) => {
            console.warn("Wyrm Hunt: no 3D board", e);
            $("stage").classList.add("no-3d");
        });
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
export function draw() {
    if (!ui.board3d) return;
    const g = curGame();
    const st = g && g.state;
    const snap = board3dGame !== (g && g.gid);
    board3dGame = g && g.gid;
    if (!st) {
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
    const T = targetsNow();
    const sel = picks();
    // a hovered card, before any is picked, faintly lights what it could reach
    const reach = ui.handHover !== -1 ? cardReach(ui.handHover) : null;
    // while placing, the dwarves stand where the player has put them so far
    const setup = turnState() === "placing";
    // while placing, a hovered dwarf can be picked up again: say so instead of showing another dwarf there
    const hovered = setup ? hoveredTarget(T) : null;
    const onPlaced = hovered && sel.place.some((p) => p && p[0] === hovered[0] && p[1] === hovered[1]);
    ui.board3d.showHint(onPlaced ? hovered : null, "Pick up");
    ui.board3d.update({
        snap,
        dragon: {
            pos: st.dragon.pos,
            netted: st.dragon.netted,
            left: WOUNDS - totalWounds(st),
        },
        dwarves: st.dwarves.map((d, i) => {
            // while placing, the next dwarf shows see-through on the hovered hex
            const ghost = !onPlaced && setup && i === sel.place.indexOf(null) && hovered;
            return {
                pos: setup ? sel.place[i] || ghost || null : d.pos,
                ghost: !!ghost && !sel.place[i],
                preview: setup ? null : movePreview(i, T, sel),
                hp: d.hp,
                alive: d.alive,
            };
        }),
        targetHexes: ALL_HEXES.filter(([q, r]) => T.hexes.has(hk(q, r))),
        targetDwarves: Array.from(T.dwarves),
        reachHexes: reach ? ALL_HEXES.filter(([q, r]) => reach.hexes.has(hk(q, r))) : [],
        reachDwarves: reach ? Array.from(reach.dwarves) : [],
        pickedDwarves: sel.picks,
        threats: threatsOf(st, sel),
        hover: ALL_HEXES.find(([q, r]) => hk(q, r) === view.hover) || null,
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
    const h = ALL_HEXES.find(([q, r]) => hk(q, r) === view.hover);
    return h && T.hexes.has(hk(h[0], h[1])) ? h : null;
}

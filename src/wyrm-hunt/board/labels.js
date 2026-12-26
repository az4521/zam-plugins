// The tags over the figures, shared by the 3D board (board3d.js) and the flat one (board2d.js).

import { AREAS } from "../rules.js";
import { writeCentred } from "../view/ink.js";
import { hexCentre, hexDistance } from "./geometry.js";

export function makeLabel(parent, kind, info) {
    const el = document.createElement("div");
    el.className = "board3d-label " + kind;
    if (info) el.style.setProperty("--dwarf", info.colour);
    parent.appendChild(el);
    el.hidden = true;
    return el;
}

/**
 * Writes a figure's label: the dwarf's letter, the health or wounds left, and a damage chip
 * per incoming hit (red, or struck through once blocked). The board updates on every hover,
 * so a label is only rewritten when its content changes: each rewrite restyles the page.
 */
export function fillLabel(label, { letter, text, title, threats }) {
    const key = JSON.stringify([letter, text, title, threats]);
    if (label.dataset.key === key) return;
    label.dataset.key = key;
    label.replaceChildren();
    if (letter) {
        const name = document.createElement("b");
        label.append(name);
        writeCentred(name, letter);
    }
    const value = document.createElement("span");
    value.textContent = text;
    label.append(value);
    for (const h of threats) {
        const chip = document.createElement("span");
        chip.className = "threat" + (h.blocked ? " blocked" : "");
        chip.textContent = "-" + h.dmg;
        label.append(chip);
    }
    label.title = title;
}

/**
 * Adds a word or number that rises from `figure` and fades, e.g. "-2" or "Blocked", to the `pops` that show now.
 * Several over one figure stand one above the other. Its styles move the inner element: the board places the outer one.
 */
export function addPop(parent, pops, figure, text, kind) {
    const el = document.createElement("div");
    el.className = "pop";
    const word = document.createElement("div");
    word.className = "pop-text " + kind;
    word.textContent = text;
    const taken = pops.filter((p) => p.figure === figure).map((p) => p.row);
    let row = 0;
    while (taken.includes(row)) row++;
    word.style.setProperty("--row", row);
    el.append(word);
    parent.append(el);
    const pop = { el, figure, row };
    pops.push(pop);
    return pop;
}
/** The word that rises from the dragon with each of its wounds, which go to `areas`: "-2 Armour" with the first one there, and "" with the others. */
export const woundWords = (areas) => areas.map((area, n) => (areas.indexOf(area) === n ? `-${areas.filter((other) => other === area).length} ${AREAS[area].name}` : ""));
/** Takes a word away again. */
export function removePop(pops, pop) {
    pop.el.remove();
    pops.splice(pops.indexOf(pop), 1);
}

/** How tall a tag is, with a little air. */
const TAG_HEIGHT = 26;

/** How far beside a figure's foot its tag stands clear of him, as a share of how high it is held. */
const ASIDE = 0.55;
/** How far past the middle of the board, in px, a figure has to be before his tag changes sides: a shake of the camera stays within that. */
const ACROSS = 24;
/** From which share of its height on a tag that has come down stands wholly beside its figure. */
const LOWERED = 0.4;
/** How far a tag beside its figure reaches at most, in px: the health and two hits. */
const TAG_WIDTH = 70;
/** How far across the screen a figure on the next hex has to stand, in units, to be in the way of a tag beside this one. */
const IN_THE_WAY = 0.9;
const FROM_THE_FRONT = { x: 1, z: 0 };

/**
 * Notes on every label where others stand right beside its figure, for tagTransform. `figures` are { label, hex, isTall },
 * with no hex ([q, r]) for one without a tag. The tag of a tall one hangs in front of whoever stands behind it.
 */
export function noteNeighbours(figures) {
    for (const { label, hex, isTall } of figures) {
        label.isTall = !!isTall;
        label.neighbours = figures
            .filter((other) => hex && other.hex && hexDistance(other.hex[0] - hex[0], other.hex[1] - hex[1]) === 1)
            .map((other) => hexCentre(other.hex[0] - hex[0], other.hex[1] - hex[1]));
    }
}
/** Whether somebody stands next to the figure on that `side` of it, 1 or -1, as the screen shows it. */
const isTaken = (label, side, right) => !!label.neighbours?.some(({ x, z }) => side * (x * right.x + z * right.z) > IN_THE_WAY);
/** Whether the tag over a tall figure would cover one who stands straight behind it, as the screen shows them. */
const hidesSomebody = (label, right) => !!label.isTall && label.neighbours.some(({ x, z }) => Math.abs(x * right.x + z * right.z) < IN_THE_WAY && x * right.z - z * right.x > IN_THE_WAY);

/**
 * The CSS transform that holds a tag over the point `x` across the screen, its lower edge `y` down it. A figure on
 * the farthest hex, whose `foot` is that far down, would wear it behind the ledgers: there it comes down to the `top`
 * of the board's area (see areas.js), but never below his foot. Then it would hide him, so the lower it comes, the
 * further it goes aside, away from the `middle` of the board, or towards it when somebody stands there (see
 * noteNeighbours; `right` is the way over the ground that goes right on the screen). A tag that would hide the one
 * behind goes aside too, but first towards the middle, where there is room; it starts from his foot, at `footX`, as a
 * tag can be held over his head instead, and hangs lower by its own height, as the tag of the one behind may have come
 * down to the same side. With somebody on both sides it stays over him: a tag that covers a figure
 * can be read, one under another tag can't. With `staysOver`, for a word that is gone soon, it does too. The side is kept
 * on the `label`: a figure on the middle hex would else change it with every shake.
 */
export function tagTransform(label, { x, y, foot, footX = x, top, middle, staysOver, right = FROM_THE_FRONT }) {
    if (!label.side || (x - middle) * label.side < -ACROSS) label.side = x < middle - ACROSS ? -1 : 1;
    const lowered = Math.max(y, Math.min(foot, top + TAG_HEIGHT));
    const height = foot - y;
    const isHiding = !staysOver && hidesSomebody(label, right);
    const share = staysOver ? 0 : isHiding ? 1 : lowered === y ? 0 : Math.min(1, (lowered - y) / (LOWERED * height));
    const hasRoom = (side) => {
        const end = footX + side * (ASIDE * height + TAG_WIDTH);
        return !isTaken(label, side, right) && (!isHiding || (end > 0 && end < 2 * middle));
    };
    const first = isHiding ? -label.side : label.side;
    const side = !share || hasRoom(first) ? first : hasRoom(-first) ? -first : 0;
    const aside = share * side;
    const isBeside = isHiding && side !== 0;
    const from = isBeside ? footX : x;
    const down = isBeside ? Math.max(lowered, Math.min(foot, y + TAG_HEIGHT)) : lowered;
    return `translate(${(from + aside * ASIDE * height).toFixed(1)}px, ${down.toFixed(1)}px) translate(${(50 * aside - 50).toFixed(1)}%, -100%)`;
}

/** How high the tag of the figure on hex (q, r) of a board's `view` is held, given how high the `dragon` and the `dwarf`s wear theirs; 0 when nobody with a tag stands there. */
export function tagHeightOn(view, [q, r], dragon, dwarf) {
    const isHere = (pos) => !!pos && pos[0] === q && pos[1] === r;
    if (isHere(view?.dragon?.pos)) return dragon;
    return view?.dwarves.some((d) => d.alive && isHere(d.pos)) ? dwarf : 0;
}

/** The hexes of a board's `view` that glow as picked: where the picked dwarves stand, and where those go whose move is picked. */
export const pickedPlaces = ({ dwarves, pickedDwarves = [] }) => dwarves.flatMap(({ pos, preview, leaves }, i) => (leaves ? [preview] : pos && pickedDwarves.includes(i) ? [pos] : []));

/** Shows or hides an element, touching the DOM only when that changes. */
export function setHidden(el, hidden) {
    if (el.hidden !== hidden) el.hidden = hidden;
}

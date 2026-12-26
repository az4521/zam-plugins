// What the board says to a tap that does nothing: a short tag over the hex, which turns red for a moment. Both
// boards show it with this; the full sentence stands in the rail (see explain in ui/choices.js).

import { lessMotion } from "../motion.js";

/** How high over the middle of an empty hex the tag is held, in units: it leaves the hex free. */
export const OVER_HEX = 1.6;
/** How tall the tag is, and how tall a figure's own, each with a little air, in px. */
const HEIGHT = 30;
const OWN_TAG = 26;
/** At most so far from the middle of the hex the tag stands, in px, also when the player has come close: he looks there. */
const FARTHEST = 110;
/** Seconds the answer stays. Its styles (.board-answer) fade the tag out by then. */
const LASTS = 2;
/** Seconds until the red is at its height, until the flash has sunk to its glow, and until that fades and is gone. */
const FLASH = { up: 0.06, down: 0.32, fades: 1.6, gone: LASTS };
/** How strong that glow is, and for less motion all of it. */
const GLOW = 0.6;
/** For less motion the hex turns red as slowly as this, in seconds. */
const CALM_UP = 0.25;

/** How red the hex is `t` seconds after the tap, from 0 to 1. */
export function redness(t, isCalm) {
    const { up, down, fades, gone } = FLASH;
    if (t >= gone) return 0;
    if (t >= fades) return (GLOW * (gone - t)) / (gone - fades);
    if (isCalm) return GLOW * Math.min(1, t / CALM_UP);
    if (t < up) return t / up;
    return t < down ? 1 - ((1 - GLOW) * (t - up)) / (down - up) : GLOW;
}

/* ---- where the tag stands ------------------------------------------------------------------------ */

/** How far aside the tag may stand over its hex, as a share of its width, the best first. */
const ASIDES = [0, 0.25, -0.25, 0.5, -0.5, 0.7, -0.7];

/**
 * The box of a tag of `width` px, so far `aside`, in px of the screen. `anchor` is the hex: its middle is at (`x`, `foot`), the
 * tag over it `rise` further up, and the tag of the figure on it `tagRise` (0 for an empty hex).
 */
export function boxAt(aside, width, { x, foot, rise, tagRise }, { board }) {
    const left = Math.max(board.left, Math.min(board.right - width, x - width / 2 + aside * width));
    // on a figure's own tag, or on the largest screens under that of the dragon
    const onTag = tagRise + OWN_TAG <= FARTHEST ? tagRise + OWN_TAG : tagRise - HEIGHT;
    const bottom = Math.max(board.top + HEIGHT, foot - Math.min(FARTHEST, tagRise ? onTag : rise));
    return { left, top: bottom - HEIGHT, right: left + width, bottom };
}
/** How many times worse it is to hide a pixel of a figure's own tag, with his health, than one of the hex that the answer is about. */
const TAG_COUNTS = 4;
/** How many px two boxes share. */
const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** How far aside a tag covers least of the hex it is about and of the boxes `labels`, the figures' own tags, and slides under no part of the interface. */
export function asideFor(width, anchor, areas, labels) {
    const { x, foot, rise } = anchor;
    const hex = { left: x - rise, top: foot - rise, right: x + rise, bottom: foot + rise };
    const isHidden = (box) => [areas.actions, areas.handCount, areas.deck].some((corner) => overlap(box, corner));
    let best = 0;
    let least = Infinity;
    for (const aside of ASIDES) {
        const box = boxAt(aside, width, anchor, areas);
        const covered = isHidden(box) ? Infinity : labels.reduce((sum, label) => sum + TAG_COUNTS * overlap(box, label), overlap(box, hex));
        if (covered < least) [best, least] = [aside, covered];
    }
    return best;
}

/* ---- the answer ------------------------------------------------------------------------------------ */

export class TapAnswer {
    /** `parent` is the layer with the figures' tags. */
    constructor(parent) {
        this.parent = parent;
        this.el = null;
        /** The tapped hex ([q, r]) and its middle on the ground, while there is an answer. */
        this.hex = this.at = null;
        this.isWrong = false;
        /** How high the tag of the figure on the hex is held, in units; 0 for an empty hex. */
        this.tagHeight = 0;
        this.t = 0;
        this.width = 0;
        /** How far aside the tag stands (see asideFor), which it keeps while the camera turns. */
        this.aside = null;
    }

    /**
     * Shows `text` over the hex whose middle is `at`. `tagHeight` is how high the figure on it wears its own tag, in units,
     * or 0 for an empty one. Without `isWrong` it only asks something, and the hex does not turn red.
     */
    show(hex, at, text, isWrong, tagHeight) {
        this.clear();
        const el = document.createElement("div");
        el.className = "board-answer" + (isWrong ? "" : " asks");
        // for look.mjs taps
        el.setAttribute("data-answer", "");
        // the sentence in the rail is read out
        el.setAttribute("aria-hidden", "true");
        const tag = document.createElement("span");
        // numbers in figures that nobody takes for letters (.num in style/base.css)
        for (const part of text.split(/(\d+)/)) {
            const el = document.createElement("span");
            if (/\d/.test(part)) el.className = "num";
            el.textContent = part;
            tag.append(el);
        }
        el.append(tag);
        this.parent.append(el);
        Object.assign(this, { el, hex, at, isWrong, tagHeight, t: 0, width: el.offsetWidth, aside: null });
    }

    clear() {
        this.el?.remove();
        this.el = this.hex = this.at = null;
    }

    step(dt) {
        if (!this.el) return;
        this.t += dt;
        if (this.t >= LASTS) this.clear();
    }

    /** How red the hex is now, from 0 to 1. */
    get glow() {
        return this.el && this.isWrong ? redness(this.t, lessMotion()) : 0;
    }

    /** Holds the tag at its hex, `anchor` (see boxAt), clear of what stands around: the areas of the screen (areas.js) and the figures' own tags. */
    place(anchor, areas) {
        this.aside ??= asideFor(this.width, anchor, areas, [...this.parent.querySelectorAll(".board3d-label:not([hidden])")].map((label) => label.getBoundingClientRect()));
        const { left, bottom } = boxAt(this.aside, this.width, anchor, areas);
        const transform = `translate(${left.toFixed(1)}px, ${bottom.toFixed(1)}px) translateY(-100%)`;
        if (this.el.placedAt === transform) return;
        this.el.placedAt = transform;
        this.el.style.transform = transform;
    }
}

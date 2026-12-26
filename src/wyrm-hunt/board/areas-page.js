// Puts the areas of the screen (areas.js) into the page, for the styles: the shape as the root's `data-shape`,
// a card's width as `--cw` (with `data-cards` "small" or "large"), `data-bar` "low" where the
// top bar is less than a finger high, and each area as a variable that is a value for `inset`, e.g. `--rail`.

import { FINGER, areasOf } from "./areas.js";

/** Below this width a card's texts are too small to read at the card's own scale. */
const SMALL_CARD = 120;
const INSET_NAMES = ["top", "right", "bottom", "left"];

/** What the system covers at the screen's edges: `--safe-top` and so on, from style/base.css. Nothing on a page without those styles. */
function safeInsets() {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(INSET_NAMES.map((name) => [name, parseFloat(style.getPropertyValue("--safe-" + name)) || 0]));
}

/** The areas of a screen of w by h pixels, clear of what the system covers. */
export const areasNow = (w, h) => areasOf(w, h, safeInsets());

/** Sets the variables for the window as it is. */
function applyAreas() {
    const [w, h] = [window.innerWidth, window.innerHeight];
    const layout = areasNow(w, h);
    const root = document.documentElement;
    root.dataset.shape = layout.shape;
    root.dataset.cards = layout.cardWidth < SMALL_CARD ? "small" : "large";
    root.style.setProperty("--cw", layout.cardWidth + "px");
    // the round buttons fill the top bar, and take taps a little beyond a low one
    const barHeight = layout.areas.topbar.bottom - layout.areas.topbar.top;
    root.style.setProperty("--topbar-height", barHeight + "px");
    root.style.setProperty("--topbar-reach", Math.max(0, (FINGER - barHeight) / 2) + "px");
    root.dataset.bar = barHeight < FINGER ? "low" : "full";
    for (const [name, { left, top, right, bottom }] of Object.entries(layout.areas)) {
        const variable = "--" + name.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
        root.style.setProperty(variable, [top, w - right, h - bottom, left].map((x) => x.toFixed(1) + "px").join(" "));
    }
}

/**
 * Keeps the variables up to date with the window. Call it before anything else listens for "resize": the others then
 * find them set. `app` is the element that style/base.css pads with the system's insets, so its size tells when they change.
 */
export function keepAreas(app) {
    applyAreas();
    window.addEventListener("resize", applyAreas);
    let before = JSON.stringify(safeInsets());
    new ResizeObserver(() => {
        const now = JSON.stringify(safeInsets());
        if (now === before) return;
        before = now;
        // a bar of the system came or went: the window may be as large as before, and yet everything has to move
        window.dispatchEvent(new Event("resize"));
    }).observe(app, { box: "border-box" });
}

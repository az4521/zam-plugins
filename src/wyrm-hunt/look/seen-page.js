// What the player sees and can tap at a point of the built widget's page. Shared by reach-page.js and taps-page.js,
// which run in that page.

/** What the parts of the interface are called, the inner ones first. An element that is in none of them goes by its class. */
const PARTS = [
    [".ending .band", "result band"],
    [".ending", "result"],
    [".choice", "option square"],
    [".wound-choice", "wound choice"],
    [".notice", "notice"],
    [".prompt", "prompt"],
    [".lesson", "tip"],
    [".hit", "attack slip"],
    [".btn.fury", "Fury button"],
    [".rail .btn", "rail button"],
    [".card", "hand card"],
    [".ledger.dragon", "dragon ledger"],
    [".ledger.dwarves", "dwarf ledger"],
    [".fuse", "hunt timer"],
    [".player-tag", "name tag"],
    [".token-btn", "round button"],
    [".deck", "deck"],
    [".hand-count", "hand count"],
    [".actions", "action orbs"],
    [".log", "move log"],
    [".rail", "rail box"],
    [".turn-band", "turn band"],
];
/** Boxes that only hold others, as long as they have no background. */
const BOXES = "#app, .game, .rail, .words, .ledgers, .hand, .pile, .leaving, .hits, .buttons, .choices, .ending, .topbar, .tools, .tool-list, .players, .log";

/** Below this opacity a part does not hide what is under it, and can't be read. */
const FAINT = 0.15;

export const nameOf = (el) => PARTS.find(([selector]) => el.closest(selector))?.[1] ?? "." + (el.getAttribute("class") || el.tagName.toLowerCase());
export const isOnScreen = ([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
/** Whether `el` belongs to the board, or is the page behind it. */
export const isBoard = (el) => !el || document.getElementById("stage").contains(el) || el === document.body || el === document.documentElement;

/** What takes a tap at a point instead of the board, or "". */
export function tapTaker(point) {
    if (!isOnScreen(point)) return "off screen";
    const el = document.elementFromPoint(...point);
    return isBoard(el) ? "" : nameOf(el);
}

/** The points of a grid of `step` pixels in a box. */
export function gridIn({ left, top, right, bottom }, step) {
    const points = [];
    for (let y = top + step / 2; y < bottom; y += step) for (let x = left + step / 2; x < right; x += step) points.push([x, y]);
    return points;
}

/** Runs `measure` while everything that shows is found at a point, also what lets taps through. */
export function withEverythingSolid(measure) {
    const style = document.createElement("style");
    style.textContent = "#app *, #stage *, [data-answer], [data-answer] * { pointer-events: auto !important; }";
    document.head.append(style);
    try {
        return measure();
    } finally {
        style.remove();
    }
}

/** A test whether an element is nearly transparent, with all it is in. */
export function faintTest() {
    const opacities = new Map([[null, 1]]);
    const opacityOf = (el) => {
        if (!opacities.has(el)) opacities.set(el, opacityOf(el.parentElement) * Number(getComputedStyle(el).opacity));
        return opacities.get(el);
    };
    return (el) => opacityOf(el) < FAINT;
}

/** Whether a box only holds others: neither it nor what CSS draws before or after its content has a background. */
function isEmptyBox(el) {
    if (!el.matches(BOXES)) return false;
    return ["", "::before", "::after"].every((part) => {
        const { content, opacity, backgroundColor, backgroundImage } = getComputedStyle(el, part || null);
        if (part && (content === "none" || content === "normal" || opacity < FAINT)) return true;
        return backgroundImage === "none" && /^(transparent|rgba\(.*, 0\))$/.test(backgroundColor);
    });
}

/** The topmost element the player sees at a point, the board's canvas included. Needs withEverythingSolid. */
export const seenAt = (point, isFaint) => document.elementsFromPoint(...point).find((el) => isBoard(el) || (!isEmptyBox(el) && !isFaint(el)));

/** A test whether a point lies within every box around `el` that cuts off what sticks out of it. */
function uncutTest(el) {
    const cuts = [];
    for (let at = el.parentElement; at; at = at.parentElement) if (getComputedStyle(at).overflow !== "visible") cuts.push(at.getBoundingClientRect());
    return ([x, y]) => cuts.every(({ left, top, right, bottom }) => x >= left && x <= right && y >= top && y <= bottom);
}

/** The share of `el` that the player sees, of its whole box. Needs withEverythingSolid. */
export function seenShare(el, isFaint) {
    if (isFaint(el) || getComputedStyle(el).visibility === "hidden") return 0;
    const points = gridIn(el.getBoundingClientRect(), 4);
    const isUncut = uncutTest(el);
    const isSeen = (point) => {
        const top = isOnScreen(point) && isUncut(point) && seenAt(point, isFaint);
        // past its torn or round edge shows what it lies in
        return top && (el.contains(top) || (top.contains(el) && !isBoard(top)));
    };
    return points.length ? points.filter(isSeen).length / points.length : 0;
}

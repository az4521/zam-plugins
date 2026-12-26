// The part of look.mjs reach that runs in the built widget's page: what lies over the hexes, the figures and the
// buttons of the board and the interface as they stand, and how large they are. Everything is measured by asking
// the page what is at a point (elementFromPoint), over a grid of points.
import { Vector3 } from "three";
import { SQRT3, hexCentre } from "../board/geometry.js";
import { ALL_HEXES } from "../rules.js";
import { faintTest, gridIn, isBoard, isOnScreen, nameOf, seenAt, seenShare, tapTaker, withEverythingSolid } from "./seen-page.js";

const NAMES = ["Archer", "Warden", "Netter"];

/** What the player has to see at any time: the timer's number and its hourglass, the actions left, the cards in the hand and the deck, and the wounds. */
const READOUTS = { "the timer's number": ".fuse .count", "the timer's hourglass": ".fuse .end", "the action orbs": ".actions .orb", "the hand count": ".hand-count", "the deck's count": ".deck .count-tag", "the rows of the ledgers": ".ledger .lrow" };
/** Every word in the rail: what it says, and what is written on the slips of an attack. */
const WORDS = ".rail :is(.prompt, .notice, .lesson, .name, .call, .stamp, .by)";

/* ---- areas on the screen ------------------------------------------------------------------------- */

const boxOf = (points) => {
    const [xs, ys] = [0, 1].map((k) => points.map((p) => p[k]));
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
};
/** Twice the area of the triangle a, b, c: its sign says on which side of a line c lies. */
const turnOf = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function isInside(point, polygon) {
    const sides = polygon.map((a, i) => Math.sign(turnOf(a, polygon[(i + 1) % polygon.length], point)));
    return !(sides.includes(1) && sides.includes(-1));
}

/** The outline around `points`. */
function hullOf(points) {
    const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list) => {
        const line = [];
        for (const p of list) {
            while (line.length > 1 && turnOf(line.at(-2), line.at(-1), p) <= 0) line.pop();
            line.push(p);
        }
        return line.slice(0, -1);
    };
    return [...half(sorted), ...half(sorted.toReversed())];
}

function gridInside(polygon) {
    const box = boxOf(polygon);
    const step = Math.max(3, Math.min(6, (box.bottom - box.top) / 9));
    return gridIn(box, step).filter((p) => isInside(p, polygon));
}

/** A function from a point of the board to the screen, for either board. */
function projection(board) {
    const { left, top, width, height } = board.rect;
    if (board.toScreen)
        return (x, y, z) => {
            const at = board.toScreen(x, y, z);
            return [left + at.x, top + at.y];
        };
    board.camera.updateMatrixWorld();
    return (x, y, z) => {
        const at = new Vector3(x, y, z).project(board.camera);
        return [left + ((at.x + 1) / 2) * width, top + ((1 - at.y) / 2) * height];
    };
}

function hexOutline(q, r, project) {
    const { x, z } = hexCentre(q, r);
    return Array.from({ length: 6 }, (_, k) => project(x + Math.cos((k * Math.PI) / 3), 0, z + Math.sin((k * Math.PI) / 3)));
}

/** Points all over the area in which a tap finds `figure` of the 3D board: its "pick" body. */
function pointsOnSolid({ figure }, project) {
    const body = figure.visible && figure.getObjectByName("pick");
    if (!body) return [];
    body.updateWorldMatrix(true, false);
    const corners = body.geometry.attributes.position;
    const at = Array.from({ length: corners.count }, (_, i) => new Vector3().fromBufferAttribute(corners, i).applyMatrix4(body.matrixWorld));
    return gridInside(hullOf(at.map(({ x, y, z }) => project(x, y, z))));
}

/** The same for the flat board, which only knows the area in its hexAt(): a board with this one figure says where it is. */
function pointsOnFlat(board, figure, project) {
    if (!figure.visible || !figure.at) return [];
    const FOUND = [];
    const marked = { ...figure, hex: FOUND };
    const alone = Object.create(board, {
        figures: { value: () => [marked] },
        dragon: { value: figure === board.dragon ? marked : board.dragon },
        view: { value: { ...board.view, targetHexes: [], targetDwarves: [], pickableHexes: [], threats: [], dragonRing: null } },
    });
    const { x, z } = figure.at;
    const around = boxOf([project(x - 2, 0, z), project(x + 2, 0, z), project(x, 0, z + 2), project(x, 3, z)]);
    return gridIn(around, 4).filter((p) => alone.hexAt(...p) === FOUND);
}

function figuresOf(board, project) {
    const points = (figure) => (board.toScreen ? pointsOnFlat(board, figure, project) : pointsOnSolid(figure, project));
    const { dragon, dwarves } = board.view;
    const all = [["dragon", board.dragon, dragon], ...board.dwarves.map((figure, i) => [NAMES[i], figure, dwarves[i]])];
    const shown = all.filter(([, , state]) => state?.pos).map(([name, figure, state]) => ({ name, hex: state.pos, points: points(figure) }));
    for (const { name, points } of shown) if (!points.length) throw new Error(`the ${name} stands on the board, but no tap finds him`);
    return shown;
}

/** Which share of `points` something covers, and which share each part of the interface: `coverAt` names it, or "". */
function coverOf(points, coverAt) {
    const by = {};
    for (const point of points) {
        const name = coverAt(point);
        if (name) by[name] = (by[name] || 0) + 1 / points.length;
    }
    return { share: Object.values(by).reduce((sum, x) => sum + x, 0), by };
}

/* ---- buttons ------------------------------------------------------------------------------------- */

const kindOf = (el) => {
    if (el.matches(".card-press")) return "card";
    if (el.matches(".token-btn")) return "round button";
    if (el.matches(".wound-row")) return "wound row";
    if (el.matches(".btn")) return el.matches(".fury") ? "Fury button" : "button";
    return nameOf(el);
};

/**
 * A test whether a point lies in the shape of `el`: its box as it is turned and scaled on the screen, less its round
 * corners. What a box around it cuts off is part of the shape.
 */
function shapeOf(el) {
    const turned = new DOMMatrix();
    for (let at = el; at; at = at.parentElement) {
        const { transform, rotate, scale } = getComputedStyle(at);
        const own = new DOMMatrix();
        if (rotate !== "none") own.rotateSelf(parseFloat(rotate));
        if (scale !== "none") own.scaleSelf(...scale.split(" ").map(Number));
        if (transform !== "none") own.multiplySelf(new DOMMatrix(transform));
        turned.preMultiplySelf(own);
    }
    const { a, b, c, d } = turned.inverse();
    const { left, top, width, height } = el.getBoundingClientRect();
    const [halfWidth, halfHeight] = [el.offsetWidth / 2, el.offsetHeight / 2];
    const { borderTopLeftRadius } = getComputedStyle(el);
    const share = borderTopLeftRadius.endsWith("%") ? (parseFloat(borderTopLeftRadius) / 100) * 2 * Math.min(halfWidth, halfHeight) : parseFloat(borderTopLeftRadius);
    const radius = Math.min(share || 0, halfWidth, halfHeight);
    return ([x, y]) => {
        const [dx, dy] = [x - left - width / 2, y - top - height / 2];
        const [across, down] = [Math.abs(a * dx + c * dy), Math.abs(b * dx + d * dy)];
        if (across > halfWidth || down > halfHeight) return false;
        return Math.hypot(Math.max(0, across - halfWidth + radius), Math.max(0, down - halfHeight + radius)) <= radius || radius === 0;
    };
}

/** A button's size, and how much of its shape a tap finds: the free share, and of a card its widest free strip. */
function measureButton(el) {
    const box = el.getBoundingClientRect();
    const card = el.closest(".hand .card");
    // a card is found by all of its picture, but not by the options that rise from it
    const isIt = (hit) => hit && (el.contains(hit) || (card && el.matches(".card-press") && card.contains(hit) && !hit.closest(".choice")));
    const isInShape = shapeOf(el);
    const [columns, rows] = [24, 9];
    let free = 0;
    let all = 0;
    let widest = 0;
    for (let j = 0; j < rows; j++) {
        let run = 0;
        for (let i = 0; i < columns; i++) {
            const point = [box.left + ((i + 0.5) / columns) * box.width, box.top + ((j + 0.5) / rows) * box.height];
            const isFree = isOnScreen(point) && isIt(document.elementFromPoint(...point));
            all += isFree || isInShape(point);
            free += isFree;
            run = isFree ? run + 1 : 0;
            widest = Math.max(widest, run);
        }
    }
    const name = (el.innerText.trim().replace(/\s+/g, " ") || el.title || el.getAttribute("aria-label") || "").slice(0, 24);
    return { kind: kindOf(el), name, width: Math.round(box.width), height: Math.round(box.height), free: all ? free / all : 0, strip: Math.round((widest / columns) * box.width) };
}

/** A test whether hex `hex` takes a tap now. */
function pickableTest({ view }) {
    const { whyNot, opened } = window.wyrm;
    if (whyNot) return (hex) => whyNot({ type: "tap", q: hex[0], r: hex[1] }) === null;
    if (opened) throw new Error("window.wyrm.whyNot is gone: reach can't tell what takes a tap");
    // builds up to 1.24: what is lit
    const lit = new Set([...view.targetHexes, ...view.targetDwarves.map((i) => view.dwarves[i].pos)].map(String));
    return (hex) => lit.has(String(hex));
}

/** What `window.reach()` finds in the page as it stands; `controls` are the CONTROLS of jig.mjs, of which it counts those that show. */
window.reach = (controls) => {
    const board = window.wyrmBoard;
    const project = projection(board);
    const takesTap = pickableTest(board);
    const isPickable = (hex) => !!hex && takesTap(hex);
    const isFaint = faintTest();

    const hexes = ALL_HEXES.map(([q, r]) => {
        const outline = hexOutline(q, r, project);
        return { hex: [q, r], outline, points: gridInside(outline) };
    });
    const figures = figuresOf(board, project);
    const places = [...hexes, ...figures];
    const taps = places.map(({ points }) => coverOf(points, tapTaker));
    // the share of a target on which a tap picks it, and not a figure that stands in front of it
    const own = hexes.map(({ hex, points }) => (isPickable(hex) ? points.filter((p) => !tapTaker(p) && board.hexAt(...p)?.join() === hex.join()).length / points.length : undefined));

    const isUsable = (el) => {
        const { width, height } = el.getBoundingClientRect();
        return width > 0 && height > 0 && getComputedStyle(el).visibility !== "hidden" && !isFaint(el);
    };
    const app = document.getElementById("app");
    const buttons = [...app.querySelectorAll("button:not(:disabled)")].filter(isUsable).map(measureButton);
    const textOf = (el) => el.textContent.trim().replace(/\s+/g, " ");
    const countOf = ({ selector, text = "" }) => [...app.querySelectorAll(selector)].filter((el) => isUsable(el) && textOf(el).startsWith(text)).length;

    const { eyes, readouts, words } = withEverythingSolid(() => {
        const coverAt = (point) => {
            if (!isOnScreen(point)) return "off screen";
            const el = seenAt(point, isFaint);
            return isBoard(el) ? "" : nameOf(el);
        };
        const freeShares = (selector) => [...document.querySelectorAll(selector)].filter(isUsable).map((el) => seenShare(el, isFaint));
        return {
            eyes: places.map(({ points }) => coverOf(points, coverAt)),
            // null: it is not there at all
            readouts: Object.entries(READOUTS).map(([name, selector]) => {
                const shares = freeShares(selector);
                return { name, free: shares.length ? Math.min(...shares) : null };
            }),
            words: Math.min(1, ...freeShares(WORDS)),
        };
    });

    const describe = (place, i) => ({ takesTap: isPickable(place.hex), tap: taps[i], eye: eyes[i] });
    const sizeOf = ({ left, top, right, bottom }) => [right - left, bottom - top];
    const hexSizes = hexes.map(({ outline }) => sizeOf(boxOf(outline)));
    return {
        state: window.wyrm.turnState(),
        board: sizeOf(boxOf(hexes.flatMap(({ outline }) => outline))).map(Math.round),
        smallestHex: [0, 1].map((k) => Math.min(...hexSizes.map((size) => size[k]))),
        hexes: hexes.map((place, i) => ({ hex: place.hex, ...describe(place, i), own: own[i] })),
        figures: figures.map((place, i) => ({ name: place.name, ...describe(place, hexes.length + i) })),
        buttons,
        controls: Object.fromEntries(Object.entries(controls).map(([kind, control]) => [kind, countOf(control)])),
        readouts,
        words,
    };
};

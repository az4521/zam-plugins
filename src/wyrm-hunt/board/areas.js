// The one geometry of the game screen: which part of the screen belongs to the board, and which to each part of
// the interface. The boards fit themselves into it (see layout.js), the hand lies in it (view/handLayout.js), and
// the styles read it as variables (areas-page.js). No two areas overlap, and the board's is the same in every
// moment of a game, so what stands in its area covers no hex and never moves the board. The wound choice and the
// result of a game take the hand's.
//
// The shape follows the screen's proportions:
//   wide     full ledgers in the upper corners, the rail under the dwarves' one, the hand between orbs and deck
//   square   half a window of Zam: small ledgers side by side, the board between two columns
//   tall     a phone: small ledgers, the rail as a strip under them, the board across the whole width
//   short    a phone on its side. The board does not fit above the hand, so the hand makes way for it while the
//            player picks a hex. This is the one shape in which cards lie over hexes at other times
//
// All lengths are CSS pixels. An area is a box { left, top, right, bottom }.

/** The gap between the board and what lies above, below and beside it. */
const GAP = 6;
export const CARD_HEIGHT = 1.4; // of its width
/** How much of the screen's width stays free on either side of a board that has no columns beside it. */
const BOARD_MARGIN = 0.015;

/** How much of the screen's height stays free above the board, for the head of a figure on the farthest hex: what stands there must not take its taps. */
const HEAD_ROOM = 0.024;

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const clamp = (least, x, most) => Math.min(most, Math.max(least, x));

export function shapeOf(w, h) {
    if (w / h < 0.8) return "tall";
    if (w / h < 1.4) return "square";
    if (h <= 480) return "short";
    // the full ledgers need more room than a small window has between them
    return w < 900 ? "square" : "wide";
}

/**
 * The areas of a screen of w by h pixels, of which the system covers `insets` at the edges (a notch, the home bar).
 * Returns the `shape`, the `cardWidth`, and an `areas` box for each part of the screen. Both sides give up as
 * much as the wider inset, so the board stands in the middle.
 *
 * In a tall screen the board's area reaches down between the corners: the action orbs, the deck and the hand count
 * lie in it, clear of every hex, and so does the button that brings a slid view back (`recentre`), which shows only
 * then. No other two areas overlap, except on a short screen (see above).
 */
export function areasOf(w, h, insets = NO_INSETS) {
    const side = Math.max(insets.left, insets.right);
    const width = w - 2 * side;
    const height = h - insets.top - insets.bottom;
    const shape = shapeOf(width, height);
    const { cardWidth, ...boxes } = LAYOUTS[shape](width, height);
    const move = ({ left, top, right, bottom }) => ({ left: left + side, top: top + insets.top, right: right + side, bottom: bottom + insets.top });
    return { shape, cardWidth, areas: Object.fromEntries(Object.entries(boxes).map(([name, box]) => [name, move(box)])) };
}

const box = (left, top, right, bottom) => ({ left, top, right, bottom });

const LAYOUTS = { wide, square, tall, short };

/** The least a finger finds, across and down. */
export const FINGER = 44;

const LEDGER_WIDTH = 268;
const EDGE = 12;
const WIDE_TOPBAR_BOTTOM = 54;
/** The orbs in the lower left corner of a wide screen, with Fury beside them: their right end, and their height with a third orb. */
const WIDE_ORBS = { right: 200, height: 92 };

function wide(w, h) {
    const cardWidth = clamp(92, Math.min(0.17 * w, 0.19 * h), 156);
    const handTop = h - (cardWidth * CARD_HEIGHT + 14);
    const column = EDGE + LEDGER_WIDTH + EDGE;
    const timerWidth = Math.min(500, w - 2 * column);
    const handWidth = Math.min(cardWidth * 7.2, w - 2 * (WIDE_ORBS.right + 8));

    const deckWidth = cardWidth * 0.72;
    // with the tab on its upper edge
    const deckTop = h - 18 - deckWidth * CARD_HEIGHT - 14;
    const countTop = deckTop - 32;
    // the button that brings the view back stands on the count
    const recentreTop = countTop - 2 - FINGER;
    return {
        cardWidth,
        topbar: box(EDGE, 10, w - EDGE, WIDE_TOPBAR_BOTTOM),
        timer: box((w - timerWidth) / 2, 72, (w + timerWidth) / 2, 110),
        // with room for the row of a netted dragon
        dragonLedger: box(EDGE, 62, EDGE + LEDGER_WIDTH, 281),
        dwarfLedger: box(w - EDGE - LEDGER_WIDTH, 62, w - EDGE, 222),
        rail: box(w - EDGE - LEDGER_WIDTH, 234, w - EDGE, recentreTop - GAP),
        log: box(14, 289, EDGE + LEDGER_WIDTH, handTop - 16),
        board: box(column, 116 + HEAD_ROOM * h, w - column, handTop - GAP),
        hand: box((w - handWidth) / 2, handTop, (w + handWidth) / 2, h - 14),
        actions: box(22, h - 22 - WIDE_ORBS.height, WIDE_ORBS.right, h - 22),
        recentre: box(w - 20 - FINGER, recentreTop, w - 20, recentreTop + FINGER),
        handCount: box(w - 20 - deckWidth, countTop, w - 20, deckTop - 5),
        deck: box(w - 20 - deckWidth, deckTop, w - 10, h - 10),
    };
}

/**
 * What the small screens have in common: the top bar, `barHeight` tall, the timer across the screen, and the small
 * ledgers side by side. The rest starts at `headBottom`.
 */
function smallHead(w, barHeight) {
    const barBottom = 6 + barHeight;
    const ledgerTop = barBottom + 36;
    const headBottom = ledgerTop + 84;
    return {
        headBottom,
        head: {
            topbar: box(EDGE, 6, w - EDGE, barBottom),
            timer: box(14, barBottom + 3, w - 14, barBottom + 34),
            dragonLedger: box(8, ledgerTop, w / 2 - 3, headBottom - 4),
            dwarfLedger: box(w / 2 + 3, ledgerTop, w - 8, headBottom - 4),
        },
    };
}

/** The corners above the hand of a small screen: the orbs with Fury on the left, the deck with the hand count beside it on the right. */
function smallCorners(w, handTop, deckWidth) {
    const deckLeft = w - 12 - deckWidth;
    return {
        actions: box(8, handTop - 54, 136, handTop - 4),
        handCount: box(w - 136, handTop - 32, deckLeft - 4, handTop - 4),
        deck: box(deckLeft, handTop - 4 - deckWidth * CARD_HEIGHT, w, handTop - 2),
    };
}

/** The button that brings a slid view back, above the deck of a small screen. */
const onDeck = ({ right, top }) => box(right - EDGE - FINGER, top - 8 - FINGER, right - EDGE, top - 8);

function square(w, h) {
    const cardWidth = clamp(84, Math.min(0.16 * w, 0.17 * h), 140);
    const handTop = h - (cardWidth * CARD_HEIGHT + 12);
    const column = Math.max(138, 0.18 * w);
    const corners = smallCorners(w, handTop, clamp(52, column - 84, 80));
    const recentre = onDeck(corners.deck);
    const { head, headBottom } = smallHead(w, 44);
    const top = headBottom + GAP;
    const boardTop = headBottom + HEAD_ROOM * h;
    return {
        cardWidth,
        ...head,
        // in the smallest window three hits and their buttons need all of its height
        rail: box(8, headBottom + 1, column - GAP, corners.actions.top - 3),
        log: box(w - column + GAP, top, w - 8, recentre.top - 8),
        board: box(column, boardTop, w - column, handTop - GAP),
        ...corners,
        recentre,
        hand: box(8, handTop, w - 8, h - 12),
    };
}

function tall(w, h) {
    const cardWidth = clamp(84, Math.min(0.26 * w, 0.132 * h), 140);
    const handTop = h - (cardWidth * CARD_HEIGHT + 10);
    const margin = BOARD_MARGIN * w;
    // on the smallest phones the hexes need every pixel of the height
    const isLow = h < 700;
    const { head, headBottom } = smallHead(w, isLow ? 36 : 44);
    // a line of text and a row of buttons
    const railBottom = headBottom + (isLow ? 56 : 60);
    const corners = smallCorners(w, handTop, 50);
    return {
        cardWidth,
        ...head,
        // the last move shows here too, while nothing is asked
        rail: box(8, headBottom, w - 8, railBottom),
        board: box(margin, railBottom + GAP, w - margin, handTop - GAP),
        ...corners,
        // it shows only once the player has slid the view, and may then cover a corner of a hex; a tap on it frees it again
        recentre: onDeck(corners.deck),
        hand: box(8, handTop, w - 8, h - 10),
    };
}

function short(w, h) {
    const cardWidth = clamp(92, 0.19 * h, 156);
    const handTop = h - (cardWidth * CARD_HEIGHT + 14);
    // on a small phone the ledgers leave the middle to the board
    const ledgerWidth = Math.min(LEDGER_WIDTH, w / 2 - 142);
    const column = EDGE + ledgerWidth;
    const timerWidth = Math.min(500, w - 2 * (column + EDGE));
    const handWidth = Math.min(cardWidth * 7.2, w * 0.74);
    const deckWidth = cardWidth * 0.72;
    const deckTop = h - 18 - deckWidth * CARD_HEIGHT - 14;
    // a picked card shows only its top while the hand makes way
    const pickedCardHeight = 46;
    return {
        cardWidth,
        topbar: box(EDGE, 10, w - EDGE, WIDE_TOPBAR_BOTTOM),
        timer: box((w - timerWidth) / 2, 62, (w + timerWidth) / 2, 100),
        dragonLedger: box(EDGE, 62, column, 281),
        dwarfLedger: box(w - column, 62, w - EDGE, 222),
        rail: box(w / 2 + 140, 226, w - 104, h - pickedCardHeight),
        log: box(14, 285, EDGE + 180, 309),
        board: box(column, 106, w - column, h - pickedCardHeight - GAP),
        hand: box((w - handWidth) / 2, handTop, (w + handWidth) / 2, h - 14),
        actions: box(22, h - 22 - WIDE_ORBS.height, WIDE_ORBS.right, h - 22),
        recentre: box(w - 20 - FINGER, deckTop - 40 - FINGER, w - 20, deckTop - 40),
        handCount: box(w - 20 - deckWidth, deckTop - 32, w - 20, deckTop - 5),
        deck: box(w - 20 - deckWidth, deckTop, w - 10, h - 10),
    };
}

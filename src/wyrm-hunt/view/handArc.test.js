import { describe, expect, it } from "vitest";
import { CARD_HEIGHT, areasOf } from "../board/areas.js";
import { SIZES } from "../jig.mjs";
import { RAISED_SIZE, arcPlaces, needsWheel, spacingOf } from "./handArc.js";
import { reachOf } from "./handLayout.js";

const COUNTS = [1, 2, 3, 4, 5, 6, 7, 8];
/** Two squares between the served sizes, one of them with small cards for its width. */
const SCREENS = [...SIZES.map((size) => size.split("x").map(Number)), [660, 820], [860, 640]];
const SQUARES = SCREENS.filter(([w, h]) => areasOf(w, h).shape === "square");

/** The hand of `n` cards on a screen of w by h: the card's width, the spacing, and the middle of the hand. */
function handOf(n, w, h) {
    const { shape, cardWidth, areas } = areasOf(w, h);
    const { left, right } = areas.hand;
    return { cardWidth, isWheel: shape === "tall" && needsWheel(n, cardWidth, right - left), spacing: spacingOf(n, cardWidth, right - left, reachOf(shape, w)), middle: (left + right) / 2 };
}
/** The places of `n` cards; card `raised` is under the pointer, and `marked` is to be thrown away. */
function placesOf(n, w, h, { raised = -1, marked = -1 } = {}) {
    const { cardWidth, spacing } = handOf(n, w, h);
    const cards = Array.from({ length: n }, (_, i) => ({ isUp: i === raised, lift: cardWidth * (i === raised ? 0.22 : i === marked ? 0.03 : 0) }));
    return arcPlaces(cards, cardWidth, spacing);
}

/** A wheel shows a part of the hand, and lets the outer cards fade out at the edges. */
const CASES = SCREENS.flatMap(([w, h]) => COUNTS.filter((n) => !handOf(n, w, h).isWheel).map((n) => [n, w, h]));

/** How far the cards reach over the left and right edge of the screen, in card widths. */
function overEdge(n, w, h, looks) {
    const { cardWidth, middle } = handOf(n, w, h);
    // a card grows and turns about the middle of its lower edge
    const corners = placesOf(n, w, h, looks).flatMap(({ x, turn, size }) =>
        [-0.5, 0.5].flatMap((across) => [0, CARD_HEIGHT].map((up) => middle + x + size * cardWidth * (across * Math.cos(turn) + up * Math.sin(turn)))),
    );
    return Math.max(-Math.min(...corners), Math.max(...corners) - w) / cardWidth;
}

describe("the arc of the hand", () => {
    it.each(CASES)("keeps %i cards on a screen of %i by %i", (n, w, h) => {
        expect(overEdge(n, w, h)).toBeLessThanOrEqual(0);
    });

    it.each(CASES)("keeps %i cards on a screen of %i by %i while one is raised", (n, w, h) => {
        // a hand that the player may keep lies as wide as it can: a raised card pushes the outermost over the edge a little
        const most = n > 6 ? 0 : 0.06;
        for (let raised = 0; raised < n; raised++) {
            for (let marked = 0; marked < n; marked++) expect(overEdge(n, w, h, { raised, marked }), `card ${raised + 1} raised, ${marked + 1} marked`).toBeLessThanOrEqual(most);
        }
    });

    it.each(SQUARES)("shows the texts of seven and eight cards beside a raised one at %i by %i", (w, h) => {
        for (const n of [7, 8]) {
            const { cardWidth } = handOf(n, w, h);
            for (let raised = 0; raised < n; raised++) {
                const places = placesOf(n, w, h, { raised });
                const edge = ({ x, size }, side) => x / cardWidth + (side * size) / 2;
                const at = `card ${raised + 1} of ${n} raised`;
                // a name begins 0.1 card widths from the left, and a long one with its value ends at 0.64
                if (raised < n - 1) expect(edge(places[raised], 1) - edge(places[raised + 1], -1), at).toBeLessThan(0.08);
                for (let i = 0; i < n - 1; i++) if (i !== raised) expect(edge(places[i + 1], -1) - edge(places[i], -1), `${at}, card ${i + 1}`).toBeGreaterThan(0.64);
            }
        }
    });

    it("squeezes only more than six cards, and only on a square screen", () => {
        for (const n of COUNTS) for (const [w, h] of [[600, 600], [720, 720], [900, 900]]) expect(handOf(n, w, h).spacing.isSqueezed, `${n} cards at ${w}x${h}`).toBe(n > 6);
        // windows of the other shapes, also such in which eight cards lie close together
        for (const [w, h] of [[1920, 1080], [1440, 810], [1280, 800], [1120, 800], [1024, 700], [1000, 1300], [844, 390], [480, 320]]) {
            for (const n of COUNTS) {
                expect(handOf(n, w, h).spacing.isSqueezed, `${n} cards at ${w}x${h}`).toBe(false);
                expect(placesOf(n, w, h, { raised: 0 })[0].size).toBe(RAISED_SIZE);
            }
        }
    });
});

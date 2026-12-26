// The places of the cards that lie side by side in the hand, on a shallow arc. Lengths are in px, unless they are
// said to be in card widths. handLayout.js lays the hand out with it, and turns it into a wheel where they don't fit.
import { CARD_HEIGHT } from "../board/areas.js";
import { HAND_MAX } from "../rules.js";

const RADIUS = 30; // of the arc, in card widths: a shallow one keeps the outer cards on the screen
export const RAISED_SIZE = 1.14; // how much a hovered or picked card grows
export const WHEEL_STEP = 0.96; // card widths between card centres on the wheel: neighbours overlap a little, so more of the next card peeks in
const ROOM = { raised: 0.2, spent: 0.1 }; // how far the others move away from such a card, in card widths
const EDGE = 2; // what stays free beside the outermost card of a squeezed hand

// In a squeezed hand, in card widths:
const GIVES_WAY = 0.1; // how far a raised card itself moves to the left, away from the name on the next one
const TIGHT = 0.7; // cards closer together than this have no room for one that grows

/** Whether `n` cards of width `w` side by side are too many for a hand `handWidth` wide on a tall screen. */
export const needsWheel = (n, w, handWidth) => n * w * WHEEL_STEP > handWidth;

/**
 * How far apart the middles of `n` cards of width `w` lie in a hand `handWidth` wide: `step`. More cards than the player
 * may keep are squeezed (`isSqueezed`) if they would reach further than `reach` from the hand's middle, where the screen ends.
 */
export function spacingOf(n, w, handWidth, reach) {
    if (n === 1) return { step: w, isSqueezed: false };
    const step = Math.min(w * 0.94, (handWidth - w) / (n - 1));
    if (n <= HAND_MAX) return { step, isSqueezed: false };
    // the outermost card leans out over its own place, and still has to be on the screen when another one is raised
    const furthest = (reach - EDGE - w / 2) / (1 + CARD_HEIGHT / RADIUS);
    const most = (2 * (furthest - w * ROOM.raised)) / (n - 1);
    return { step: Math.min(step, most), isSqueezed: most < step };
}

/**
 * Where each card belongs, with the spacing of spacingOf. Of each it takes whether it is raised (`isUp`) or would be spent
 * on a block (`isSpent`), and its `lift`. A raised card grows where there is room, and the others make way for it.
 */
export function arcPlaces(cards, w, { step, isSqueezed }) {
    const radius = w * RADIUS;
    const raisedSize = isSqueezed && step < w * TIGHT ? 1 : RAISED_SIZE;
    const nudgeOf = isSqueezed ? partHand(cards) : nudge(cards);
    return cards.map((card, i) => {
        const x = (i - (cards.length - 1) / 2) * step + w * nudgeOf(card, i);
        const turn = x / radius;
        return { x: x + Math.sin(turn) * card.lift, y: radius * (1 - Math.cos(turn)) - Math.cos(turn) * card.lift, turn, size: card.isUp ? raisedSize : 1 };
    });
}

/** How far each card moves aside for the raised and the spent ones, in card widths: the nearest ones most. */
function nudge(cards) {
    const roomFor = ({ isUp, isSpent }) => (isUp ? ROOM.raised : isSpent ? ROOM.spent : 0);
    return (card, i) =>
        cards.reduce((sum, other, j) => (j !== i && roomFor(other) > roomFor(card) ? sum + (Math.sign(i - j) * roomFor(other)) / Math.abs(i - j) ** 1.5 : sum), 0);
}

/**
 * The same in a squeezed hand, where the cards already lie as close as their texts allow, and only one can be raised: the
 * hand parts at the right of it, and on both sides each card still shows as much as before.
 */
function partHand(cards) {
    const up = cards.findIndex(({ isUp }) => isUp);
    if (up === -1 || up === cards.length - 1) return () => 0;
    return (_, i) => (i > up ? ROOM.raised : -GIVES_WAY);
}

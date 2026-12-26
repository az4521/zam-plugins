// Dragging a card to its target, as plain functions that know no page: which picks of the turn
// machine (turn.js) a card makes where it is let go. A drag makes the same picks as taps do. When a
// press becomes a drag is up to press.js.
import { hk } from "../rules.js";
import { aimsOf, hexesOfWay, waysOf, waysTo } from "./turn-plays.js";

const keyAt = (p) => hk(p[0], p[1]);

/** Whether the picked card goes anywhere on the board: a Net always finds the dragon. */
const goesAnywhere = (state, ctx) => state === "confirm" && ctx.chosen.k === "net";

/** Whether letting the picked card go on `hex` ([q, r], or null beside the board) uses it there. */
export function takesDrop(state, ctx, hex) {
    return !!hex && (waysTo(state, ctx, ...hex).length > 0 || goesAnywhere(state, ctx));
}

/**
 * The picks that letting the picked card go on `hex` ([q, r], or null beside the board) makes, as
 * events for the turn machine. An empty list leaves the card picked, so the game asks for its
 * option, its hex or its wounds. Null puts it back. Where both options have a use for the hex,
 * the one picked next goes there.
 */
export function picksOfDrop(state, ctx, hex) {
    if (!hex) return null;
    const ways = waysTo(state, ctx, ...hex);
    if (ways.length === 1) {
        const { st, cur } = ctx;
        const isHisAlready = cur !== -1 && keyAt(st.dwarves[cur].pos) === keyAt(hex);
        // a target that is clear already waits for its wounds
        return state === "wounds" || isHisAlready ? [] : [{ type: "tap", q: hex[0], r: hex[1] }];
    }
    // two options, and none is picked yet
    if (ctx.opt === -1) return ways.length ? [{ type: "aim", q: hex[0], r: hex[1] }] : [];
    // like the second tap on it
    return goesAnywhere(state, ctx) ? [{ type: "card", id: ctx.card }] : null;
}

/**
 * The hexes and dwarves that take the dragged card, over all its options, for highlighting on the
 * board. A dwarf under the pointer, whose hex has the key `over`, lights his hex too: a finger
 * hides him, and a pale hex would look like a wrong one.
 */
export function dropTargets(state, ctx, over) {
    const targets = aimsOf(state, ctx);
    const takes = new Set(waysOf(state, ctx).flatMap((way) => [...hexesOfWay(way)]));
    const { dragon, dwarves } = ctx.st;
    // figures that stand for a target: the dragon under attack, a dwarf who could move instead
    if (takes.has(keyAt(dragon.pos))) targets.hexes.add(keyAt(dragon.pos));
    dwarves.forEach((d, i) => {
        if (!d.alive || !takes.has(keyAt(d.pos))) return;
        targets.dwarves.add(i);
        if (keyAt(d.pos) === over) targets.hexes.add(over);
    });
    return targets;
}

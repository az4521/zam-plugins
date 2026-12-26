// Who is winning, as the world around the board shows it (see weather.js). It knows only what both
// players see on their panels: the dragon's wounds, the dwarves' health and the cards left on the hunt timer.

import { DWARVES, SIDE_DRAGON, SIDE_DWARVES, WOUNDS, cardIds, totalWounds } from "../rules.js";

const ALL_HEALTH = DWARVES.reduce((sum, dwarf) => sum + dwarf.hp, 0);
const ALL_CARDS = cardIds(SIDE_DWARVES).length;

/** Whether the dwarves have won, for a game that stands at `tide` and `progress`: only then does a morning come. */
export const isDawn = ({ tide, progress }) => tide === -1 && progress === 1;

/** Whether the dragon has won. A game can stand as far on his side before it is `over`: the dwarves' last card is played, and its attack still waits for an answer. */
export const isBlaze = ({ tide, over }) => tide === 1 && over;

/**
 * How game `st` stands. `tide` runs from -1 (the dwarves win) over 0 (nobody is ahead) to 1 (the dragon
 * wins), and `progress` from 0 (a new game) to 1 (its end).
 *
 * Whatever a side loses moves the tide to the other. The dwarves always spend cards, so the timer hardly
 * counts before it runs low; then the dwarves lose by it, however healthy they are.
 */
export function tideOf(st) {
    if (st.winner !== -1) return { tide: st.winner === SIDE_DRAGON ? 1 : -1, progress: 1 };
    const wounded = totalWounds(st) / WOUNDS;
    const beaten = 1 - st.dwarves.reduce((sum, dwarf) => sum + dwarf.hp, 0) / ALL_HEALTH;
    const spent = 1 - (st.decks[SIDE_DWARVES].length + st.hands[SIDE_DWARVES].length) / ALL_CARDS;
    const danger = 1 - (1 - beaten) * (1 - spent ** 3);
    // Few games drift far from the middle, and even a small lead often wins: the sine spreads those out.
    const tide = Math.sin(((danger - wounded) * Math.PI) / 2);
    // the game is over once one of the three is full
    return { tide, progress: Math.max(wounded, beaten, spent) };
}

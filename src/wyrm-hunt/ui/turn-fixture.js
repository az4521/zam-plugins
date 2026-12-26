// What the tests of the turn machine and of dragging share: positions to pick a play in, and the taps that pick it.
import { DIRS, applyAct, initialState, legalActions, rng, sha256, wireAct } from "../rules.js";

/** A game in state `st`, as the turn machine takes it. */
export const game = (st, gid = "g") => ({ gid, state: st });

/** A game after `moves` random legal moves from seed `seed`, stopped early when the game ends. */
function playedState(seed, moves) {
    const random = rng(sha256(seed + ":moves").slice(0, 32));
    let st = initialState(sha256(seed));
    for (let i = 0; i < moves && st.winner === -1; i++) {
        const acts = legalActions(st);
        const a = acts[random() % acts.length];
        st = applyAct(st, a.t === "play" ? wireAct(a) : a);
    }
    return st;
}
/** The first state from seed `seed`, after at least `moves` moves, in which the player to move picks a play. */
export function pickingState(seed, moves) {
    for (let n = moves; n < moves + 60; n++) {
        const st = playedState(seed, n);
        if (st.winner === -1 && st.phase === "play" && !st.pending && !st.needDiscard) return st;
    }
    throw new Error("no state to pick a play in");
}

const isAt = (p, [q, r]) => p[0] === q && p[1] === r;
/** Whether somebody stays where he is in play `o`. No tap picks that: a tap on the dwarf being moved puts him down. */
export const staysPut = (st, o) => !!o.moves?.some(([i, ...hex]) => isAt(st.dwarves[i].pos, hex)) || (!!o.to && isAt(st.dragon.pos, o.to));

/** The taps that pick play `o` on the board: its dwarves and hexes in order. */
export function tapsFor(st, o) {
    const at = (p) => ({ type: "tap", q: p[0], r: p[1] });
    switch (o.k) {
        case "move":
        case "flight":
            return [at(o.to)];
        case "fire":
            return [at([st.dragon.pos[0] + DIRS[o.dir][0], st.dragon.pos[1] + DIRS[o.dir][1]])];
        case "bite":
            return [at(st.dwarves[o.target].pos)];
        case "strike":
        case "crossbow":
        case "rally":
            return o.dwarves.map((i) => at(st.dwarves[i].pos));
        case "step":
        case "march":
            return o.moves.flatMap(([i, q, r]) => [at(st.dwarves[i].pos), at([q, r])]);
        default:
            return [];
    }
}

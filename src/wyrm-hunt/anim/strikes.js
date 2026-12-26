// How the dwarves strike, and how far each has to leap in for his weapon to land on the dragon's hide.
// The dragon is no post: from ahead there is its neck or the head that hangs before it, from the side
// a folded wing, and all of it sways as it watches. So `run.mjs record` tries the strikes against
// every side and moment of the clips below and records what lands (`strikes` in clips.json), and where the Archer's bolts do (`bolts`).
import { MathUtils, Vector3 } from "three";
import recorded from "./clips.json";

/**
 * Each dwarf's strike: the Archer swings his crossbow like a club, the Warden chops, and the Netter
 * brings both axes down. `raise` is when in the clip the weapon is drawn back and `lands` when it
 * strikes, on its way down: past that it would be through the dragon, so the board holds the clip
 * there. As he swings he turns by one of `turns` (radians, to his left), the first of them that
 * brings the weapon to the dragon before the rest of him (see landings.js). `twist` is how far his back turns
 * to his right as he draws back, on top of the clip (radians, see stance.js).
 */
export const DWARF_STRIKES = [
    { clip: "2H_Melee_Attack_Slice", raise: 0.3, lands: 0.35, twist: 0.22, turns: [-0.2, 0, -0.45, 0.25, 0.45, -0.7, 0.7, -0.1, -0.33, 0.12] },
    { clip: "1H_Melee_Attack_Chop", raise: 0.5, lands: 0.58, twist: 0.2, turns: [0.6, 0.45, 0.25, 0, -0.25, 0.8, -0.5, -0.7, 0.35, 0.7, 0.12] },
    { clip: "Dualwield_Melee_Attack_Slice", raise: 0.5, lands: 0.59, twist: 0, turns: [0, 0.25, -0.25, 0.5, -0.5, 0.7, -0.7, 0.12, -0.12, 0.37, -0.37] },
];

/** How long after the dragon starts to guard a blow lands on its wings, in seconds: they are shut and still by then. */
export const GUARD_COVERED = 0.38;

/** How far a dwarf leaps in at most, his feet at the edge of the dragon's base then, and at least: a head that hangs over him already he strikes from a little further back. */
export const LONGEST_REACH = 0.78;
export const SHORTEST_REACH = -0.6;
/** How far a weapon goes into the hide. */
const BITES_IN = 0.004;

/** The numbers from 0, `step` apart. */
const every = (step, count) => Array.from({ length: count }, (_, k) => k * step);
/**
 * What a strike can meet: a clip of the dragon, how far to its left the dwarf stands (degrees), and
 * the moments of the clip. On watch and in the net the dragon faces a dwarf next to it, so another
 * stands a multiple of 60 degrees round it. Its guard turns to the middle of the one or two who
 * strike, or, when they strike from opposite sides, to one of them (see attackerPosition in play.js).
 */
export const STRUCK = {
    idle: { sides: every(60, 6), times: every(0.25, 24), loop: 6 },
    // it throws its head about, so what is right at one moment is off a tenth of a second later
    netted: { sides: every(60, 6), times: every(1 / 30, 120), loop: 4 },
    // the clip is a frame or two further by the time the blow shows
    guard: { sides: [0, 30, 60, 180, 300, 330], times: [GUARD_COVERED + 0.025] },
};

/**
 * How the Archer's bolts fly: from the crossbow at his shoulder, two hexes from the dragon's middle, to
 * a point over it at one of `heights`, along lines `sides` degrees to its left.
 */
export const BOLT_LANES = { from: new Vector3(0, 0.65, 2 * Math.sqrt(3)), heights: [0.9, 0.8, 0.7, 0.6, 0.5], sides: every(30, 12) };

/** How much lower than his base's top a dwarf stands `reach` from its middle: over its edge he comes down to the ground. */
export const stepDown = (reach) => 0.09 * MathUtils.smoothstep(reach, 0.25, 0.4);

/** The entry of a loop of `count` closest to `at`. */
const closest = (at, count) => ((Math.round(at) % count) + count) % count;

/** The entry of `row`, one per moment of `clip`, for `time` seconds into it. */
function atTime(row, clip, time) {
    const { times, loop } = STRUCK[clip];
    return row[loop ? closest((time / loop) * times.length, times.length) : 0];
}
/** The entry of `rows`, one for each of `sides` (degrees), for `side` radians to the dragon's left. */
function atSide(rows, sides, side) {
    const degrees = MathUtils.radToDeg(side);
    const off = sides.map((s) => Math.abs(MathUtils.euclideanModulo(degrees - s + 180, 360) - 180));
    return rows[off.indexOf(Math.min(...off))];
}

/** Where a bolt from the dragon's `side` meets it (see strikeReach): how far `out` from its middle on that side, and how far `up`. */
export function boltStop(clip, time, side) {
    const { height, stops } = atSide(recorded.bolts[clip], BOLT_LANES.sides, side);
    const { y, z } = BOLT_LANES.from;
    const stop = atTime(stops, clip, time) / 100 / Math.hypot(z, y - height / 100);
    return { out: stop * z, up: height / 100 + stop * (y - height / 100) };
}

/**
 * How far dwarf i leaps in (`reach`) and turns (`turn`) so that his weapon lands on the dragon, which
 * will then be `time` seconds into `clip` (a key of STRUCK) and has him `side` radians to its left.
 */
export function strikeReach(i, clip, time, side) {
    const [reach, turn] = atTime(atSide(recorded.strikes[clip][i], STRUCK[clip].sides, side), clip, time);
    return { reach: reach / 100 + BITES_IN, turn: DWARF_STRIKES[i].turns[turn] };
}

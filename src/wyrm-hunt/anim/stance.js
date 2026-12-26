// How a dwarf carries his weight as he strikes, guards and runs: he coils before a blow, sinks into his
// knees as it lands, leans into a run and back as he stops. These are small additions over the clips, as
// functions of time; the Reaction poses them (see reaction.js). None is left at the moment a blow
// lands or jaws meet a guard: there the clips put his weapon where it has to be.
//
// A stance is { dip, lean, twist }: how many metres he sinks into his knees, and how far his back leans
// forward and twists to his left, in radians.
import { smooth } from "../board/geometry.js";

export const AT_EASE = Object.freeze({ dip: 0, lean: 0, twist: 0 });

/** Rises from 0 at `from` to 1 at `to`. */
const ramp = (t, from, to) => smooth((t - from) / (to - from));

/** From this long before a blow lands or jaws arrive he stands as his clip has him. */
const SETTLED = 0.03;
/** And until this long after it: the board draws that moment up to a frame late. */
const LATE = 0.02;
/** How long he takes to lean back as he draws his weapon. */
export const DRAWS_BACK = 0.3;

/**
 * As he strikes: `drawn` seconds ago he began to draw back his weapon, and it lands in `left` seconds (below 0:
 * it has landed; Infinity: he waits, his weapon drawn back). `twist` is how far he turns away to
 * strike, `blocked` says that it lands on the dragon's guard, which throws him back.
 */
export function strikeStance({ drawn, left, twist, blocked }) {
    // he sinks before he leaps, and is stretched again in the air
    const coiled = (1 - ramp(left, 0.36, 0.52)) * ramp(left, 0.28, 0.4);
    const back = ramp(drawn, 0, DRAWS_BACK) * ramp(left, SETTLED, 0.2);
    // he lands with the blow, and his weight goes on into it as the dragon gives way
    const landed = ramp(-left, LATE, 0.11) * (1 - ramp(-left, blocked ? 0.1 : 0.2, blocked ? 0.26 : 0.4));
    const follows = blocked ? 0 : landed;
    return {
        // what throws him back bends his knees already (DWARF_BLOWS.repelled): with 0.021 there too, a shin of the Netter turned 36.8 degrees, and 35 is the limit
        dip: 0.006 * back + 0.02 * coiled + (blocked ? 0.013 : 0.021) * landed,
        lean: -0.14 * back + 0.26 * follows,
        twist: (follows * 0.8 - back) * twist,
    };
}

/**
 * As he guards: he raised his guard `raised` seconds ago, what he guards against arrives in `left` seconds, and
 * then pushes at him for `holds` seconds, as fire does. He sinks behind his guard and drives up to meet it.
 */
export function guardStance({ raised, left, holds }) {
    const braced = ramp(raised, 0, 0.12) * ramp(left, SETTLED, 0.13);
    const pushed = !holds ? 0 : ramp(-left, LATE, 0.2) * (1 - ramp(-left, holds - 0.1, holds + 0.2));
    const shudder = Math.sin(-left * 47) + 0.6 * Math.sin(-left * 71);
    return { dip: 0.025 * braced + 0.025 * pushed, lean: -0.09 * braced - (0.1 + 0.012 * shudder) * pushed, twist: 0 };
}

/** As he runs, `t` seconds into a run that takes `length`: he pushes off low and leaning forward, and leans back to stop. */
export function runStance(t, length) {
    const off = ramp(t, 0, 0.12) * (1 - ramp(t, 0.18, 0.45));
    const left = length - t;
    const stops = (1 - ramp(left, 0.1, 0.3)) * ramp(left, 0, 0.1);
    return { dip: 0.024 * off + 0.015 * stops, lean: 0.24 * off - 0.17 * stops, twist: 0 };
}

/** Shoved back behind his guard, `out` of the way (0..1): he gives in the knees. */
export const shovedStance = (out) => ({ dip: 0.026 * out, lean: 0, twist: 0 });

/** How long the rest of one stance takes to go when another takes over, in seconds. */
const LETS_GO = 0.16;

/** What a dwarf's stance is now: that of whatever he does. When one thing cuts another short, what is left of the first goes away by and by. */
export class Stance {
    constructor() {
        this.clear();
    }

    clear() {
        this.source = null;
        this.shown = AT_EASE;
        this.left = AT_EASE;
        this.since = -Infinity;
    }

    /** The stance at `time`: `wanted`, which `source` (an object, or null) asks for, and what is left of the last one. */
    at(time, source, wanted) {
        if (source !== this.source) {
            this.source = source;
            this.since = time;
            this.left = combine(this.shown, wanted, -1);
        }
        const left = 1 - ramp(time - this.since, 0, LETS_GO);
        this.shown = left ? combine(wanted, this.left, left) : wanted;
        return this.shown;
    }

    /** Whether he still stands otherwise than his clip has him, or will at `time`. */
    isActive(time) {
        return this.source !== null || time < this.since + LETS_GO;
    }
}

const combine = (a, b, share) => ({ dip: a.dip + share * b.dip, lean: a.lean + share * b.lean, twist: a.twist + share * b.twist });

// The storm that stands around the valley: the fight happens in its eye (see weather.js). As the game goes on,
// darker clouds drift over the edges, and silent lightning lights the cliffs from behind; later one hears its thunder.
//
// It has no objects of its own. The valley's materials (valley-material.js) and the sky (light.js) darken and light up
// by the uniforms `gloom` and `lightning`, and only outside the playable hexes: none of those ever flashes, and
// the figures on them hardly brighten (see LIGHTNING_ON_FIGURES in light.js).

import { lerp, smoothstep } from "../models/field.mjs";
import { chance } from "../models/valley-land.mjs";
import { SUNLESS } from "./palette.js";

/* ---- when lightning strikes ------------------------------------------------------------------------ */

// Safe for the eyes: single flashes, far apart, each of which comes up once, softly, and fades slowly.
// The test holds them to it. Never let a flash flicker or start before the last one is long over.

/** There are at least this many seconds from one flash to the next, and up to that many more: while the storm is weak, and at its height. */
const APART = 6.5;
const MORE = [15, 6];
/** How long a flash takes to come up and to fade, in seconds. Most of it is gone soon after its peak, and the rest lingers in the clouds. */
const RISE = 0.08;
const FADE = 1.3;
const GONE_SOON = 0.55;
const SOON = 0.16;
/** How bright flashes are, of 1: at the first signs of the storm, and at its height. */
const BRIGHT = [0.4, 1];
export const brightnessIn = (storm) => lerp(...BRIGHT, storm);
/** The storm must be this strong before lightning strikes, and before one hears it. */
const STRIKES_FROM = 0.1;
const HEARD_FROM = 0.45;
/** How long after the flash its thunder comes, in seconds: the longer, the farther away and the quieter it is. */
const THUNDER_AFTER = [1.4, 4.4];
/** Of so many flashes one hears the thunder; the others are too far away. A player may wait a long time for the other one's move. */
const HEARD = 0.45;
/**
 * Lightning strikes behind the high cliffs, up to this far to either side of their middle, in radians. Farther round
 * it would light the ground at the lower left so brightly that nobody could read the game's log over it.
 */
const SIDEWAYS = 1.1;

/** The flash of strength 1 that began `t` seconds ago: it rises once and falls once. */
function flashAfter(t) {
    if (t < RISE) return smoothstep(0, RISE, t);
    const past = t - RISE;
    return GONE_SOON * (1 - smoothstep(0, SOON, past)) + (1 - GONE_SOON) * Math.max(0, 1 - past / FADE) ** 2;
}

/** The lightning of a storm, on a clock and with a chance of its own: always the same strikes for the same steps. */
export class Lightning {
    constructor(seed = 1201) {
        this.seed = seed;
        this.strikes = 0;
        // how bright the sky flashes now, from 0 to 1, and where from: a direction [x, z] along the ground
        this.light = 0;
        this.from = [0, -1];
        this.turn = 0;
        this.strength = 0;
        this.since = 0;
        this.thunder = { after: 0, volume: 0 };
    }

    /** A number in [0, 1) for this strike: the `k`-th of several. */
    lot(k) {
        return chance(this.strikes, k, this.seed);
    }

    /** Moves on by `dt` seconds in a storm of strength `storm` (0 to 1). Returns how loud thunder begins now: mostly 0. */
    step(dt, storm) {
        this.since += dt;
        if (storm >= STRIKES_FROM && this.since >= APART + this.lot(0) * lerp(MORE[0], MORE[1], storm)) this.strike(storm);
        this.light = this.strength * flashAfter(this.since);
        const { after, volume } = this.thunder;
        if (!volume || this.since < after) return 0;
        this.thunder.volume = 0;
        return volume;
    }

    strike(storm) {
        this.strikes++;
        this.since = 0;
        this.strength = brightnessIn(storm) * lerp(0.8, 1, this.lot(1));
        // somewhere else than the last one
        this.turn = ((this.turn + SIDEWAYS + lerp(0.25, 0.75, this.lot(2)) * 2 * SIDEWAYS) % (2 * SIDEWAYS)) - SIDEWAYS;
        this.from[0] = Math.sin(this.turn);
        this.from[1] = -Math.cos(this.turn);
        const far = this.lot(3) / HEARD;
        this.thunder.after = lerp(...THUNDER_AFTER, far);
        this.thunder.volume = storm < HEARD_FROM || far >= 1 ? 0 : lerp(0.35, 1, smoothstep(HEARD_FROM, 1, storm)) * lerp(1, 0.55, far);
    }

    /** Ends the last flash and its thunder at once. The next one still keeps its distance. */
    hush() {
        this.strength = this.light = this.thunder.volume = 0;
    }

    /** Ends the last flash, but not its thunder. */
    hide() {
        this.strength = this.light = 0;
    }
}

/* ---- what the storm does to the valley --------------------------------------------------------------- */

/** How far outside the playable hexes the storm begins at the nearest, and how much farther out it has its full strength. */
const EYE = 0.4;
const EYE_EDGE = 2.1;

/**
 * For shaders, after WIND and LAND: the storm's `gloom` from 0 to 1, and its `lightning`: where it comes from (x, z) and how bright it is.
 * `stormOver(at)` is all of it at the place `at`: how far it lies in the storm, how much of the shade falls on it, and how strongly the lightning lights it.
 */
export const STORM = /* glsl */ `
uniform float gloom;
uniform vec3 lightning;
/** How far the place \`at\` lies in the storm: 0 on all of the board, 1 well outside. Its edge is uneven. */
float stormAt( vec2 at ) {
	float ragged = 0.4 + 0.4 * sin( at.x * 1.3 + 1.7 * sin( at.y * 1.1 ) );
	return smoothstep( 0.0, 1.0, ( landAt( at ).g - ${EYE.toFixed(1)} - ragged ) / ${EYE_EDGE.toFixed(1)} );
}
/** How much of the storm's shade falls on the place, from 0 to 1. Its clouds drive over the valley with the wind, and between them it is lighter. */
float shadeAt( vec2 at ) {
	vec2 p = at - downwind * 0.55 * windTime;
	float clouds = smoothstep( - 0.6, 0.6, sin( p.x * 0.6 + 1.4 * sin( p.y * 0.5 + 0.04 * windTime ) ) * sin( p.y * 0.7 - 0.35 * p.x ) );
	return 0.25 + 0.75 * clouds;
}
/** What that much of the shade leaves of the light. */
vec3 gloomIn( float shade ) { return mix( vec3( 1.0 ), vec3( ${SUNLESS.map((v) => v.toFixed(3)).join(", ")} ), gloom * shade ); }
/** The colour of a place on which that much lightning falls: it outshines the light of the fires, and nothing stays red. */
vec3 outshone( vec3 colour, float flash ) { return mix( colour, dot( colour, vec3( 0.2126, 0.7152, 0.0722 ) ) * vec3( 0.86, 1.0, 1.25 ), min( 0.8, 1.2 * flash ) ); }
/** How strongly the lightning lights the place: most of all the side where it strikes. */
float flashAt( vec2 at, float outside ) {
	float near = 0.5 + 0.5 * dot( normalize( at ), lightning.xy );
	return lightning.z * outside * mix( 0.08, 1.0, near * near * near * near );
}
vec3 stormOver( vec2 at ) {
	float outside = gloom > 0.0 ? stormAt( at ) : 0.0;
	return outside > 0.0 ? vec3( outside, outside * shadeAt( at ), lightning.z > 0.0 ? flashAt( at, outside ) : 0.0 ) : vec3( 0.0 );
}
`;

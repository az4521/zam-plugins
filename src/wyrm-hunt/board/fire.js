// The dragon's fire: how the dwarves in its line meet it, and the jet of flames.
//
// Each flame's whole flight is settled as it leaves the jaws: it goes in a straight line, slowed by the
// air, to the first thing that stops it (a raised guard or the ground), and splashes off that. Nothing
// steers it on the way, so the stream can't bend. How the jet gets over a dwarf lying flat and still
// reaches the one behind him is a matter of how it is aimed (see aim).

import * as THREE from "three";
import { lessMotion } from "../motion.js";
import { weatherMesh } from "./weather-parts.js";

/**
 * How each dwarf in a line of fire meets the flames, nearest the dragon first. `blocked[i]`
 * says whether the i-th dwarf in the line blocks. A dwarf who blocks with someone behind him
 * ducks, and the fire passes over his head on to them; the last dwarf in the line turns the
 * fire aside to both sides when he blocks. A dwarf who does not block is hit, and the fire
 * goes on through him. A ducking dwarf throws himself flat on his stomach, and the fire passes
 * over him.
 *
 * @param {boolean[]} blocked
 * @returns {("hit" | "duck" | "deflect")[]}
 */
export function fireReactions(blocked) {
    return blocked.map((b, i) => (!b ? "hit" : i < blocked.length - 1 ? "duck" : "deflect"));
}

/** How long flames leave the jaws, in seconds. */
export const POUR_TIME = 0.95;

/** How far a dwarf lying flat reaches from the middle of his hex along the line, and how far above him the middle of a flame passes at least (metres). */
export const FLAT_REACH = 0.62;
export const FLAT_CLEAR = 0.12;
/** How high the jet crosses a dwarf it hits when others stand behind him, how high it still is at the last one at least, and where it is by the end of an empty line. */
const THROUGH_HEIGHT = 0.85;
const LAST_HEIGHT = 0.45;
const EMPTY_HEIGHT = 0.12;

/** What a guard stops: so far to either side of its middle, and so high above the ground (metres). The rest of the jet flies past him. */
const GUARD_WIDE = 0.36;
const GUARD_HIGH = 1.2;
/** Before a guard further away than this the jet opens so wide that its outer flames pass him on either side: so far from his middle at most (metres). */
const FAR_GUARD = 1.1;
const PASSES = 0.7;
/** How long those live, as a share of the flames' life: long enough to get well past him. */
const PASSING_LIFE = 1.3;
/** They are aimed this much higher (radians), or they would be on the ground behind him at once. */
const PASSING_CLIMB = 0.05;
/** How far back between the jaws the flames begin (metres). */
const THROAT = 0.1;
/** The last flames, from this share of the time on, are smaller, cooler and sooner gone. */
const LAST_FROM = 0.55;
/** This near the ground a flame spreads out along it. */
const SKIM = 0.1;

/** How far the flames spread from the middle of the jet: to either side, down and up, in radians. */
const SPREAD = { side: 0.15, down: 0.07, up: 0.1 };

/**
 * What flies in the jet, in the order it is drawn; together at most 300. Few and large would look like
 * leaves, many cost the phone pixels: on average a frame of them covers no more of the screen than the fire of 1.24 did.
 *
 *   count   how many
 *   form    how the shader draws it
 *   spread  how much wider than the jet's core they fly
 *   speed   the least and the most, as a share of the jet's speed
 *   drag    the share of its speed that the air takes from it, a second
 *   life    the least and the most, as a share of the flames' life
 *   rise    how far heat has lifted it by its end (metres)
 *   wide    half its width as it leaves the jaws and at its end; long: the same of its length
 */
const [FLAME, SMOKE, EMBER] = [0, 1, 2];
const KINDS = [
    { count: 14, form: SMOKE, spread: 1, speed: [0.75, 1], drag: 1.5, life: [1.3, 1.6], rise: 0.035, wide: [0.06, 0.36], long: [0.1, 0.4] },
    { count: 130, form: FLAME, spread: 1, speed: [0.86, 1], drag: 0.6, life: [0.8, 1.12], rise: 0.06, wide: [0.06, 0.18], long: [0.16, 0.42] },
    { count: 34, form: EMBER, spread: 1.7, speed: [0.7, 1.05], drag: 0.9, life: [0.8, 1.4], rise: 0.025, wide: [0.011, 0.007], long: [0.035, 0.015] },
];
const DRAG = KINDS[1].drag;
export const COUNT = KINDS.reduce((sum, { count }) => sum + count, 0);
/** The first flames burst out together, wider than the rest, and slower ones among them. */
const BURST = { flames: 18, time: 0.05, spread: 1.35, slowest: 0.6 };

/** How fast the jet leaves the jaws, in metres a second, to be `distance` metres on after `time` seconds; the least and the most it does. */
const SPEEDS = [6.2, 9];
export const jetSpeed = (distance, time) => THREE.MathUtils.clamp((distance * DRAG) / (1 - Math.exp(-DRAG * time)), ...SPEEDS);
/** How long the jet's front needs for `distance` metres at that speed. */
export const jetTime = (distance, speed) => -Math.log(1 - (DRAG * Math.max(0, distance)) / speed) / DRAG;
/** How long the flames live at least, and how much longer than the front needs to the last dwarf. */
const LIFE = 0.5;
const LIFE_BEYOND = 0.24;
/** How fast the slowest flame of the stream flies, as a share of the jet's speed. */
const SLOWEST = KINDS[1].speed[0];

/** How fast a blow of fire runs down its line, in metres a second from the dragon's centre: each dwarf feels it that much later the further he stands. */
export const FIRE_FRONT = 8.73;
/** About how far ahead of the dragon's centre breathe ("far") and breatheClose ("close") hold its jaws (measured on the clips). */
export const MOUTH_AHEAD = { far: 1.46, close: 0.76 };

/** From when to when flames pass something from `near` to `away` metres from the jaws, in seconds after the first leaves them. */
export const passing = (near, away, speed) => [jetTime(near, speed), POUR_TIME + jetTime(away, SLOWEST * speed)];

/** What is settled as a flame leaves: from where, which way, how fast, how far it gets before something stops it and when that is, how it goes on from there, and how long it lives. */
const OWN = 14;
/** What the shader reads of each: its tail and half its width, its head and its form, then its age (0 to 1), how hot it is, how much nearer to the viewer it is drawn, and a number of its own. */
const STRIDE = 12;
/** The outline of a tongue: how wide it is from its tail to its head. */
const OUTLINE = [[-1, 0.28], [-0.6, 0.62], [0.1, 0.98], [0.6, 0.86], [1, 0.4]];
/** How many numbers by chance each has. The first says how far to the side it flies, from -1 to 1 and mostly near 0. */
const LOTS = 6;
/** The flames are drawn over what stands up to so many metres before them; over one they hit, further, so that he is in the fire and not a hole in it. */
const DRAWN_OVER = [0.2, 0.5];

// scratch points: nothing is allocated while the fire burns
const FROM = new THREE.Vector3();
const MIDDLE = new THREE.Vector3();
const mix = THREE.MathUtils.lerp;
/** The number `share` of the way from the first to the second of `range`. */
const within = (range, share) => mix(range[0], range[1], share);
const smooth = THREE.MathUtils.smoothstep;

/** How far `at` lies from `from` in the direction `ahead`, along the ground: at least so far that a slope to it makes sense. */
const distanceTo = (at, from, ahead) => Math.max(0.3, (at.x - from.x) * ahead.x + (at.z - from.z) * ahead.z);

/** How far something gets in `t` seconds that starts at `speed` and loses the share `drag` of it a second. */
const travelled = (speed, drag, t) => (speed * (1 - Math.exp(-drag * t))) / drag;

/** Numbers from 0 to 1, the same in every game: the test tools count on Math.random for the deal. */
function makeChance() {
    let seed = 0xf14e;
    return () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
}

/** A jet of fire from the dragon's jaws, in one draw. The board adds its `mesh` to the scene, starts it and moves it on. */
export class FireJet {
    constructor() {
        const chance = makeChance();
        this.kinds = KINDS.flatMap((kind) => Array.from({ length: kind.count }, () => kind));
        this.lots = Float32Array.from({ length: COUNT * LOTS }, chance);
        // to the sides in an even order, left and right in turn: no side runs dry before the other
        for (let i = 0; i < COUNT; i++) this.lots[i * LOTS] = (i % 2 ? 1 : -1) * ((i * 0.618034) % 1) ** 1.6;
        // when each leaves the jaws: evenly, and fewer and fewer towards the end
        this.births = Float32Array.from(this.kinds, (kind, i) => {
            const nth = i - this.kinds.indexOf(kind);
            if (kind.form === FLAME && nth < BURST.flames) return (nth / BURST.flames) * BURST.time;
            const first = kind.form === FLAME ? BURST.flames : 0;
            const share = (nth - first + chance()) / (kind.count - first);
            return POUR_TIME * (0.8 * share + 0.2 * share ** 5);
        });
        this.own = new Float32Array(COUNT * OWN);
        this.data = new Float32Array(COUNT * STRIDE);
        this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage);
        const geometry = new THREE.InstancedBufferGeometry();
        // the shape of a tongue, drawn from its tail (-1) to its head (1): a square would fill a third more pixels
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(OUTLINE.flatMap(([x, y]) => [x, y, 0, x, -y, 0])), 3));
        geometry.setIndex(OUTLINE.slice(1).flatMap((_, k) => [2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 2, 2 * k + 1, 2 * k + 3]));
        ["tail", "head", "state"].forEach((name, n) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, n * 4)));
        // over what else is see-through
        this.mesh = weatherMesh(geometry, flameMaterial(), 5);
        this.mesh.visible = false;
        this.from = new THREE.Vector3();
        this.before = new THREE.Vector3();
        this.ahead = new THREE.Vector3();
        this.side = new THREE.Vector3();
        this.t = -1;
    }

    /**
     * Starts a burst towards `end`, on the ground at the end of the line. `mouth(out)` puts the
     * place between the jaws into `out`: each flame leaves from where that is then. `line` are the dwarves in it,
     * nearest first, as { pos, how, strike, top }: how he meets the fire (see fireReactions), where it
     * strikes him who stands (his guard's face, or his chest), and how high he is lying flat. `speed` is the jet's
     * (see jetSpeed), `life` that of its flames in seconds, and it may do without `smoke`.
     */
    start({ mouth, end, line = [], speed = SPEEDS[0], life, smoke = true }) {
        this.mouth = mouth;
        this.end = end;
        this.speed = speed;
        this.smoke = smoke;
        this.flats = line.filter((x) => x.how === "duck");
        const standing = line.filter((x) => x.how !== "duck");
        this.first = standing[0];
        this.last = standing.at(-1);
        this.guard = this.last?.how === "deflect" ? this.last : null;
        this.over = DRAWN_OVER[this.first?.how === "hit" && !this.guard ? 1 : 0];
        this.aim();
        this.before.copy(this.from);
        const farthest = this.last ? this.last.pos : end;
        this.life = life ?? Math.max(LIFE, jetTime(MIDDLE.copy(farthest).sub(this.from).dot(this.ahead), speed) + LIFE_BEYOND);
        this.t = 0;
        this.fill(-1);
    }

    /** Puts the fire out at once. */
    stop() {
        this.t = -1;
        this.mesh.visible = false;
    }

    tick(dt) {
        if (this.t < 0) return;
        const before = this.t;
        this.t += dt;
        if (before < POUR_TIME) {
            this.before.copy(this.from);
            this.aim();
        }
        this.fill(before);
        if (this.t > POUR_TIME && !this.mesh.visible) this.stop();
    }

    /**
     * Aims the jet from where the jaws are now: along the line, at `slope` metres up a metre, and nothing
     * in it below `least`. It goes to the last dwarf who stands, straight over those who lie flat. When it
     * hits one before him it crosses him high enough to get to the last before it gets to the ground.
     */
    aim() {
        const { from, ahead, end, first, last } = this;
        this.mouth(from);
        ahead.subVectors(end, from).setY(0).normalize();
        this.side.set(-ahead.z, 0, ahead.x);
        // metres up a metre: `least` is what everyone lying flat needs, whichever of his ends is harder to clear; the near one may lie under the jaws
        const high = from.y;
        this.least = -Infinity;
        for (let k = 0; k < this.flats.length; k++) {
            const over = this.flats[k].top + FLAT_CLEAR - high;
            const middle = distanceTo(this.flats[k].pos, from, ahead);
            this.least = Math.max(this.least, over / (middle + FLAT_REACH));
            if (middle - FLAT_REACH > 0.05) this.least = Math.max(this.least, over / (middle - FLAT_REACH));
        }
        if (!last) this.slope = (EMPTY_HEIGHT - high) / distanceTo(end, from, ahead);
        else if (first === last) this.slope = (last.strike.y - high) / distanceTo(last.strike, from, ahead);
        else this.slope = Math.max((THROUGH_HEIGHT - high) / distanceTo(first.pos, from, ahead), (LAST_HEIGHT - high) / distanceTo(last.pos, from, ahead));
        this.slope = Math.max(this.slope, this.least + 0.015);
        // on the same line
        from.addScaledVector(ahead, -THROAT);
        from.y -= this.slope * THROAT;
    }

    /** Settles the flight of particle `i`, which leaves now from `from`. */
    launch(i, from) {
        const { own, lots, ahead, side, guard, slope, least } = this;
        const kind = this.kinds[i];
        const l = i * LOTS;
        const bursts = kind.form === FLAME && this.births[i] < BURST.time;
        const spread = kind.spread * (bursts ? BURST.spread : 1);
        const late = smooth(this.births[i], LAST_FROM * POUR_TIME, POUR_TIME);
        let wide = SPREAD.side * spread;
        const high = lots[l + 2] + lots[l + 3] - 1;
        let climb = slope + high * (high < 0 ? Math.min(SPREAD.down * spread, slope - least) : Math.min(SPREAD.up * spread, 2 * (slope - least) + 0.04));
        let lasts = within(kind.life, lots[l + 5]);
        if (guard) {
            const distance = MIDDLE.copy(guard.strike).sub(from).dot(ahead);
            if (distance > FAR_GUARD) {
                wide = Math.max(wide, Math.atan(PASSES / distance)) * (1 - 0.6 * late);
                if (Math.abs(lots[l]) * wide * distance > GUARD_WIDE) {
                    climb += PASSING_CLIMB;
                    lasts = PASSING_LIFE;
                }
            }
        }
        wide *= lots[l];
        lasts *= 1 - 0.3 * late;
        const flat = 1 / Math.hypot(1, climb);
        const on = Math.cos(wide) * flat;
        const off = Math.sin(wide) * flat;
        const speed = this.speed * (bursts ? mix(BURST.slowest, 1, lots[l + 4]) : within(kind.speed, lots[l + 4]));

        // where the ground or his guard stops it, how far to the side of his middle, and which way it goes on from there
        let stop = climb < 0 ? (from.y - SKIM) / (-climb * flat) : Infinity;
        let turn = wide * 3;
        let up = 0.06;
        let keeps = 0.65;
        if (guard) {
            const { strike } = guard;
            const face = ((strike.x - from.x) * ahead.x + (strike.z - from.z) * ahead.z) / on;
            const beside = off * face - ((strike.x - from.x) * side.x + (strike.z - from.z) * side.z);
            if (face > 0 && face < stop && Math.abs(beside) < GUARD_WIDE && from.y + climb * flat * face < GUARD_HIGH) {
                stop = face;
                // in the plane of his guard, from level to steeply up, and a little on past him
                turn = Math.sign(beside || 1) * mix(0.95, 1.5, lots[l + 5]);
                up = mix(-0.1, 1.2, lots[l + 1] ** 1.7);
                keeps = mix(0.3, 0.85, lots[l + 2]);
            }
        }
        const left = 1 - (stop * kind.drag) / speed;
        const at = left > 0 ? -Math.log(left) / kind.drag : Infinity;
        const life = Math.min(this.life * lasts, at + this.life * mix(0.45, 0.8, lots[l + 4]));
        const o = i * OWN;
        own[o] = from.x;
        own[o + 1] = from.y;
        own[o + 2] = from.z;
        own[o + 3] = ahead.x * on + side.x * off;
        own[o + 4] = climb * flat;
        own[o + 5] = ahead.z * on + side.z * off;
        own[o + 6] = speed;
        own[o + 7] = stop;
        own[o + 8] = at;
        own[o + 9] = (ahead.x * Math.cos(turn) + side.x * Math.sin(turn)) * Math.cos(up);
        own[o + 10] = Math.sin(up);
        own[o + 11] = (ahead.z * Math.cos(turn) + side.z * Math.sin(turn)) * Math.cos(up);
        own[o + 12] = speed * left * keeps;
        own[o + 13] = life;
    }

    /** Lets those go that are due since `before`, and moves all that fly to where they are now. */
    fill(before) {
        const { data, own, births, t } = this;
        let n = 0;
        for (let i = 0; i < COUNT; i++) {
            const age = t - births[i];
            if (age < 0) continue;
            const kind = this.kinds[i];
            if (kind.form === SMOKE && !this.smoke) continue;
            // from where the jaws were at its own moment, or a slow frame would let it off in clumps
            if (births[i] > before) this.launch(i, FROM.copy(this.before).lerp(this.from, t > 0 ? THREE.MathUtils.clamp((births[i] - before) / (t - before), 0, 1) : 1));
            const o = i * OWN;
            const u = age / own[o + 13];
            if (u >= 1) continue;
            const grown = Math.sqrt(u);
            const struck = age > own[o + 8];
            const late = kind.form === FLAME ? smooth(births[i], LAST_FROM * POUR_TIME, POUR_TIME) : 0;
            // it breaks up into shorter ones as it burns out, and off a guard
            const long = within(kind.long, grown) * (struck ? 0.6 : 1 - 0.4 * smooth(u, 0.6, 1)) * (1 - 0.35 * late);
            const far = struck ? travelled(own[o + 12], 3, age - own[o + 8]) : travelled(own[o + 6], kind.drag, age);
            // a tongue is drawn from its tail to its head: it slides out of the jaws, and flattens against what stops it
            const tail = Math.max(0, far - long);
            const head = struck ? far + long : Math.min(far + long, own[o + 7]);
            const lift = kind.rise * Math.max(0, 2 * u - 1) ** 2;
            const d = n++ * STRIDE;
            for (let k = 0; k < 3; k++) {
                const start = own[o + k] + (struck ? own[o + 3 + k] * own[o + 7] : 0) + (k === 1 ? lift : 0);
                const way = own[o + (struck ? 9 : 3) + k];
                data[d + k] = start + way * tail;
                data[d + 4 + k] = start + way * head;
            }
            data[d + 3] = within(kind.wide, grown) * (struck ? 0.54 : 1) * (1 - 0.5 * late);
            data[d + 7] = kind.form;
            // off a guard it reddens and burns out sooner
            data[d + 8] = struck ? 1 - (1 - u) * (1 - 0.45 * Math.min(1, 7 * (age - own[o + 8]))) : u;
            // the middle of the jet is the hottest
            data[d + 9] = (1 - Math.abs(this.lots[i * LOTS]) * u) * (1 - 0.3 * late);
            data[d + 10] = this.over;
            data[d + 11] = this.lots[i * LOTS + 4];
        }
        this.mesh.visible = n > 0;
        this.mesh.geometry.instanceCount = n;
        this.buffer.needsUpdate = n > 0;
    }

    /** How strongly the flames light what stands around them, from 0 (out) to about 1. Puts `at` in the middle of the flames. */
    glow(at) {
        const { t, from, ahead, slope, speed, guard } = this;
        if (t < 0) return 0;
        let front = travelled(speed, DRAG, Math.min(t, this.life));
        const back = travelled(speed, DRAG, Math.max(0, t - POUR_TIME));
        if (guard) front = Math.min(front, MIDDLE.copy(guard.strike).sub(from).dot(ahead));
        at.copy(from).addScaledVector(ahead, mix(Math.min(back, front), front, 0.6));
        at.y += slope * mix(Math.min(back, front), front, 0.6);
        const flicker = lessMotion() ? 0.88 : 0.88 + 0.08 * Math.sin(t * 43) + 0.04 * Math.sin(t * 71);
        return Math.min(1, t * 6) * (1 - smooth(t, 0.95 * POUR_TIME, POUR_TIME + 0.65 * this.life)) * flicker;
    }
}

let roughness = null;

/** Soft noise in a square that repeats, broad in red and fine in green: it tears the flames. Made once, for the board and the card pictures. */
function roughTexture() {
    if (roughness) return roughness;
    const size = 64;
    const chance = makeChance();
    const data = new Uint8Array(size * size * 4);
    /** Adds noise with `cells` bumps along each side. */
    const add = (channel, cells, strength) => {
        const grid = Float32Array.from({ length: cells * cells }, chance);
        const ease = (x) => x * x * (3 - 2 * x);
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
                const [gx, gy] = [(x / size) * cells, (y / size) * cells];
                const [x0, y0] = [Math.floor(gx), Math.floor(gy)];
                const [x1, y1] = [(x0 + 1) % cells, (y0 + 1) % cells];
                const across = (row) => mix(grid[row * cells + x0], grid[row * cells + x1], ease(gx - x0));
                data[(y * size + x) * 4 + channel] += 255 * strength * mix(across(y0), across(y1), ease(gy - y0));
            }
    };
    add(0, 5, 0.65);
    add(0, 10, 0.35);
    add(1, 13, 0.6);
    add(1, 26, 0.4);
    roughness = new THREE.DataTexture(data, size, size);
    roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping;
    roughness.magFilter = THREE.LinearFilter;
    roughness.minFilter = THREE.LinearMipmapLinearFilter;
    roughness.generateMipmaps = true;
    roughness.needsUpdate = true;
    return roughness;
}

function flameMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: { rough: { value: roughTexture() } },
        vertexShader: /* glsl */ `
attribute vec4 tail;
attribute vec4 head;
attribute vec4 state;
varying vec2 vOn;
varying vec2 vPlace;
varying vec2 vState;
varying float vHigh;
flat varying float vForm;
void main() {
	vec4 from = viewMatrix * vec4( tail.xyz, 1.0 );
	vec4 seen = viewMatrix * vec4( head.xyz, 1.0 );
	vec2 way = seen.xy - from.xy;
	float far = length( way );
	way = far > 0.001 ? way / far : vec2( 0.0, 1.0 );
	float wide = tail.w;
	seen = mix( from, seen, 0.5 + 0.5 * position.x );
	seen.xy += wide * ( position.x * way + position.y * vec2( - way.y, way.x ) );
	vOn = position.xy;
	// in metres, so that long tongues are not torn more coarsely than short ones
	vPlace = vec2( position.x * ( 0.5 * far + wide ), position.y * wide );
	vPlace = vPlace * vec2( 1.0, 1.8 ) + vec2( state.w * 7.0 - 1.2 * state.x, state.w * 13.0 );
	vState = state.xy;
	vForm = head.w;
	vHigh = cameraPosition.y + dot( viewMatrix[ 1 ].xyz, seen.xyz );
	gl_Position = projectionMatrix * seen;
	vec4 nearer = projectionMatrix * vec4( seen.xyz * ( 1.0 - state.z / length( seen.xyz ) ), 1.0 );
	gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`,
        fragmentShader: /* glsl */ `
uniform sampler2D rough;
varying vec2 vOn;
varying vec2 vPlace;
varying vec2 vState;
varying float vHigh;
flat varying float vForm;
void main() {
	float age = vState.x;
	float heat = vState.y;
	vec4 colour;
	if ( vForm == ${EMBER}.0 ) {
		float core = max( 0.0, 1.0 - dot( vOn, vOn ) );
		colour = vec4( mix( vec3( 5.0, 1.7, 0.35 ), vec3( 2.4, 0.4, 0.05 ), min( 1.0, 2.0 * age ) ) * core * smoothstep( 1.0, 0.7, age ), 0.0 );
	} else {
		vec2 torn = texture2D( rough, vPlace ).rg;
		// a tongue is broad at its head and thin at its tail
		float across = vOn.y / ( 0.62 + 0.38 * smoothstep( - 1.0, 0.3, vOn.x ) );
		float body = 1.0 - vOn.x * vOn.x - across * across;
		float tears = 0.55 * torn.r + 0.45 * torn.g - 0.5;
		// the ground would cut it off along a straight line
		float ground = smoothstep( 0.0, 0.16, vHigh );
		if ( vForm == ${FLAME}.0 ) {
			float solid = smoothstep( 0.0, 0.3 + 0.45 * age, body * 0.9 + 0.02 - 0.5 * age * age - 1.5 * smoothstep( 0.6, 1.0, age ) + tears * ( 3.4 + 2.6 * age ) ) * smoothstep( 0.0, 0.3, body );
			float hot = heat * ( 1.15 - 1.7 * age ) * ( 0.5 + 0.5 * body + 2.6 * tears ) + 0.35 * age * tears;
			vec3 burn = mix( vec3( 0.2, 0.018, 0.004 ), vec3( 1.3, 0.36, 0.03 ), smoothstep( - 0.05, 0.34, hot ) );
			burn = mix( burn, vec3( 1.7, 0.82, 0.15 ), smoothstep( 0.32, 0.78, hot ) );
			burn = mix( burn, vec3( 2.2, 1.7, 0.95 ), smoothstep( 0.75, 1.1, hot ) );
			// it burns out in holes, and does not fade
			solid *= smoothstep( 1.0, 0.92, age );
			colour = vec4( burn * solid, mix( 0.7, 0.45, age ) * solid );
		} else {
			float solid = smoothstep( 0.0, 0.8, body + tears * 1.6 ) * smoothstep( 0.0, 0.4, body );
			solid *= 0.5 * smoothstep( 0.2, 0.5, age ) * smoothstep( 1.0, 0.55, age );
			colour = vec4( mix( vec3( 0.16, 0.07, 0.035 ), vec3( 0.07, 0.06, 0.055 ), age ) * solid, solid );
		}
		colour *= ground;
	}
	gl_FragColor = colour;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
    });
}

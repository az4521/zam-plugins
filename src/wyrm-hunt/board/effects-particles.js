// The small things that fly where a blow lands or something heavy comes down: dust, sparks, splinters,
// stones, scales and drops of blood (what flies when is in effects.js).
//
// There is one pool of them for the whole board, drawn in one go. Its numbers lie in two arrays that are
// made once, so nothing is allocated while they fly.

import * as THREE from "three";
import { FIRE, VALLEY } from "./palette.js";
import { NOISE, drawOver, noiseMap, weatherMesh } from "./weather-parts.js";

/** At most this many fly at once; another takes the place of the one that is nearest to its end. */
export const MOST_PARTICLES = 200;

/** The shapes the shader draws. */
const [PUFF, GLOW, DROP, SPLINTER, SCALE, STONE, SCRAP] = [0, 1, 2, 3, 4, 5, 6];

/**
 * What flies. Numbers in pairs are the least and the most of what each one gets by chance.
 *
 *   shape     how it is drawn; a GLOW gives light, all others are lit
 *   colours   one of these each
 *   size      half its length, in metres; it grows to `grows` times that over its life
 *   life      seconds
 *   gravity   how fast it falls (metres a second, each second); dust rises a little instead
 *   drag      how soon the air stops it: it loses this share of its speed a second
 *   bounces   the share of its speed that it keeps when it hits the ground; without it, it never lands
 *   spin      how fast it tumbles, in radians a second
 *   alpha     how solid it is
 */
export const PARTICLES = {
    dust: { shape: PUFF, colours: ["#cdbb9f", "#b5a489", "#a39480"], size: [0.07, 0.17], grows: 2.5, life: [0.7, 1.6], gravity: -0.1, drag: 3.4, spin: 0.7, alpha: 0.78 },
    spark: { shape: GLOW, colours: ["#ffd890", "#ffb765", "#ffe9bd"], size: [0.012, 0.022], grows: 0.6, life: [0.28, 0.75], gravity: 8, drag: 1.4, bounces: 0.45, spin: 0, alpha: 7 },
    ember: { shape: GLOW, colours: ["#ff9a40", "#ff7a2a"], size: [0.02, 0.04], grows: 0.5, life: [0.4, 0.8], gravity: -0.5, drag: 1.2, spin: 0, alpha: 4 },
    flash: { shape: GLOW, colours: ["#ffcf8a"], size: [0.2, 0.24], grows: 1.5, life: [0.11, 0.13], gravity: 0, drag: 0, spin: 0, alpha: 2.4 },
    splinter: { shape: SPLINTER, colours: ["#d0aa72", "#a87e4c", "#e2c592"], size: [0.04, 0.085], grows: 1, life: [1.1, 1.9], gravity: 7, drag: 0.7, bounces: 0.35, spin: 19, alpha: 1 },
    stone: { shape: STONE, colours: [VALLEY.stoneColour, VALLEY.mudLight, VALLEY.rockLight], size: [0.018, 0.04], grows: 1, life: [1.1, 2.1], gravity: 8, drag: 0.3, bounces: 0.42, spin: 9, alpha: 1 },
    blood: { shape: DROP, colours: ["#7a100b", "#5c0a07", "#96190f"], size: [0.01, 0.024], grows: 1, life: [0.6, 1.4], gravity: 9.8, drag: 0.4, bounces: 0, spin: 0, alpha: 1 },
    // the colour of horn, or nobody would see them before the red hide
    scale: { shape: SCALE, colours: ["#dcc196", "#aa8860", "#dccaa6"], size: [0.055, 0.096], grows: 1, life: [0.9, 1.6], gravity: 7.5, drag: 1.4, bounces: 0.3, spin: 15, alpha: 1 },
    scrap: { shape: SCRAP, colours: ["#7d5540", "#5a3d2e", "#96705a"], size: [0.04, 0.085], grows: 1, life: [0.9, 1.6], gravity: 4.4, drag: 2.2, bounces: 0.15, spin: 11, alpha: 1 },
};
for (const kind of Object.values(PARTICLES)) kind.colours = kind.colours.map((colour) => new THREE.Color(colour).toArray());

/** What the shader reads of each: place and size, speed and turn, colour and alpha, then shape, a number of its own, how it tumbles, and how far through its life it is. */
const STRIDE = 16;
/** What only the processor needs: age, life, gravity, drag, bounces (or -1), spin, size and grows, and alpha. */
const OWN = 9;
/** Below this speed upward (metres a second) what has bounced comes to rest. */
const RESTS = 0.35;
/** In the last part of its life from here on, what lies on the ground shrinks away. */
const SHRINKS_FROM = 0.72;

/** How long the streak of a spark or a drop is: as far as it flies in so many seconds, but a drop is at most ROUND times as long as it is wide. */
const STREAK = 0.022;
const ROUND = 2;
/** Half the least width of anything but dust on the screen, in pixels: from the game's camera a splinter would be thinner than one. */
const LEAST_PIXELS = 0.95;

const smooth = THREE.MathUtils.smoothstep;

export class Particles {
    constructor() {
        this.count = 0;
        this.data = new Float32Array(MOST_PARTICLES * STRIDE);
        this.own = new Float32Array(MOST_PARTICLES * OWN);
        // chance of its own: the test tools count on Math.random for the deal
        this.seed = 0x5eed;
        this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage);
        const square = new THREE.PlaneGeometry(2, 2);
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.index = square.index;
        geometry.setAttribute("position", square.attributes.position);
        ["place", "motion", "tint", "form"].forEach((name, n) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, n * 4)));
        this.uniforms = {
            noiseMap,
            // what falls on it, from the sky and from the dragon's fire: `flames` is where that is and how strong
            daylight: { value: new THREE.Color(1, 1, 1) },
            fire: { value: new THREE.Color(FIRE) },
            flames: { value: new THREE.Vector4() },
            // how wide a pixel is, one metre away
            pixel: { value: 0 },
        };
        // over the hexes' glow and the contact shadows
        this.mesh = weatherMesh(geometry, makeMaterial(this.uniforms), 4);
        this.mesh.visible = false;
    }

    /** A number between the two of `range`, by chance. */
    between([least, most]) {
        this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0;
        return least + ((most - least) * this.seed) / 4294967296;
    }

    /** Sends one of `kind` (of PARTICLES), `larger` times its usual size and lasting `lasts` times as long, off from (x, y, z) with the velocity (vx, vy, vz). */
    add(kind, larger, lasts, x, y, z, vx, vy, vz) {
        const { shape, colours, size, grows, life, gravity, drag, bounces = -1, spin, alpha } = kind;
        const i = this.count < MOST_PARTICLES ? this.count++ : this.nearestToItsEnd();
        const [red, green, blue] = colours[Math.floor(this.between(ZERO_TO_ONE) * colours.length)];
        const own = larger * this.between(size);
        this.data.set([x, y, z, own, vx, vy, vz, this.between(TURNS), red, green, blue, alpha, shape, this.between(ZERO_TO_ONE), this.between(TURNS), 0], i * STRIDE);
        this.own.set([0, lasts * this.between(life), gravity, drag, bounces, spin * this.between(EITHER_WAY), own, grows, alpha], i * OWN);
    }

    nearestToItsEnd() {
        let [most, found] = [-1, 0];
        for (let i = 0; i < this.count; i++) {
            const share = this.data[i * STRIDE + 15];
            if (share > most) [most, found] = [share, i];
        }
        return found;
    }

    clear() {
        this.count = 0;
        this.mesh.visible = false;
    }

    /** Moves everything on by `dt` seconds. */
    step(dt) {
        const { data, own } = this;
        for (let i = this.count - 1; i >= 0; i--) {
            const o = i * OWN;
            const age = (own[o] += dt);
            const share = age / own[o + 1];
            if (share >= 1) {
                // the last one takes its place
                const last = --this.count;
                data.copyWithin(i * STRIDE, last * STRIDE, (last + 1) * STRIDE);
                own.copyWithin(o, last * OWN, (last + 1) * OWN);
                continue;
            }
            const d = i * STRIDE;
            const bounces = own[o + 4];
            const size = own[o + 6];
            const slows = Math.exp(-own[o + 3] * dt);
            data[d + 4] *= slows;
            data[d + 5] = data[d + 5] * slows - own[o + 2] * dt;
            data[d + 6] *= slows;
            data[d] += data[d + 4] * dt;
            data[d + 1] += data[d + 5] * dt;
            data[d + 2] += data[d + 6] * dt;
            data[d + 7] += own[o + 5] * dt;
            data[d + 14] += 1.3 * own[o + 5] * dt;
            data[d + 15] = share;
            if (bounces >= 0) {
                const ground = 0.4 * size;
                if (data[d + 1] < ground) {
                    data[d + 1] = ground;
                    const up = -data[d + 5] * bounces;
                    data[d + 5] = up > RESTS ? up : 0;
                    // it scrapes along, and comes to lie flat
                    data[d + 4] *= up > RESTS ? 0.6 : 0.25;
                    data[d + 6] *= up > RESTS ? 0.6 : 0.25;
                    own[o + 5] *= up > RESTS ? 0.6 : 0;
                }
                data[d + 3] = size * (1 + (own[o + 7] - 1) * share) * (1 - smooth(share, SHRINKS_FROM, 1));
            } else data[d + 3] = size * (1 + (own[o + 7] - 1) * (1 - (1 - share) ** 3));
            // dust billows out at once and thins slowly
            data[d + 11] = own[o + 8] * (bounces < 0 ? smooth(share, 0, 0.07) * (1 - share) ** 1.6 : 1);
        }
        this.mesh.visible = this.count > 0;
        this.mesh.geometry.instanceCount = this.count;
        this.buffer.needsUpdate = this.mesh.visible;
    }
}
const ZERO_TO_ONE = [0, 1];
const EITHER_WAY = [-1, 1];
const TURNS = [0, Math.PI * 2];

function makeMaterial(uniforms) {
    return new THREE.ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */ `
attribute vec4 place;
attribute vec4 motion;
attribute vec4 tint;
attribute vec4 form;
uniform vec3 daylight;
uniform vec3 fire;
uniform vec4 flames;
uniform float pixel;
varying vec2 vOn;
varying vec4 vTint;
varying vec2 vSeed;
flat varying float vShape;
varying float vAge;
varying float vFacing;
varying float vRises;
void main() {
	float shape = form.x;
	vec3 at = place.xyz;
	// how steeply the camera looks down on it
	float down = clamp( normalize( cameraPosition - at ).y, 0.0, 1.0 );
	// seen from the side, a puff stands on the ground
	if ( shape == ${PUFF}.0 ) at.y += 0.65 * place.w * ( 1.0 - down );
	vec4 seen = viewMatrix * vec4( at, 1.0 );
	vec2 wide = vec2( place.w );
	float turn = motion.w;
	vFacing = abs( cos( form.z ) );
	if ( shape == ${GLOW}.0 || shape == ${DROP}.0 ) {
		// drawn out the way it flies
		vec2 flight = ( viewMatrix * vec4( motion.xyz, 0.0 ) ).xy;
		float far = length( flight );
		if ( far > 0.01 ) turn = atan( flight.y, flight.x );
		wide.x += ${STREAK} * far;
		if ( shape == ${DROP}.0 ) wide.x = min( wide.x, ${ROUND}.0 * place.w );
	} else if ( shape != ${PUFF}.0 ) {
		// tumbling, it shows its edge and its face in turn
		wide.y *= ( shape == ${SPLINTER}.0 ? 0.19 : shape == ${SCRAP}.0 ? 0.42 : shape == ${SCALE}.0 ? 0.7 : 0.8 ) * mix( shape == ${STONE}.0 ? 0.8 : 0.4, 1.0, vFacing );
	}
	if ( shape != ${PUFF}.0 ) wide = max( wide, vec2( ${LEAST_PIXELS} * pixel * - seen.z ) * min( 1.0, place.w * 90.0 ) );
	float c = cos( turn );
	float s = sin( turn );
	seen.xy += mat2( c, s, - s, c ) * ( position.xy * wide );
	vOn = position.xy;
	// its upper side catches the sky
	vRises = s * position.x + c * position.y;
	vShape = shape;
	vSeed = vec2( form.y * 61.0, form.y * 23.0 + 5.0 );
	vAge = form.w;
	vTint = tint;
	if ( shape != ${GLOW}.0 ) {
		vec3 way = flames.xyz - place.xyz;
		vTint.rgb *= daylight + fire * flames.w / ( 1.0 + dot( way, way ) );
	}
	${drawOver(0.12)}
	// the ground would cut a puff off along a straight line
	if ( shape == ${PUFF}.0 ) {
		vec4 nearer = projectionMatrix * vec4( seen.xyz * ( 1.0 - ( 0.1 + 0.8 * place.w / max( down, 0.3 ) ) / length( seen.xyz ) ), 1.0 );
		gl_Position.z = nearer.z / nearer.w * gl_Position.w;
	}
}`,
        fragmentShader: /* glsl */ `
varying vec2 vOn;
varying vec4 vTint;
varying vec2 vSeed;
flat varying float vShape;
varying float vAge;
varying float vFacing;
varying float vRises;
${NOISE}
void main() {
	float from = length( vOn );
	if ( vShape == ${PUFF}.0 ) {
		// ragged like smoke, and more so the thinner it gets
		float rolls = 0.55 * noise( vOn * 1.9 + vSeed ) + 0.45 * noise( vOn * 5.1 + vSeed.yx );
		float body = 1.0 - from * from;
		float dust = smoothstep( 0.0, 0.7, body * 0.95 + ( rolls - 0.62 ) * ( 1.2 + 0.5 * vAge ) ) * smoothstep( 0.0, 0.5, body );
		gl_FragColor = vec4( vTint.rgb * mix( 0.72, 1.12, rolls ), vTint.a * dust );
		gl_FragColor.rgb *= gl_FragColor.a;
	} else if ( vShape == ${GLOW}.0 ) {
		// light only adds to what is behind it; as it cools it reddens
		float core = exp( - 5.0 * from * from ) * smoothstep( 1.0, 0.7, from );
		vec3 cooled = mix( vec3( 1.0 ), vec3( 1.0, 0.5, 0.25 ), smoothstep( 0.2, 0.9, vAge ) );
		gl_FragColor = vec4( vTint.rgb * cooled * core * vTint.a, 0.0 );
	} else {
		float edge = 1.0 - from;
		// its lower side is in the shade, and it flashes as it turns
		float lit = 0.75 + 0.55 * vRises + 0.45 * vFacing * vFacing;
		if ( vShape == ${SPLINTER}.0 ) edge = min( 1.0 - abs( vOn.x ), 1.0 - 0.75 * vOn.x * vOn.x - abs( vOn.y ) );
		else if ( vShape != ${DROP}.0 ) {
			float around = atan( vOn.y, vOn.x );
			// a scale has a broad, dark root and curved sides that meet in a point; a stone has corners, a scrap is torn off a wing
			if ( vShape == ${SCALE}.0 ) {
				float along = ( vOn.x + 0.8 ) / 1.8;
				edge = min( vOn.x + 0.8 - 0.5 * vOn.y * vOn.y, 0.85 * ( 1.0 - along * along ) - abs( vOn.y ) );
				lit = ( 0.85 + 0.45 * vRises + 0.4 * vFacing * vFacing ) * mix( 0.5, 1.0, smoothstep( -0.6, -0.1, vOn.x ) );
			} else if ( vShape == ${STONE}.0 ) edge = 0.86 - from + 0.08 * ( sin( around * 3.0 + vSeed.x ) + 0.6 * sin( around * 5.0 + vSeed.y ) );
			else edge = 0.8 - from + 0.5 * ( noise( vOn * 4.0 + vSeed ) - 0.5 ) + 0.1 * sin( vOn.x * 9.0 + vSeed.x );
		}
		float solid = smoothstep( 0.0, max( fwidth( edge ), 0.02 ), edge );
		gl_FragColor = vec4( vTint.rgb * lit * solid, solid );
	}
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
    });
}

// Board methods for transient effects: sounds, the camera's shake, floating words, and what flies where
// a blow lands or something heavy comes down (mixed into Board.prototype by board3d.js).

import * as THREE from "three";
import { lessMotion } from "../motion.js";
import { PARTICLES, Particles } from "./effects-particles.js";
import { addPop, removePop } from "./labels.js";

/** How fast the camera's shake swings, in radians a second, across, up and along. */
const SHAKE = [47, 59, 41];
/** How long a shake takes to die away, in seconds. */
const SHAKE_FADE = 0.35;

const SHAKE_OFFSET = new THREE.Vector3();

/** How high a word about the dragon is held for less motion: over its tag (see placeLabels in board3d.js), which it would cover from below. */
const OVER_DRAGON_TAG = 2.35;

const { dust, spark, ember, flash, splinter, stone, blood, scale, scrap } = PARTICLES;

/**
 * What flies, by what happens. Each part sends off `count` of one kind of particle:
 *
 *   speed    how fast they fly the way the impact throws them (metres a second); with a `ring`, outward on
 *            all sides from a circle of so many metres around it
 *   up       how fast they rise
 *   spread   how fast at most they fly any other way
 *   larger   how many times their usual size they are, and
 *   lasts    how many times as long as usual they fly
 *   across   how far to either side of the place they start, in metres
 *   fans     how fast they fly out to one side or the other of that way, on top of all that, half of them to each
 *
 * Numbers in pairs are the least and the most. Dust and stones that a dwarf raises start at the edge of his
 * base, which would hide them.
 */
export const IMPACTS = {
    /**
     * Steel in the dragon's hide. To show from the game's camera the scales must clear the dragon and its base, and the
     * dwarf who strikes: he may stand in front of it all, so most of them fan out past him on either side.
     */
    hide: [
        { kind: blood, count: 12, speed: [0.4, 2.1], up: [0.3, 2], spread: 1.4 },
        { kind: scale, count: 16, speed: [0.7, 3.4], fans: [0, 5], up: [1.6, 3.8], spread: 1.2 },
    ],
    /** A bolt in it. The Archer stands too far off to hide the scales, so they fly straight back at him. */
    bolt: [
        { kind: blood, count: 12, speed: [0.4, 2.1], up: [0.3, 2], spread: 1.4 },
        { kind: scale, count: 16, speed: [1.8, 4.2], up: [1.6, 3.8], spread: 1.9 },
    ],
    /** The dragon's teeth in a dwarf. */
    teeth: [{ kind: blood, count: 13, speed: [0, 1], up: [0.6, 2.2], spread: 1.9 }],
    /** Steel on the wings that the dragon guards with. */
    wings: [
        { kind: dust, count: 8, speed: [0.2, 1.3], up: [-0.3, 0.6], spread: 1.5, larger: 0.85, lasts: 0.6 },
        { kind: scrap, count: 14, speed: [0.2, 1.7], up: [0.8, 2.4], spread: 1.7 },
    ],
    /** The dragon's jaws on the Warden's shield, which is of iron and wood. */
    shield: [
        { kind: spark, count: 30, speed: [-0.9, 3.5], up: [0, 2.5], spread: 2.4 },
        { kind: splinter, count: 12, speed: [0.1, 2], up: [0.8, 2.7], spread: 2 },
        { kind: flash, count: 1, speed: [0, 0], up: [0, 0], spread: 0 },
    ],
    /** The dragon's jaws on the crossbow or the crossed axes. */
    weapon: [
        { kind: spark, count: 28, speed: [-0.9, 3.5], up: [0, 2.5], spread: 2.4 },
        { kind: splinter, count: 8, speed: [0.1, 1.9], up: [0.8, 2.6], spread: 1.9 },
        { kind: flash, count: 1, speed: [0, 0], up: [0, 0], spread: 0 },
    ],
    /** The dragon's fire on a dwarf's guard. */
    fire: [
        { kind: spark, count: 18, speed: [0.4, 2.4], up: [0.4, 2.6], spread: 2.2 },
        { kind: ember, count: 12, speed: [0.2, 1.2], up: [0.6, 1.8], spread: 1.4 },
    ],
    /** Embers from the jaws of a dragon that draws breath for its fire. */
    breath: [{ kind: ember, count: 5, speed: [0.3, 0.7], up: [0, 0.4], spread: 0.3 }],
    /** The dwarves' hands as they slap them together. */
    clap: [
        { kind: dust, count: 5, speed: [0, 0], up: [0.1, 0.4], spread: 0.6, larger: 0.7 },
        { kind: spark, count: 8, speed: [0, 0], up: [0, 1], spread: 1.4 },
    ],

    /** A dwarf comes down on his feet after he was thrown. */
    lands: [
        { kind: dust, count: 17, ring: 0.4, speed: [0.8, 1.9], up: [0.05, 0.35], spread: 0.2, larger: 1.1 },
        { kind: stone, count: 11, ring: 0.42, speed: [0.5, 1.7], up: [0.8, 2.1], spread: 0.3 },
    ],
    /** He comes down after a leap or a hop. */
    hops: [
        { kind: dust, count: 12, ring: 0.42, speed: [0.6, 1.4], up: [0.05, 0.25], spread: 0.15 },
        { kind: stone, count: 6, ring: 0.42, speed: [0.4, 1.2], up: [0.6, 1.6], spread: 0.2 },
    ],
    /** He stops after a run, and what he ran through flies on. */
    stops: [
        { kind: dust, count: 15, across: 0.32, speed: [0.3, 2.1], up: [0, 0.2], spread: 0.6 },
        { kind: stone, count: 9, across: 0.3, speed: [0.6, 2], up: [0.6, 1.7], spread: 0.6 },
    ],
    /** One step of his run. */
    runs: [
        { kind: dust, count: 5, across: 0.12, speed: [0.1, 0.8], up: [0.05, 0.25], spread: 0.5, larger: 0.9 },
        { kind: stone, count: 2, speed: [0.3, 1], up: [0.6, 1.4], spread: 0.6 },
    ],
    /** A blow on his guard shoves him back over the ground. */
    skids: [
        { kind: dust, count: 14, across: 0.28, speed: [0.3, 1.9], up: [0, 0.25], spread: 0.7, lasts: 0.7 },
        { kind: stone, count: 7, across: 0.25, speed: [0.5, 1.7], up: [0.6, 1.8], spread: 0.7 },
    ],
    /** He throws himself flat, or falls dead. */
    drops: [
        { kind: dust, count: 15, ring: 0.3, speed: [0.5, 1.5], up: [0.05, 0.3], spread: 0.25 },
        { kind: stone, count: 7, ring: 0.3, speed: [0.4, 1.3], up: [0.6, 1.6], spread: 0.3 },
    ],

    /** A step of the dragon. */
    treads: [
        { kind: dust, count: 5, ring: 0.1, speed: [0.4, 1], up: [0.05, 0.25], spread: 0.15, lasts: 0.5 },
        { kind: stone, count: 3, ring: 0.1, speed: [0.3, 1.1], up: [0.6, 1.5], spread: 0.2 },
    ],
    /** One of its claws comes down hard. */
    stomps: [
        { kind: dust, count: 13, ring: 0.14, speed: [0.7, 1.9], up: [0.05, 0.4], spread: 0.25, larger: 1.2 },
        { kind: stone, count: 8, ring: 0.14, speed: [0.5, 1.7], up: [0.9, 2.3], spread: 0.3 },
    ],
    /** It throws itself into the air. */
    launch: [
        { kind: dust, count: 16, ring: 0.8, speed: [0.8, 2.2], up: [0, 0.3], spread: 0.3, larger: 1.2, lasts: 0.8 },
        { kind: stone, count: 6, ring: 0.8, speed: [0.5, 1.8], up: [0.6, 1.6], spread: 0.3 },
    ],
    /** It lands after a flight. */
    touchdown: [
        { kind: dust, count: 34, ring: 0.75, speed: [0.7, 3.4], up: [0.05, 0.5], spread: 0.4, larger: 1.6 },
        { kind: stone, count: 20, ring: 0.8, speed: [0.7, 2.4], up: [1, 2.8], spread: 0.4, larger: 1.2 },
    ],
    /** Its dead body slams into the ground: this much under its chest, and under its hips. */
    slams: [
        { kind: dust, count: 17, ring: 0.85, speed: [1.5, 3.8], up: [0, 0.2], spread: 0.4, larger: 1.45 },
        { kind: stone, count: 12, ring: 0.5, speed: [0.7, 2.2], up: [1, 2.6], spread: 0.4, larger: 1.2 },
    ],
    /** Its head comes down after it. */
    nods: [
        { kind: dust, count: 8, ring: 0.35, speed: [0.9, 2], up: [0, 0.2], spread: 0.25, lasts: 0.5 },
        { kind: stone, count: 6, ring: 0.2, speed: [0.5, 1.4], up: [0.6, 1.7], spread: 0.3 },
    ],
};

/** The share of all this that flies for players who asked for less motion; the flash is left out. */
const FEWER = 0.35;

/** How high above the ground dust and stones start. */
export const GROUND = 0.04;

/** How much of the sun falls on what flies, which has no side that faces it. */
const SUNLIT = 0.8;
/** How much of the fire's light does. */
const FIRELIT = 0.12;

const EITHER_WAY = [-1, 1];
/** How far on their way they are when they first show, in seconds. */
const AHEAD = 0.05;
const SUNLIGHT = new THREE.Color();

export const effectMethods = {
    addEffects() {
        this.particles = new Particles();
        this.scene.add(this.particles.mesh);
        this.pops = [];
        // blows whose place is known once the figures are posed for this frame (see whenPosed)
        this.unposed = [];
        this.shake = null;
    },

    /** Tells the game to play sound `name` now, at `volume` (0..1): a blow is heard as it lands (see ui/sound.js). */
    cue(name, volume = 1) {
        this.options.onCue?.(name, volume);
    },

    /** Shakes the camera by up to `strength` units, for `length` seconds before it dies away, unless the player has turned that off. */
    shakeCamera(strength, length = 0) {
        if (this.options.canShake?.() === false) return;
        this.shake = { t: 0, strength, length };
    },

    /** How far the camera's shake has moved it in this frame, or null when it is still. */
    stepShake(dt) {
        const s = this.shake;
        if (!s) return null;
        // turned off while it shakes
        if (this.options.canShake?.() === false) return (this.shake = null);
        s.t += dt;
        const left = 1 - Math.max(0, s.t - s.length) / SHAKE_FADE;
        if (left <= 0) {
            this.shake = null;
            return null;
        }
        return SHAKE_OFFSET.fromArray(SHAKE.map((speed) => Math.sin(s.t * speed) * s.strength * left * left));
    },

    /** A word or number that rises from a figure and fades, e.g. "-2" or "Blocked". For less motion it stays in its place. */
    popText(figure, height, text, kind) {
        if (lessMotion() && figure === this.dragon.figure) height = OVER_DRAGON_TAG;
        const pop = Object.assign(addPop(this.labels, this.pops, figure, text, kind), { height });
        this.later(1.4, () => removePop(this.pops, pop));
    },

    /** Removes the floating words and all that flies. */
    clearEffects() {
        for (const p of this.pops) p.el.remove();
        this.pops = [];
        this.unposed.length = 0;
        this.particles.clear();
    },

    /**
     * What happens where something strikes or comes down, at `at`: the parts of IMPACTS[name] fly, the way
     * `toward` along the ground (of length 1) if it is given. `share` is how many of them do.
     */
    impact(name, at, toward = null, share = 1) {
        const { particles } = this;
        const isCalm = lessMotion();
        for (const { kind, count, ring, speed, up, spread, larger = 1, lasts = 1, across = 0, fans } of IMPACTS[name]) {
            if (isCalm && kind === flash) continue;
            const all = Math.round(count * share * (isCalm ? FEWER : 1));
            const first = Math.PI * particles.between(EITHER_WAY);
            for (let n = 0; n < all; n++) {
                const pace = particles.between(speed);
                const around = first + ((n + 0.9 * particles.between(EITHER_WAY)) / all) * Math.PI * 2;
                const wayX = ring ? Math.cos(around) : (toward?.x ?? 0);
                const wayZ = ring ? Math.sin(around) : (toward?.z ?? 0);
                const fan = fans ? (n % 2 ? 1 : -1) * particles.between(fans) : 0;
                const x = wayX * pace - wayZ * fan + spread * particles.between(EITHER_WAY);
                const z = wayZ * pace + wayX * fan + spread * particles.between(EITHER_WAY);
                const aside = across * particles.between(EITHER_WAY);
                // a little on their way already, or they would all start as one spot
                particles.add(kind, larger, lasts, at.x + wayX * (ring || 0) - wayZ * aside + AHEAD * x, at.y, at.z + wayZ * (ring || 0) + wayX * aside + AHEAD * z, x, particles.between(up), z);
            }
        }
    },

    /** Runs `fn` in this frame, once the figures are posed for it: a weapon moves a hand's breadth from one frame to the next. */
    whenPosed(fn) {
        this.unposed.push(fn);
    },

    /** Moves all that flies on by `dt` seconds, in the light that the board has now. */
    animateParticles(dt) {
        while (this.unposed.length) this.unposed.shift()();
        const { particles, hemi, sun, fireLight, camera } = this;
        if (!particles.count && !particles.mesh.visible) return;
        const { daylight, flames, pixel } = particles.uniforms;
        daylight.value.copy(hemi.color).multiplyScalar(hemi.intensity).add(SUNLIGHT.copy(sun.color).multiplyScalar(SUNLIT * sun.intensity)).multiplyScalar(1 / Math.PI);
        flames.value.copy(fireLight.position).setW(FIRELIT * fireLight.intensity);
        pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / this.height;
        particles.step(dt);
    },
};

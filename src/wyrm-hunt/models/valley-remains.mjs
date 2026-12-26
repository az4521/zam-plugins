// What stands and lies in the valley: dead trees that the wind has bent, thorn bushes, bulrushes at the
// pool, and the remains of old fights: shields, stakes, spears, cart wheels and the bones of animals.
// valley.mjs puts them into the valley's model, each shape once and the places where it stands;
// board/valley.js joins them all into one mesh.
//
// They frame the board: the big ones stand at its corners and towards the cliffs, and nothing comes
// within CLEARANCE of the middle of a playable hex. The tables under "where it all stands" say what
// stands where; after a change there, look from all sides that nothing hides a hex (see README.md).
//
// The colour of a corner is the square root of its paint, because steps of 8 bits are too coarse for dark
// paint. Its alpha says how far the wind moves it (see `swaying` in board/valley-material.js).

import * as THREE from "three";
import { add, clamp, cross, lerp, mix, normalize, scale, smoothstep, sub } from "./field.mjs";
import { HEXES, LEEWARD, POOL, THORNS, TREES, chance, offBoard, poolward } from "./valley-land.mjs";

/** Nothing comes closer to the middle of a playable hex than this. */
const CLEARANCE = 1.1;
/** How far the line from `a` to `b` stays from the middle of the nearest playable hex, seen from above. */
const fromHexes = (a, b) => {
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
    return Math.min(
        ...HEXES.map(([x, z]) => {
            const t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1));
            return Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z);
        }),
    );
};

const rgb = (hex) => new THREE.Color(hex).toArray();
const BARK = rgb("#554b40");
const BARK_WORN = rgb("#a59a86");
const CHARRED = rgb("#2a2625");
const THORN = rgb("#5c4a3a");
const THORN_TIP = rgb("#93795b");
const WOOD = rgb("#7b664e");
const WOOD_BROKEN = rgb("#93866e");
const IRON = rgb("#8d8b8a");
const RUST = rgb("#7d5540");
const BONE = rgb("#b5a98c");
const BONE_DIRTY = rgb("#6d604c");
const REED = rgb("#8d8059");
const REED_DARK = rgb("#3a3322");
const BULRUSH = rgb("#33231a");

/** Numbers in [0, 1) that come out the same every time. */
function seeded(seed) {
    let n = 0;
    return () => chance(seed, n++, 7);
}

/** A direction square to `d`. */
const across = (d) => normalize(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d));

// ---- pieces ----------------------------------------------------------------------------------

/** Triangles, their corners with a colour and how far the wind moves them (0 to 1). */
class Piece {
    constructor() {
        this.points = [];
        this.colours = [];
        this.sways = [];
        this.faces = [];
    }

    /** Adds `points` and the triangles between them. `colour` and `sway` are values or functions (point, index). */
    add(points, faces, colour, sway = 0) {
        const first = this.points.length;
        points.forEach((p, i) => {
            this.points.push(p);
            this.colours.push(typeof colour === "function" ? colour(p, i) : colour);
            this.sways.push(typeof sway === "function" ? sway(p, i) : sway);
        });
        for (const face of faces) this.faces.push(face.map((i) => first + i));
    }

    /**
     * A round or square bar through the points of `path`, each with its radius in `radii`. An end with
     * the radius 0 is a point; other ends stay open, unless `capped`. `uneven` from 0 to 1 dents it.
     */
    tube(path, radii, sides, colour, { sway = 0, uneven = 0, seed = 0, capped = false } = {}) {
        const last = path.length - 1;
        const points = [];
        const rings = [];
        let side = null;
        path.forEach((p, i) => {
            const along = normalize(sub(path[Math.min(last, i + 1)], path[Math.max(0, i - 1)]));
            // the ring keeps its turn from one point to the next, so the bar is not twisted
            side = side ? normalize(sub(side, scale(along, side[0] * along[0] + side[1] * along[1] + side[2] * along[2]))) : across(along);
            const other = cross(along, side);
            if (radii[i] === 0) return rings.push([points.push(p) - 1]);
            rings.push(
                Array.from({ length: sides }, (_, k) => {
                    const turn = (k / sides) * 2 * Math.PI;
                    const r = radii[i] * (1 + uneven * (chance(seed, i, k) - 0.5));
                    return points.push(add(p, add(scale(side, Math.cos(turn) * r), scale(other, Math.sin(turn) * r)))) - 1;
                }),
            );
        });
        const faces = [];
        for (let i = 0; i < last; i++) {
            const [a, b] = [rings[i], rings[i + 1]];
            for (let k = 0; k < sides; k++) {
                const n = (k + 1) % sides;
                if (a.length > 1) faces.push([a[k], a[n], b[n % b.length]]);
                if (b.length > 1) faces.push([a[k % a.length], b[n], b[k]]);
            }
        }
        if (capped)
            for (const [ring, turned] of [[rings[0], true], [rings[last], false]])
                for (let k = 1; k < ring.length - 1; k++) faces.push(turned ? [ring[0], ring[k + 1], ring[k]] : [ring[0], ring[k], ring[k + 1]]);
        this.add(points, faces, colour, sway);
    }

    /** A board: `outline`, points [x, y] counterclockwise, from z = `back` to z = `front`. */
    board(outline, back, front, colour) {
        const n = outline.length;
        const points = [front, back].flatMap((z) => outline.map(([x, y]) => [x, y, z]));
        const faces = [];
        for (let k = 1; k < n - 1; k++) faces.push([0, k, k + 1], [n, n + k + 1, n + k]);
        for (let k = 0; k < n; k++) faces.push([k, n + k, n + ((k + 1) % n)], [k, n + ((k + 1) % n), (k + 1) % n]);
        this.add(points, faces, colour);
    }

    /** Adds the piece `other`, turned, scaled and moved by `matrix`. */
    put(other, matrix) {
        const v = new THREE.Vector3();
        this.add(other.points.map((p) => v.fromArray(p).applyMatrix4(matrix).toArray()), other.faces, (_, i) => other.colours[i], (_, i) => other.sways[i]);
    }
}

/** The matrix that turns a piece by `turn` about the upright, after tilting it by `pitch` about x and `roll` about z, and moves it to `at`. */
const placed = (at, { turn = 0, pitch = 0, roll = 0, size = 1 } = {}) =>
    new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, turn, roll, "YXZ")), new THREE.Vector3(size, size, size));

/** `colour` more or less light from corner to corner. */
const blotched = (colour, seed, by = 0.35) => (p, i) => scale(colour, 1 + by * (chance(seed, i, 3) - 0.5) * 2);

// ---- trees and thorns ------------------------------------------------------------------------

/**
 * A dead tree with its foot at the origin: a crooked trunk, bent by the wind, and bare branches that
 * stream away from it. `height` is about how high it is, `lean` how far it is bent, `bark` its colours.
 */
function makeTree(seed, { height = 2.6, lean = 1, branches = 6, charred = false, thick = 1, broken = false }) {
    const tree = new Piece();
    const random = seeded(seed);
    const [dark, worn] = charred ? [CHARRED, rgb("#5a534e")] : [BARK, BARK_WORN];
    // weather has bleached what faces up and out
    const bark = (from) => (p, i) => scale(mix(dark, worn, clamp(from + 0.4 * (chance(seed, i >> 2, 11) - 0.4) + 0.12 * p[1])), 0.8 + 0.4 * chance(seed, i >> 2, 12));
    const swayAt = (limp) => (p) => clamp((Math.max(0, p[1]) / 3.4) ** 2 + limp);

    /** One limb, and the smaller ones that grow from it. */
    const grow = (from, direction, reach, radius, order) => {
        const steps = [7, 5, 3][order];
        const path = [from];
        const radii = [radius];
        let d = normalize(direction);
        for (let i = 1; i <= steps; i++) {
            const crooked = [0.34, 0.5, 0.55][order];
            d = add(d, [crooked * (random() - 0.5) * 2, crooked * (random() - 0.5) * 1.2, crooked * (random() - 0.5) * 2]);
            d = add(d, scale(LEEWARD, lean * [0.2, 0.3, 0.34][order] * (order ? 1 : i / steps + 0.2)));
            // twigs turn up to the light they once had
            d = normalize(add(d, [0, order === 0 ? 0.12 : 0.1, 0]));
            path.push(add(path[i - 1], scale(d, reach / steps)));
            const t = i / steps;
            radii.push(i === steps && !(broken && order === 0) ? 0 : radius * lerp(1, order === 0 ? 0.36 : 0.3, t));
        }
        if (order === 0) {
            // it widens towards the roots
            radii[0] *= 1.55;
            path[0] = [path[0][0], path[0][1] - 0.12, path[0][2]];
        }
        tree.tube(path, radii, [7, 4, 3][order], bark([0, 0.12, 0.2][order]), { sway: swayAt([0, 0.02, 0.06][order]), uneven: [0.5, 0.35, 0][order], seed: seed * 31 + tree.faces.length });
        if (order === 2) return;
        const count = order === 0 ? branches : 2 + Math.round(random());
        for (let n = 0; n < count; n++) {
            // the lowest branch well above the ground, the others up to the tip
            const t = order === 0 ? lerp(0.34, 0.98, (n + 0.3 * random()) / count) : lerp(0.3, 0.9, (n + random()) / count);
            const at = t * steps;
            const i = Math.min(steps - 1, Math.floor(at));
            const along = normalize(sub(path[i + 1], path[i]));
            const out = across(along);
            const turn = n * 2.4 + random();
            const aside = add(scale(out, Math.cos(turn)), scale(cross(along, out), Math.sin(turn)));
            const share = order === 0 ? lerp(0.62, 0.3, t) : 0.5;
            grow(mix(path[i], path[i + 1], at - i), add(scale(along, 0.55), aside), reach * share * (0.75 + 0.5 * random()), lerp(radii[i], radii[i + 1] || radii[i] * 0.4, at - i) * 0.62, order + 1);
        }
        if (broken && order === 0) splinter(path[steps], d, radii[steps]);
    };
    /** Where the trunk has snapped: a ragged crown of pale wood. */
    const splinter = (at, d, radius) => {
        const side = across(d);
        const other = cross(d, side);
        for (let k = 0; k < 5; k++) {
            const turn = k * 1.257;
            const foot = add(at, add(scale(side, Math.cos(turn) * radius * 0.6), scale(other, Math.sin(turn) * radius * 0.6)));
            tree.tube([sub(foot, scale(d, 0.05)), add(foot, scale(d, 0.12 + 0.3 * random()))], [radius * 0.6, 0], 3, WOOD_BROKEN);
        }
    };
    const trunk = 0.062 * height * thick;
    grow([0, 0, 0], [-0.12 * lean, 1, -0.05], height * 1.08, trunk, 0);
    // roots that hold on to the ground
    for (let k = 0; k < 5; k++) {
        const turn = k * 1.257 + random();
        const [x, z] = [Math.cos(turn), Math.sin(turn)];
        const reach = trunk * (2.5 + 1.5 * random());
        const bend = 0.5 * (random() - 0.5);
        tree.tube([[x * trunk * 0.5, trunk * 1.9, z * trunk * 0.5], [x * trunk * 1.9, trunk * 0.5, z * trunk * 1.9], [(x - z * bend) * reach, -trunk * 1.3, (z + x * bend) * reach]], [trunk * 0.62, trunk * 0.52, trunk * 0.16], 5, bark(0.05));
    }
    return tree;
}

/** A tree that has come down: it lies along +x, on the ground, with the roots at the origin torn out. */
function makeFallenTree(seed, options) {
    const lying = new Piece();
    lying.put(makeTree(seed, { lean: 0, ...options }), placed([0, 0.16, 0], { roll: -Math.PI / 2 }));
    // what would reach into the ground lies flat on it, and the wind no longer moves it
    lying.points = lying.points.map(([x, y, z]) => [x, Math.max(-0.06, y), z]);
    lying.sways = lying.sways.map(() => 0);
    return lying;
}

/** A thorn bush about 1.2 across: canes that arch low over each other, dark near the ground, and their spines. */
function makeThorns(seed, canes = 20) {
    const bush = new Piece();
    const random = seeded(seed);
    const steps = 5;
    const sway = (p) => clamp(0.35 * p[1] * p[1]);
    for (let n = 0; n < canes; n++) {
        let heading = n * 2.4 + 0.9 * random();
        const curl = (random() < 0.5 ? -1 : 1) * (1 + 2.4 * random());
        const reach = 0.6 + 0.65 * random();
        const high = 0.12 + 0.4 * random();
        // the middle of each lies somewhere near the middle of the bush, so the canes cross in many places
        let [x, z] = [0.55 * (random() - 0.5) - Math.cos(heading) * reach * 0.42, 0.55 * (random() - 0.5) - Math.sin(heading) * reach * 0.42];
        const path = [];
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            // both ends root in the ground
            path.push([x, high * Math.sin(Math.PI * t) ** 0.7 - 0.06 + 0.09 * (random() - 0.5) * Math.sin(Math.PI * t), z]);
            heading += curl / steps;
            x += (Math.cos(heading) * reach) / steps;
            z += (Math.sin(heading) * reach) / steps;
        }
        const tone = 0.7 + 0.6 * random();
        bush.tube(path, [0.024, 0.023, 0.021, 0.018, 0.014, 0], 3, (p) => scale(mix(THORN, THORN_TIP, clamp(p[1] * 2.2)), tone * clamp(0.35 + 3 * p[1])), { sway });
        for (let k = 1; k < steps; k++) {
            const at = mix(path[k - 1], path[k], random());
            const along = normalize(sub(path[k], path[k - 1]));
            const spin = random() * 2 * Math.PI;
            const out = add(scale(across(along), Math.cos(spin)), scale(cross(along, across(along)), Math.sin(spin)));
            bush.tube([at, add(at, add(scale(out, 0.09), scale(along, 0.04)))], [0.016, 0], 3, THORN_TIP, { sway });
        }
    }
    return bush;
}

/** One bulrush, 1 high: a stalk, two leaves and the dark head. */
function makeBulrush(seed) {
    const rush = new Piece();
    const random = seeded(seed);
    const [x, z] = [0.12 + 0.22 * random(), 0.2 * (random() - 0.5)];
    const sway = (p) => clamp(0.5 * p[1] * p[1]);
    const shade = (p) => mix(REED_DARK, REED, clamp(p[1] * 1.2));
    const stalk = (t) => [x * t * t, t, z * t * t];
    rush.tube([stalk(-0.08), stalk(0.5), stalk(1)], [0.02, 0.018, 0.008], 3, shade, { sway });
    if (random() < 0.65) rush.tube([stalk(0.72), stalk(0.75), stalk(0.88), stalk(0.92)], [0, 0.032, 0.032, 0], 4, BULRUSH, { sway });
    for (let k = 0; k < 3; k++) {
        const turn = 2.1 * k + random() * 2;
        const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
        const [reach, high] = [0.2 + 0.25 * random(), 0.5 + 0.3 * random()];
        const at = (t, aside) => [dx * reach * t * t - dz * aside, high * t * (1.25 - 0.35 * t), dz * reach * t * t + dx * aside];
        // seen from both sides
        rush.add([at(0, -0.018), at(0, 0.018), at(0.6, 0.014), at(0.6, -0.014), at(1, 0)], [[0, 1, 2], [0, 2, 3], [3, 2, 4], [0, 2, 1], [0, 3, 2], [3, 4, 2]], shade, sway);
    }
    return rush;
}

// ---- remains of old fights -------------------------------------------------------------------

/** A broken end of a plank from `a` to `b`, counterclockwise: points between them, up to `deep` farther along y. */
const jagged = (random, [ax, ay], [bx, by], deep) => [0.2, 0.45, 0.7].map((t, i) => [lerp(ax, bx, t), lerp(ay, by, t) + deep * (i % 2 ? 0.2 : 1) * (0.4 + 0.6 * random())]);

/**
 * A round shield of radius `r` that faces +z, its middle at the origin: planks, an iron rim and a boss.
 * `lost` says how many of its six planks, from the right, have been bitten off.
 */
function makeShield(seed, { r = 0.36, lost = 2, colour = WOOD } = {}) {
    const shield = new Piece();
    const random = seeded(seed);
    const wide = (2 * r) / 6;
    for (let n = 0; n < 6; n++) {
        const [left, right] = [-r + n * wide + 0.004, -r + (n + 1) * wide - 0.004];
        const top = (x) => Math.sqrt(Math.max(0, r * r - x * x));
        const middle = (left + right) / 2;
        let outline = [[left, -top(left)], [middle, -top(middle)], [right, -top(right)], [right, top(right)], [middle, top(middle)], [left, top(left)]];
        if (n >= 6 - lost) {
            // what is left of a bitten plank
            const low = -top(left) + 0.1 * r + 0.5 * r * random();
            if (n === 5) continue;
            outline = [[left, -top(left)], [middle, -top(middle)], [right, -top(right)], [right, low], ...jagged(random, [right, low], [left, low], 0.34 * r), [left, low]];
        }
        const tone = 0.7 + 0.6 * random();
        shield.board(outline, -0.02, 0.012 + 0.008 * random(), (p, i) => scale(mix(colour, WOOD_BROKEN, n >= 6 - lost && p[1] > -0.2 * r ? 0.5 : 0), tone * (0.8 + 0.4 * chance(seed, n, i))));
    }
    // the rim ends where the shield does
    const rim = Array.from({ length: 13 }, (_, i) => lerp(0.42, 1.72, i / 12) * Math.PI).map((a) => [Math.cos(a) * r, Math.sin(a) * r, 0]);
    rim.push([rim[12][0] + 0.12 * r, rim[12][1] + 0.05 * r, 0.12 * r]);
    const iron = (p, i) => mix(IRON, RUST, chance(seed, i, 5));
    shield.tube(rim, rim.map(() => 0.028), 4, iron, { capped: true });
    shield.tube([[0, 0, 0], [0, 0, 0.05], [0, 0, 0.085]], [0.3 * r, 0.22 * r, 0], 7, iron);
    // a strap of iron holds the planks together
    shield.tube([[-0.9 * r, 0, 0.02], [0.9 * r - lost * wide, 0.01, 0.02]], [0.018, 0.016], 4, iron, { capped: true });
    return shield;
}

/** A sharpened pole, 1 long, along +y from the origin; `splintered` ones have lost their point. */
function makeStake(seed, { radius = 0.06, splintered = false, charred = false } = {}) {
    const stake = new Piece();
    const random = seeded(seed);
    const bend = 0.06 * (random() - 0.5);
    const top = splintered ? 0.55 + 0.25 * random() : 1;
    const path = [[0, -0.2, 0], [bend, 0.4 * top, 0], [0, top - 0.17, 0]];
    const wood = (p, i) => scale(charred ? CHARRED : mix(WOOD, BARK, 0.7 * chance(seed, i, 9)), 0.75 + 0.45 * chance(seed, i, 10));
    stake.tube(path, [radius, radius * 0.96, radius * 0.86], 5, wood, { uneven: 0.25, seed });
    if (splintered) for (let k = 0; k < 3; k++) stake.tube([[0.5 * radius * Math.cos(k * 2.1), top - 0.2, 0.5 * radius * Math.sin(k * 2.1)], [0.9 * radius * Math.cos(k * 2.1), top - 0.05 + 0.16 * random(), 0.9 * radius * Math.sin(k * 2.1)]], [radius * 0.7, 0], 3, charred ? CHARRED : WOOD_BROKEN);
    else stake.tube([[0, top - 0.18, 0], [0, top, 0]], [radius * 0.88, 0], 5, blotched(WOOD_BROKEN, seed, 0.2));
    return stake;
}

/** A spear with an iron head, 1.3 long, along +y; it stuck in the ground with its broken shaft or its head up. */
function makeSpear(seed) {
    const spear = new Piece();
    const iron = (p, i) => mix(IRON, RUST, 0.8 * chance(seed, i, 5));
    spear.tube([[0, -0.15, 0], [0.012, 0.5, 0], [0, 1.05, 0]], [0.021, 0.02, 0.018], 4, blotched(WOOD, seed));
    const blade = [[0, 1], [0.022, 1.04], [0.055, 1.12], [0, 1.34], [-0.055, 1.12], [-0.022, 1.04]];
    spear.board(blade, -0.012, 0.012, iron);
    return spear;
}

/** A cart wheel of radius `r` that faces +z, with some of its eight spokes gone. */
function makeWheel(seed, { r = 0.56, gone = [2, 3] } = {}) {
    const wheel = new Piece();
    const wood = blotched(WOOD, seed, 0.4);
    const ring = (radius) => Array.from({ length: 15 }, (_, i) => [Math.cos((i / 14) * 2 * Math.PI) * radius, Math.sin((i / 14) * 2 * Math.PI) * radius, 0]);
    wheel.tube(ring(r), ring(r).map(() => 0.05), 4, wood);
    // the iron tyre
    wheel.tube(ring(r + 0.035), ring(r).map(() => 0.03), 4, (p, i) => mix(IRON, RUST, 0.3 + 0.7 * chance(seed, i, 6)));
    for (let k = 0; k < 8; k++) {
        const a = (k / 8) * 2 * Math.PI + 0.12;
        const far = gone.includes(k) ? 0.45 : 1;
        wheel.tube([[Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0], [Math.cos(a) * r * far, Math.sin(a) * r * far, 0]], [0.033, gone.includes(k) ? 0 : 0.026], 4, blotched(WOOD, seed + k, 0.3));
    }
    wheel.tube([[0, 0, -0.12], [0, 0, -0.05], [0, 0, 0.05], [0, 0, 0.12]], [0.07, 0.105, 0.105, 0.07], 7, wood, { capped: true });
    return wheel;
}

/** Bone, darker where it goes into the ground. */
const boneAt = (seed) => (p, i) => scale(mix(BONE_DIRTY, BONE, clamp(0.25 + 1.6 * p[1])), 0.8 + 0.35 * chance(seed, i, 8));

/**
 * The bones of a big animal that lies on its side of the ground along +x: the spine, and the ribs that
 * still stand on both sides of it. `lost` lists ribs that are gone or broken off.
 */
function makeRibs(seed, { ribs = 7, long = 1.3, lost = [] } = {}) {
    const bones = new Piece();
    const random = seeded(seed);
    const paint = boneAt(seed);
    const spine = (t) => [lerp(-0.2, long + 0.25, t), 0.05 + 0.1 * Math.sin(Math.PI * t), 0.12 * Math.sin(t * 3)];
    // the ends of the vertebrae make a row of knuckles
    for (let k = 0; k < ribs + 4; k++) {
        const at = spine(k / (ribs + 3));
        bones.tube([add(at, [-0.055, 0, 0]), at, add(at, [0.055, 0, 0])], [0.03, 0.062, 0.03], 5, paint, { capped: true, uneven: 0.4, seed: seed + k });
    }
    for (let k = 0; k < ribs; k++)
        for (const side of [-1, 1]) {
            const t = (k + 0.7) / ribs;
            const root = spine(0.1 + 0.8 * t);
            const size = 0.36 + 0.24 * Math.sin(Math.PI * (0.15 + 0.7 * t));
            const whole = !lost.includes(side * (k + 1));
            const arc = whole ? 5 : 3;
            const path = Array.from({ length: arc }, (_, i) => {
                const a = (i / 4) * 2.5;
                // they lean back, and bow out and up from the spine before they close again
                return add(root, [-0.22 * size * i * 0.5 + 0.05 * (random() - 0.5), size * Math.sin(a) * 1.05, side * size * (1 - Math.cos(a)) * 0.62]);
            });
            bones.tube(path, path.map((_, i) => (whole && i === 4 ? 0 : 0.03 - 0.0035 * i)), 4, paint);
        }
    return bones;
}

/** The skull of an ox, 0.45 long: its nose points to +x, its horns to both sides. */
function makeSkull(seed) {
    const skull = new Piece();
    const paint = (p, i) => scale(mix(BONE_DIRTY, BONE, clamp(0.15 + 3 * p[1])), 0.8 + 0.3 * chance(seed, i, 8));
    skull.tube([[-0.13, 0.1, 0], [-0.09, 0.12, 0], [0.02, 0.115, 0], [0.12, 0.08, 0], [0.26, 0.055, 0], [0.32, 0.045, 0]], [0.06, 0.115, 0.108, 0.07, 0.06, 0.035], 6, paint, { capped: true, uneven: 0.15, seed });
    for (const side of [-1, 1]) {
        skull.tube([[-0.08, 0.15, side * 0.08], [-0.1, 0.18, side * 0.22], [-0.05, 0.24, side * 0.36], [0.04, 0.33, side * 0.4]], [0.05, 0.046, 0.034, 0], 5, (p) => mix(BONE_DIRTY, rgb("#3a3027"), clamp(Math.abs(p[2]) * 4 - 0.8)));
        // the eye sockets
        skull.tube([[0.045, 0.125, side * 0.075], [0.05, 0.13, side * 0.112], [0.05, 0.13, side * 0.113]], [0.035, 0.034, 0], 5, rgb("#0d0b0a"));
    }
    return skull;
}

/** A long bone, 0.42 from knuckle to knuckle, along x. */
function makeBone(seed) {
    const bone = new Piece();
    bone.tube([[-0.21, 0.03, 0], [-0.17, 0.035, 0], [0, 0.03, 0.012], [0.17, 0.035, 0], [0.21, 0.03, 0]], [0.026, 0.046, 0.022, 0.044, 0.028], 5, (p, i) => scale(mix(BONE_DIRTY, BONE, 0.75), 0.85 + 0.3 * chance(seed, i, 8)), { capped: true, uneven: 0.3, seed });
    return bone;
}

/** A plank, `long` along x, with both ends broken. */
function makePlank(seed, long = 0.8) {
    const plank = new Piece();
    const random = seeded(seed);
    const [a, w] = [long / 2, 0.065];
    // `jagged` breaks along y: turn its points
    const end = (at, sign) => jagged(random, [-w * sign, at], [w * sign, at], 0.16 * sign).map(([y, x]) => [x, y]);
    plank.board([[-a, -w], [a, -w], ...end(a, 1), [a, w], [-a, w], ...end(-a, -1)], -0.018, 0.018, blotched(WOOD, seed, 0.4));
    return plank;
}

// ---- where it all stands ---------------------------------------------------------------------

/** The shapes, each made once. */
const SHAPES = {
    // trees, by what is left of them; turned by more than about 0.6 they no longer bend with the wind
    crooked: makeTree(3, { height: 2.8, branches: 7, lean: 0.8 }),
    swept: makeTree(11, { height: 2.9, branches: 7 }),
    young: makeTree(17, { height: 2.0, branches: 6 }),
    burnt: makeTree(23, { height: 2.2, branches: 6, charred: true }),
    snapped: makeTree(31, { height: 1.6, branches: 3, lean: 0.6, broken: true, thick: 1.8 }),
    fallen: makeFallenTree(52, { height: 2.2, branches: 5, thick: 1.25 }),
    // a tangle of thorns, and what grows in the pool
    thorns: makeThorns(201),
    thornsLow: makeThorns(214, 17),
    bulrush: makeBulrush(301),
    bulrushBent: makeBulrush(304),
    // animals that died here
    ribs: makeRibs(61, { lost: [-2, 5, 6] }),
    fewRibs: makeRibs(64, { ribs: 5, long: 0.9, lost: [1, -4, 5] }),
    skull: makeSkull(62),
    bone: makeBone(63),
    // a cart that never got away
    wheel: makeWheel(71),
    plank: makePlank(73, 1),
    // what the hunters before these left behind
    shieldRed: makeShield(81, { lost: 3, colour: rgb("#6b5546") }),
    shieldTorn: makeShield(82, { lost: 3 }),
    shieldPale: makeShield(83, { lost: 2, colour: rgb("#8d8570") }),
    spear: makeSpear(91),
    stake: makeStake(101),
    stakeBroken: makeStake(103, { splintered: true }),
    stakeBurnt: makeStake(107, { splintered: true, charred: true }),
};

const flat = -Math.PI / 2;
/** What stands where: the shape, its place (x, z), how it is turned and how large it is (see `placed`), and how high `above` the ground. */
const PLACES = [
    ...TREES,
    ...THORNS.map(([x, z, size], n) => [n % 2 ? "thorns" : "thornsLow", [x, z], { size, turn: n * 1.9 }]),

    // a beast that died on the left, long ago
    ["ribs", [-5.35, 1.55], { turn: 1.25, size: 0.95 }],
    ["skull", [-5.05, 0.75], { turn: 1.9, size: 1.05, roll: 0.1 }],
    ["bone", [-5.55, 2.55], { turn: 0.6 }],
    // another one in the corner on the right
    ["fewRibs", [4.4, 3.3], { turn: 0.35, above: 0.05 }],
    ["skull", [5.3, 2.3], { turn: -1.9, size: 1.1, roll: -0.15 }],
    ["bone", [4.6, 2.6], { turn: 2.2, size: 0.9 }],
    ["bone", [3.2, -4.75], { turn: 0.9 }],
    // the cart
    ["wheel", [-3.0, -4.55], { turn: 0.35, pitch: -1.0, size: 0.95, above: 0.28 }],
    ["wheel", [-4.3, -3.55], { turn: 2.9, pitch: flat + 0.1, size: 0.95, above: 0.07 }],
    ["plank", [-3.75, -4.35], { turn: 0.75, pitch: flat, size: 1.3, above: 0.08 }],
    ["plank", [-2.2, -4.45], { turn: -0.5, pitch: flat, roll: 0.05, size: 0.9, above: 0.06 }],
    ["plank", [-3.6, -3.75], { turn: 2.2, pitch: flat, size: 0.8, above: 0.06 }],

    ["shieldRed", [5.0, -1.15], { turn: 0.4, pitch: -1.0, above: 0.12 }],
    ["shieldTorn", [-5.0, 2.75], { turn: 0.6, pitch: -1.25, size: 1.15, above: 0.12 }],
    ["shieldPale", [5.15, 1.35], { turn: -0.7, pitch: -0.8, roll: 0.4, above: 0.14 }],
    ["shieldTorn", [-3.3, 4.75], { turn: -1.2, pitch: flat + 0.1, above: 0.05 }],
    ["shieldRed", [1.6, -4.8], { turn: -0.8, pitch: -1.0, roll: -0.4, above: 0.12 }],
    ["spear", [4.75, -2.75], { turn: 0.7, pitch: 0.35, size: 0.95 }],
    ["spear", [-4.85, -2.6], { turn: 2.6, pitch: 0.5, size: 0.95 }],
    ["spear", [5.0, 0.55], { turn: 1.1, pitch: 1.5, above: 0.02 }],

    // rows of stakes against the dragon
    ...stakes([4.55, -3.05], [5.35, -1.75], 5, 101),
    ...stakes([-5.15, -2.55], [-5.25, -0.75], 6, 111),
    ...stakes([-4.75, 3.05], [-3.75, 4.25], 5, 121),
    ...stakes([2.6, 5.1], [3.9, 4.65], 4, 131),

    // what burnt with the ground (see SCORCHED in valley-land.mjs)
    ["stakeBurnt", [4.95, -0.35], { turn: 1.2, pitch: 0.5 }],
    ["stakeBurnt", [-2.75, 4.95], { turn: 2.6, pitch: 0.7 }],
    ["stakeBurnt", [-2.3, 5.25], { turn: -0.6, pitch: 0.3, size: 0.8 }],
    ["stakeBurnt", [2.45, -4.6], { turn: 2.2, pitch: 0.5, size: 0.9 }],

    ...bulrushes(),
];

/** The places of `count` stakes in a row `from` one point `to` another. They point at the middle of the board, and up. */
function stakes(from, to, count, seed) {
    return Array.from({ length: count }, (_, k) => {
        const t = (k + 0.3 * (chance(seed, k, 1) - 0.5)) / (count - 1);
        const [x, z] = [lerp(from[0], to[0], t), lerp(from[1], to[1], t)];
        const turn = Math.atan2(-x, -z) + 0.5 * (chance(seed, k, 2) - 0.5);
        return [chance(seed, k, 4) < 0.35 ? "stakeBroken" : "stake", [x, z], { turn, pitch: 0.55 + 0.35 * chance(seed, k, 5), size: 0.85 + 0.3 * chance(seed, k, 3) }];
    });
}

/** The places of bulrushes, in clumps in the shallows of the pool, on the side of the board and the player: beyond the water they would stand pale in the mist. */
function bulrushes() {
    const places = [];
    for (let n = 0; places.length < 26 && n < 900; n++) {
        const turn = chance(n, 1, 301) * 2 * Math.PI;
        const far = lerp(0.8, 1.35, chance(n, 2, 301));
        const [x, z] = [POOL.x + Math.cos(turn) * POOL.rx * far, POOL.z + Math.sin(turn) * POOL.rz * far];
        const shore = poolward(x, z);
        if (shore < 0.86 || shore > 1.22 || Math.sin(turn * 3 + 1) < 0.1 || x > POOL.x + 0.35 || z < POOL.z - 0.8 || offBoard(x, z) < 0.35) continue;
        places.push([n % 2 ? "bulrush" : "bulrushBent", [x, z], { turn: chance(n, 4, 301) * 6.3, size: 0.55 + 0.35 * chance(n, 3, 301) }]);
    }
    return places;
}

function geometryOf({ points, colours, sways, faces }) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(points.flat()), 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(colours.flatMap((colour, i) => [...colour.map((value) => Math.sqrt(clamp(value))), sways[i]])), 4));
    geometry.setIndex(faces.flat());
    geometry.computeVertexNormals();
    return geometry;
}

/** How deep the thorns shade the ground at (x, z), from 0 to 1: their canes are too thin for the baked shadows. */
export const underThorns = (x, z) => Math.max(...PLACES.filter(([name]) => name.startsWith("thorns")).map(([, [cx, cz], { size }]) => 1 - smoothstep(0.15, 0.75, Math.hypot(x - cx, z - cz) / size)));

/**
 * All of it as a list: { geometry, places }, a shape with its colours and the matrices that put it where
 * it stands. `groundAt(x, z)` gives the height of whatever lies there: ground, rubble or rock.
 */
export function makeRemains(groundAt) {
    const placesOf = Object.fromEntries(Object.keys(SHAPES).map((name) => [name, []]));
    const tooClose = [];
    const v = new THREE.Vector3();
    for (const [name, [x, z], { above = 0, ...turned }] of PLACES) {
        const matrix = placed([x, groundAt(x, z) + above, z], turned);
        placesOf[name].push(matrix);
        const points = SHAPES[name].points.map((p) => v.fromArray(p).applyMatrix4(matrix).toArray());
        const least = Math.min(...SHAPES[name].faces.map(([a, b, c]) => Math.min(fromHexes(points[a], points[b]), fromHexes(points[b], points[c]), fromHexes(points[c], points[a]))));
        if (least < CLEARANCE) tooClose.push(`${name} at (${x}, ${z}): ${least.toFixed(2)}`);
    }
    if (tooClose.length) throw new Error(`these come closer than ${CLEARANCE} to the middle of a playable hex:\n${tooClose.join("\n")}`);
    return Object.entries(SHAPES).map(([name, shape]) => ({ geometry: geometryOf(shape), places: placesOf[name] }));
}

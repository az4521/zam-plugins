// Sculpts the dragon and writes dragon.glb.
//
//   node src/wyrm-hunt/models/sculpt.mjs
//
// The model is built around the skeleton in skeleton.json, in its bind pose: the dragon faces
// +Z with its wings spread, its left side on +X, about 145 units long from nose to tail tip.
// The skin of the body is one field (see field.mjs). Everything with an edge is made of its
// own triangles on top: plates, spikes, scars, eyelids, teeth, claws and the wings' torn skin. The
// colours, the dirt and the soft shadows in the folds are baked into the vertices; their alpha
// says how scaly the skin is there (see scaleHide in ../board/models.js).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, quantize, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import { add, blend, clamp, cone, cross, dot, ellipsoid, gradient, length, lerp, loft, MESHOPT_LEVEL, mix, normalize, polygonize, scale, smoothstep, spline, sub } from "./field.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const bones = JSON.parse(readFileSync(join(here, "skeleton.json"), "utf8"));
const joint = Object.fromEntries(bones.map((b) => [b.name, b.at]));

// ---- colours -------------------------------------------------------------------------------

const rgb = (hex) => new THREE.Color(hex).toArray();
const HIDE = rgb("#8b1f17");
const HIDE_DARK = rgb("#471815");
const HIDE_BACK = rgb("#5d1b16");
const HIDE_PALE = rgb("#843f2c");
const SCUTE = rgb("#988159");
const SCUTE_DARK = rgb("#5f4837");
const PLATE = rgb("#45281e");
const PLATE_EDGE = rgb("#9b7a56");
const SPIKE = rgb("#662618");
const SPIKE_EDGE = rgb("#7d583f");
const SPIKE_TIP = rgb("#2a1f1c");
/** Bare horn, where the end of a spike has worn down. */
const HORN_WORN = rgb("#ad987c");
const EYE_RIM = rgb("#7a3a10");
const IRIS = rgb("#ffc44d");
const IVORY = rgb("#c9b88f");
const IVORY_ROOT = rgb("#5e472c");
const TOOTH = rgb("#a88e58");
const MOUTH = rgb("#4a1016");
const TONGUE = rgb("#8f3b42");
const SKIN = rgb("#602116");
const SKIN_THIN = rgb("#853524");
const SKIN_DARK = rgb("#311510");
/** The bare groove of an old scar, and the skin that healed along its edges. */
const SCAR = rgb("#5a2a21");
const SCAR_EDGE = rgb("#87503e");
const MUD = rgb("#51422f");
const SOOT = rgb("#271b18");
const PUPIL = rgb("#120606");

/** Smooth noise between 0 and 1, with one bump about every unit. */
function noise(p) {
    const cell = p.map(Math.floor);
    const f = p.map((x, k) => smoothstep(0, 1, x - cell[k]));
    const value = (i, j, k) => {
        const x = Math.sin((cell[0] + i) * 127.1 + (cell[1] + j) * 311.7 + (cell[2] + k) * 74.7) * 43758.5453;
        return x - Math.floor(x);
    };
    const row = (j, k) => lerp(value(0, j, k), value(1, j, k), f[0]);
    return lerp(lerp(row(0, 0), row(1, 0), f[1]), lerp(row(0, 1), row(1, 1), f[1]), f[2]);
}

// ---- which bones move a point --------------------------------------------------------------

/**
 * The bones that move a point `t` of the way along bone `i` of `chain`: at a joint its two
 * bones share it, so the skin bends in a curve.
 */
function chainWeights(chain, i, t) {
    const other = t < 0.5 ? i - 1 : i + 1;
    const share = Math.abs(t - 0.5);
    if (!chain[other]) return [[chain[i], 1]];
    return [
        [chain[i], 1 - share],
        [chain[other], share],
    ];
}

/** Adds up shares of the same bone, keeps the four largest and makes them add up to 1. */
function tidyWeights(weights) {
    const total = new Map();
    for (const [bone, w] of weights) total.set(bone, (total.get(bone) || 0) + w);
    const kept = [...total].filter(([, w]) => w > 0.01).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = kept.reduce((s, [, w]) => s + w, 0);
    return kept.map(([bone, w]) => [bone, w / sum]);
}
const mirrorWeights = (weights) => weights.map(([bone, w]) => [mirrorBone(bone), w]);
const mirrorBone = (bone) => bone.replace(/L(\d*)$/, "R$1");
const blendWeights = (a, b, t) => [...a.map(([bone, w]) => [bone, w * (1 - t)]), ...b.map(([bone, w]) => [bone, w * t])];

// ---- the body ------------------------------------------------------------------------------

/** The body from the tail's tip to the back of the head: [y, z, half width, height above, depth below]. */
const trunk = loft([
    [-3.2, -76, 0.35, 0.4, 0.35],
    [-3.2, -63, 1.2, 1.3, 1.1],
    [-3.2, -54, 1.9, 2.0, 1.7],
    [-3.2, -45, 2.4, 2.6, 2.0],
    [-3.2, -36, 3.0, 3.2, 2.5],
    [-3.3, -25.3, 3.4, 3.7, 3.1],
    [-3.3, -13.7, 4.4, 4.9, 4.4],
    [-3.5, -2.6, 6.4, 6.4, 6.6],
    [-3.2, 4.3, 6.9, 6.4, 6.6],
    [-3.1, 12.9, 6.6, 6.6, 7.2],
    [-3.4, 21.2, 8.0, 7.6, 9.6],
    [-3.5, 28.2, 8.0, 7.6, 9.8],
    [-1.6, 35.4, 6.7, 6.3, 7.8],
    [2.1, 40.9, 5.8, 5.4, 6.2],
    [6.2, 44.4, 5.2, 4.8, 5.3],
    [10.8, 47.2, 4.8, 4.4, 4.7],
    [15.2, 50.6, 4.6, 4.2, 4.4],
]);

/** The bones along the trunk from tail to head, and where each begins. */
const trunkChain = [
    ...[7, 6, 5, 4, 3, 2, 1].map((n) => ["Tail00" + n, n === 7 ? null : joint["Tail00" + (n + 1)]]),
    ["Spine001", joint.Spine001],
    ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => ["Spine00" + n, joint["Spine00" + n]]),
    ["SkullControl", joint.SkullControl],
];
const trunkBones = trunkChain.map(([name]) => name);
const trunkStarts = trunkChain.map(([, at]) => (at ? trunk.at(at) : 0));
function trunkWeights(p) {
    const s = trunk.at(p);
    let i = trunkStarts.length - 1;
    while (i > 0 && trunkStarts[i] > s) i--;
    const end = trunkStarts[i + 1] ?? trunkStarts[i] + 8;
    return chainWeights(trunkBones, i, clamp((s - trunkStarts[i]) / (end - trunkStarts[i])));
}

/** Weights along a limb: its bones, and the points where they begin and the last one ends. */
function limbWeights(names, points) {
    return (p) => {
        let best = null;
        for (let i = 0; i < names.length; i++) {
            const ab = sub(points[i + 1], points[i]);
            const t = clamp(dot(sub(p, points[i]), ab) / dot(ab, ab));
            const d = length(sub(p, mix(points[i], points[i + 1], t)));
            if (!best || d < best.d) best = { d, i, t };
        }
        return chainWeights(names, best.i, best.t);
    };
}

const WRIST = joint.ClawL;
const ANKLE = joint.FootL;
/** The ground the feet stand on. */
const GROUND = -25.9;
const wingWeights = limbWeights(["ShoulderL", "ArmL", "ForearmL"], [joint.ShoulderL, joint.ArmL, joint.ForearmL, WRIST]);
const legWeights = limbWeights(["ThighL", "ShinL"], [joint.ThighL, joint.ShinL, ANKLE]);
const rigid = (bone) => () => [[bone, 1]];
/** The head's bones all move as one but for the jaw. */
const headWeights = rigid("Head001");
const jawWeights = rigid("Jaw001");

/** The toes: where each knuckle and each tip lies, from the ankle and from the wrist. */
const HIND_TOES = [
    [[-2.6, -0.5, 5.0], [-3.6, -1.25, 9.0]],
    [[0.1, -0.3, 5.9], [0.2, -1.2, 10.6]],
    [[2.7, -0.5, 4.8], [4.0, -1.25, 8.6]],
].map((toe) => toe.map((p) => add(ANKLE, p)));
const HAND_TOES = [
    [[-1.8, -1.7, 3.4], [-3.0, -2.85, 6.5]],
    [[0.2, -1.6, 4.2], [0.3, -2.8, 8.0]],
    [[2.1, -1.7, 3.2], [3.5, -2.85, 6.1]],
].map((toe) => toe.map((p) => add(WRIST, p)));

const elbow = joint.ForearmL;
const along = (a, b, t) => mix(a, b, t);
/** The body's parts: a field, how softly it melts into the ones before it, and the bones that move it. The left side stands for both. */
const parts = [
    { field: trunk, soft: 0, weights: trunkWeights },
    // shoulders and breast muscles, which drive the wings
    { field: ellipsoid([6.2, 0.2, 26.5], [5.0, 5.0, 7.0]), soft: 4, weights: (p) => blendWeights(trunkWeights(p), wingWeights(p), 0.35) },
    { field: ellipsoid([4.0, -7.0, 28.5], [4.6, 5.2, 6.8]), soft: 3, weights: trunkWeights },
    // the wing's arm
    { field: cone(joint.ShoulderL, along(joint.ArmL, elbow, 0.1), 4.6, 4.5), soft: 4, weights: wingWeights },
    { field: cone(joint.ArmL, elbow, 4.5, 2.7), soft: 3, weights: wingWeights },
    { field: ellipsoid(add(along(joint.ArmL, elbow, 0.42), [0, 1.0, 0.6]), [5.4, 3.3, 3.5], 0), soft: 2.5, weights: wingWeights },
    { field: cone(elbow, along(elbow, WRIST, 0.3), 3.1, 3.6), soft: 1.5, weights: wingWeights },
    { field: cone(along(elbow, WRIST, 0.28), WRIST, 3.6, 2.0), soft: 1.5, weights: wingWeights },
    { field: cone(elbow, add(elbow, [-1.4, 1.6, -3.0]), 2.2, 0.9), soft: 1.6, weights: wingWeights },
    // the hand it walks on
    { field: cone(WRIST, add(WRIST, [0.1, -1.3, 1.9]), 2.5, 2.1), soft: 1.5, weights: rigid("ClawL") },
    ...HAND_TOES.flatMap(([knuckle, tip]) => [
        { field: cone(add(WRIST, [0, -1.2, 1.0]), knuckle, 1.6, 1.35), soft: 1, weights: rigid("ClawL") },
        { field: cone(knuckle, tip, 1.35, 0.85), soft: 0.6, weights: rigid("ClawL") },
    ]),
    // the hind leg
    { field: ellipsoid([6.0, -7.0, 4.4], [4.2, 7.6, 7.4], -0.25), soft: 3.5, weights: (p) => blendWeights(legWeights(p), trunkWeights(p), 0.45 * smoothstep(-8, -1, p[1])) },
    { field: cone(joint.ThighL, joint.ShinL, 5.6, 2.9), soft: 3, weights: legWeights },
    { field: cone(joint.ShinL, along(joint.ShinL, ANKLE, 0.5), 2.7, 2.0), soft: 2, weights: legWeights },
    { field: cone(along(joint.ShinL, ANKLE, 0.45), ANKLE, 2.0, 1.9), soft: 1, weights: legWeights },
    { field: cone(joint.ShinL, add(joint.ShinL, [-0.3, 0.6, -2.2]), 1.9, 0.8), soft: 1.5, weights: legWeights },
    { field: cone(ANKLE, add(ANKLE, [0.1, -0.2, 3.6]), 1.95, 1.7), soft: 1.2, weights: rigid("FootL") },
    { field: cone(ANKLE, add(ANKLE, [-0.3, -1.1, -2.8]), 1.5, 0.8), soft: 1, weights: rigid("FootL") },
    ...HIND_TOES.flatMap(([knuckle, tip]) => [
        { field: cone(add(ANKLE, [0, -0.2, 2.0]), knuckle, 1.5, 1.35), soft: 0.8, weights: rigid("FootL") },
        { field: cone(knuckle, tip, 1.35, 0.8), soft: 0.6, weights: rigid("FootL") },
    ]),
];

// ---- the head ------------------------------------------------------------------------------

/** The upper lip's height along the snout: it hooks down into a beak at the front. */
const lip = (z) => 16.5 + 0.5 * Math.sin((z - 57) * 0.5) - 1.2 * smoothstep(68.5, 72.5, z);
const snout = loft([
    [17.2, 53, 5.6, 4.4, 5.0],
    [17.4, 57, 5.2, 4.0, 4.0],
    [17.2, 61, 4.3, 3.2, 3.2],
    [16.9, 65, 3.6, 2.7, 2.8],
    [16.6, 69, 3.2, 2.5, 2.7],
    [16.0, 71.6, 2.7, 2.3, 2.6],
]);
const skullParts = [
    { field: ellipsoid([0, 17.8, 52.8], [5.7, 5.1, 5.6]), soft: 3 },
    { field: snout, soft: 1.5 },
    // the jaw's muscle, the brow and the cheekbone
    { field: ellipsoid([4.1, 15.6, 54.8], [2.5, 4.2, 4.4]), soft: 1.5 },
    { field: cone([4.4, 21.0, 55.4], [3.3, 20.1, 62.2], 1.3, 0.75), soft: 0.9 },
    { field: cone([5.3, 17.9, 56.6], [3.7, 17.5, 64.5], 0.95, 0.4), soft: 0.8 },
    // the nose, and a ridge from each side of it up to the brow
    { field: ellipsoid([1.5, 18.1, 70.4], [1.7, 1.6, 2.1]), soft: 0.9 },
    { field: cone([2.6, 20.1, 61.5], [1.6, 18.9, 69.5], 0.8, 0.6), soft: 0.8 },
].map((part) => ({ ...part, weights: headWeights }));
parts.push(...skullParts);

const eyeSocket = ellipsoid([4.9, 18.95, 59.8], [1.3, 0.8, 1.5], 0.25);
const nostril = ellipsoid([2.1, 18.5, 71.8], [0.7, 0.45, 0.8], 0.4);
const palate = ellipsoid([0, 15.8, 64.5], [2.0, 1.9, 7]);
/** What is cut out of the head: its mouth, eye sockets and nostrils. */
function carve(d, p) {
    if (p[2] < 50 || p[1] < 8) return d;
    const mouth = Math.max(p[1] - lip(p[2]), 56.4 - p[2]);
    d = -blend(-d, mouth, 0.5);
    d = -blend(-d, palate(p), 0.3);
    d = -blend(-d, eyeSocket(p), 0.4);
    return -blend(-d, nostril(p), 0.3);
}

/** The body's field for a point on either side. */
function body(point) {
    const p = [Math.abs(point[0]), point[1], point[2]];
    let d = parts[0].field(p);
    for (let i = 1; i < parts.length; i++) d = blend(d, parts[i].field(p), parts[i].soft);
    return carve(d, p);
}
/** How far (units) one part's bones reach into its neighbour. */
const WEIGHT_REACH = 1.3;
/** The bones that move a point of the body: those of the parts it lies on. */
function bodyWeights(point) {
    const p = [Math.abs(point[0]), point[1], point[2]];
    const distances = parts.map((part) => part.field(p));
    const least = Math.min(...distances);
    const all = [];
    parts.forEach((part, i) => {
        const share = Math.exp((least - distances[i]) / WEIGHT_REACH);
        if (share > 0.03) all.push(...part.weights(p).map(([bone, w]) => [bone, w * share]));
    });
    const weights = tidyWeights(all);
    return point[0] < 0 ? mirrorWeights(weights) : weights;
}

/** How far the jaw stands open in the bind pose (radians), and the hinge it turns about. */
const JAW_OPEN = 0.25;
const HINGE = joint.Jaw001;
/** Where a point of the closed jaw lies in the bind pose, and back. */
const turnJaw = (p, angle) => {
    const [y, z] = [p[1] - HINGE[1], p[2] - HINGE[2]];
    return [p[0], HINGE[1] + y * Math.cos(angle) - z * Math.sin(angle), HINGE[2] + z * Math.cos(angle) + y * Math.sin(angle)];
};
const openJaw = (p) => turnJaw(p, JAW_OPEN);
const closedJaw = (p) => turnJaw(p, -JAW_OPEN);
const jawLine = loft([
    [14.4, 55, 4.4, 2.0, 3.5],
    [14.3, 59, 4.1, 2.0, 3.1],
    [14.4, 63, 3.4, 1.9, 2.7],
    [14.5, 67, 2.9, 1.7, 2.4],
    [14.6, 69.8, 2.4, 1.4, 2.2],
]);
const jawParts = [cone([4.0, 17.6, 54.6], [3.7, 14.2, 58.5], 1.8, 1.8), ellipsoid([0, 13.1, 69.0], [2.0, 1.7, 2.0])];
const jawTrough = ellipsoid([0, 16.2, 63.5], [2.0, 1.7, 7.0]);
/** The lower jaw's field, closed. */
function closedJawField(point) {
    const p = [Math.abs(point[0]), point[1], point[2]];
    let d = blend(jawLine(p), jawParts[1](p), 1.2);
    d = -blend(-d, lip(p[2]) - 0.35 - p[1], 0.4);
    d = -blend(-d, jawTrough(p), 0.3);
    return blend(d, jawParts[0](p), 1.2);
}
const jaw = (p) => closedJawField(closedJaw(p));

// ---- collecting triangles ------------------------------------------------------------------

/** The model's vertices and triangles so far. */
const mesh = { position: [], normal: [], colour: [], weights: [], indices: [] };
/** Triangles that throw soft shadows in the folds (the wings' skin does not). */
const solid = [];

function addVertex(position, normal, colour, scaly, weights) {
    mesh.position.push(...position);
    mesh.normal.push(...normal);
    mesh.colour.push(...colour, scaly);
    mesh.weights.push(weights);
    return mesh.weights.length - 1;
}

/**
 * Adds a piece of triangles: `points` ({ p, colour, scaly = 0, weights, n? }) and `faces` (index
 * triples). Normals it lacks are the average of its faces'; `flat` gives every face its own.
 * With `both` the piece is added again on the right side; `side` -1 adds it only there.
 */
function addPiece(points, faces, { flat = false, both = true, side: only = 0, shadows = true } = {}) {
    if (flat) {
        points = faces.flat().map((i) => points[i]);
        faces = faces.map((_, i) => [i * 3, i * 3 + 1, i * 3 + 2]);
    }
    const sums = points.map(() => [0, 0, 0]);
    for (const [a, b, c] of faces) {
        const n = cross(sub(points[b].p, points[a].p), sub(points[c].p, points[a].p));
        for (const i of [a, b, c]) sums[i] = add(sums[i], n);
    }
    for (const side of only ? [only] : both ? [1, -1] : [1]) {
        const flip = (v) => [v[0] * side, v[1], v[2]];
        const first = mesh.weights.length;
        points.forEach((v, i) => addVertex(flip(v.p), flip(v.n || normalize(sums[i])), v.colour, v.scaly || 0, side === 1 ? v.weights : mirrorWeights(v.weights)));
        for (const [a, b, c] of faces) {
            const face = side === 1 ? [a, b, c] : [a, c, b];
            mesh.indices.push(...face.map((i) => first + i));
            if (shadows) solid.push(...face.map((i) => first + i));
        }
    }
}

/**
 * A tapering tube through `points`: `radius(t)`, `colour(t)` and `weights(t, p)` along it
 * (t from 0 to 1). It ends in a point; its open start lies inside the body. `squash` flattens it
 * across (to its sides) and upwards.
 */
function addTube(points, radius, colour, weights, { sides = 6, squash = [1, 1], both = true, side = 0, flat = false, scaly = 0 } = {}) {
    const rows = points.slice(0, -1).map((p, i) => {
        const t = i / (points.length - 1);
        const ahead = normalize(sub(points[i + 1], points[Math.max(0, i - 1)]));
        const across = normalize(cross(Math.abs(ahead[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], ahead));
        const up = cross(ahead, across);
        return Array.from({ length: sides }, (_, k) => {
            const a = (k / sides) * Math.PI * 2;
            const at = add(p, add(scale(across, Math.cos(a) * radius(t) * squash[0]), scale(up, Math.sin(a) * radius(t) * squash[1])));
            return { p: at, colour: colour(t), scaly, weights: weights(t, p) };
        });
    });
    const all = rows.flat();
    const faces = [];
    for (let i = 0; i < rows.length - 1; i++)
        for (let k = 0; k < sides; k++) {
            const [a, b] = [i * sides + k, i * sides + ((k + 1) % sides)];
            faces.push([a, b, b + sides], [a, b + sides, a + sides]);
        }
    all.push({ p: points[points.length - 1], colour: colour(1), weights: weights(1, points[points.length - 1]) });
    const last = (rows.length - 1) * sides;
    for (let k = 0; k < sides; k++) faces.push([last + k, last + ((k + 1) % sides), all.length - 1]);
    addPiece(all, faces, { both, side, flat });
}

/** A claw, tooth or spike from `root` to `tip`, bent by `bend` in its middle. */
function addSpike(root, tip, radius, bend, weights, { from = IVORY_ROOT, to = IVORY, sides = 5, both = true, steps = 2 } = {}) {
    const middle = add(mix(root, tip, 0.5), bend);
    const points = Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        return mix(mix(root, middle, t), mix(middle, tip, t), t);
    });
    addTube(points, (t) => radius * (1 - t * 0.75), (t) => mix(from, to, clamp(t * 1.6)), () => weights, { sides, both });
}

// ---- where the plates and scutes lie ---------------------------------------------------------

/** How far along the trunk the plates start (they run to the tail), and where the scutes start and end. */
const PLATES_START = trunk.at([0, 14.5, 50]);
const SCUTES_START = trunk.at([0, 12.6, 48.6]);
const SCUTES_END = trunk.at([0, -3.2, 12]);
/** How far to each side of the middle a scute reaches (radians). */
const scuteSpread = (s) => lerp(0.62, 0.74, smoothstep(4.6, 7.5, trunk.line(s).width));

/** Where a point lies as seen from the trunk's line: how far along it (`s`), and the angle from straight up. */
function aroundTrunk(p) {
    const s = clamp(trunk.at(p), 0.01, trunk.extent - 0.01);
    const { point, along: ahead } = trunk.line(s);
    const out = sub(p, point);
    return { s, angle: Math.atan2(Math.abs(out[0]), out[1] * ahead[2] - out[2] * ahead[1]) };
}

/** How far the skin draws back under the plates and scutes, so it does not come through them as the body bends. */
const PRESSED = 0.8;
/** How far under a plate or scute a point of the skin lies: 0 beside them .. 1 well below one. */
function covered(p) {
    const { s, angle } = aroundTrunk(p);
    if (s > SCUTES_END + 2 && s < SCUTES_START - 1) {
        const scute = smoothstep(0.02, 0.2, angle - Math.PI + scuteSpread(s));
        if (scute) return scute;
    }
    return s < PLATES_START - 1 ? smoothstep(0.45, 0.25, angle) * clamp(trunk.line(s).width / 5) : 0;
}

// ---- old scars -------------------------------------------------------------------------------

/** The cuts that healed, on one side or the other: the points each runs through (near the skin is near enough), and half its width at its widest. */
const SCARS = [
    // the rake of a claw over the left upper arm; its middle cut has a gap
    { through: [[14, 0, 31.5], [15.5, 7, 27], [17.5, 7.5, 20.5]], width: 0.7 },
    { through: [[17, -1.5, 30.5], [18.5, 5, 28.5], [19.3, 7, 26]], width: 0.65 },
    { through: [[19.8, 7.5, 24], [21, 7.5, 21], [21.8, 6, 17]], width: 0.6 },
    { through: [[21.4, 0, 28.5], [22.6, 6, 25.5], [24, 7.5, 20.5]], width: 0.7 },
    // along the right forearm
    { through: [[-35, 7, 27], [-42, 8, 29], [-51, 3, 34]], width: 0.8 },
    // down the right haunch, and beside the plates on the right of the back
    { through: [[-9, -5, 9], [-11, -9, 6], [-9.5, -16, 2]], width: 0.85 },
    { through: [[-9.5, -5, 3], [-10.5, -8.5, 1], [-9.5, -13, -1]], width: 0.65 },
    { through: [[-4.8, 5, 28], [-7, 3, 21], [-5.6, 2.6, 14]], width: 0.85 },
    // across the right of the neck
    { through: [[-3.8, 10, 40], [-6, 5, 43], [-5, 1, 46]], width: 0.9 },
    { through: [[-4, 6.5, 37], [-6.5, 1, 40], [-5, -3, 43]], width: 0.75 },
    // over the bridge of the nose, and on the right cheek
    { through: [[-3.4, 17.8, 62.5], [0, 21, 65.5], [3.4, 17.6, 68.6]], width: 0.75 },
    { through: [[-6, 18.5, 52], [-6, 15.5, 56], [-4.4, 14.8, 60]], width: 0.65 },
    // on the rump and on the tail
    { through: [[3.8, 3.5, 2], [6, 2, -3], [5, -0.5, -8]], width: 0.8 },
    { through: [[-2.6, 0.5, -19], [-3.8, -0.8, -24], [-3.2, -2.4, -29]], width: 0.8 },
].map(({ through, width }) => ({ width, line: spline(through, 3).map(onSkin) }));
/** Where bolts went in: a pucker each, and half its width. */
const BOLT_SCARS = [
    [[8, -5, 33], 1.5],
    [[-10, -14, 6], 1.3],
    [[-8.5, -1, 33], 1.2],
].map(([p, size]) => ({ at: onSkin(p), size }));

/** The body's skin nearest to a point that lies near it. */
function onSkin(p) {
    for (let i = 0; i < 8; i++) p = sub(p, scale(gradient(body, p), body(p) * 0.8));
    return p;
}

/** How far a point lies from the edge of the nearest scar. */
function scarDistance(p) {
    let least = Infinity;
    for (const { line, width } of SCARS) for (const q of line) least = Math.min(least, length(sub(p, q)) - width);
    for (const { at, size } of BOLT_SCARS) least = Math.min(least, length(sub(p, at)) - size);
    return least;
}

/** A scar from its edge to its middle: how far out (of its half width), how high it stands on the skin, its colour (none: the hide's), and how scaly it is. */
const SCAR_OUTSIDE = [1, -0.12, null, 1];
const SCAR_LIP = [0.72, 0.24, SCAR_EDGE, 0.5];
const SCAR_GROOVE = [0, 0.05, SCAR, 0.25];

/** The point of a scar that lies at `p` moved by `aside`, given its row of the profile above. */
function scarPoint(p, aside, height, colour, scaly) {
    const at = onSkin(add(p, aside));
    const n = gradient(body, at);
    const tone = 0.75 + 0.5 * noise(scale(at, 0.9));
    return { p: add(at, scale(n, height)), colour: colour ? scale(colour, tone) : hideColour(at, n), scaly, weights: bodyWeights(at) };
}

/** Shallow, bare grooves that break through the scales. */
function addScars() {
    for (const { line, width } of SCARS) {
        const rows = line.map((p, i) => {
            const ahead = normalize(sub(line[Math.min(i + 1, line.length - 1)], line[Math.max(i - 1, 0)]));
            const across = normalize(cross(gradient(body, p), ahead));
            // thin at its ends and uneven along the way
            const wide = width * (0.2 + 0.8 * Math.sin((i / (line.length - 1)) * Math.PI) ** 0.9) * (0.6 + 0.6 * noise(scale(p, 1.3)));
            const strays = 0.7 * (noise(scale(p, 0.8)) - 0.5) * width;
            const point = (side, [out, height, colour, scaly]) => scarPoint(p, scale(across, side * out * wide + strays), height, colour, scaly);
            return [point(-1, SCAR_OUTSIDE), point(-1, SCAR_LIP), point(1, SCAR_GROOVE), point(1, SCAR_LIP), point(1, SCAR_OUTSIDE)];
        });
        addGrid(rows, { both: false });
    }
    const around = 6;
    for (const { at, size } of BOLT_SCARS) {
        const n = gradient(body, at);
        const across = normalize(cross([0, 1, 0], n));
        const up = cross(n, across);
        const rows = [SCAR_OUTSIDE, SCAR_LIP].map(([out, height, colour, scaly]) =>
            Array.from({ length: around + 1 }, (_, k) => {
                const turn = (k / around) * Math.PI * 2;
                return scarPoint(at, scale(add(scale(across, Math.cos(turn)), scale(up, Math.sin(turn))), size * out), height, colour, scaly);
            }),
        );
        rows.push(rows[0].map(() => scarPoint(at, [0, 0, 0], ...SCAR_GROOVE.slice(1))));
        addGrid(rows, { both: false });
    }
}

// ---- the body's skin -----------------------------------------------------------------------

/** The hide's colour at a point of the body with normal `n`. */
function hideColour(p, n) {
    const x = Math.abs(p[0]);
    const patches = noise(scale(p, 0.22)) * 0.6 + noise(scale(p, 0.55)) * 0.4;
    let colour = mix(HIDE, HIDE_DARK, smoothstep(0.42, 0.68, patches) * 0.85);
    // darker along the back and the outside of the limbs, paler below
    colour = mix(colour, HIDE_BACK, smoothstep(0.35, 0.95, n[1]) * 0.6);
    colour = mix(colour, HIDE_PALE, smoothstep(0.2, 0.9, -n[1]) * 0.45);
    // dried mud on the feet and the hands it walks on, and along the belly and the tail
    const splashes = noise(add(scale(p, 0.7), [40, 0, 0]));
    const low = Math.max(smoothstep(-19, -25, p[1]), smoothstep(8, 3, length(sub([x, p[1], p[2]], WRIST))), 0.6 * smoothstep(0.3, 0.9, -n[1]));
    colour = mix(colour, MUD, 0.7 * low * smoothstep(0.25, 0.6, splashes + 0.3 * low));
    // round a scar the hide stayed dark
    colour = mix(colour, HIDE_DARK, 0.5 * smoothstep(2.6, 0.8, scarDistance(p)));
    // under the plates and scutes the skin has their colour, for where they part as the body bends
    const { angle, s } = aroundTrunk(p);
    if (s > SCUTES_END && s < SCUTES_START) colour = mix(colour, mix(SCUTE_DARK, SCUTE, 0.7), smoothstep(0.12, 0, Math.PI - angle - scuteSpread(s)));
    if (s < PLATES_START && angle < 0.35) colour = PLATE;
    const isHead = p[2] > 50 && p[1] > 8;
    if (isHead) {
        // dark round the eyes, and red inside the mouth
        colour = mix(colour, HIDE_DARK, 0.45 * smoothstep(3.0, 1.4, length(sub([x, p[1], p[2]], [4.3, 19.1, 59.8]))));
        // its own fire has blackened the lips and the nose
        colour = mix(colour, SOOT, 0.35 * Math.max(smoothstep(70, 72.5, p[2]), smoothstep(1.4, 0.3, Math.abs(p[1] - lip(p[2]))) * smoothstep(57, 63, p[2])));
        if (p[2] > 56.6 && n[1] < -0.45 && p[1] < lip(p[2]) + 1.9) colour = MOUTH;
        if (p[2] > 55.8 && p[2] < 57.4 && n[2] > 0.5 && p[1] < lip(p[2]) + 0.4 && x < 4.6) colour = MOUTH;
        if (nostril([x, p[1], p[2]]) < 0.2) colour = PUPIL;
    }
    // the toes darken towards their claws
    const toes = Math.min(...[...HIND_TOES, ...HAND_TOES].map(([, tip]) => length(sub([x, p[1], p[2]], tip))));
    return mix(colour, HIDE_DARK, 0.45 * smoothstep(5, 1, toes));
}

/** Simplifies `surface` (see polygonize) to about `triangles`, and returns its corners and faces. */
function simplify({ positions, indices }, triangles, keepBorder = false) {
    const [kept] = MeshoptSimplifier.simplify(indices, positions, 3, triangles * 3, 1, keepBorder ? ["LockBorder"] : []);
    const used = new Map();
    const points = [];
    const faces = [];
    for (let i = 0; i < kept.length; i += 3)
        faces.push(
            [0, 1, 2].map((k) => {
                const old = kept[i + k];
                if (!used.has(old)) {
                    used.set(old, points.length);
                    points.push([...positions.subarray(old * 3, old * 3 + 3)]);
                }
                return used.get(old);
            }),
        );
    return { points, faces };
}

/** Triangles for the head and for the rest of the body, whose skin is much smoother. */
const HEAD_TRIANGLES = 2200;
const BODY_TRIANGLES = 4600;
const JAW_TRIANGLES = 520;

function addBody() {
    const surface = polygonize(body, [-68, -28, -78], [68, 25, 76], 0.36);
    // the head keeps more of its triangles; the cut between the two stays as it is
    const inHead = [];
    const rest = [];
    for (let i = 0; i < surface.indices.length; i += 3) {
        const [y, z] = [1, 2].map((k) => surface.positions[surface.indices[i] * 3 + k]);
        (z > 50 && y > 9 ? inHead : rest).push(surface.indices[i], surface.indices[i + 1], surface.indices[i + 2]);
    }
    for (const [indices, triangles] of [
        [inHead, HEAD_TRIANGLES],
        [rest, BODY_TRIANGLES],
    ]) {
        const { points, faces } = simplify({ positions: surface.positions, indices: new Uint32Array(indices) }, triangles, true);
        addPiece(
            points.map((p) => {
                const n = gradient(body, p);
                return { p: sub(p, scale(n, PRESSED * covered(p))), n, colour: hideColour(p, n), scaly: p[1] > 8 && p[2] > 56 && p[1] < lip(p[2]) + 1 && n[1] < -0.45 ? 0 : 1, weights: bodyWeights(p) };
            }),
            faces,
            { both: false },
        );
    }
}

function addJaw() {
    const { points, faces } = simplify(polygonize(jaw, [-7, 2, 48], [7, 22, 76], 0.3), JAW_TRIANGLES);
    addPiece(
        points.map((p) => {
            const n = gradient(jaw, p);
            const inside = n[1] > 0.3 && Math.abs(p[0]) < 3.6 && closedJaw(p)[2] > 57;
            const under = smoothstep(0.35, 0.8, -n[1]);
            return { p, n, colour: inside ? MOUTH : mix(hideColour(p, n), SCUTE, under * 0.75), scaly: inside ? 0 : 1, weights: jawWeights() };
        }),
        faces,
        { both: false },
    );
    // the tongue
    const tongue = [[14.6, 57.5, 1.5], [15.3, 60, 1.6], [15.7, 63.5, 1.5], [15.5, 66.5, 1.15], [15.9, 68.6, 0.5]];
    const rows = tongue.map(([y, z, w]) => [-w, 0, w].map((x) => ({ p: openJaw([x, y - (x ? 0 : 0.35), z]), colour: mix(MOUTH, TONGUE, smoothstep(57, 62, z)), weights: jawWeights() })));
    addGrid(rows, { both: false });
}

/** A sheet of quads through `rows` of points, whose front faces the side it is seen from when its rows run away and its points to the left. */
const addGrid = (rows, options) => addPiece(rows.flat(), gridFaces(rows.length, rows[0].length), options);

/** The two triangles in each square of a grid of points, `count` rows of `width`. */
function gridFaces(count, width) {
    const faces = [];
    for (let i = 0; i < count - 1; i++)
        for (let k = 0; k < width - 1; k++) {
            const a = i * width + k;
            faces.push([a, a + width, a + 1], [a + 1, a + width, a + width + 1]);
        }
    return faces;
}

// ---- the plates down the back and the scutes down the front ----------------------------------

/** Where the body's surface lies when seen from the trunk's line at `s`, at `angle` from straight up (radians, to the left), `lift` above it. */
function surfaceAt(s, angle, lift = 0) {
    const { point, along: ahead } = trunk.line(clamp(s, 0.01, trunk.extent - 0.01));
    const up = [0, ahead[2], -ahead[1]];
    const direction = add(scale(up, Math.cos(angle)), [Math.sin(angle), 0, 0]);
    let near = 0;
    while (body(add(point, scale(direction, near + 0.25))) < 0 && near < 16) near += 0.25;
    let far = near + 0.25;
    for (let i = 0; i < 12; i++) {
        const middle = (near + far) / 2;
        if (body(add(point, scale(direction, middle))) < 0) near = middle;
        else far = middle;
    }
    return add(point, scale(direction, near + lift));
}

/**
 * A plate lying on the trunk like a roof tile, across `angles` (from one side to the other), from
 * `front` back to `back`: its front edge tucks under the plate before it, its back edge stands
 * `lift` clear of the skin and runs back to a point `reach` further on. `ridge` raises its middle.
 */
function addPlate({ front, back, angles, tuck = 0.12, lift, reach, ridge, colours }) {
    const middle = (angles.length - 1) / 2;
    const row = (s, height, isEdge, colour) =>
        angles.map((angle, k) => {
            const centred = 1 - Math.abs(k - middle) / middle;
            const at = isEdge ? s - reach * centred : s;
            const p = surfaceAt(at, angle, height * (0.35 + 0.65 * Math.min(1, centred * 2)) + (isEdge ? ridge * (centred === 1 ? 1 : 0) : ridge * 0.35 * (centred === 1 ? 1 : 0)));
            // grime, most of it low down
            const dirt = 0.64 * smoothstep(0.35, 0.75, noise(scale(p, 0.45)) + 0.25 * smoothstep(2, -12, p[1]));
            return { p, colour: mix(colour, MUD, dirt), scaly: 0.3, weights: bodyWeights(surfaceAt(at, angle, -0.4)) };
        });
    const rows = [row(front, tuck, false, colours[0]), row(lerp(front, back, 0.75), lift * 0.8, false, mix(colours[0], colours[1], 0.35)), row(back, lift, true, colours[1])];
    // the back edge folds down to the skin
    const under = row(back + 0.3, -0.35, true, scale(colours[0], 0.5));
    // both sheets face away from the body, whichever way its angles run
    const order = (list) => list.map((r) => [...r].reverse());
    addGrid(order(rows), { both: false });
    addGrid(order([rows[2], under]), { both: false });
}

function addPlates() {
    let s = PLATES_START;
    while (s > 6) {
        const { width } = trunk.line(s);
        const size = clamp(width * 0.62, 1.2, 4.0);
        const onNeck = s > trunk.at(joint.Spine005);
        const spread = onNeck ? 0.62 : 0.5;
        addPlate({
            front: s + size * 0.25,
            back: s - size * 0.95,
            angles: [-spread, -spread * 0.5, 0, spread * 0.5, spread],
            lift: 0.35 + width * 0.05,
            reach: size * 0.45,
            ridge: 0.25 + width * (onNeck ? 0.2 : 0.16),
            colours: [PLATE, PLATE_EDGE],
        });
        s -= size;
    }
    // the scutes, from the throat to between the hind legs
    s = SCUTES_START;
    while (s > SCUTES_END + 1) {
        const { width } = trunk.line(s);
        const size = clamp(width * 0.5, 1.6, 3.9);
        const spread = scuteSpread(s);
        addPlate({
            front: s + size * 0.3,
            back: s - size * 0.9,
            angles: [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((k) => Math.PI + k * spread),
            tuck: width * 0.06,
            lift: 0.4 + width * 0.08,
            reach: size * 0.12,
            ridge: 0,
            colours: [mix(SCUTE_DARK, SCUTE, 0.35), SCUTE],
        });
        s -= size;
    }
}

/** The same scale on both sides of the trunk (see addShingle), but none where a scar runs. */
function addShingles(s, angle, long, half) {
    for (const side of [1, -1]) {
        const middle = surfaceAt(s - long * 0.6, angle, 0);
        if (scarDistance([middle[0] * side, middle[1], middle[2]]) > 0.6) addShingle(s, angle, long, half, side);
    }
}

/** A scale lying on the trunk at `s` and `angle` (see surfaceAt), `long` towards the tail and `half` an angle wide to each side; its pointed end stands a little clear of the skin. `side` is 1 for the left. */
function addShingle(s, angle, long, half, side) {
    const at = (along, aside, lift, colour) => ({ p: surfaceAt(s - along * long, angle + aside * half, lift), colour, scaly: 0.6, weights: bodyWeights(surfaceAt(s - along * long, angle + aside * half, -0.4)) });
    const edge = mix(HIDE, SPIKE_EDGE, 0.3);
    const points = [at(0, -0.6, 0.05, HIDE_DARK), at(0, 0, 0.25, HIDE_DARK), at(0, 0.6, 0.05, HIDE_DARK), at(0.55, -1, 0.3, HIDE), at(0.55, 0, 0.7, HIDE), at(0.55, 1, 0.3, HIDE), at(1, 0, 0.95, edge)];
    addPiece(points, [[0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [3, 4, 6], [4, 5, 6]], { side });
}

/** Scale spikes down the neck, with a low web of skin between their roots, and a few on the tail's tip. */
function addNeckAndTailSpikes() {
    const first = PLATES_START - 1;
    const last = trunk.at(joint.Spine005) - 7;
    const count = 10;
    const spikes = Array.from({ length: count }, (_, i) => {
        const t = i / (count - 1);
        const s = lerp(first, last, t);
        const { along: ahead } = trunk.line(s);
        const long = 3.6 + 2.6 * Math.sin(Math.PI * clamp(0.15 + t * 0.75));
        const root = surfaceAt(s, 0, -0.4);
        const tip = add(root, add(scale([0, ahead[2], -ahead[1]], long * 0.75), scale(ahead, -long)));
        return { root, tip, long, bend: scale([0, ahead[2], -ahead[1]], long * 0.12), weights: bodyWeights(root) };
    });
    spikes.forEach(({ root, tip, long, bend, weights }, i) => addScaleSpike(root, tip, long * 0.24, bend, weights, { upright: true, both: false, broken: i === 3 || i === 7 ? 0.2 : 0 }));
    const lines = spikes.map(({ root, tip, bend, weights }) => curve(root, tip, bend, weights));
    for (let i = 0; i < lines.length - 1; i++) addSkin(lines[i], lines[i + 1], { rows: 2, columns: 3, scoop: 0.35, sag: 0, end: 0.6, both: false });

    // scales overlapping down the sides of the neck like shingles, smaller towards the shoulders
    const rows = 9;
    for (let i = 0; i < rows; i++) {
        const t = i / (rows - 1);
        const long = lerp(4.4, 3.2, t);
        for (let k = 0; k < 4; k++) addShingles(PLATES_START - 1.5 - i * 2.3, 0.7 + (k + (i % 2) / 2) * 0.42, long, 0.25);
    }

    for (const [z, x, long] of [[-62, 0.9, 3.0], [-66.5, 0.7, 3.6], [-71, 0.4, 3.6]]) addScaleSpike([x, -3.0, z], [x + long * 0.5, -2.8, z - long], 0.6, [0.2, 0.1, 0], [["Tail007", 1]]);
}

// ---- teeth, spikes and claws ------------------------------------------------------------------

/** A curve from `root` to `tip`, pushed aside by `bend` in its middle: its point at `t`, moved by `weights`. */
function curve(root, tip, bend, weights) {
    const middle = add(mix(root, tip, 0.5), scale(bend, 2));
    return { at: (t) => ({ p: mix(mix(root, middle, t), mix(middle, tip, t), t), weights }) };
}

/**
 * A scale drawn out into a flat spike, like a leaf: widest near its root, red there, dark further
 * out and worn down to bare horn at its tip. `upright` stands it on its edge; `flat` is how thin it is.
 * `broken` (0..1) is how much of its end has snapped off.
 */
function addScaleSpike(root, tip, width, bend, weights, { upright = false, both = true, side = 0, flat = 0.3, steps = 4, sides = 6, broken = 0 } = {}) {
    const line = curve(root, tip, bend, weights);
    const end = 1 - broken;
    const points = Array.from({ length: steps + 1 }, (_, i) => line.at((i / steps) * end).p);
    // a snapped end is a slanted face just past the last ring
    if (broken) points[steps] = add(line.at(end * (1 - 0.6 / steps)).p, [0, -width * 0.25, 0]);
    addTube(
        points,
        (t) => width * (t * end < 0.25 ? 0.75 + t * end : 1.33 * (1 - t * end) ** 0.8),
        (t) => mix(mix(SPIKE, SPIKE_TIP, smoothstep(0.3, 0.7, t)), HORN_WORN, broken ? smoothstep(0.7, 0.85, t) : 0.6 * smoothstep(0.75, 1, t)),
        () => weights,
        { sides, squash: upright ? [flat, 1] : [1, flat], both, side },
    );
}

/** Where the skull's surface lies at depth `z`, at `angle` from straight up (radians, to the left), and which way that is. */
function skullAt(angle, z) {
    const out = [Math.sin(angle), Math.cos(angle), 0];
    let far = 9;
    while (far > 0 && body([out[0] * far, 17.4 + out[1] * far, z]) > 0) far -= 0.05;
    return { root: [out[0] * (far - 0.5), 17.4 + out[1] * (far - 0.5), z], out };
}

/** The crown: long spikes swept back from the rim of the skull, shorter ones over their roots, and a web of skin low between them. */
function addCrown() {
    const head = headWeights();
    const spike = (angle, z, long, flare) => {
        const { root, out } = skullAt(angle, z);
        const tip = add(root, scale(normalize(add(scale(out, flare), [0, 0.06, -1])), long));
        return { root, tip, long, bend: scale(out, long * 0.09) };
    };
    const rim = [
        [0.34, 13.5, 0.42],
        [0.82, 12.5, 0.55],
        [1.28, 11.0, 0.62],
        [1.72, 9.0, 0.62],
        [2.14, 6.8, 0.55],
    ].map(([angle, long, flare]) => spike(angle, 51.2, long, flare));
    // old fights snapped a few of their ends off
    const BROKEN = { 1: [0, 0.1, 0, 0.14, 0], "-1": [0.1, 0, 0.13, 0, 0] };
    for (const side of [1, -1])
        rim.forEach(({ root, tip, long, bend }, i) => addScaleSpike(root, tip, 0.45 + long * 0.075, bend, head, { upright: true, side, flat: 0.6, steps: 6, broken: BROKEN[side][i] }));
    const lines = rim.map(({ root, tip, bend }) => curve(root, tip, bend, head));
    for (let i = 0; i < lines.length - 1; i++) addSkin(lines[i], lines[i + 1], { rows: 3, columns: 4, scoop: 0.45, sag: 0, end: 0.42 });

    const over = (angle, z, long, flare) => {
        const { root, tip, bend } = spike(angle, z, long, flare);
        addScaleSpike(root, tip, 0.5 + long * 0.1, bend, head, { upright: true, flat: 0.45 });
    };
    for (const [angle, long] of [[0.58, 6.0], [1.05, 5.8], [1.5, 5.2], [1.93, 4.2]]) over(angle, 53.0, long, 0.62);
    for (const [angle, long] of [[0.36, 3.6], [0.85, 3.6], [1.3, 3.4], [1.72, 3.0], [2.1, 2.6]]) over(angle, 54.8, long, 0.5);
}

function addHeadDetails() {
    const head = headWeights();
    addCrown();
    // a crest down the middle of the skull, webbed low between its spikes
    const crest = [[62.5, 1.2], [60.0, 1.8], [57.4, 2.6], [54.6, 3.5], [51.8, 4.4]].map(([z, long]) => {
        const { root } = skullAt(0, z);
        return { root, tip: add(root, [0, long * 0.8, -long]), long };
    });
    for (const { root, tip, long } of crest) addScaleSpike(root, tip, 0.35 + long * 0.17, [0, 0.12 * long, 0], head, { upright: true, both: false });
    const lines = crest.map(({ root, tip, long }) => curve(root, tip, [0, 0.12 * long, 0], head));
    for (let i = 0; i < lines.length - 1; i++) addSkin(lines[i], lines[i + 1], { rows: 2, columns: 2, scoop: 0.3, sag: 0, end: 0.6, both: false });
    // the brow: overlapping scales that jut out over the eye, longer towards the back
    for (const [root, long] of [[[2.9, 20.2, 63.4], 1.9], [[3.5, 20.5, 61.6], 2.6], [[4.1, 20.9, 59.4], 3.2], [[4.4, 21.3, 57.0], 3.9]]) addScaleSpike(root, add(root, [long * 0.3, long * 0.34, -long]), 0.45 + long * 0.17, [0.15, 0.1, 0], head);
    // the jaw's jagged edge, and a spike under the chin
    const jag = (root, move, width) => addScaleSpike(openJaw(root), openJaw(add(root, move)), width, [0.1, -0.15, 0], jawWeights(), { upright: true });
    jag([3.9, 13.0, 56.6], [1.7, -1.5, -4.6], 0.95);
    jag([3.7, 12.2, 59.4], [1.1, -1.5, -3.4], 0.8);
    jag([3.2, 12.2, 62.4], [0.8, -1.3, -2.7], 0.65);
    jag([2.6, 12.4, 65.2], [0.5, -1.1, -2.2], 0.55);
    addScaleSpike(openJaw([0, 12.0, 69.2]), openJaw([0, 9.0, 66.8]), 0.8, [0, -0.1, 0.3], jawWeights(), { upright: true, both: false });

    // the teeth stand along the lips; the fangs near the front are longest
    const upper = [60, 61.7, 63.3, 64.9, 66.4, 67.9, 69.5, 71.0, 72.3];
    const fang = [0.5, 0.7, 0.65, 0.8, 0.7, 0.85, 1.7, 0.8, 0.7];
    upper.forEach((z, i) => {
        const x = lipWidth(body, lip(z) + 0.25, z) - 0.5;
        const root = [Math.max(0.55, x), lip(z) + 0.5, z];
        addSpike(root, [root[0] - 0.05, lip(z) - fang[i], z - 0.25], 0.4 + 0.12 * (fang[i] > 1.5), [0.1, 0, 0.12], headWeights(), { sides: 4, steps: 1, from: TOOTH });
    });
    const lower = [60.6, 62.3, 63.9, 65.4, 66.9, 68.5, 70.2, 71.4];
    const tusk = [0.45, 0.6, 0.65, 0.7, 0.7, 1.4, 0.8, 0.6];
    lower.forEach((z, i) => {
        const top = lip(z) - 0.45;
        const x = lipWidth(closedJawField, top - 0.3, z) - 0.45;
        const root = [Math.max(0.5, x), top - 0.3, z];
        addSpike(openJaw(root), openJaw([root[0], top + tusk[i], z - 0.15]), 0.37 + 0.1 * (tusk[i] > 1.2), [0.1, 0, 0], jawWeights(), { sides: 4, steps: 1, from: TOOTH });
    });

    addEyelids();
}

/** The lids round the eyes, which leave an almond of the eye showing, and the pupils. */
function addEyelids() {
    const { centre, out, up, ahead } = eyeFrame();
    const on = (a, u, o) => add(centre, add(scale(ahead, a), add(scale(up, u), scale(out, o))));
    const along = 10;
    /** A lid from its edge, at `edge(k)` radians above the eye's middle (k from -1, the back corner, to 1), round to `end`. */
    const lid = (edge, end) => {
        const rows = [];
        for (let i = 0; i <= 5; i++) {
            // the first two rows are the lid's thick rim, the others its outside
            const size = i === 0 ? 0.98 : 1.2;
            rows.push(
                Array.from({ length: along + 1 }, (_, j) => {
                    const k = (j / along) * 2 - 1;
                    const turn = k * Math.PI * 0.5;
                    const tilt = lerp(edge(k), end, Math.max(0, i - 1) / 4);
                    const wide = Math.cos(turn);
                    const p = on(Math.sin(turn) * EYE[0] * 1.22, Math.sin(tilt) * wide * EYE[1] * size, Math.cos(tilt) * wide * EYE[2] * size);
                    return { p, colour: mix(HIDE_DARK, HIDE, i < 2 ? 0.1 : 0.35 + i * 0.13), scaly: i < 2 ? 0 : 0.5, weights: headWeights() };
                }),
            );
        }
        return rows;
    };
    addGrid(lid((k) => 0.62 - 0.14 * k, 2.0).reverse());
    addGrid(lid((k) => -0.72 - 0.05 * k, -2.0));
    // slit pupils, just in front of the eyes
    const pupil = (a, u) => ({ p: on(a, u * EYE[1], EYE[2] * (Math.sqrt(1 - u * u - (a / EYE[0]) ** 2) + 0.12)), n: out, colour: PUPIL, weights: headWeights() });
    addPiece([pupil(0.05, -0.85), pupil(0.3, 0), pupil(0.05, 0.85), pupil(-0.2, 0)], [[0, 1, 3], [1, 2, 3]], { shadows: false });
}

/** Half the width of `field` at height `y` and depth `z`, measured from outside. */
function lipWidth(field, y, z) {
    let x = 7;
    while (x > 0 && field([x, y, z]) > 0) x -= 0.05;
    return x;
}

/** The eye's half length, half height and depth. */
const EYE = [1.3, 0.78, 0.8];
/** Where the left eye sits and which way it looks: out to its side and forward. */
function eyeFrame() {
    const out = normalize([1, 0.16, 0.42]);
    const ahead = normalize(cross(cross(out, [0, -0.38, 1]), out));
    return { centre: [3.75, 19.0, 59.8], out, ahead, up: normalize(cross(out, scale(ahead, -1))) };
}

/** The eyes, a mesh of their own because they glow: { position, normal, colour, weights, indices }. */
function eyes() {
    const { centre, out, up, ahead } = eyeFrame();
    const eye = { position: [], normal: [], colour: [], weights: [], indices: [] };
    const rows = 4;
    const around = 10;
    for (const side of [1, -1]) {
        const first = eye.weights.length;
        for (let i = 0; i <= rows; i++)
            for (let k = 0; k < around; k++) {
                const tilt = (i / rows) * Math.PI * 0.5;
                const turn = (k / around) * Math.PI * 2;
                const [a, u, o] = [Math.sin(tilt) * Math.cos(turn), Math.sin(tilt) * Math.sin(turn), Math.cos(tilt)];
                const p = add(centre, add(scale(ahead, a * EYE[0]), add(scale(up, u * EYE[1]), scale(out, o * EYE[2]))));
                const n = normalize(add(scale(ahead, a / EYE[0]), add(scale(up, u / EYE[1]), scale(out, o / EYE[2]))));
                eye.position.push(p[0] * side, p[1], p[2]);
                eye.normal.push(n[0] * side, n[1], n[2]);
                eye.colour.push(...mix(IRIS, EYE_RIM, smoothstep(0.45, 0.95, i / rows)), 1);
                eye.weights.push(headWeights());
                if (i === rows) continue;
                const [q, r] = [first + i * around + k, first + i * around + ((k + 1) % around)];
                const quad = [q, q + around, r + around, q, r + around, r];
                eye.indices.push(...(side === -1 ? quad : [quad[0], quad[2], quad[1], quad[3], quad[5], quad[4]]));
            }
    }
    return eye;
}
const at3 = (list, i) => list.slice(i * 3, i * 3 + 3);

function addClaws() {
    for (const [toes, bone, size] of [
        [HIND_TOES, "FootL", 1],
        [HAND_TOES, "ClawL", 1.1],
    ])
        for (const [knuckle, tip] of toes) {
            const forward = normalize(sub(tip, knuckle));
            const flat = normalize([forward[0], 0, forward[2]]);
            const point = add(tip, add(scale(flat, 3.3 * size), [0, -0.75, 0]));
            addSpike(add(tip, scale(flat, -0.2)), point, 0.78 * size, [0, 0.75, 0], [[bone, 1]], { steps: 3 });
        }
    // the heel's claw, and the wing's own claw on top of the wrist
    addSpike(add(ANKLE, [-0.3, -1.0, -3.0]), add(ANKLE, [-0.4, -1.7, -5.2]), 0.65, [0, 0.4, 0], [["FootL", 1]]);
}

// ---- the wings -------------------------------------------------------------------------------

/**
 * The struts that hold the wing's skin, from the leading edge in: the bones each runs along,
 * where it ends, and how thick it is at its root.
 */
const STRUTS = [
    { bones: ["Finger1L001", "Finger1L002", "Finger1L003"], tip: [101.5, -8.6, -3.5], radius: 1.5 },
    { bones: ["Finger2L001", "Finger2L002", "Finger2L003"], tip: [84.6, -7.6, -14.5], radius: 1.3 },
    { bones: ["Finger3L001", "Finger3L002", "Finger3L003"], tip: [60.4, -7.0, -18.5], radius: 1.25 },
    { bones: ["Finger4L001", "Finger4L002", "Finger4L003"], tip: [42.6, -1.8, -9.6], radius: 1.2 },
    { bones: ["ElbowL001", "ElbowL002"], tip: [23.2, 2.0, -3.4], radius: 1.1 },
].map((strut) => {
    const points = [...strut.bones.map((bone) => joint[bone]), strut.tip];
    const lengths = points.slice(1).map((p, i) => length(sub(p, points[i])));
    const total = lengths.reduce((a, b) => a + b, 0);
    /** The strut's point at `t` along it (0..1), and the bones that move it. */
    const at = (t) => {
        let d = t * total;
        let i = 0;
        while (i < lengths.length - 1 && d > lengths[i]) d -= lengths[i++];
        const part = clamp(d / lengths[i]);
        return { p: mix(points[i], points[i + 1], part), weights: chainWeights(strut.bones, i, part) };
    };
    /** How far along it its rings of corners lie: closest where it bends most, on its second bone. */
    const rings = [0];
    lengths.forEach((long, i) => {
        const count = lengths.length === 3 && i === 1 ? 6 : 3;
        const from = rings[rings.length - 1];
        for (let k = 1; k <= count; k++) rings.push(from + ((long / total) * k) / count);
    });
    return { ...strut, at, rings };
});

/** Where the wing's skin joins the body: from the armpit back along the flank. */
const FLANK = spline([[7.6, 0.5, 24.5], [7.0, 1.2, 19.5], [6.2, 1.9, 14.5], [5.4, 2.2, 10.5]], 4);
const flank = {
    at: (t) => {
        const i = Math.min(FLANK.length - 2, Math.floor(t * (FLANK.length - 1)));
        const p = mix(FLANK[i], FLANK[i + 1], t * (FLANK.length - 1) - i);
        return { p, weights: tidyWeights(blendWeights(trunkWeights(p), [["ArmL", 1]], 0.35 * (1 - t))) };
    },
};

/** How far along its struts the skin reaches; their bare tips stick out beyond it like hooks. */
const SKIN_END = 0.94;

/**
 * The skin between two struts: it sags a little and its edge is scooped out between them. Its
 * front edge hangs from the bone `front`. `torn` (see wear) says where skin is left, and `side`
 * which wing it is then for.
 */
function addSkin(a, b, { rows = 8, columns = 6, scoop = 0.2, sag = 0.9, end = SKIN_END, endB = end, front = null, both = true, side = 0, torn = null } = {}) {
    /** The skin `r` of the way from its root to its edge, and `v` of the way from strut `a` to `b`. */
    const at = (r, v) => {
        const middle = Math.sin(v * Math.PI);
        const u = r * lerp(end, endB, v) * (1 - scoop * middle ** 0.8 * r ** 2);
        const [p, q] = [a.at(u), b.at(u)];
        const point = mix(p.p, q.p, v);
        point[1] -= sag * middle * smoothstep(0, 0.4, u);
        // thin and bright between the struts, dark along them, in old stains and at the torn edge
        const veins = noise([point[0] * 0.5, point[2] * 0.12, 3]) * 0.5;
        const stains = smoothstep(0.5, 0.8, noise([point[0] * 0.16 + side * 7, point[2] * 0.16, 9]));
        const rim = Math.max(smoothstep(0.75, 1, r), torn ? smoothstep(0.07, 0, torn(r, v)) : 0);
        let colour = mix(SKIN, SKIN_THIN, clamp(middle * 0.75 - veins * 0.6));
        colour = mix(colour, SKIN_DARK, Math.max(0.65 * rim, 0.55 * stains, 0.5 * (1 - smoothstep(0, 0.35, u))));
        const hangs = front ? 1 - smoothstep(0, 0.3, r) : 0;
        return { p: point, colour, scaly: 0.18, weights: tidyWeights(blendWeights(blendWeights(p.weights, q.weights, v), [[front, 1]], hangs)) };
    };
    const places = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: columns + 1 }, (_, k) => [i / rows, k / columns]));
    if (!torn) return addGrid(places.map((row) => row.map(([r, v]) => at(r, v))), { shadows: false, both });
    const sheet = tear(places.flat(), gridFaces(rows + 1, columns + 1), at, torn);
    addPiece(sheet.places.map(([r, v]) => at(r, v)), sheet.faces, { shadows: false, side });
}

/** How long (units) the edges of the triangles along a tear may be. */
const TEAR_DETAIL = 2.75;

/**
 * Cuts a sheet of triangles to where `left` is positive. The sheet's corners are `places` ([r, v],
 * which `at` puts in space); triangles that the cut crosses are split until they are fine enough
 * to follow it.
 */
function tear(places, faces, at, left) {
    places = [...places];
    const points = places.map(([r, v]) => at(r, v).p);
    const between = (i, j, t) => [lerp(places[i][0], places[j][0], t), lerp(places[i][1], places[j][1], t)];
    const isCut = (face) => {
        const [a, b, c] = face.map((i) => places[i]);
        let some = false;
        let none = false;
        for (let i = 0; i <= 12; i++)
            for (let k = 0; k <= 12 - i; k++) {
                const [x, y] = [i / 12, k / 12];
                if (left(...[0, 1].map((n) => a[n] + (b[n] - a[n]) * x + (c[n] - a[n]) * y)) > 0) some = true;
                else none = true;
            }
        return some && none;
    };
    let open = faces.map((face) => ({ face, cut: isCut(face) }));
    for (;;) {
        // split the longest edge of any triangle that is cut, in both triangles that share it
        let longest = null;
        for (const { face, cut } of open)
            for (let k = 0; cut && k < 3; k++) {
                const [i, j] = [face[k], face[(k + 1) % 3]];
                const long = length(sub(points[i], points[j]));
                if (long > (longest?.long ?? TEAR_DETAIL)) longest = { long, i, j };
            }
        if (!longest) break;
        const { i, j } = longest;
        const middle = places.push(between(i, j, 0.5)) - 1;
        points.push(at(...places[middle]).p);
        open = open.flatMap((entry) => {
            if (!entry.face.includes(i) || !entry.face.includes(j)) return [entry];
            return [i, j].map((old) => {
                const face = entry.face.map((n) => (n === old ? middle : n));
                return { face, cut: entry.cut && isCut(face) };
            });
        });
    }
    const values = places.map(([r, v]) => left(r, v));
    /** How far along the edge from corner i (skin) to corner j (none) the skin ends. */
    const cutAt = (i, j) => {
        let [lo, hi] = [0, 1];
        for (let n = 0; n < 12; n++) {
            const t = (lo + hi) / 2;
            if (left(...between(i, j, t)) > 0) lo = t;
            else hi = t;
        }
        return (lo + hi) / 2;
    };
    // corners close to the cut move onto it, which saves the slivers beside them
    const moves = new Map();
    for (const { face } of open)
        for (let k = 0; k < 3; k++) {
            let [i, j] = [face[k], face[(k + 1) % 3]];
            if (values[i] > 0 === values[j] > 0) continue;
            if (values[i] <= 0) [i, j] = [j, i];
            const t = cutAt(i, j);
            const [corner, near] = t < 0.5 ? [i, t] : [j, 1 - t];
            if (near < 0.3 && near < (moves.get(corner)?.near ?? 1)) moves.set(corner, { near, place: between(i, j, t) });
        }
    for (const [corner, { place }] of moves) {
        places[corner] = place;
        values[corner] = 0;
    }
    const onCut = new Map();
    const cutBetween = (i, j) => {
        const key = Math.min(i, j) + "|" + Math.max(i, j);
        if (!onCut.has(key)) onCut.set(key, places.push(values[i] > 0 ? between(i, j, cutAt(i, j)) : between(j, i, cutAt(j, i))) - 1);
        return onCut.get(key);
    };
    const kept = [];
    for (const { face } of open) {
        const corners = [];
        for (let k = 0; k < 3; k++) {
            const [i, j] = [face[k], face[(k + 1) % 3]];
            if (values[i] >= 0) corners.push(i);
            if (values[i] * values[j] < 0) corners.push(cutBetween(i, j));
        }
        if (!face.some((i) => values[i] > 0)) continue;
        for (let k = 1; k < corners.length - 1; k++) kept.push([corners[0], corners[k], corners[k + 1]]);
    }
    const used = [...new Set(kept.flat())];
    const place = new Map(used.map((old, i) => [old, i]));
    return { places: used.map((i) => places[i]), faces: kept.map((face) => face.map((i) => place.get(i))) };
}

/**
 * Where a wing's skin is left after a life of fights, as a function of its place (see addSkin): above
 * 0 there, below 0 in a rip or a hole. `rips` run in from the edge: where, half their width, how
 * deep, and how far they lean; `holes`: their middle and their two radii. All in parts of the skin.
 */
function wear(seed, { rips = [], holes = [] }) {
    return (r, v) => {
        const frayed = 0.07 * noise([v * 11, seed * 5.3, 0]) + 0.03 * noise([v * 29, seed * 3.1, 7]);
        let left = 1 - frayed * Math.sin(v * Math.PI) ** 0.5 - r;
        for (const [at, wide, deep, lean] of rips) {
            const inside = 1 - Math.abs(v - at - lean * (1 - r)) / (wide * (0.8 + 0.4 * noise([r * 14, seed, at * 9])));
            if (inside > 0) left = Math.min(left, 1 - deep * inside ** 1.1 - r);
        }
        for (const [atR, atV, sizeR, sizeV] of holes) {
            const [x, y] = [(r - atR) / sizeR, (v - atV) / sizeV];
            const turn = Math.atan2(y, x);
            left = Math.min(left, (Math.hypot(x, y) - 1 - 0.22 * Math.sin(turn * 3 + seed) - 0.12 * Math.sin(turn * 5 + seed * 2)) * Math.min(sizeR, sizeV));
        }
        return left;
    };
}

/** What the skin between each two struts has been through, from the leading edge in: on the left wing and on the right. */
const WING_WEAR = {
    1: [
        { rips: [[0.3, 0.09, 0.2, 0.1], [0.68, 0.06, 0.12, -0.1]], holes: [[0.7, 0.55, 0.039, 0.077]] },
        { rips: [[0.22, 0.05, 0.1, 0], [0.55, 0.1, 0.34, 0.15]], holes: [[0.66, 0.3, 0.044, 0.088], [0.82, 0.8, 0.022, 0.049]] },
        { rips: [[0.4, 0.07, 0.16, -0.2], [0.78, 0.08, 0.22, 0]], holes: [[0.72, 0.5, 0.033, 0.055]] },
        { rips: [[0.24, 0.05, 0.24, 0.1], [0.66, 0.07, 0.32, 0]], holes: [[0.74, 0.36, 0.039, 0.049]] },
        { rips: [[0.5, 0.1, 0.22, 0]] },
    ],
    "-1": [
        { rips: [[0.45, 0.1, 0.28, -0.1], [0.8, 0.05, 0.1, 0]], holes: [[0.78, 0.2, 0.033, 0.077]] },
        { rips: [[0.35, 0.07, 0.16, 0.1], [0.72, 0.07, 0.2, -0.1]], holes: [[0.7, 0.56, 0.049, 0.099]] },
        { rips: [[0.3, 0.09, 0.32, 0.1], [0.66, 0.05, 0.12, 0]], holes: [[0.76, 0.76, 0.033, 0.066], [0.62, 0.55, 0.024, 0.044]] },
        { rips: [[0.68, 0.07, 0.3, 0], [0.3, 0.05, 0.12, 0]], holes: [[0.76, 0.42, 0.036, 0.045]] },
        { rips: [[0.35, 0.08, 0.15, 0], [0.72, 0.08, 0.2, 0]] },
    ],
};

function addWings() {
    for (const strut of STRUTS) {
        const points = strut.rings.map(strut.at);
        const ring = (t) => Math.round(t * (points.length - 1));
        // the bare tip hooks down
        points[points.length - 1].p[1] -= 0.8;
        addTube(
            points.map((s) => s.p),
            (t) => strut.radius * lerp(1, 0.32, strut.rings[ring(t)]),
            (t) => {
                const far = strut.rings[ring(t)];
                const skin = mix(mix(HIDE, HIDE_DARK, 0.45), MUD, 0.4 * smoothstep(0.3, 0, far));
                return mix(skin, HORN_WORN, 0.8 * smoothstep(0.9, 1, far));
            },
            (t) => points[ring(t)].weights,
            { sides: 5, scaly: 0.7 },
        );
    }
    for (const side of [1, -1])
        WING_WEAR[side].forEach((damage, i) => {
            const shape = i === 4 ? { rows: 5, columns: 5, scoop: 0.18, sag: 0.4, endB: 1, front: "ArmL" } : i === 3 ? { scoop: 0.16, front: "ForearmL" } : {};
            addSkin(STRUTS[i], STRUTS[i + 1] ?? flank, { ...shape, side, torn: wear(i * 2 + (side === 1 ? 1 : 2), damage) });
        });
}

// ---- soft shadows ----------------------------------------------------------------------------

/** How far around a point (units) other parts shade it, and how dark a point in a deep fold gets. */
const SHADE_REACH = 9;
const SHADE_DEPTH = 0.62;

/** Darkens the colours of the vertices that other parts of the body close in on. */
function bakeShadows() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(mesh.position, 3));
    geometry.setIndex(solid);
    const bvh = new MeshBVH(geometry);
    const ray = new THREE.Ray();
    const directions = Array.from({ length: 96 }, (_, i) => {
        // evenly spread over the sphere
        const y = 1 - (2 * i + 1) / 96;
        const turn = i * Math.PI * (3 - Math.sqrt(5));
        return [Math.cos(turn) * Math.sqrt(1 - y * y), y, Math.sin(turn) * Math.sqrt(1 - y * y)];
    });
    for (let v = 0; v < mesh.weights.length; v++) {
        const n = at3(mesh.normal, v);
        ray.origin.set(...add(at3(mesh.position, v), scale(n, 0.15)));
        let shade = 0;
        let sum = 0;
        for (const d of directions) {
            const facing = dot(d, n);
            if (facing <= 0.05) continue;
            sum += facing;
            const hit = bvh.raycastFirst(ray.set(ray.origin, new THREE.Vector3(...d)), THREE.DoubleSide, 0, SHADE_REACH);
            if (hit) shade += facing * (1 - hit.distance / SHADE_REACH);
        }
        const light = 1 - SHADE_DEPTH * clamp((shade / sum) * 1.4);
        for (let k = 0; k < 3; k++) mesh.colour[v * 4 + k] *= light;
    }
}

// ---- writing the file ------------------------------------------------------------------------

/** The skeleton as nodes in its bind pose; returns the skin and its root. */
function addSkeleton(doc, buffer) {
    const nodes = {};
    const world = {};
    const inverses = [];
    const skin = doc.createSkin("Dragon");
    let root = null;
    for (const { name, parent, at, turn } of bones) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion(...turn).normalize(), new THREE.Vector3(1, 1, 1));
        world[name] = m;
        const local = parent ? world[parent].clone().invert().multiply(m) : m;
        const [p, q, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
        local.decompose(p, q, s);
        nodes[name] = doc.createNode(name).setTranslation(p.toArray()).setRotation(q.normalize().toArray());
        if (parent) nodes[parent].addChild(nodes[name]);
        else root = nodes[name];
        skin.addJoint(nodes[name]);
        inverses.push(...m.clone().invert().elements);
    }
    skin.setInverseBindMatrices(doc.createAccessor().setType("MAT4").setArray(new Float32Array(inverses)).setBuffer(buffer)).setSkeleton(root);
    return { skin, root };
}

function primitive(doc, buffer, { position, normal, colour, weights, indices }, material) {
    const index = Object.fromEntries(bones.map((b, i) => [b.name, i]));
    const jointList = new Uint8Array(weights.length * 4);
    const weightList = new Float32Array(weights.length * 4);
    weights.forEach((list, v) =>
        list.forEach(([bone, w], k) => {
            jointList[v * 4 + k] = index[bone];
            weightList[v * 4 + k] = w;
        }),
    );
    const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const out = doc
        .createPrimitive()
        .setMaterial(material)
        .setIndices(accessor("SCALAR", new Uint32Array(indices)))
        .setAttribute("POSITION", accessor("VEC3", new Float32Array(position)))
        .setAttribute("NORMAL", accessor("VEC3", new Float32Array(normal)))
        .setAttribute("JOINTS_0", accessor("VEC4", jointList))
        .setAttribute("WEIGHTS_0", accessor("VEC4", weightList));
    if (colour) out.setAttribute("COLOR_0", accessor("VEC4", new Float32Array(colour)));
    return out;
}

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
addBody();
addJaw();
addPlates();
addScars();
addNeckAndTailSpikes();
addHeadDetails();
addClaws();
addWings();
bakeShadows();

const doc = new Document();
const buffer = doc.createBuffer();
const { skin, root } = addSkeleton(doc, buffer);
const hide = doc.createMaterial("Hide").setRoughnessFactor(0.78).setMetallicFactor(0).setDoubleSided(true);
const glow = doc.createMaterial("Eyes").setRoughnessFactor(0.4).setMetallicFactor(0);
const model = doc.createMesh("Dragon").addPrimitive(primitive(doc, buffer, mesh, hide)).addPrimitive(primitive(doc, buffer, eyes(), glow));
doc.createScene("Dragon").addChild(root).addChild(doc.createNode("DragonMesh").setMesh(model).setSkin(skin));
await doc.transform(prune({ keepAttributes: true }), dedup(), weld(), quantize({ quantizeColor: 8 }), meshopt({ encoder: MeshoptEncoder, level: MESHOPT_LEVEL }));
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const bytes = await io.writeBinary(doc);
writeFileSync(join(here, "dragon.glb"), bytes);
console.log(`dragon.glb: ${mesh.weights.length} vertices, ${mesh.indices.length / 3} triangles, ${(bytes.length / 1024).toFixed(0)} KB`);

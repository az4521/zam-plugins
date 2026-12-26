// The body all three dwarves share, for the files that dress it (dwarf-warden.mjs and so on; see
// README.md). dwarf-body-tools.mjs has the tools, dwarf-body-sculpt.mjs the command.
//
// A dwarf is built around KayKit's skeleton in its bind pose: a T-pose that faces +Z with the left
// hand on +X, the soles at 0 and the crown of the bare head at 1.65, about four heads. His skin is
// a few fields (see field.mjs), one each for the torso with the arms, the head, the beard, a hand,
// the legs and a boot, so a costume can leave out what it covers.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, quantize, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import * as THREE from "three";
import { CROWN } from "../board/dwarf-model.js";
import { Sculpture, blendWeights, rgb, seededRandom, spread, surfaceFrom, tidyWeights, wrap } from "./dwarf-body-tools.mjs";
import { add, blend, clamp, cone, dot, ellipsoid, length, lerp, loft, MESHOPT_LEVEL, mix, normalize, scale, smoothstep, sub } from "./field.mjs";

export * from "./dwarf-body-tools.mjs";
export * from "./field.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const skeleton = JSON.parse(readFileSync(join(here, "dwarf-body-skeleton.json"), "utf8"));
/** KayKit's bones, and two of our own that no clip moves: what hangs from them swings along with him on the board (../board/sway.js). */
const BONES = [
    ...skeleton.bones,
    // under his chin, where the beard leaves his face, and in the middle of his belt
    { name: "beard", parent: "chest", at: [0, 1.2, 0.14], turn: [0, 0, 0, 1] },
    { name: "skirt", parent: "hips", at: [0, 0.6, 0], turn: [0, 0, 0, 1] },
];
/** Where each bone begins in the bind pose. */
export const joint = Object.fromEntries(BONES.map((b) => [b.name, b.at]));

/** The most triangles a dwarf may have with his weapons. On the board he has 7,000 with all that is added there: 240 for his base, and for the Netter his net (see addWornNet in ../board/models.js), which this does not count. */
export const MOST_TRIANGLES = 6700;
/** The highest a helmet, crest or horn may reach, so it stays clear of the labels. */
export const HIGHEST = 1.9;
/** The bones that the ragdoll (../anim/ragdoll.js) makes a body for, from the vertices each moves most. */
const BODY_PARTS = ["hips", "chest", "head", ...["upperarm", "lowerarm", "upperleg", "lowerleg"].flatMap((bone) => [bone + ".l", bone + ".r"])];

/* ---- which bones move a point ------------------------------------------------------------------- */

/** The weights of a point near a chain of bones: `starts` are where each begins, and at a joint its two bones share the point. */
function limbWeights(names, points) {
    return (p) => {
        let best = null;
        for (let i = 0; i < names.length; i++) {
            const ab = sub(points[i + 1], points[i]);
            const t = clamp(dot(sub(p, points[i]), ab) / dot(ab, ab));
            const d = length(sub(p, mix(points[i], points[i + 1], t)));
            if (!best || d < best.d) best = { d, i, t };
        }
        const { i, t } = best;
        // only the ends of a limb are shared: a forearm in armour does not bend along its length
        const other = t < 0.5 ? i - 1 : i + 1;
        const share = 0.5 * smoothstep(0.32, 0, Math.min(t, 1 - t));
        return names[other] ? tidyWeights([[names[i], 1 - share], [names[other], share]]) : [[names[i], 1]];
    };
}

const spineWeights = limbWeights(["hips", "spine", "chest", "head"], [joint.hips, joint.spine, joint.chest, joint.head, [0, CROWN, 0]]);
const armWeights = limbWeights(["upperarm.l", "lowerarm.l", "wrist.l", "hand.l"], [joint["upperarm.l"], joint["lowerarm.l"], joint["wrist.l"], joint["hand.l"], joint["handslot.l"]]);
const legWeights = limbWeights(["upperleg.l", "lowerleg.l", "foot.l"], [joint["upperleg.l"], joint["lowerleg.l"], joint["foot.l"], [joint["foot.l"][0], 0, 0]]);

/** The bones that move a point of the torso, an arm or a leg: anywhere on him but on his head, hands and feet. */
export function bodyWeights(point) {
    const p = [Math.abs(point[0]), point[1], point[2]];
    const arm = smoothstep(0.13, 0.35, p[0]) * smoothstep(0.86, 1.02, p[1]);
    const leg = smoothstep(0.56, 0.42, p[1]);
    let weights = spineWeights([0, p[1], p[2]]);
    if (arm > 0) weights = blendWeights(weights, armWeights(p), arm);
    if (leg > 0) weights = blendWeights(weights, legWeights(p), leg);
    if (point[0] < 0) weights = weights.map(([bone, w]) => [bone.replace(/\.l$/, ".r"), w]);
    // both legs hold what lies between them
    const middle = leg * smoothstep(0.05, 0, p[0]) * 0.5;
    if (!middle) return weights;
    return blendWeights(weights, weights.map(([bone, w]) => [bone.replace(/\.([lr])$/, (_, side) => (side === "l" ? ".r" : ".l")), w]), middle);
}

/**
 * The bones that move a point of a skirt or anything that hangs from the belt: as the body under
 * the belt at its top, then the hips, and the leg behind it by just less than half at the hem, so
 * no leg walks through it. At the back that is partly the shin, which swings up when he runs. The
 * share of the hips goes over to the bone it swings from.
 */
export function skirtWeights(top, hem) {
    return (p) => {
        const down = (top - p[1]) / (top - hem);
        const share = 0.49 * smoothstep(0, 0.5, down);
        const left = smoothstep(-0.13, 0.13, p[0]);
        const shin = 0.6 * smoothstep(-0.02, -0.2, p[2]) * smoothstep(0.35, 1, down);
        const legs = [["l", left], ["r", 1 - left]].flatMap(([side, w]) => [["upperleg." + side, share * w * (1 - shin)], ["lowerleg." + side, share * w * shin]]);
        const loose = smoothstep(0, 1, down);
        const held = spineWeights([0, p[1], 0]).flatMap(([bone, w]) => (bone === "hips" ? [["hips", w * (1 - loose)], ["skirt", w * loose]] : [[bone, w]]));
        return tidyWeights([...held.map(([bone, w]) => [bone, w * (1 - share)]), ...legs]);
    };
}

/** The bones that move a point of the beard: his head down to the chin, below that the chest, which it lies on, and more and more the bone it swings from. */
export function beardWeights(p) {
    const onHead = smoothstep(1.2, 1.32, p[1]);
    const loose = smoothstep(1.2, 0.95, p[1]);
    return tidyWeights([["head", onHead], ["chest", (1 - onHead) * (1 - loose)], ["beard", (1 - onHead) * loose]]);
}

/** Always `bone`. */
export const rigid = (bone) => [[bone, 1]];

/* ---- the shapes ----------------------------------------------------------------------------------- */

/** The union of `parts` ({ field, soft }): each melts into those before it over a width of `soft`. */
const union = (parts) => (p) => {
    let d = parts[0].field(p);
    for (let i = 1; i < parts.length; i++) d = blend(d, parts[i].field(p), parts[i].soft);
    return d;
};
/** A field that has on his right what `field` has on his left. */
const mirrored = (field) => (p) => field([Math.abs(p[0]), p[1], p[2]]);

const SHOULDER = joint["upperarm.l"];
const ELBOW = joint["lowerarm.l"];
const WRIST = joint["wrist.l"];
const HIP = joint["upperleg.l"];
const KNEE = joint["lowerleg.l"];
const ANKLE = joint["foot.l"];
/** The middle of what his left hand holds, and which way it runs: forward. */
export const GRIP = joint["handslot.l"];

/** Where the sleeves end. */
const CUFF = WRIST[0] - 0.008;

/** The torso with the neck, the shoulders and the arms down to the wrists. `bulk` widens it. */
function torsoField(bulk) {
    const w = bulk;
    const d = 1 + (bulk - 1) * 0.6;
    const arm = 1 + (bulk - 1) * 0.8;
    const flesh = union([
        { field: ellipsoid([0, 0.94, -0.005], [0.285 * w, 0.25, 0.205 * d]), soft: 0 },
        // the belly, and the hips it rests on
        { field: ellipsoid([0, 0.7, 0.035], [0.28 * w, 0.22, 0.225 * d]), soft: 0.1 },
        { field: ellipsoid([0, 0.52, 0], [0.265 * w, 0.14, 0.2 * d]), soft: 0.07 },
        // breast, shoulder blades, and the slope from the neck to the shoulders
        { field: ellipsoid([0.125 * w, 1.0, 0.115 * d], [0.135 * w, 0.1, 0.09]), soft: 0.05 },
        { field: ellipsoid([0.14 * w, 1.0, -0.14 * d], [0.13 * w, 0.14, 0.07]), soft: 0.06 },
        { field: cone([0.03, 1.19, -0.035], [0.24 * w, 1.115, -0.015], 0.1, 0.115), soft: 0.06 },
        { field: cone([0, 1.1, -0.01], [0, 1.3, 0.01], 0.15, 0.125), soft: 0.05 },
        // the arm: a round shoulder, a forearm thicker than the upper arm
        { field: ellipsoid([SHOULDER[0] + 0.04 * w, SHOULDER[1] - 0.005, 0], [0.125 * arm, 0.12 * arm, 0.13 * arm]), soft: 0.05 },
        { field: cone(SHOULDER, ELBOW, 0.106 * arm, 0.09 * arm), soft: 0.03 },
        { field: ellipsoid(add(mix(SHOULDER, ELBOW, 0.62), [0, 0.02, 0.012]), [0.1, 0.092 * arm, 0.1 * arm]), soft: 0.03 },
        { field: cone(ELBOW, mix(ELBOW, WRIST, 0.36), 0.09 * arm, 0.112 * arm), soft: 0.03 },
        { field: cone(mix(ELBOW, WRIST, 0.36), mix(ELBOW, WRIST, 1), 0.112 * arm, 0.078 * arm), soft: 0.03 },
    ]);
    // the sleeve ends in a clean edge, out of which the hand comes
    return mirrored((p) => Math.max(flesh(p), p[0] - CUFF));
}

/** The hips and the legs down into the boots. */
const legsField = mirrored(union([
    { field: ellipsoid([0, 0.5, 0], [0.25, 0.12, 0.185]), soft: 0 },
    { field: cone(HIP, KNEE, 0.11, 0.084), soft: 0.04 },
    { field: cone(KNEE, ANKLE, 0.084, 0.08), soft: 0.03 },
]));

/** A bare head: a heavy brow, a big nose, broad cheeks and a jaw that a beard hides. */
const headField = (() => {
    const flesh = union([
        { field: ellipsoid([0, 1.5, -0.012], [0.158, 0.15, 0.178]), soft: 0 },
        { field: ellipsoid([0, 1.37, 0.035], [0.135, 0.13, 0.135]), soft: 0.06 },
        // brow, cheekbones, nose
        { field: cone([0, 1.48, 0.16], [0.1, 1.475, 0.124], 0.037, 0.033), soft: 0.016 },
        { field: ellipsoid([0.084, 1.405, 0.112], [0.05, 0.04, 0.05]), soft: 0.025 },
        { field: cone([0, 1.47, 0.16], [0, 1.4, 0.212], 0.022, 0.042), soft: 0.015 },
        { field: ellipsoid([0.036, 1.391, 0.182], [0.026, 0.024, 0.03]), soft: 0.014 },
        // ears
        { field: ellipsoid([0.163, 1.43, -0.01], [0.022, 0.052, 0.036]), soft: 0.012 },
        { field: ellipsoid([0.176, 1.455, -0.018], [0.014, 0.03, 0.026]), soft: 0.01 },
    ]);
    const socket = ellipsoid([0.06, 1.44, 0.168], [0.036, 0.02, 0.046]);
    return mirrored((p) => -blend(-flesh(p), socket(p), 0.012));
})();
/** Where his left eye sits. */
export const EYE = [0.06, 1.434, 0.124];

/** His left fist round what lies along GRIP, a little larger than life. */
const handField = (() => {
    const [x, y] = GRIP;
    const palm = [x - 0.075, y + 0.052, 0];
    const parts = [
        { field: ellipsoid(palm, [0.1, 0.054, 0.102]), soft: 0 },
        { field: cone([CUFF - 0.02, WRIST[1], 0], [x - 0.09, y + 0.054, 0], 0.055, 0.06), soft: 0.03 },
    ];
    for (const [k, z] of [-0.075, -0.025, 0.025, 0.075].entries()) {
        const long = [0.9, 1, 1.03, 0.97][k];
        const knuckle = [x + 0.012, y + 0.062, z];
        const middle = [x + 0.056 * long, y + 0.012, z];
        const last = [x + 0.03, y - 0.045 * long, z * 0.97];
        const tip = [x - 0.026, y - 0.046, z * 0.95];
        for (const [a, b, ra, rb] of [[knuckle, middle, 0.031, 0.03], [middle, last, 0.03, 0.029], [last, tip, 0.029, 0.026]]) parts.push({ field: cone(a, b, ra, rb), soft: 0.006 });
    }
    // the thumb lies along the front of the fist, over the fingers' tips
    for (const [a, b, ra, rb] of [[[x - 0.115, y + 0.035, 0.066], [x - 0.07, y - 0.022, 0.1], 0.036, 0.031], [[x - 0.07, y - 0.022, 0.1], [x - 0.004, y - 0.052, 0.094], 0.03, 0.025]]) parts.push({ field: cone(a, b, ra, rb), soft: 0.012 });
    return union(parts);
})();

/** Which way a boot points: a little outwards. */
const TOE_OUT = 0.16;
/** His left boot, heavy, with a thick sole, open at the top just below the knee. */
const bootField = (() => {
    const [x, , z] = ANKLE;
    /** A place on the foot: `aside` from its middle line, `up` from the ground, `ahead` of the ankle. */
    const at = (aside, up, ahead) => [x + aside * Math.cos(TOE_OUT) + ahead * Math.sin(TOE_OUT), up, z + ahead * Math.cos(TOE_OUT) - aside * Math.sin(TOE_OUT)];
    const upper = union([
        { field: cone([KNEE[0], 0.27, KNEE[2] - 0.004], at(0, 0.15, -0.005), 0.1, 0.092), soft: 0 },
        { field: ellipsoid(at(0, 0.085, -0.035), [0.092, 0.095, 0.098]), soft: 0.04 },
        { field: cone(at(0, 0.105, 0.02), at(0.004, 0.066, 0.17), 0.092, 0.08), soft: 0.04 },
        { field: ellipsoid(at(0.004, 0.066, 0.2), [0.098, 0.078, 0.092]), soft: 0.03 },
    ]);
    const sole = union([
        { field: cone(at(0, 0.02, -0.05), at(0, 0.02, 0.05), 0.105, 0.098), soft: 0 },
        { field: cone(at(0, 0.02, 0.05), at(0.004, 0.02, 0.2), 0.098, 0.108), soft: 0.02 },
    ]);
    return (p) => {
        const slab = Math.max(sole(p), p[1] - 0.034);
        // flat on the ground, and open at the top
        return Math.max(Math.min(upper(p), slab), -p[1], p[1] - 0.285);
    };
})();
const bootWeights = (p) => {
    const foot = smoothstep(0.24, 0.12, p[1]);
    const toes = foot * smoothstep(0.05, 0.15, p[2]);
    return tidyWeights([["lowerleg.l", 1 - foot], ["foot.l", foot - toes], ["toes.l", toes]]);
};

/* ---- the body ------------------------------------------------------------------------------------- */

/** For a paint: `colour`, a little lighter and darker in soft patches of about `size`, so a large surface does not look dipped. */
export function mottled(colour, strength = 0.15, size = 0.11) {
    return ([x, y, z]) => scale(colour, 1 + strength * Math.sin(x / size + 1.3 * Math.sin(y / size)) * Math.sin((1.3 * y + z) / size));
}

export class DwarfBody extends Sculpture {
    /** `bulk` widens his torso, shoulders and arms: 1 for the leanest. */
    constructor({ bulk = 1 } = {}) {
        super(bodyWeights);
        this.bulk = bulk;
        /** The surfaces to lay armour on with wrap, onto and surfaceFrom. */
        this.torso = torsoField(bulk);
        this.legs = legsField;
        this.head = headField;
        this.hand = handField;
        this.boot = bootField;
        this.weapons = {};
    }

    /** Torso, neck and arms. `paint(p)` may answer by region: a sleeve can start at |x| = 0.33 (times `bulk`), clear of his sides. `cuts` and `press` as for skin. */
    addTorso({ paint, triangles = 850, cuts, press }) {
        const reach = 0.36 + 0.08 * this.bulk;
        this.skin(this.torso, { min: [-0.74, 0.38, -reach], max: [0.74, 1.3, reach], cell: 0.013, triangles, paint, cuts, press });
    }

    /** Hips and legs, which go down into the boots. A skirt hides them above `top`: what is left out there cannot come through it when he runs. */
    addLegs({ paint, top = 0.66, triangles = 260 }) {
        this.skin((p) => Math.max(this.legs(p), p[1] - top), { min: [-0.36, 0.12, -0.28], max: [0.36, 0.66, 0.28], cell: 0.013, triangles, paint });
    }

    /** Both boots: `sole` paints the lowest 0.034. */
    addBoots({ paint, sole = paint, triangles = 230 }) {
        this.skin(this.boot, { min: [0.02, -0.03, -0.2], max: [0.38, 0.37, 0.34], cell: 0.011, triangles, paint: (p) => (p[1] < 0.034 ? sole : paint), cuts: sole === paint ? [] : [(p) => p[1] - 0.034], weights: bootWeights, both: true });
        // the grid and the thinning leave the soles a hair off the ground
        for (const v of this.vertices) if (Math.abs(v.p[1]) < 0.007) v.p[1] = 0;
    }

    /** Both fists, closed round whatever the hand slots hold. */
    addHands({ paint, triangles = 260 }) {
        const [x, y] = GRIP;
        const weights = (p) => blendWeights(rigid("wrist.l"), rigid("hand.l"), smoothstep(WRIST[0] - 0.02, WRIST[0] + 0.06, p[0]));
        this.skin(this.hand, { min: [x - 0.27, y - 0.13, -0.15], max: [x + 0.14, y + 0.16, 0.17], cell: 0.0085, triangles, paint: () => paint, weights, both: true });
    }

    /**
     * The bare head with its ears and eyes. A helmet that covers most of it wants few triangles.
     * `iris` is the colour of the eyes; without `eyes` their sockets stay empty.
     */
    addHead({ paint, triangles = 640, iris = rgb("#5a6a70"), eyes = true }) {
        this.skin(this.head, { min: [-0.22, 1.2, -0.22], max: [0.22, 1.69, 0.28], cell: 0.009, triangles, paint: () => paint, weights: rigid("head") });
        if (eyes) this.addEyes(iris);
    }

    /** Eyes that catch the light: a dull white with an iris and a pupil. */
    addEyes(iris) {
        const out = normalize([0.1, -0.05, 1]);
        const radius = 0.027;
        const sides = 7;
        const rings = [[0, rgb("#050505")], [0.26, rgb("#050505")], [0.3, iris], [0.62, scale(iris, 0.45)], [0.68, rgb("#8f8474")], [1.25, rgb("#3d2c24")]];
        const points = rings.flatMap(([tilt, colour]) =>
            Array.from({ length: tilt ? sides : 1 }, (_, k) => {
                const turn = (k / sides) * Math.PI * 2;
                const n = normalize(add(scale(out, Math.cos(tilt)), [Math.sin(tilt) * Math.cos(turn), Math.sin(tilt) * Math.sin(turn), 0]));
                return { p: add(EYE, scale(n, radius)), n, colour, kind: "skin" };
            }),
        );
        const faces = Array.from({ length: sides }, (_, k) => [0, 1 + k, 1 + ((k + 1) % sides)]);
        for (let r = 0; r < rings.length - 2; r++)
            for (let k = 0; k < sides; k++) {
                const [a, b] = [1 + r * sides + k, 1 + r * sides + ((k + 1) % sides)];
                faces.push([a, a + sides, b + sides], [a, b + sides, b]);
            }
        this.add(points, faces, { weights: rigid("head"), shadows: false });
    }

    /**
     * A beard from the cheeks to `end`, lying `lift` above what it hangs over (armour, say), `width`
     * times as wide as the plain one. Two rows of `locks` locks of hair each, in the paints `tones`,
     * break up its outline; `moustache` and `brows` can be left out.
     */
    addBeard({ paint, tones = [paint], end = 0.62, width = 1, lift = 0.015, triangles = 340, locks = 9, moustache = true, brows = true, seed = 3 }) {
        /** The middle of the beard's back at height `y`: on his chest. */
        const lying = (y) => surfaceFrom(this.torso, [0, y, 0], [0, 0, 1], lift)[2];
        const rows = [
            [1.43, 0.045, 0.15, 0.05],
            [1.36, 0.085, 0.152, 0.075],
            [1.28, 0.125, 0.158, 0.085],
            [1.19, Math.max(0.155, lying(1.16) - 0.01), 0.16, 0.085],
            ...[0.25, 0.5, 0.75].map((t) => {
                const y = lerp(1.16, end, t);
                return [y, lying(y) + 0.012, lerp(0.158, 0.062, t ** 1.3), lerp(0.072, 0.042, t)];
            }),
            [end, lying(end) + 0.012, 0.022, 0.02],
        ].map(([y, z, half, deep]) => [y, z, half * width, deep, deep]);
        const mass = loft(rows, 4);
        // strands: grooves that run down it and draw together at its end
        const strands = (p) => {
            const s = clamp(mass.at(p) / mass.extent, 0, 1);
            const across = p[0] / mass.line(clamp(mass.at(p), 0.001, mass.extent - 0.001)).width;
            return Math.sin(across * 9 + 1.4 * Math.sin(s * 7 + across * 2)) * 0.007 * smoothstep(0.1, 0.35, s);
        };
        const beard = (p) => mass(p) - strands(p);
        this.beard = beard;
        const bottom = end - 0.05;
        this.skin(beard, { min: [-0.26 * width, bottom, -0.02], max: [0.26 * width, 1.5, 0.44], cell: 0.011, triangles, paint: () => paint, weights: beardWeights });

        const random = seededRandom(seed);
        const tone = () => tones[Math.floor(random() * tones.length)];
        const lay = (points, half, deep, colour = tone()) => this.lock(points, half, deep, colour, { both: false, weights: (p) => beardWeights(p) });
        // the lower row first, for the upper one to lie over its roots
        for (const upper of [false, true])
            for (let i = 0; i < locks - (upper ? 0 : 1); i++) {
                const across = ((i + (upper ? 0.5 : 1)) / locks) * 2 - 1;
                const from = (upper ? 1.27 : lerp(1.16, end, 0.32)) - 0.04 * random();
                const to = upper ? lerp(1.16, end, 0.62 + 0.25 * random() - 0.3 * Math.abs(across)) : lerp(end - 0.05, 0.9, Math.abs(across) ** 1.5) + (random() - 0.5) * 0.05;
                const sway = (random() - 0.5) * 0.03;
                const points = [0, 0.3, 0.65, 1].map((t) => {
                    const y = lerp(from, to, t);
                    const inside = clamp(y, end + 0.02, 1.3);
                    const s = mass.line(clamp(mass.at([0, inside, lying(clamp(y, end, 1.16))]), 0.001, mass.extent - 0.001));
                    const x = across * s.width * 0.97 + sway * Math.sin(t * 6 + i);
                    const front = surfaceFrom(beard, [x * 0.92, inside, s.point[2]], [0, 0, 1], t === 0 ? -0.012 : 0.004);
                    return [x, y, front[2]];
                });
                lay(points, lerp(0.034, 0.026, Math.abs(across)) * width, 0.017);
            }
        if (moustache)
            for (const side of [1, -1]) {
                // it lies on the beard, not in front of it
                const sweep = (dx, dy, dz) => {
                    const x = side * dx * width;
                    return [x, dy, Math.min(dz, surfaceFrom(beard, [x, dy, 0.1], [0, 0, 1], 0.01)[2])];
                };
                lay([sweep(0.006, 1.362, 0.2), sweep(0.05, 1.355, 0.2), sweep(0.098, 1.31, 0.188), sweep(0.125, 1.235, 0.205), sweep(0.128, 1.17, 0.225)], 0.034, 0.024, tones[0]);
                lay([sweep(0.012, 1.355, 0.195), sweep(0.045, 1.33, 0.212), sweep(0.07, 1.27, 0.222), sweep(0.075, 1.19, 0.245)], 0.03, 0.022, tones[tones.length - 1]);
            }
        if (brows) this.lock([[0.01, 1.459, 0.196], [0.052, 1.475, 0.188], [0.092, 1.477, 0.162], [0.12, 1.462, 0.139]], 0.022, 0.018, tones[0], { up: [0, 0, 1], weights: rigid("head") });
    }

    /**
     * A skirt or tabard that hangs from height `top` to `hem`, round the angles `from` to `to` (0
     * is his front, growing to his left; leave them out for all round). `flare` is how far it
     * stands out at the hem, `folds` how deep it is gathered, and `torn` how ragged its hem is. The
     * knees are at 0.29: below that a skirt needs a slit in front, or they come through as he runs.
     */
    addSkirt({ top = 0.58, hem = 0.3, from = 0, to = 2 * Math.PI, columns = 30, rows = 5, flare = 0.09, folds = 0.016, torn = 0.05, lift = 0.012, seed = 1, paint, both = false, ...options }) {
        const closed = to - from > 6.28;
        const random = seededRandom(seed);
        const angles = Array.from({ length: columns }, (_, c) => lerp(from, to, c / (closed ? columns : columns - 1)));
        const rag = angles.map((_, c) => torn * (0.25 + 0.75 * random()) * (c % 2 ? 1 : 0.35));
        const widest = angles.map((angle) => Math.max(...[top, top - 0.05, 0.52].map((y) => Math.hypot(...surfaceFrom(this.torso, [0, y, 0], [Math.sin(angle), 0, Math.cos(angle)], lift + 0.012).filter((_, k) => k !== 1)))));
        const points = Array.from({ length: rows }, (_, r) => {
            const t = r / (rows - 1);
            return angles.map((angle, c) => {
                // more room in front, where the knees come up
                const knees = 0.03 * smoothstep(-0.2, 0.6, Math.cos(angle));
                const fold = folds * t * (Math.sin(angle * 9 + seed) + 0.5 * Math.sin(angle * 17 + seed * 2));
                const near = surfaceFrom(this.torso, [0, Math.max(0.5, lerp(top, hem, t)), 0], [Math.sin(angle), 0, Math.cos(angle)], lift);
                const radius = lerp(Math.hypot(near[0], near[2]), widest[c], smoothstep(0, 0.3, t)) + (flare + knees) * t ** 0.7 + fold;
                return [Math.sin(angle) * radius, lerp(top, hem, t) + (r === rows - 1 ? rag[c] : 0), Math.cos(angle) * radius];
            });
        });
        this.sheet(points, paint, { closed, both, weights: skirtWeights(top, hem), ...options });
        return points;
    }

    /**
     * Shoulder armour over the left arm, mirrored: `layers` plates that overlap like roof tiles from
     * the neck outwards, each following the arm more than the one before. `size` is the radii of
     * the dome they lie on ([sideways, up, forward and back]) and `spreadOut` how far round the arm
     * they reach, in radians to each side of its top.
     */
    addPauldrons({ paint, rim, layers = 3, size = [0.165, 0.155, 0.17], centre = [0.225, 1.1, 0], spreadOut = 1.6, from = -0.85, to = 1.1, thickness = 0.018, columns = 7, ...options }) {
        const each = (to - from) / (layers - 0.35);
        for (let i = 0; i < layers; i++) {
            const start = from + i * each * 0.95;
            const shrink = 1 - i * 0.045;
            const rows = [0, 0.5, 1].map((t) => {
                const tilt = Math.min(to + 0.12, start + t * each * 1.2);
                return spread(-spreadOut, spreadOut, columns).map((turn) => {
                    // each plate stands off a little at its lower edge, over the next one
                    // and draws in to the body at its front and back
                    const k = shrink + 0.055 * t - 0.07 * (turn / spreadOut) ** 4;
                    // outwards the dome stays as wide as the arm that comes out of it
                    const round = tilt > 0 ? Math.cos(tilt) ** 0.3 : Math.cos(tilt);
                    return add(centre, [size[0] * k * Math.sin(tilt) + i * 0.018, size[1] * k * round * Math.cos(turn), size[2] * k * round * Math.sin(turn)].map((x, axis) => (axis === 0 ? x * Math.max(1, this.bulk) : x)));
                });
            });
            const arm = lerp(0.5, 0.85, i / Math.max(1, layers - 1));
            this.plate(rows, paint, { rim, thickness, facingFrom: add(centre, [-0.05, -0.05, 0]), weights: tidyWeights([["chest", 1 - arm], ["upperarm.l", arm]]), ...options });
        }
    }

    /**
     * A weapon in his hand, which the board finds by `name` (one of those in dwarf-body-skeleton.json).
     * `build(w)` models it on the empty Sculpture `w`, in the frame the game knows:
     * an axe has its haft along +Y, the hand at the origin and the blade towards -X; the crossbow
     * points along +Z with its deck up (+Y); the shield faces +Z.
     */
    addWeapon(name, build) {
        if (!skeleton.weapons[name]) throw new Error(`no weapon "${name}"; the board knows ${Object.keys(skeleton.weapons).join(", ")}`);
        const weapon = new Sculpture();
        build(weapon);
        this.weapons[name] = weapon;
    }

    /** Mud and dust, thickest at his soles. */
    addDirt({ colour = rgb("#4a3b2a"), height = 0.34, strength = 0.6 } = {}) {
        for (const v of this.vertices) {
            const patchy = 0.6 + 0.4 * Math.sin(v.p[0] * 31 + v.p[1] * 47) * Math.sin(v.p[2] * 37 + v.p[1] * 23);
            v.colour = mix(v.colour, colour, strength * patchy * smoothstep(height, 0.02, v.p[1]));
        }
    }

    /** Faults that would show on the board only later, as text; an empty list when all is well. */
    faults() {
        const faults = [];
        const heights = this.vertices.map((v) => v.p[1]);
        const [lowest, highest] = [heights.reduce((a, b) => Math.min(a, b)), heights.reduce((a, b) => Math.max(a, b))];
        if (Math.abs(lowest) > 0.001) faults.push(`his soles are at ${lowest.toFixed(3)}, not at 0`);
        if (highest > HIGHEST) faults.push(`his top is at ${highest.toFixed(2)}, above ${HIGHEST}`);
        const triangles = Object.values(this.weapons).reduce((sum, w) => sum + w.triangles, this.triangles);
        if (triangles > MOST_TRIANGLES) faults.push(`${triangles} triangles, more than ${MOST_TRIANGLES}`);
        const lost = this.vertices.filter((v) => [...v.p, ...v.n, ...v.colour].some((x) => !Number.isFinite(x))).length;
        if (lost) faults.push(`${lost} vertices have no place, normal or colour`);
        const strongest = new Set(this.vertices.map((v) => v.weights.reduce((a, b) => (b[1] > a[1] ? b : a))[0]));
        const missing = BODY_PARTS.filter((bone) => !strongest.has(bone));
        if (missing.length) faults.push(`nothing hangs mainly from ${missing.join(", ")}, so the ragdoll of his death has no such limb`);
        const loose = this.vertices.filter((v) => v.weights.some(([bone]) => !joint[bone])).length;
        if (loose) faults.push(`${loose} vertices hang from bones he does not have`);
        return faults;
    }

    /** The finished dwarf as the bytes of a .glb file. */
    async toGlb() {
        this.bakeShadows();
        for (const weapon of Object.values(this.weapons)) weapon.bakeShadows();
        const doc = new Document();
        const buffer = doc.createBuffer();
        const material = doc.createMaterial("Dwarf").setDoubleSided(true);
        const { skin, root, nodes } = addSkeleton(doc, buffer);
        const body = doc.createMesh("Body").addPrimitive(primitive(doc, buffer, this.attributes(), material));
        doc.createScene("Dwarf").addChild(root).addChild(doc.createNode("Dwarf_Body").setMesh(body).setSkin(skin));
        for (const [name, weapon] of Object.entries(this.weapons)) {
            const { bone, at, turn } = skeleton.weapons[name];
            const mesh = doc.createMesh(name).addPrimitive(primitive(doc, buffer, weapon.attributes(), material));
            nodes[bone].addChild(doc.createNode(name).setTranslation(at).setRotation(new THREE.Quaternion(...turn).normalize().toArray()).setMesh(mesh));
        }
        await doc.transform(prune({ keepAttributes: true, keepLeaves: true }), dedup(), weld(), quantize({ quantizeColor: 8 }), meshopt({ encoder: MeshoptEncoder, level: MESHOPT_LEVEL }));
        return new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ "meshopt.encoder": MeshoptEncoder }).writeBinary(doc);
    }
}

/* ---- writing the file ----------------------------------------------------------------------------- */

/** The skeleton as nodes in its bind pose. */
function addSkeleton(doc, buffer) {
    const nodes = {};
    const world = {};
    const inverses = [];
    const skin = doc.createSkin("Dwarf");
    for (const { name, parent, at, turn } of BONES) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion(...turn).normalize(), new THREE.Vector3(1, 1, 1));
        world[name] = m;
        const [p, q, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
        (parent ? world[parent].clone().invert().multiply(m) : m).decompose(p, q, s);
        nodes[name] = doc.createNode(name).setTranslation(p.toArray()).setRotation(q.normalize().toArray());
        if (parent) nodes[parent].addChild(nodes[name]);
        skin.addJoint(nodes[name]);
        inverses.push(...m.clone().invert().elements);
    }
    const root = nodes[BONES[0].name];
    skin.setInverseBindMatrices(doc.createAccessor().setType("MAT4").setArray(new Float32Array(inverses)).setBuffer(buffer)).setSkeleton(root);
    return { skin, root, nodes };
}

function primitive(doc, buffer, { position, normal, colour, weights, indices }, material) {
    const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const out = doc
        .createPrimitive()
        .setMaterial(material)
        .setIndices(accessor("SCALAR", indices))
        .setAttribute("POSITION", accessor("VEC3", position))
        .setAttribute("NORMAL", accessor("VEC3", normal))
        .setAttribute("COLOR_0", accessor("VEC4", colour));
    if (!weights) return out;
    const index = Object.fromEntries(BONES.map((b, i) => [b.name, i]));
    const joints = new Uint8Array(weights.length * 4);
    const shares = new Float32Array(weights.length * 4);
    weights.forEach((list, v) =>
        list.forEach(([bone, w], k) => {
            joints[v * 4 + k] = index[bone];
            shares[v * 4 + k] = w;
        }),
    );
    return out.setAttribute("JOINTS_0", accessor("VEC4", joints)).setAttribute("WEIGHTS_0", accessor("VEC4", shares));
}

// The Netter: a hunter in furs and rags under a pointed hood, with a long grey beard in braids and
// two axes. The net on his back is added by the board (addWornNet in ../board/models.js). See README.md.
import { DwarfBody, add, allRound, around, battered, beardWeights, blendWeights, chipped, clamp, cross, joint, lerp, mix, normalize, patches, rgb, rigid, scale, seededRandom, smoothstep, spread, sub, surfaceFrom, toned, trunkOf, wrap } from "./dwarf-body.mjs";
import { longSkirtWeights, trunkWeights } from "./dwarf-skirt.mjs";

/* ---- what he is made of ------------------------------------------------------------------------- */

const MUD = rgb("#3a3025");
const RUST = rgb("#6b3a20");

/** Soaked and smeared, in patches large enough to show from the game's camera. */
const grimy = (colour) => (p) => mix(colour(p), rgb("#28221c"), 0.8 * smoothstep(0.5, 0.75, patches([p[2], p[1], p[0]], 0.08)));
const HOOD = { kind: "cloth", colour: grimy(battered(rgb("#716d66"), 0.8, MUD)) };
const COAT = { kind: "cloth", colour: grimy(battered(rgb("#574a3a"), 0.6, MUD)) };
const BREECHES = { kind: "cloth", colour: toned(COAT.colour, 0.75) };
const HIDE = { kind: "leather", colour: grimy(battered(rgb("#5c4c3b"), 0.5, MUD)) };
const DARK_LEATHER = { kind: "leather", colour: battered(rgb("#483c31"), 0.4, MUD) };
const SOLE = { kind: "leather", colour: rgb("#241d17") };
const SASH = { kind: "cloth", colour: battered(rgb("#6d3a33"), 0.7, rgb("#3f2a24")) };
const RAG = { kind: "cloth", colour: grimy(battered(rgb("#776c5c"), 0.8, MUD)) };
const FUR = { kind: "hair", colour: battered(rgb("#6b645b"), 0.7, rgb("#463c33")) };
const DARK_FUR = { kind: "hair", colour: battered(rgb("#6f675e"), 0.5, rgb("#3f3730")) };
/** Grey, and stained where he eats and drinks. */
const grey = (hex) => ({ kind: "hair", colour: (p) => mix(rgb(hex), rgb("#4a3a2a"), 0.45 * smoothstep(0.1, 0.03, Math.hypot(p[0], (p[1] - 1.33) * 0.8)) + 0.3 * smoothstep(0.6, 0.95, patches(p, 0.06))) });
const HAIR = grey("#706b64");
const HAIR_DARK = grey("#524d48");
const HAIR_LIGHT = grey("#89837a");
const IRON = { kind: "steel", colour: battered(rgb("#8c8e90"), 0.9, RUST) };
const DARK_IRON = { kind: "steel", colour: battered(rgb("#66676a"), 0.9, RUST) };
const IRON_EDGE = chipped(rgb("#d2d3d2"), rgb("#5e5a56"));
const BONE = { kind: "wood", colour: rgb("#a89a80") };
const WOOD = { kind: "wood", colour: battered(rgb("#5f4a3a"), 0.4, MUD) };
const CORD = { kind: "leather", colour: battered(rgb("#8a7455"), 0.5, MUD) };
/** The ropes and the weights of a net, as those of the one he wears. */
const NET_CORD = { kind: "leather", colour: battered(rgb("#8f7a55"), 0.5, MUD) };
const PEBBLE = { kind: "wood", colour: battered(rgb("#5c5953"), 0.6, MUD) };

/** His arms, as dirty as the rest of him. */
const BARE_ARM = { kind: "skin", colour: battered(rgb("#8a6a5a"), 0.8, rgb("#4a3a2f")) };
/** Old and weathered, dark round the eyes and with soot in the furrows. */
const SKIN = {
    kind: "skin",
    colour: (p) => {
        const flushed = mix(rgb("#8a6a5a"), rgb("#7d4f42"), 0.5 * smoothstep(0.2, 0.24, p[2]));
        const eyes = 1 - smoothstep(0.02, 0.06, Math.hypot(Math.abs(p[0]) - 0.06, (p[1] - 1.434) * 1.4));
        const underHood = smoothstep(1.44, 1.52, p[1]);
        return mix(flushed, rgb("#2a1f19"), clamp(0.6 * smoothstep(0.35, 0.75, patches(p, 0.03)) + 0.65 * eyes + 0.6 * underHood));
    },
};

/* ---- his coat ----------------------------------------------------------------------------------- */

const onTrunk = trunkOf([[1.215, 0.16, 0.14, 0.165], [1.1, 0.27, 0.212, 0.222], [0.97, 0.304, 0.255, 0.244], [0.84, 0.3, 0.27, 0.235], [0.72, 0.292, 0.274, 0.216], [0.62, 0.284, 0.268, 0.208], [0.56, 0.286, 0.266, 0.21]]);
const outwards = (p, lift) => add(p, scale(normalize([p[0], 0, p[2]]), lift));

function addCoat(dwarf) {
    const angles = allRound(18);
    const row = (y, lift = 0) => angles.map((a) => onTrunk(a, y, lift));
    dwarf.sheet([row(1.215), row(1.05), row(0.85), row(0.7), row(0.56)], COAT, { closed: true, both: false, weights: trunkWeights });
    // a strap for the net across his chest, from each shoulder to the other hip
    for (const [turns, heights, lift] of [[[-0.72, 1], [1.13, 0.68], 0.018], [[-1, 0.72], [0.68, 1.13], 0.026]]) dwarf.strap(onTrunk, spread(0, 1, 6).map((t) => [lerp(...turns, t), lerp(...heights, t)]), 0.027, lift, HIDE, { weights: trunkWeights });

    // the sash: wound round him twice, and knotted at his left hip
    const wound = [[0.75, 0.004, 0.45, 1], [0.705, 0.03, 0.95, 1], [0.663, 0.024, 0.5, 0], [0.625, 0.036, 0.95, -1], [0.565, 0.012, 0.5, -1]];
    dwarf.tonedSheet(wound.map(([y, lift, tone, tilt]) => ({ row: angles.map((a) => onTrunk(a, y + 0.02 * tilt * Math.sin(a + 0.6), lift + 0.006 * Math.sin(a * 5 + y * 40))), colour: toned(SASH.colour, tone) })), "cloth", { closed: true, both: false, crease: 0.9, weights: trunkWeights });
}

/** Two ragged ends of the sash, hanging from its knot. */
function addSashEnds(dwarf, weights) {
    const turn = 0.62;
    const knot = onTrunk(turn, 0.64, 0.058);
    dwarf.tube([add(knot, [-0.055, 0.012, 0.012]), knot, add(knot, [0.055, -0.014, -0.02])], (t) => lerp(0.03, 0.05, Math.sin(Math.PI * clamp(t, 0.1, 0.9))), SASH, { both: false, sides: 6, blunt: true, squash: [1, 0.8], weights: trunkWeights });
    for (const [from, low, half, aside] of [[0.02, 0.27, 0.052, 0.04], [-0.05, 0.415, 0.042, -0.005]]) {
        const rows = [0, 0.35, 0.7, 1].map((t) => {
            const y = lerp(0.625, low, t);
            // off the hide far enough to stay over the fur at its hem
            const middle = add(outwards([knot[0] + from + aside * t, y, knot[2]], 0.095 * smoothstep(0, 0.5, t)), [0, 0, -0.01]);
            const wide = half * lerp(0.6, 1.15, t);
            return [-1, -0.3, 0.35, 1].map((s, k) => add(middle, [s * wide * Math.cos(turn), t === 1 ? [0.0, 0.05, -0.02, 0.035][k] : 0, -s * wide * Math.sin(turn) + 0.012 * (k % 2) * t]));
        });
        dwarf.sheet(rows, { kind: "cloth", colour: (p) => mix(SASH.colour(p), MUD, 0.6 * smoothstep(0.42, 0.28, p[1])) }, { both: false, weights });
    }
}

/** Tufts of fur all along `points`, standing out from the middle of him. */
const furLine = (points) => points.map((p) => ({ p, out: normalize([p[0], 0, p[2]]) }));

function addSkirts(dwarf) {
    const [top, hem] = [0.6, 0.29];
    const weights = longSkirtWeights(top, hem, 0.55);
    // a torn coat to his knees, darker with mud at the hem
    const muddy = { kind: "cloth", colour: (p) => mix(COAT.colour(p), MUD, 0.7 * smoothstep(0.42, 0.28, p[1])) };
    const coat = dwarf.addSkirt({ top, hem, columns: 26, rows: 4, paint: muddy, folds: 0.014, torn: 0.09, flare: 0.075, lift: 0.014, seed: 6, weights });
    // a hide over it, open in front, with fur along its hem
    const hide = dwarf.addSkirt({ top, hem: 0.4, from: 0.42, to: 2 * Math.PI - 0.42, columns: 17, rows: 3, paint: HIDE, folds: 0.01, torn: 0.035, flare: 0.07, lift: 0.036, seed: 3, weights });
    dwarf.fur(furLine(hide.at(-1).map((p) => outwards(p, 0.002))), { length: 0.095, width: 0.05, rows: 2, droop: 2.6, seed: 4, paint: FUR, both: false, weights });
    addSinkers(dwarf, coat, weights);
    addSashEnds(dwarf, weights);
    addCoil(dwarf);
}

/** The hem of a spare net, tucked under his sash in front: cords that meet in pairs at a stone, no two stones as low as each other. They hang on the skirt `coat`, rows of points. */
function addSinkers(dwarf, coat, weights) {
    /** The point `lift` in front of the coat at `x` and height `y`. */
    const inFront = (x, y, lift) => {
        const columns = coat[0].length;
        // the coat's front, from right to left
        const down = [-2, -1, 0, 1, 2].map((c) => coat.map((row) => row[(c + columns) % columns]));
        const depths = down.map((line) => {
            const r = clamp(line.findIndex((p) => p[1] <= y), 1, line.length - 1);
            return mix(line[r - 1], line[r], clamp((line[r - 1][1] - y) / (line[r - 1][1] - line[r][1])));
        });
        const c = clamp(depths.findIndex((p) => p[0] >= x), 1, depths.length - 1);
        return [x, y, lerp(depths[c - 1][2], depths[c][2], clamp((x - depths[c - 1][0]) / (depths[c][0] - depths[c - 1][0]))) + lift];
    };
    const step = 0.07;
    for (const [i, y] of [0.375, 0.425, 0.355, 0.41].entries()) {
        // a little to his right, clear of the ends of the sash
        const x = (i - 2.05) * step;
        const [low, middle, top] = [-0.036, 0, 0.055].map((up) => inFront(x, y + up, 0.036));
        // round below and drawn out to where the cords hold it; each swings in one piece
        dwarf.tube([low, middle, top], (t) => (t ? 0.041 : 0.024), PEBBLE, { both: false, sides: 5, squash: [1, 0.8], up: [0, 0, 1], turn: i, shadows: false, weights: weights(middle) });
        for (const side of [-0.5, 0.5]) {
            // two sides of a cord, the third would lie on the coat
            const ends = [inFront(x + side * step, 0.6, 0.026), mix(top, middle, 0.2)];
            dwarf.sheet(ends.map((p) => [[-0.013, -0.01], [0, 0.006], [0.013, -0.01]].map(([aside, out]) => add(p, [aside, 0, out]))), NET_CORD, { both: false, shadows: false, weights });
        }
    }
}

/** A coil of spare rope at his right hip. */
function addCoil(dwarf) {
    const turn = -1.75;
    const centre = onTrunk(turn, 0.5, 0.085);
    const out = [Math.sin(turn), 0, Math.cos(turn)];
    const along = [Math.cos(turn), 0, -Math.sin(turn)];
    for (const [r, up, off] of [[0.098, 0, 0], [0.088, -0.006, 0.026]]) {
        const ring = Array.from({ length: 8 }, (_, k) => {
            const a = (k / 7) * Math.PI * 2 + 0.4;
            return add(add(centre, scale(out, off)), add(scale(along, Math.cos(a) * r * 0.85), [0, Math.sin(a) * r * 1.15 + up, 0]));
        });
        dwarf.tube(ring, () => 0.021, CORD, { both: false, sides: 4, blunt: true, up: out, weights: rigid("hips") });
    }
    dwarf.tube([add(centre, [0, 0.14, 0]), add(centre, [0, 0.06, 0])].map((p) => add(p, scale(out, 0.012))), () => 0.036, DARK_LEATHER, { both: false, sides: 5, blunt: true, up: out, weights: rigid("hips") });
}

/* ---- arms and shoulders -------------------------------------------------------------------------- */

const shoulderWeights = [["chest", 0.4], ["upperarm.l", 0.6]];

function addArms(dwarf) {
    const wrist = joint["wrist.l"];
    const elbow = joint["lowerarm.l"];
    // bare from the elbows; the torso under the coat is left out
    const bare = (p) => Math.abs(p[0]) - 0.45;
    dwarf.skin((p) => Math.max(dwarf.torso(p), 0.19 - p[0]), { min: [0.17, 0.9, -0.2], max: [0.74, 1.3, 0.2], cell: 0.013, triangles: 150, paint: (p) => (bare(p) > 0 ? BARE_ARM : COAT), cuts: [bare], both: true });
    // a torn sleeve that hangs from the upper arm
    const random = seededRandom(23);
    const sleeve = (x, r, drop, ragged = 0) => allRound(10).map((a) => [x + ragged * random(), elbow[1] - drop + Math.cos(a) * r, elbow[2] + 0.012 + Math.sin(a) * r * 1.05]);
    dwarf.tonedSheet([{ row: sleeve(0.3, 0.114, 0), colour: toned(COAT.colour, 0.6) }, { row: sleeve(0.43, 0.121, 0.01), colour: COAT.colour }, { row: sleeve(0.475, 0.128, 0.016, 0.075), colour: toned(COAT.colour, 0.85) }].reverse(), "cloth", { closed: true, crease: 1.2, weights: (p) => blendWeights(rigid("upperarm.l"), rigid("lowerarm.l"), 0.5 * smoothstep(0.4, 0.5, p[0])) });
    // the forearms are bound with strips of rag
    const cuff = { zero: [0, 1, 0], angles: allRound(8) };
    const bound = wrap(dwarf.torso, elbow, wrist, { ...cuff, rows: [0.3, 0.44, 0.55, 0.69, 0.8, 0.98], lift: (r) => 0.012 + 0.007 * Math.cos(r * Math.PI * 5) });
    dwarf.tonedSheet(bound.map((row, r) => ({ row: row.map(([x, y, z]) => [x + 0.022 * Math.sin((z / 0.1) * 1.5), y, z]), colour: toned(RAG.colour, r % 2 ? 0.4 : 1) })), "cloth", { closed: true, crease: 0.9, weights: rigid("lowerarm.l") });
    dwarf.addHands({ paint: DARK_LEATHER, triangles: 170 });

    // fur over both shoulders
    const centre = [0.222, 1.095, 0];
    const dome = (tilt, turn, r = 1) => add(centre, [0.17 * r * Math.sin(tilt) * 1.05, 0.165 * r * Math.cos(tilt) * Math.cos(turn), 0.18 * r * Math.max(0.6, Math.cos(tilt)) * Math.sin(turn)]);
    const turns = spread(-1.75, 1.75, 7);
    dwarf.sheet([-0.95, -0.35, 0.35, 0.95].map((tilt) => turns.map((turn) => dome(tilt, turn))).reverse(), DARK_FUR, { weights: shoulderWeights });
    for (const [tilt, long, seed] of [[0.9, 0.14, 5], [0.35, 0.13, 6], [-0.25, 0.11, 7]]) {
        const line = turns.map((turn) => {
            const p = dome(tilt, turn, 1.01);
            const up = normalize(sub(p, centre));
            return { p, out: normalize(add(up, [0.8, 0, 0])) };
        });
        dwarf.fur(line, { length: long, width: 0.055, rows: 1, droop: 0.9, seed, paint: FUR, weights: shoulderWeights });
    }
    // an iron plate on the left one alone: his right arm throws the net
    const plate = [-0.72, -0.12, 0.42].map((tilt) => spread(-1.15, 1.15, 6).map((turn) => dome(tilt, turn, 1.17)));
    dwarf.plate(plate, IRON, { both: false, rim: IRON_EDGE, thickness: 0.024, crease: 0.6, facingFrom: centre, weights: shoulderWeights });
    for (const turn of [-0.75, 0, 0.75]) {
        const root = dome(0.2, turn, 1.17);
        const out = normalize(sub(root, centre));
        dwarf.tube([sub(root, scale(out, 0.01)), add(root, scale(out, 0.062))], () => 0.021, { ...IRON, colour: IRON_EDGE }, { both: false, sides: 5, up: [0, 0, 1], weights: shoulderWeights });
    }
}

/* ---- legs --------------------------------------------------------------------------------------- */

function addLegs(dwarf) {
    dwarf.addLegs({ paint: () => BREECHES, top: 0.38, triangles: 120 });
    dwarf.addBoots({ paint: DARK_LEATHER, sole: SOLE, triangles: 168 });
    const shin = joint["lowerleg.l"];
    // rags wound round the shins, under a cuff of fur
    const ring = (y, r) => allRound(8).map((a) => [shin[0] + Math.sin(a) * r, y + 0.012 * Math.sin(a + 1), Math.cos(a) * r - 0.008]);
    dwarf.tonedSheet([[0.275, 0.112, 0.9], [0.235, 0.116, 0.5], [0.225, 0.112, 0.95], [0.185, 0.113, 0.5], [0.175, 0.109, 0.9], [0.14, 0.104, 0.45]].map(([y, r, tone]) => ({ row: ring(y, r), colour: toned(RAG.colour, tone) })), "cloth", { closed: true, crease: 0.9, weights: rigid("lowerleg.l") });
    // two straps over each foot
    const ahead = [Math.sin(0.16), 0, Math.cos(0.16)];
    const aside = [ahead[2], 0, -ahead[0]];
    const onFoot = (forward, turn, lift) => surfaceFrom(dwarf.boot, add([shin[0], 0.055, -0.02], scale(ahead, forward)), add(scale(aside, Math.sin(turn)), [0, Math.cos(turn), 0]), lift);
    for (const forward of [0.075, 0.165]) dwarf.tonedSheet([[0, 0.006], [0.042, 0.009]].map(([wide, lift], r) => ({ row: spread(-1.5, 1.5, 6).map((turn) => onFoot(forward + wide, turn, lift)), colour: toned(HIDE.colour, r ? 0.9 : 0.5) })), "leather", { weights: rigid(forward > 0.1 ? "toes.l" : "foot.l") });
    const cuff = allRound(8).concat(0).map((a) => ({ p: [shin[0] + Math.sin(a) * 0.092, 0.285, Math.cos(a) * 0.092 - 0.008], out: [Math.sin(a), 0, Math.cos(a)] }));
    dwarf.fur(cuff, { length: 0.09, width: 0.075, rows: 1, droop: 1.9, seed: 9, paint: FUR, weights: rigid("lowerleg.l") });
}

/* ---- head --------------------------------------------------------------------------------------- */

const onHead = { weights: rigid("head") };

function addFace(dwarf) {
    // only what the hood leaves open
    dwarf.skin(dwarf.head, { min: [-0.2, 1.24, 0.03], max: [0.2, 1.55, 0.29], cell: 0.008, triangles: 300, paint: () => SKIN, ...onHead });
    const first = dwarf.vertices.length;
    dwarf.addEyes(rgb("#8b9890"));
    // deep in the shadow of the hood
    for (const v of dwarf.vertices.slice(first)) [v.p, v.colour] = [add(v.p, [0, 0, -0.004]), scale(v.colour, 0.6)];
    // heavy brows drawn down over his nose and his eyes
    dwarf.lock([[0.004, 1.446, 0.204], [0.042, 1.459, 0.207], [0.088, 1.476, 0.19], [0.135, 1.462, 0.152]], 0.033, 0.03, HAIR, { up: [0, 0, 1], ...onHead });
    dwarf.addBeard({ paint: HAIR_DARK, tones: [HAIR, HAIR_DARK, HAIR_LIGHT], end: 0.8, lift: 0.05, width: 1.12, triangles: 205, locks: 8, brows: false, seed: 14 });
    // it ends in braids tied with cord and bone, the middle one down to his belt. They come out from under its lower locks
    for (const [x, top, low, thick, turns, both] of [[0, 1.0, 0.62, 0.044, 6, false], [0.074, 1.03, 0.69, 0.039, 5, true], [0.135, 1.09, 0.81, 0.035, 4, true]]) {
        const points = spread(top, low, turns * 2 + 1).map((y, i) => {
            const [, , z] = surfaceFrom(dwarf.beard, [x * 0.72, Math.max(y, 0.8), 0.14], [0, 0, 1], thick * 0.3);
            const under = thick * [2.4, 1.7, 0.9, 0.3][i] || 0;
            return [x * lerp(0.92, 1.12, smoothstep(top, low, y)), y, Math.max(z, onTrunk(0, y, 0.04 + thick)[2] - 1.2 * x * x) - under];
        });
        // each swings in one piece: bent between his chest and his belly it would crumple
        addPlait(dwarf, points, thick, HAIR, x === 0.074 ? BONE : CORD, { both, weights: beardWeights([x, 0.82, 0.3]) });
    }
}

/** A thick plait: one tube that swells and leans with every turn of its strands, tied above its tuft. Cheaper than Sculpture.braid. */
function addPlait(dwarf, points, radius, paint, tie, options) {
    const last = points.length - 1;
    const end = points[last];
    const ahead = normalize(sub(end, points[last - 1]));
    /** The side a strand lies over at point `i`: 1 or -1, and 0 between two turns. */
    const over = (i) => [0, 1, 0, -1][i % 4];
    const waved = points.map((p, i) => add(p, [over(i) * radius * 0.2, 0, 0]));
    const swell = (t) => radius * (over(Math.round(t * last)) ? 1 : 0.88) * lerp(1.05, 0.72, t);
    // the strand that goes under is dark on the one side of the gap, so the strands look slanted
    const strands = {
        ...paint,
        colour: (p) => {
            const i = waved.reduce((best, q, i) => (Math.hypot(...sub(p, q)) < Math.hypot(...sub(p, waved[best])) ? i : best), 0);
            const side = Math.sign(p[0] - waved[i][0]) || 1;
            return scale(paint.colour(p), over(i) ? (side === over(i) ? 1.1 : 0.55) : side === over(i + 1) ? 0.75 : 0.25);
        },
    };
    dwarf.tube(waved, swell, strands, { sides: 5, squash: [1, 0.82], up: [0, 0, 1], blunt: true, crease: 1.3, ...options });
    const at = (d) => add(end, scale(ahead, d * radius));
    dwarf.tube([at(-0.35), at(0.4)], () => radius * 0.72, tie, { sides: 6, up: [0, 0, 1], blunt: true, ...options });
    dwarf.tube([at(0.3), at(1.1), at(2.2)], (t) => radius * (t < 0.2 ? 0.5 : 0.85), HAIR_DARK, { sides: 5, up: [0, 0, 1], ...options });
}

/** The hood: arches from the rim round his face to a seam behind, the tallest drawn up into the point. */
function addHood(dwarf) {
    const random = seededRandom(31);
    /** An arch of points from his left shoulder over his head to the right one. `pointed` runs from 0, round, to 1; `aside` moves its top to his left. A small `fall` keeps the top alone out where `z` says. */
    const arch = ({ top, z, wide, side, sideZ, foot, footWide, footZ, pointed = 0, aside = 0, fall = 2 }) =>
        spread(1, -1, 15).map((s, k) => {
            const u = Math.abs(s);
            const wrinkle = wide && 0.011 * Math.sin(k * 2.3 + z * 40);
            if (u <= 0.5) {
                const q = (u / 0.5) * (Math.PI / 2);
                const down = lerp(1 - Math.cos(q), Math.sin(q), pointed);
                return [Math.sign(s) * wide * Math.sin(q) + aside * (1 - Math.sin(q)) ** 2, top - (top - side) * down, lerp(z, sideZ, Math.sin(q) ** fall) + wrinkle];
            }
            const t = (u - 0.5) / 0.5;
            return [Math.sign(s) * (lerp(wide, footWide, t ** 1.4) + wrinkle), lerp(side, foot, t), lerp(sideZ, footZ, t)];
        });
    const arches = [
        // the lining goes back into the dark
        { top: 1.545, z: 0.1, wide: 0.172, side: 1.42, sideZ: 0.02, foot: 1.22, footWide: 0.17, footZ: 0.06 },
        { top: 1.55, z: 0.25, wide: 0.182, side: 1.42, sideZ: 0.165, foot: 1.2, footWide: 0.195, footZ: 0.165, pointed: 0.12 },
        { top: 1.58, z: 0.27, wide: 0.206, side: 1.42, sideZ: 0.17, foot: 1.19, footWide: 0.224, footZ: 0.15, pointed: 0.2 },
        { top: 1.68, z: 0.165, wide: 0.222, side: 1.44, sideZ: 0.07, foot: 1.185, footWide: 0.26, footZ: 0.06, pointed: 0.2 },
        { top: 1.765, z: 0.03, wide: 0.226, side: 1.45, sideZ: -0.03, foot: 1.185, footWide: 0.275, footZ: -0.04, pointed: 0.4 },
        { top: 1.83, z: -0.1, wide: 0.212, side: 1.46, sideZ: -0.115, foot: 1.185, footWide: 0.262, footZ: -0.14, pointed: 0.6, aside: 0.01 },
        // the point leans back and to one side
        { top: 1.865, z: -0.4, wide: 0.172, side: 1.44, sideZ: -0.17, foot: 1.18, footWide: 0.2, footZ: -0.22, pointed: 0.8, aside: 0.075, fall: 0.5 },
        { top: 1.66, z: -0.215, wide: 0.1, side: 1.4, sideZ: -0.215, foot: 1.17, footWide: 0.11, footZ: -0.275, pointed: 0.5, aside: 0.015 },
        { top: 1.57, z: -0.235, wide: 0, side: 1.38, sideZ: -0.232, foot: 1.17, footWide: 0, footZ: -0.29 },
    ].map(arch);
    // black with soot over his brow and at its point
    const worn = (p) => mix(HOOD.colour(p), rgb("#2b2621"), 0.6 * Math.max(smoothstep(0.15, 0.26, p[2]), smoothstep(-0.2, -0.36, p[2]) * smoothstep(1.6, 1.8, p[1])));
    // low on his chest it bends with the coat under it
    const lying = (p) => blendWeights(trunkWeights(p), rigid("chest"), smoothstep(1.0, 1.12, p[1]));
    const neck = (p) => blendWeights(lying(p), rigid("head"), smoothstep(1.16, 1.36, p[1]));
    dwarf.tonedSheet(arches.map((row, i) => ({ row, colour: [() => rgb("#17130f"), toned(HOOD.colour, 0.45)][i] || worn })), "cloth", { both: false, crease: 1.0, weights: neck });
    // fur round the opening, which hangs over his brow
    const rim = arches[2].slice(1, -1).map((p) => ({ p: add(p, [0, 0.004, -0.006]), out: normalize([p[0] * 0.9, 0.35 * (p[1] - 1.42), 0.17]) }));
    for (const [length, width, seed] of [[0.095, 0.048, 12], [0.055, 0.036, 15]]) dwarf.fur(rim, { length, width, rows: 1, droop: 0.7, seed, paint: FUR, both: false, weights: neck });
    // patched where it wore through
    for (const [r, c] of [[3, 4], [4, 9], [5, 5]]) {
        const cell = [arches[r][c], arches[r + 1][c], arches[r + 1][c + 1], arches[r][c + 1]];
        const middle = scale(cell.reduce(add), 0.25);
        const out = normalize(cross(sub(cell[2], cell[0]), sub(cell[3], cell[1])));
        const lifted = cell.map((p, k) => add(mix(p, middle, 0.12 + 0.12 * (k % 2)), scale(out, 0.007)));
        dwarf.add(lifted.map((p) => ({ p, colour: toned(DARK_LEATHER.colour, 1.1)(p), kind: "leather" })), [[0, 1, 2], [0, 2, 3]], { both: false, shadows: false, ...onHead });
    }

    // its cowl lies over his shoulders and chest, and ends in rags
    const angles = allRound(22);
    const row = (y, wide, front, back, ragged = 0) => angles.map((a, k) => {
        const p = around(a, y, wide, front, back);
        return [p[0], p[1] - ragged * (k % 2 ? 0.3 + 0.7 * random() : 0), p[2]];
    });
    const cowl = [[row(1.27, 0.205, 0.17, 0.235), 0.6], [row(1.205, 0.262, 0.2, 0.275), 1], [row(1.11, 0.312, 0.248, 0.292), 1], [row(1.03, 0.336, 0.278, 0.3, 0.17), 0.8]];
    dwarf.tonedSheet(cowl.map(([row, tone]) => ({ row, colour: toned(HOOD.colour, tone) })), "cloth", { closed: true, both: false, crease: 1.1, weights: neck });
}

/* ---- his axes ----------------------------------------------------------------------------------- */

/** A rough bearded axe, lashed to its haft. `seed` varies the notches in its edge. */
function buildAxe(axe, seed) {
    const random = seededRandom(seed);
    const single = { both: false };
    axe.tube([[0, -0.18, 0], [0.006, 0.12, 0], [-0.004, 0.4, 0], [0, 0.64, 0]], (t) => lerp(0.028, 0.025, t), WOOD, { ...single, sides: 6, blunt: true, up: [0, 0, 1] });
    axe.tube([[0, -0.06, 0], [0, 0.1, 0]], () => 0.033, HIDE, { ...single, sides: 6, blunt: true, up: [0, 0, 1] });
    axe.tube([[0, 0.375, 0], [0, 0.43, 0]], () => 0.034, CORD, { ...single, sides: 6, blunt: true, up: [0, 0, 1] });
    // the edge from its beard to its upper corner, with a notch or two
    const edge = [[-0.19, 0.275], [-0.232, 0.36], [-0.25, 0.44], [-0.248, 0.52], [-0.225, 0.62]].reverse().flatMap(([x, y], i) => (i === 1 + (seed % 3) ? [[x, y + 0.016, 0], [x + 0.024, y, 0], [x, y - 0.018, 0]] : [[x + 0.008 * random(), y, 0]]));
    axe.slab([[0.05, 0.445], [0.062, 0.5], [0.05, 0.575], [-0.05, 0.57], [-0.13, 0.585, 0.5], ...edge, [-0.14, 0.38, 0.5], [-0.05, 0.445]], 0.034, DARK_IRON, { ...single, rim: IRON_EDGE, bevel: 0.026 });
}

export default function netter() {
    const dwarf = new DwarfBody({ bulk: 1.05 });
    addCoat(dwarf);
    addArms(dwarf);
    addSkirts(dwarf);
    addLegs(dwarf);
    addFace(dwarf);
    addHood(dwarf);
    dwarf.addDirt({ colour: rgb("#3b3024"), strength: 0.75, height: 0.32 });
    dwarf.addWeapon("1H_Axe", (axe) => buildAxe(axe, 3));
    dwarf.addWeapon("1H_Axe_Offhand", (axe) => buildAxe(axe, 5));
    return dwarf;
}

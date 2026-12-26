// The Archer: the leanest of the three, in bronze scales over brown leather and dull mail, with an
// open bronze helmet in an iron frame, a quiver at his left hip and a long crossbow. See README.md.
import { DwarfBody, GRIP, add, allRound, around, battered, beardWeights, blendWeights, bodyWeights, chipped, clamp, cone, joint, lerp, mix, normalize, patches, rgb, rigid, scale, seededRandom, skirtWeights, smoothstep, spread, surfaceFrom, toned, trunkOf, wrap } from "./dwarf-body.mjs";

/* ---- what he is made of ------------------------------------------------------------------------- */

const MUD = rgb("#3b3024");
/** What grows on old bronze. */
const VERDIGRIS = rgb("#4d5c4a");
const RUST = rgb("#6b3a20");

/** Smeared with soot and earth, in patches large enough to show from the game's camera. */
const grimy = (colour) => (p) => mix(colour(p), rgb("#35291f"), 0.8 * smoothstep(0.55, 0.8, patches([p[2], p[1], p[0]], 0.075)));
const BRONZE = { kind: "steel", colour: grimy(battered(rgb("#e4c591"), 0.75, VERDIGRIS)) };
const DARK_BRONZE = { kind: "steel", colour: grimy(battered(rgb("#c19a6b"), 0.6, RUST)) };
const BRONZE_EDGE = chipped(rgb("#dcc6a0"), rgb("#6b5338"));
const IRON = { kind: "steel", colour: battered(rgb("#94969a"), 0.8, RUST) };
const IRON_EDGE = chipped(rgb("#dcdedf"), rgb("#6a6663"));
/** The frame of his helmet, browner than his crossbow, so that it does not look like the Warden's steel. */
const OLD_IRON = { kind: "steel", colour: battered(rgb("#928d83"), 0.8, RUST) };
const OLD_IRON_EDGE = chipped(rgb("#c2beb5"), rgb("#625a52"));
const MAIL = { kind: "mail", colour: battered(rgb("#c4baaa"), 0.8, rgb("#7a5a44")) };
/** The mail round his neck, dimmer: light mail would look like fur from the game's camera. */
const NECK_MAIL = { kind: "mail", colour: (p) => scale(MAIL.colour(p), lerp(0.45, 0.72, smoothstep(1.1, 1.3, p[1]))) };
const LEATHER = { kind: "leather", colour: grimy(battered(rgb("#8c573c"), 0.6, MUD)) };
/** His gloves, boots and belts. */
const DARK_LEATHER = { kind: "leather", colour: battered(rgb("#5a4536"), 0.4, MUD) };
const LEATHER_EDGE = chipped(rgb("#a37c62"), rgb("#4d3a2b"));
const SOLE = { kind: "leather", colour: rgb("#2a211a") };
const BREECHES = { kind: "cloth", colour: battered(rgb("#4b3b2d"), 0.6, MUD) };
const TUNIC = { kind: "cloth", colour: battered(rgb("#776a58"), 0.8, MUD) };
const HAIR = { kind: "hair", colour: rgb("#59402f") };
const HAIR_DARK = { kind: "hair", colour: rgb("#483224") };
const HAIR_LIGHT = { kind: "hair", colour: rgb("#6c5140") };
const WOOD = { kind: "wood", colour: battered(rgb("#665750"), 0.4, MUD) };
const DARKNESS = { kind: "leather", colour: rgb("#0b0908") };

/** The ridge on top, which his hands have kept free of soot. */
const RIDGE = { kind: "steel", colour: (p) => mix(rgb("#8c877d"), RUST, 0.6 * smoothstep(0.55, 0.95, patches([p[1], p[2], p[0]], 0.045))) };

/** Weathered, with soot round the eyes, on the nose and on the cheeks. */
const SKIN = {
    kind: "skin",
    colour: (p) => {
        const flushed = mix(rgb("#8a6756"), rgb("#7a5144"), 0.4 * smoothstep(0.2, 0.24, p[2]));
        const eyes = 1 - smoothstep(0.02, 0.06, Math.hypot(Math.abs(p[0]) - 0.06, (p[1] - 1.434) * 1.4));
        const underBrim = smoothstep(1.42, 1.47, p[1]);
        return mix(flushed, rgb("#2b1f18"), clamp(0.65 * smoothstep(0.35, 0.75, patches(p, 0.028)) + 0.7 * eyes + 0.6 * underBrim));
    },
};

/* ---- his coat of scales ------------------------------------------------------------------------- */

const trunkWeights = (p) => bodyWeights([0, Math.max(0.57, p[1]), p[2]]);
const onTrunk = trunkOf([[1.215, 0.155, 0.135, 0.155], [1.1, 0.262, 0.2, 0.21], [0.97, 0.296, 0.24, 0.232], [0.84, 0.288, 0.256, 0.222], [0.72, 0.274, 0.26, 0.202], [0.62, 0.266, 0.254, 0.194], [0.56, 0.27, 0.252, 0.196]]);

/** Rows of loose bronze scales on leather, from the top down, each row over the gaps of the next. */
function addScales(dwarf) {
    const random = seededRandom(12);
    const count = 16;
    const half = (Math.PI / count) * 0.97;
    const rows = [[0.8, 0.66, 0.006], [0.915, 0.775, 0.013], [1.03, 0.885, 0.02], [1.13, 1.0, 0.027]];
    for (const [i, [top, low, lift]] of rows.entries())
        for (let k = 0; k < count; k++) {
            const middle = ((k + (i % 2) / 2) / count) * Math.PI * 2;
            const front = Math.abs(((middle + Math.PI) % (Math.PI * 2)) - Math.PI);
            // the beard hides the upper ones in front, the arms those at the sides, and one is lost
            if ((i > 1 && front < 0.3) || (i === 3 && Math.abs(front - Math.PI / 2) < 0.5) || (i === 1 && k === 13)) continue;
            const drop = 0.012 * (random() - 0.5);
            const tone = 0.72 + 0.5 * random();
            const metal = random() < 0.22 ? DARK_BRONZE : BRONZE;
            const colour = (light) => (p) => scale(metal.colour(p), tone * light);
            const row = (y, out, tip, narrow = 1) => [-1, 0, 1].map((s) => onTrunk(middle + s * half * narrow, y + drop - (s ? 0 : tip), lift + out + (s ? 0 : 0.012)));
            dwarf.tonedSheet(
                [
                    { row: row(top, 0, 0), colour: colour(0.45) },
                    { row: row(lerp(top, low, 0.72), 0.008, 0), colour: colour(1) },
                    { row: row(low + 0.012, 0.012, 0.022, 0.72), colour: BRONZE_EDGE },
                ],
                "steel",
                { both: false, crease: 0.2, weights: trunkWeights(onTrunk(middle, (top + low) / 2)) },
            );
        }
}

function addCoat(dwarf) {
    const angles = allRound(18);
    const row = (y, lift = 0) => angles.map((a) => onTrunk(a, y, lift));
    dwarf.sheet([row(1.215), row(1.1), row(0.97), row(0.8), row(0.56)], LEATHER, { closed: true, both: false, weights: trunkWeights });
    addScales(dwarf);
    // the belt that carries the quiver, from his right shoulder to his left hip; at the top it lies lower, under the mail
    const strap = (path) => dwarf.strap(onTrunk, path, 0.03, (y) => 0.052 * smoothstep(0.62, 0.7, y) - 0.02 * smoothstep(1.02, 1.1, y), DARK_LEATHER, { weights: trunkWeights });
    strap(spread(0, 1, 7).map((t) => [lerp(-0.7, 1.15, t), lerp(1.12, 0.63, t)]));
    strap(spread(0, 1, 7).map((t) => [lerp(Math.PI - 1.2, Math.PI + 0.7, t), lerp(0.63, 1.15, t)]));
    dwarf.block(onTrunk(Math.PI - 0.1, 0.9, 0.062), [0.042, 0.038, 0.01], BRONZE, { both: false, right: [-Math.cos(0.1), 0, -Math.sin(0.1)], bevel: 0.01, rim: BRONZE_EDGE, weights: trunkWeights });

    dwarf.sheet([row(0.66), row(0.65, 0.024), row(0.575, 0.032), row(0.562)], DARK_LEATHER, { closed: true, both: false, weights: trunkWeights });
    dwarf.block([0, 0.613, 0.289], [0.058, 0.05, 0.013], BRONZE, { both: false, bevel: 0.012, rim: BRONZE_EDGE, weights: trunkWeights });
    dwarf.block([0, 0.613, 0.298], [0.03, 0.024, 0.008], DARKNESS, { both: false, bevel: 0.004, weights: trunkWeights });
    // a pouch behind his right hip
    const [turn, y] = [-2.15, 0.57];
    const pouch = onTrunk(turn, y, 0.075);
    const right = [Math.cos(turn), 0, -Math.sin(turn)];
    dwarf.block(pouch, [0.062, 0.062, 0.04], LEATHER, { both: false, right, bevel: 0.016, rim: LEATHER_EDGE, weights: rigid("hips") });
    dwarf.block(add(pouch, add([0, 0.03, 0], scale([Math.sin(turn), 0, Math.cos(turn)], 0.012))), [0.066, 0.038, 0.036], DARK_LEATHER, { both: false, right, bevel: 0.01, rim: LEATHER_EDGE, weights: rigid("hips") });
}

/** Mail to above the knees, a torn tunic that hangs out under it, and leather straps shod with bronze over it. */
function addSkirts(dwarf) {
    const [top, hem] = [0.6, 0.3];
    const columns = 24;
    // in front the legs share it over a wider stretch than a skirt's, or it splits up to the belt as he walks
    const legs = skirtWeights(top, hem);
    const weights = ([x, y, z]) => legs([x * lerp(1, 0.55, smoothstep(0, 0.2, z)), y, z]);
    const mail = dwarf.addSkirt({ top, hem, columns, rows: 4, paint: MAIL, folds: 0.009, torn: 0.03, flare: 0.055, lift: 0.02, weights });
    const outwards = (p, lift) => add(p, scale(normalize([p[0], 0, p[2]]), lift));
    const last = mail.length - 1;
    const rag = seededRandom(17);
    dwarf.tonedSheet(
        [
            { row: mail[last].map((p, c) => outwards(mix(p, mail[last - 1][c], 0.3), -0.014)), colour: toned(TUNIC.colour, 0.6) },
            { row: mail[last].map(([x, , z], c) => outwards([x, 0.23 + (c % 2 ? 0.1 : 0.03) * rag() + (c % 7 === 3 ? 0.045 : 0), z], -0.004)), colour: (p) => mix(TUNIC.colour(p), MUD, 0.3) },
        ],
        "cloth",
        { closed: true, both: false, crease: 1.2, weights },
    );
    /** The point on the mail at `column`, which may lie between two, and height `y`, `lift` above it. */
    const on = (column, y, lift) => {
        const at = clamp((top - y) / (top - hem)) * last;
        const r = Math.min(last - 1, Math.floor(at));
        const c = Math.floor(column);
        const [a, b] = [c, c + 1].map((c) => mix(mail[r][(c + columns) % columns], mail[r + 1][(c + columns) % columns], at - r));
        const p = mix(a, b, column - c);
        return outwards([p[0], y, p[2]], lift);
    };
    // they bend with the mail under them, or it comes through when he runs
    const swing = { both: false, crease: 0.4, weights };
    const random = seededRandom(5);
    for (let k = 0; k < 12; k++) {
        const middle = k * 2;
        // one is torn off half way
        const torn = k === 2;
        const low = torn ? 0.44 : 0.375 + 0.03 * random() - (k % 6 === 0 ? 0.035 : 0);
        const row = (y, out, point = 0) => [-0.82, 0, 0.82].map((s) => on(middle + s, y - (s ? 0 : point), out + (s ? 0 : 0.006)));
        dwarf.tonedSheet([{ row: row(0.6, 0.004), colour: toned(LEATHER.colour, 0.6) }, { row: row(0.5, 0.02), colour: LEATHER.colour }, { row: row(low + (torn ? 0 : 0.05), 0.022, torn ? -0.03 : 0), colour: LEATHER.colour }], "leather", swing);
        if (torn) continue;
        dwarf.tonedSheet([{ row: row(low + 0.07, 0.024), colour: toned(BRONZE.colour, 0.8) }, { row: row(low + 0.012, 0.027), colour: BRONZE.colour }, { row: row(low, 0.024, 0.02), colour: BRONZE_EDGE }], "steel", swing);
    }
}

/** His spare bolts, at his left hip with the feathers up. */
function addQuiver(dwarf) {
    const [mouth, foot] = [[0.365, 0.6, 0.0], [0.42, 0.26, -0.17]];
    const single = { both: false, weights: rigid("hips") };
    const along = normalize(add(mouth, scale(foot, -1)));
    const at = (t) => mix(foot, mouth, t);
    const radius = (t) => lerp(0.054, 0.078, t);
    const up = [1, 0, 0];
    dwarf.tube([at(0), at(0.5), at(1)], radius, LEATHER, { ...single, sides: 8, up, crease: 1.2, blunt: true });
    for (const [t, wide] of [[0.02, 0.1], [0.62, 0.07], [0.93, 0.1]]) dwarf.tube([at(t - wide / 2), at(t + wide / 2)], () => radius(t) + 0.009, t === 0.62 ? DARK_LEATHER : BRONZE, { ...single, sides: 8, up, blunt: true });
    // the mouth is dark, and the bolts stand in it a little crooked
    dwarf.tube([at(0.97), at(1.004)], () => 0.07, DARKNESS, { ...single, sides: 8, up, blunt: true });
    const random = seededRandom(8);
    const [aside, ahead] = [normalize([1, 0, 0.1]), normalize([0, 0.3, 1])];
    for (const [x, z] of [[0, 0], [0.04, 0.012], [-0.034, 0.026], [0.014, -0.042], [-0.03, -0.03], [0.02, 0.046]]) {
        const root = add(at(0.96), add(scale(aside, x), scale(ahead, z)));
        const lean = normalize(add(along, [x * 3 + 0.12 * (random() - 0.5), 0, z * 3 + 0.12 * (random() - 0.5)]));
        const long = 0.155 + 0.05 * random();
        const tip = add(root, scale(lean, long));
        dwarf.tube([root, tip], () => 0.009, WOOD, { ...single, sides: 3, blunt: true, up });
        const feather = random() < 0.35 ? rgb("#7a3526") : scale(rgb("#998d79"), 0.7 + 0.4 * random());
        for (const turn of [0.4, 2]) {
            const out = add(scale(aside, Math.cos(turn) * 0.036), scale(ahead, Math.sin(turn) * 0.036));
            const vane = [[-0.115, 0.15], [-0.07, 1], [0.01, 0.8]].map(([down, wide]) => [-1, 1].map((s) => add(add(tip, scale(lean, down)), scale(out, s * wide))));
            dwarf.sheet(vane, { kind: "hair", colour: (p) => scale(feather, 0.6 + 0.6 * patches(p, 0.02)) }, { ...single, shadows: false });
        }
    }
}

function addArms(dwarf) {
    // mail down into the bracers; the torso under the coat is left out
    const sleeve = cone([0.1, 1.105, 0], [0.8, 1.105, 0], 0.125, 0.125);
    dwarf.skin((p) => Math.max(dwarf.torso(p), sleeve(p), 0.19 - p[0], p[0] - 0.495), { min: [0.17, 0.9, -0.2], max: [0.6, 1.3, 0.2], cell: 0.013, triangles: 130, paint: () => MAIL, both: true });
    // all three plates swing as one, or they gape beside his neck when the arm goes back
    const shoulder = { weights: [["chest", 0.45], ["upperarm.l", 0.55]] };
    dwarf.addPauldrons({ paint: LEATHER, rim: LEATHER_EDGE, layers: 1, size: [0.165, 0.15, 0.165], centre: [0.235, 1.09, 0], from: 0.2, to: 0.78, spreadOut: 1.5, columns: 5, ...shoulder });
    dwarf.addPauldrons({ paint: BRONZE, rim: BRONZE_EDGE, layers: 2, size: [0.165, 0.165, 0.18], centre: [0.222, 1.1, 0], from: -0.62, to: 0.62, spreadOut: 1.55, columns: 6, thickness: 0.02, crease: 0.75, ...shoulder });
    const [elbow, wrist] = [joint["lowerarm.l"], joint["wrist.l"]];
    const cuff = { zero: [0, 1, 0] };
    dwarf.plate(wrap(dwarf.torso, elbow, wrist, { ...cuff, angles: allRound(9), rows: [0.08, 0.96], lift: (r) => lerp(0.032, 0.014, r) }), DARK_LEATHER, { closed: true, rim: LEATHER_EDGE, crease: 1 });
    // a bronze splint along the outside of the forearm
    dwarf.plate(wrap(dwarf.torso, elbow, wrist, { ...cuff, angles: spread(-0.95, 0.95, 4), rows: [0.1, 0.5, 0.9], lift: 0.034 }), DARK_BRONZE, { rim: BRONZE_EDGE, thickness: 0.02, crease: 0.75 });
    // his left hand holds nothing, so both fists are closed
    const [open, held] = [dwarf.hand, cone(add(GRIP, [0, 0, -0.07]), add(GRIP, [-0.008, 0.002, 0.082]), 0.034, 0.038)];
    dwarf.hand = (p) => Math.min(open(p), held(p));
    dwarf.addHands({ paint: DARK_LEATHER, triangles: 170 });
}

function addLegs(dwarf) {
    dwarf.addLegs({ paint: () => BREECHES, top: 0.39, triangles: 130 });
    dwarf.addBoots({ paint: DARK_LEATHER, sole: SOLE, triangles: 160 });
    const shin = joint["lowerleg.l"];
    // a plate over each knee and shin, a strap over the foot and a bronze cap on the toes
    const greave = [[0.3, 0.098], [0.26, 0.112], [0.19, 0.104]].map(([y, r]) => spread(-0.8, 0.8, 4).map((a) => [shin[0] + Math.sin(a + 0.16) * r, y, Math.cos(a + 0.16) * r - 0.003]));
    dwarf.plate(greave, BRONZE, { rim: BRONZE_EDGE, crease: 0.75, weights: rigid("lowerleg.l") });
    const ahead = [Math.sin(0.16), 0, Math.cos(0.16)];
    const aside = [ahead[2], 0, -ahead[0]];
    /** A point on his boot `forward` of the ankle, round the foot by `turn` from its upper side. */
    const onFoot = (forward, turn, lift) => surfaceFrom(dwarf.boot, add([shin[0], 0.055, -0.02], scale(ahead, forward)), add(scale(aside, Math.sin(turn)), [0, Math.cos(turn), 0]), lift);
    const across = spread(-1.1, 1.1, 5);
    const cap = [[0.17, 0.012, toned(BRONZE.colour, 0.6)], [0.185, 0.014, BRONZE_EDGE], [0.24, 0.012, BRONZE.colour], [0.285, 0.006, BRONZE.colour]];
    dwarf.tonedSheet(cap.map(([forward, lift, colour]) => ({ row: across.map((turn) => onFoot(forward, turn, lift)), colour })), "steel", { crease: 0.6, weights: rigid("toes.l") });
    dwarf.tonedSheet([[0.07, 0.008], [0.12, 0.01]].map(([forward, lift]) => ({ row: spread(-1.6, 1.6, 7).map((turn) => onFoot(forward, turn, lift)), colour: LEATHER.colour })), "leather", { weights: rigid("foot.l") });
}

/* ---- head --------------------------------------------------------------------------------------- */

const onHead = { weights: rigid("head") };

function addFace(dwarf) {
    // only what the open helmet shows
    dwarf.skin(dwarf.head, { min: [-0.2, 1.24, 0.03], max: [0.2, 1.53, 0.29], cell: 0.008, triangles: 370, paint: () => SKIN, ...onHead });
    dwarf.addEyes(rgb("#7d8a86"));
    dwarf.addBeard({ paint: HAIR_DARK, tones: [HAIR, HAIR_DARK, HAIR_LIGHT], end: 0.72, lift: 0.045, width: 0.96, triangles: 200, locks: 7, brows: false, seed: 11 });
    // brows drawn down over his nose
    dwarf.lock([[0.004, 1.446, 0.202], [0.042, 1.456, 0.2], [0.084, 1.475, 0.18], [0.12, 1.482, 0.148]], 0.025, 0.024, HAIR_DARK, { up: [0, 0, 1], ...onHead });
    // a braid on each side of the beard, held by bronze
    const beside = [[0.12, 1.21], [0.135, 1.08], [0.115, 0.92]].map(([x, y]) => surfaceFrom(dwarf.beard, [x * 0.8, y, 0.15], [0.3, 0, 1], 0.022));
    dwarf.braid(beside, 0.032, HAIR, { tie: BRONZE, weights: beardWeights });
    // an old scar from his nose to his cheek
    const scar = [[0.038, 1.424], [0.062, 1.405], [0.088, 1.378]].map(([x, y]) => surfaceFrom(dwarf.head, [x, y, 0.05], [0, 0, 1], 0.003));
    dwarf.gash(scar, 0.007, [0.3, 0, 1], () => rgb("#a5705f"), onHead);
}

/** The bowl of his helmet, from the top down: height, half width, and depth in front and behind. It has eight flat sides, one of them ahead. */
const BOWL = [[1.752, 0.01, 0.01, 0.01], [1.744, 0.066, 0.074, 0.082], [1.69, 0.144, 0.154, 0.16], [1.645, 0.178, 0.19, 0.195], [1.59, 0.2, 0.215, 0.219], [1.5, 0.207, 0.224, 0.226]];
/** The line over its crown that the ridge follows, from his brow to the band at the back of his head: height and depth. */
const SPINE = [[1.54, 0.214], [1.6, 0.204], [1.692, 0.146], [1.75, 0.068], [1.752, -0.074], [1.694, -0.152], [1.6, -0.208], [1.522, -0.226]];

function addHelmet(dwarf) {
    const single = { both: false, ...onHead };
    const ring = (y, ...girth) => allRound(8).map((a) => around(a + Math.PI / 8, y, ...girth));
    // years of weather on the crown, which shows most from the game's camera
    const tarnished = [[0.08, 1.67, 0.12], [-0.15, 1.62, 0.04], [-0.05, 1.68, -0.12], [0.15, 1.6, -0.1]];
    const panels = (p) => tarnished.reduce((colour, at) => mix(colour, rgb("#33311f"), 0.85 * smoothstep(0.12, 0.05, Math.hypot(...add(p, scale(at, -1))))), BRONZE.colour(p));
    dwarf.tonedSheet(BOWL.map((row) => ({ row: ring(...row), colour: panels })), "steel", { closed: true, crease: 1, ...single });
    // a blow that slid off it
    const [from, to] = [0, 1].map((corner) => BOWL.slice(2).map((row) => ring(...row)[corner]));
    dwarf.gash([0.2, 0.42, 0.66].map((t, k) => add(mix(from[k], to[k], t), [0.002, 0.003, 0.002])), 0.01, normalize([0.55, 0.65, 0.55]), BRONZE_EDGE, onHead);

    // an iron strap over the crown from ear to ear
    const strap = [[0.05, 1.757], [0.144, 1.697], [0.2, 1.605], [0.201, 1.535]];
    dwarf.plate(strap.map(([x, y]) => [0.036, -0.036].map((z) => [x, y, z])), OLD_IRON, { rim: OLD_IRON_EDGE, thickness: 0.02, bevel: 0.006, crease: 0.3, facingFrom: [0, 1.5, 0], ...onHead });
    dwarf.rivets([{ p: [0.175, 1.647, 0], n: normalize([1, 0.65, 0]) }], 0.014, BRONZE, onHead);
    // a heavy band round his brow
    dwarf.plate([ring(1.55, 0.214, 0.231, 0.233), ring(1.478, 0.224, 0.243, 0.243)], OLD_IRON, { closed: true, rim: OLD_IRON_EDGE, thickness: 0.028, bevel: 0.009, crease: 0.3, ...single });
    const outside = ring(1.514, 0.219, 0.237, 0.238);
    dwarf.rivets([0, 1, 2].map((k) => mix(outside[k], outside[k + 1], 0.5)).map((p) => ({ p, n: normalize([p[0], 0, p[2]]) })), 0.014, BRONZE, onHead);
    // brows and nose, beaten from one piece that widens out of the ridge, with a keel down the middle
    const mask = [[1.575, 0.231, 0.05], [1.514, 0.241, 0.088], [1.47, 0.246, 0.088], [1.446, 0.248, 0.029], [1.405, 0.252, 0.034], [1.37, 0.25, 0.015]];
    dwarf.plate(mask.map(([y, z, half], r) => [[1, 0], [0.24, 0.016], [-0.24, 0.016], [-1, 0]].map(([x, out]) => [x * half, y + (r === 2 ? 0.014 * x * x : 0), z + out])), OLD_IRON, { rim: OLD_IRON_EDGE, thickness: 0.036, bevel: 0.007, crease: 0.3, facingFrom: [0, 1.5, 0], ...single });
    dwarf.rivets([{ p: [0.066, 1.497, 0.247], n: [0, 0, 1] }], 0.012, BRONZE, onHead);

    // the ridge: iron plates, each with its end over the next one, narrower and lower towards the back of his head
    const spineAt = (t) => {
        const i = Math.min(SPINE.length - 2, Math.floor(t));
        const [[y0, z0], [y1, z1]] = [SPINE[i], SPINE[i + 1]];
        return { p: [0, lerp(y0, y1, t - i), lerp(z0, z1, t - i)], n: normalize([0, z0 - z1, y1 - y0]) };
    };
    for (const [from, over, to, wide] of [[0, 1, 2.2, 0.056], [2.1, 2.6, 3.45, 0.054], [3.35, 3.8, 4.5, 0.05], [4.4, 4.9, 5.6, 0.045], [5.5, 6.1, 7, 0.04]]) {
        const rows = [from, over, to].map((t, k) => {
            const { p, n } = spineAt(t);
            const high = (0.036 + 0.006 * k) * lerp(1.15, 0.6, t / 7);
            // where it lies over the next one its sides rise as well
            const low = 0.004 + 0.004 * k;
            return [[wide, low], [0.014, high], [-0.014, high], [-wide, low]].map(([x, up]) => add(add(p, [x, 0, 0]), scale(n, up)));
        });
        dwarf.plate(rows, RIDGE, { rim: OLD_IRON_EDGE, thickness: 0.024, bevel: 0.006, crease: 0.3, facingFrom: [0, 1.5, 0], ...single });
    }
    dwarf.rivets([{ p: [0, 1.544, -0.251], n: [0, 0.22, -0.97] }], 0.012, BRONZE, single);

    // a guard over each ear, held between the band and the mail
    const ear = [[[1.05, 1.5], [1.2, 1.5], [1.74, 1.5], [1.89, 1.5]], [[1.05, 1.415], [1.2, 1.405], [1.74, 1.405], [1.89, 1.415]], [[1.25, 1.36], [1.42, 1.335], [1.52, 1.335], [1.69, 1.36]]];
    dwarf.plate(ear.map((row, r) => row.map(([a, y]) => around(a, y, ...[0.219, 0.222, 0.226].map((g) => g - 0.007 * r)))), OLD_IRON, { rim: OLD_IRON_EDGE, thickness: 0.02, bevel: 0.009, crease: 0.3, facingFrom: [0, 1.4, 0], ...onHead });
    dwarf.rivets([1.25, 1.69].map((a) => ({ p: around(a, 1.445, 0.212, 0.215, 0.219), n: [Math.sin(a), 0, Math.cos(a)] })), 0.012, BRONZE, onHead);
    // mail from under the band: it narrows round his neck and spreads over his shoulders, with a ragged hem
    const hanging = spread(0.75, 2 * Math.PI - 0.75, 17);
    const girths = [[1.49, 0.199, 0.17, 0.214], [1.4, 0.19, 0.17, 0.204], [1.31, 0.176, 0.168, 0.186], [1.23, 0.196, 0.172, 0.206], [1.165, 0.232, 0.184, 0.24], [1.11, 0.25, 0.19, 0.262]];
    // folds, deepest at the hem
    const torn = seededRandom(23);
    const mail = girths.map(([y, ...girth], r) => hanging.map((a, c) => around(a, y - (r === girths.length - 1 ? 0.034 * torn() : 0), ...girth.map((g) => g + (c % 2 ? 0.0045 : 0) * r))));
    dwarf.sheet(mail, NECK_MAIL, { both: false, weights: (p) => blendWeights(rigid("chest"), rigid("head"), smoothstep(1.17, 1.34, p[1])) });
}

/* ---- his crossbow ------------------------------------------------------------------------------- */

/**
 * Where the string of the crossbow goes, in the frame it is modelled in (his hand is at [0, 0.01,
 * 0.105]): tied to the bow at `tip`, over the deck at `rest`, and held back at `caught`. The board
 * adds the string and the bolt, and has these places in the finished model's own frame; see
 * STRING_TIP and its neighbours in ../board/models.js.
 */
export const STRING = { tip: [0.405, 0.163, 0.455], rest: [0, 0.192, 0.455], caught: [0, 0.192, 0.215] };
/** The upper side of the stock, on which the bolt lies. */
const DECK = 0.176;

function buildCrossbow(bow) {
    const single = { both: false };
    const side = { ...single, right: [0, 0, -1] };
    /** `outline`, points [z, y] going round from the butt along the underside, for slab's frame. */
    const profile = (outline) => outline.map(([z, y, ...rest]) => [-z, y, ...rest]).reverse();
    // the stock: thin over his forearm, which comes close to it when he raises the bow, and deep where the lock sits
    bow.slab(profile([[-0.21, 0.162], [-0.1, 0.147], [0.05, 0.112], [0.16, 0.086], [0.34, 0.09], [0.42, 0.112], [0.78, 0.122], [0.79, DECK], [-0.16, DECK], [-0.2, 0.19]]), 0.034, WOOD, { ...side, bevel: 0.012, rim: toned(WOOD.colour, 1.4) });
    // a groove for the bolt, the nut that holds the string, and bronze on both sides of the lock
    bow.sheet([[-0.008, 0.77], [-0.008, 0.24]].map(([, z]) => [[0.011, DECK + 0.002, z], [-0.011, DECK + 0.002, z]]), DARKNESS, { ...single, shadows: false });
    bow.tube([[-0.024, DECK, 0.2], [0.024, DECK, 0.2]], () => 0.022, IRON, { ...single, sides: 6, blunt: true });
    bow.slab(profile([[0.13, 0.1], [0.2, 0.094], [0.33, 0.1], [0.37, 0.13], [0.33, 0.158], [0.15, 0.158]]), 0.042, BRONZE, { ...side, bevel: 0.01, rim: BRONZE_EDGE });
    bow.slab(profile([[-0.207, 0.158], [-0.175, 0.152], [-0.175, 0.192], [-0.215, 0.2]]), 0.036, DARK_LEATHER, { ...side, bevel: 0.008, rim: DARK_LEATHER.colour });
    // the grip and the long trigger
    bow.tube([[0, 0.12, 0.118], [0, 0.03, 0.108], [0, -0.05, 0.098], [0, -0.105, 0.086]], () => 0.027, LEATHER, { ...single, blunt: true, up: [0, 0, 1] });
    bow.tube([[0, -0.098, 0.088], [0, -0.125, 0.082]], () => 0.034, BRONZE, { ...single, blunt: true, up: [0, 0, 1] });
    bow.tube([[0, 0.1, 0.3], [0, 0.03, 0.262], [0, -0.03, 0.2], [0, -0.052, 0.215]], () => 0.011, IRON, { ...single, sides: 4, blunt: true, up: [1, 0, 0] });

    // the bow: a steel spring as deep as a hand, thinner to its tips, which hold the string
    const limb = [[0, 0.146, 0.668], [0.1, 0.147, 0.672], [0.215, 0.151, 0.632], [0.32, 0.157, 0.553], [0.39, 0.161, 0.468], [0.418, 0.164, 0.44], [0.452, 0.166, 0.446]];
    bow.tube(limb, (t) => lerp(0.043, 0.02, t), { kind: "steel", colour: (p) => mix(IRON.colour(p), IRON_EDGE(p), 0.35 * patches(p, 0.05)) }, { sides: 4, turn: Math.PI / 4, squash: [0.72, 1.05], blunt: true, up: [0, 1, 0], crease: 0.6 });
    // bronze bands round it, and the cords that lash it to the stock
    const [a, b] = [limb[1], limb[2]];
    bow.tube([mix(a, b, 0.05), mix(a, b, 0.4)], () => 0.047, BRONZE, { sides: 4, turn: Math.PI / 4, squash: [0.78, 1.05], blunt: true, up: [0, 1, 0] });
    for (const z of [0.618, 0.722]) bow.slab([[-0.046, 0.104], [0.046, 0.104], [0.046, 0.188], [0.012, 0.188], [0.012, DECK - 0.004], [-0.012, DECK - 0.004], [-0.012, 0.188], [-0.046, 0.188]], 0.016, { kind: "leather", colour: battered(rgb("#8a7350"), 0.4, MUD) }, { ...single, origin: [0, 0, z], bevel: 0.006 });
    // the stirrup for his foot
    bow.tube([[0.03, 0.145, 0.76], [0.058, 0.143, 0.795], [0.056, 0.14, 0.838], [0.02, 0.138, 0.863], [0, 0.138, 0.863]], () => 0.012, IRON, { sides: 5, blunt: true, up: [0, 1, 0] });
}

export default function archer() {
    const dwarf = new DwarfBody();
    addCoat(dwarf);
    addArms(dwarf);
    addSkirts(dwarf);
    addQuiver(dwarf);
    addLegs(dwarf);
    addFace(dwarf);
    addHelmet(dwarf);
    dwarf.addDirt({ colour: rgb("#3b3024"), strength: 0.75, height: 0.3 });
    dwarf.addWeapon("2H_Crossbow", buildCrossbow);
    return dwarf;
}

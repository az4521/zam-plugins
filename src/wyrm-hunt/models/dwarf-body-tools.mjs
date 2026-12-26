// The tools the dwarves are sculpted with: a Sculpture collects pieces of triangles (skin over a
// field, plates, cloth, tubes, hair, fur), each vertex with its colour, the material it is made
// of and the bones that move it. Lengths are the skeleton's units; a dwarf is 1.65 of them tall.
//
// A `paint` says what a piece is made of: { kind, colour }, where `kind` names a detail picture
// (DETAILS in ../board/dwarf-model.js) and `colour` is a linear [r, g, b] or a function
// (point, normal) => [r, g, b]. rgb("#hex") makes one.
//
// Pieces are modelled on his left side (+X) and mirrored, unless `both` is false.
import * as THREE from "three";
import { MeshoptSimplifier } from "meshoptimizer";
import { MeshBVH } from "three-mesh-bvh";
import { DETAILS } from "../board/dwarf-model.js";
import { add, clamp, cross, dot, gradient, length, lerp, mix, normalize, polygonize, scale, smoothstep, sub } from "./field.mjs";

export const rgb = (hex) => new THREE.Color(hex).toArray();

/** The same name on the other side: "hand.l" and "hand.r". */
const mirrorBone = (bone) => bone.replace(/\.l$/, ".?").replace(/\.r$/, ".l").replace(/\.\?$/, ".r");
const mirrorWeights = (weights) => weights.map(([bone, w]) => [mirrorBone(bone), w]);

/** Adds up shares of the same bone, keeps the four largest and makes them add up to 1. */
export function tidyWeights(weights) {
    const total = new Map();
    for (const [bone, w] of weights) total.set(bone, (total.get(bone) || 0) + w);
    const kept = [...total].filter(([, w]) => w > 0.01).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = kept.reduce((s, [, w]) => s + w, 0);
    return kept.map(([bone, w]) => [bone, w / sum]);
}

/** The weights `a`, `b` or, for `t` between 0 and 1, both. */
export const blendWeights = (a, b, t) => tidyWeights([...a.map(([bone, w]) => [bone, w * (1 - t)]), ...b.map(([bone, w]) => [bone, w * t])]);

/** Numbers between 0 and 1 that come out the same every time. */
export function seededRandom(seed) {
    let s = seed * 7919 + 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** The surface of `field` as seen from `origin` in `direction`: the point where the ray from there leaves the body, `lift` above it. */
export function surfaceFrom(field, origin, direction, lift = 0) {
    const at = (d) => add(origin, scale(direction, d));
    // from outside in, so that a hollow on the way does not count
    let far = 0.75;
    while (far > 0 && field(at(far)) > 0) far -= 0.01;
    let near = Math.max(0, far);
    far = near + 0.01;
    for (let i = 0; i < 10; i++) {
        const middle = (near + far) / 2;
        if (field(at(middle)) < 0) near = middle;
        else far = middle;
    }
    return at(near + lift);
}

/** Moves `p` straight out of (or down to) the surface of `field` until it lies `lift` above it. */
export function onto(field, p, lift = 0) {
    for (let i = 0; i < 6; i++) p = add(p, scale(gradient(field, p, 0.004), lift - field(p)));
    return p;
}

/**
 * Rows of points on `field`'s surface wrapped round the line from `a` to `b`, for plate and sheet:
 * a belt, a breastplate, a bracer, the band of a helmet. `rows` lists how far along the line each
 * row lies (0 at `a`, 1 at `b`), and `angles` the columns, in radians round the line from the
 * direction `zero` (the front; use [0, 1, 0] for an arm, which points sideways). `lift` is how far
 * above the surface they lie: a number, or a function (row, column) => number of both from 0 to 1.
 */
export function wrap(field, a, b, { rows, angles, zero = [0, 0, 1], lift = 0.01 }) {
    const axis = normalize(sub(b, a));
    const front = normalize(sub(zero, scale(axis, dot(zero, axis))));
    // for a line that runs down, the angles grow towards his left
    const aside = cross(axis, front);
    const out = rows.map((t, r) =>
        angles.map((angle, c) => {
            const direction = add(scale(front, Math.cos(angle)), scale(aside, -Math.sin(angle)));
            const height = typeof lift === "function" ? lift(r / Math.max(1, rows.length - 1), c / Math.max(1, angles.length - 1)) : lift;
            return surfaceFrom(field, mix(a, b, t), direction, height);
        }),
    );
    out.facingFrom = mix(a, b, rows.reduce((sum, t) => sum + t, 0) / rows.length);
    return out;
}

/** `count` numbers spread evenly from `from` to `to`. */
export const spread = (from, to, count) => Array.from({ length: count }, (_, i) => lerp(from, to, i / (count - 1)));
/** Angles all the way round, for a closed plate or sheet. */
export const allRound = (count) => Array.from({ length: count }, (_, i) => (i / count) * Math.PI * 2);

/** Splits the corners of `faces` along edges sharper than `crease` radians, and gives each its normal. */
function creased(points, faces, crease) {
    const normals = faces.map(([a, b, c]) => cross(sub(points[b].p, points[a].p), sub(points[c].p, points[a].p)));
    const units = normals.map(normalize);
    const around = points.map(() => []);
    faces.forEach((face, i) => face.forEach((v) => around[v].push(i)));
    const least = Math.cos(crease);
    const known = new Map();
    const corners = [];
    const split = faces.map((face, i) =>
        face.map((v) => {
            let n = points[v].n;
            if (!n) {
                n = [0, 0, 0];
                for (const j of around[v]) if (dot(units[i], units[j]) >= least) n = add(n, normals[j]);
                n = normalize(n);
            }
            const key = v + " " + n.map((x) => x.toFixed(2));
            if (!known.has(key)) {
                known.set(key, corners.length);
                corners.push({ ...points[v], n });
            }
            return known.get(key);
        }),
    );
    return { points: corners, faces: split };
}

/* ---- worn paints ---------------------------------------------------------------------------------- */

const RUST = rgb("#5a3522");
const SOOT = rgb("#15161a");

/** Soft patches between 0 and 1, about `size` apart. */
export const patches = ([x, y, z], size) => 0.5 + 0.5 * Math.sin(x / size + 1.7 * Math.sin((y - z) / size)) * Math.sin((y + 0.6 * z) / size + 1.1 * Math.sin((x + z) / size));
/** For a paint: old, neglected gear, `colour` with soot in some places and `rust` in others, or another `stain`. */
export const battered = (colour, rust = 0.5, stain = RUST) => (p) => {
    const sooty = mix(colour, SOOT, 0.7 * smoothstep(0.35, 0.9, patches(p, 0.07)));
    return mix(sooty, stain, rust * smoothstep(0.6, 0.95, patches([p[1], p[2], p[0]], 0.045)));
};
/** For a rim: an edge that has been struck and rubbed, bare metal in short chips, and between them as dark as `worn`. */
export const chipped = (colour, worn = rgb("#4a4f57")) => (p) => mix(mix(worn, RUST, 0.5 * patches(p, 0.03)), colour, smoothstep(0.34, 0.66, patches([p[2], p[0], p[1]], 0.021)));
/** `paint` with dull light on what faces up, where hands and weather have rubbed the soot off. */
export const rubbed = (paint) => ({ ...paint, colour: (p, n) => scale(paint.colour(p), n ? 0.85 + 0.6 * Math.max(0, n[1]) : 1) });
/** `colour`, a function of a point, `tone` times as light. */
export const toned = (colour, tone) => (p) => scale(colour(p), tone);

/* ---- armour that needs no skin under it ------------------------------------------------------------ */

/** The point at `angle` (0 is his front, growing to his left) of a body part `wide` to each side, `front` deep in front and `back` behind. */
export function around(angle, y, wide, front, back) {
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    const r = (Math.abs(s / wide) ** 2.3 + Math.abs(c / (c > 0 ? front : back)) ** 2.3) ** (-1 / 2.3);
    return [s * r, y, c * r];
}

/**
 * The shape of armour round his trunk from `girth`, rows from the top down of its height, half
 * width, and depth in front and behind: a function (angle, y, lift) => the point `lift` above it.
 */
export const trunkOf = (girth) => (angle, y, lift = 0) => {
    const i = clamp(girth.findIndex(([low]) => low <= y), 1, girth.length - 1);
    const [a, b] = [girth[i - 1], girth[i]];
    const t = clamp((a[0] - y) / (a[0] - b[0]));
    const [wide, front, back] = [1, 2, 3].map((k) => lerp(a[k], b[k], t) + lift);
    return around(angle, y, wide, front, back);
};

const paintAt = (paint, p, n) => (typeof paint.colour === "function" ? paint.colour(p, n) : paint.colour);

export class Sculpture {
    /** `weights(p)` gives the bones that move a point whose piece says nothing else; a weapon has none. */
    constructor(weights = null) {
        this.weightsAt = weights;
        this.vertices = [];
        this.indices = [];
        /** The triangles that throw soft shadows on what lies close to them. */
        this.solid = [];
    }

    get triangles() {
        return this.indices.length / 3;
    }

    /**
     * Adds triangles: `points` ({ p, colour, kind, n?, weights? }) and `faces` (index triples,
     * counterclockwise from outside). Edges sharper than `crease` radians stay hard. `weights` is a
     * list [[bone, share], ...] for the whole piece or a function of a point.
     */
    add(points, faces, { both = true, crease = 0.6, shadows = true, weights = this.weightsAt } = {}) {
        const moved = (v) => v.weights || (typeof weights === "function" ? weights(v.p) : weights);
        const piece = creased(points, faces, crease);
        for (const side of both ? [1, -1] : [1]) {
            const flip = (v) => [v[0] * side, v[1], v[2]];
            const first = this.vertices.length;
            for (const v of piece.points) {
                const bones = moved(v);
                this.vertices.push({ p: flip(v.p), n: flip(v.n), colour: v.colour, kind: v.kind, weights: bones && (side === 1 ? bones : mirrorWeights(bones)) });
            }
            for (const [a, b, c] of piece.faces) {
                const face = (side === 1 ? [a, b, c] : [a, c, b]).map((i) => first + i);
                this.indices.push(...face);
                if (shadows) this.solid.push(...face);
            }
        }
    }

    /**
     * The surface of `field` (see field.mjs) inside the box from `min` to `max`, sampled every
     * `cell` and thinned out to `triangles`. `paint` is a function (point) => paint, asked once for
     * the middle of each triangle. Where two paints meet, give the line between them as one of
     * `cuts`, a function of a point that is 0 there, or the seam is as ragged as the triangles are.
     * `press(p)` draws the skin back by so much where something lies on top of it.
     */
    skin(field, { min, max, cell = 0.012, triangles, paint, cuts = [], press = null, both = false, ...options }) {
        const surface = polygonize(field, min, max, cell);
        const [kept] = MeshoptSimplifier.simplify(surface.indices, surface.positions, 3, triangles * 3, 1);
        const places = [];
        const placeOf = new Map();
        let triples = [];
        for (let i = 0; i < kept.length; i += 3)
            triples.push(
                [kept[i], kept[i + 1], kept[i + 2]].map((old) => {
                    if (!placeOf.has(old)) placeOf.set(old, places.push([...surface.positions.subarray(old * 3, old * 3 + 3)]) - 1);
                    return placeOf.get(old);
                }),
            );
        for (const cut of cuts) triples = cutAlong(cut, places, triples);
        const at = (i) => places[i];
        const known = new Map();
        const points = [];
        const faces = [];
        for (const corners of triples) {
            const middle = scale(corners.map(at).reduce(add), 1 / 3);
            const coat = paint(middle);
            if (!known.has(coat)) known.set(coat, new Map());
            const mine = known.get(coat);
            faces.push(
                corners.map((corner) => {
                    if (!mine.has(corner)) {
                        const p = at(corner);
                        const n = gradient(field, p, 0.004);
                        mine.set(corner, points.length);
                        points.push({ p: press ? sub(p, scale(n, press(p))) : p, n, colour: paintAt(coat, p, n), kind: coat.kind });
                    }
                    return mine.get(corner);
                }),
            );
        }
        this.add(points, faces, { both, ...options });
    }

    /**
     * A sheet through `rows` of points: cloth, seen from both sides. The rows run down and the
     * points in each run towards his left, seen from in front; `closed` joins their ends.
     */
    sheet(rows, paint, { closed = false, ...options } = {}) {
        const { points, faces } = grid(rows, closed);
        this.add(points.map(({ p, n }) => ({ p, colour: paintAt(paint, p, n), kind: paint.kind })), faces, { crease: 1.2, ...options });
    }

    /**
     * A surface through `rows` of points like `sheet`, each row in a colour of its own: { row, colour },
     * where `colour` is a function of the point. `closed` joins the ends of the rows.
     */
    tonedSheet(rows, kind, { closed = false, ...options } = {}) {
        this.add(rows.flatMap(({ row, colour }) => row.map((p) => ({ p, colour: colour(p), kind }))), gridFaces(rows.length, rows[0].row.length, closed), options);
    }

    /**
     * A strap `half` as wide as it looks to each side, through `path`, pairs of an angle and a height
     * on the trunk `on` (see trunkOf). It stands `lift` above it: a number, or a function of the height.
     */
    strap(on, path, half, lift, paint, options) {
        const above = typeof lift === "function" ? lift : () => lift;
        const edges = [[-half, 0], [-half * 0.9, 1], [half * 0.9, 1], [half, 0]];
        this.sheet(edges.map(([aside, up]) => path.map(([angle, y]) => on(angle, y + aside, up * above(y + aside) + 0.004))).reverse(), paint, { both: false, ...options });
    }

    /**
     * A claw's or a blade's mark in steel or wood: a dark groove with bright `lips` (a colour) through
     * `path`, points on a surface that faces `out`. It lies on the surface; at this size nobody sees
     * that it is not cut.
     */
    gash(path, half, out, lips, options) {
        const last = path.length - 1;
        const rows = [1, 0, -1].map((side) => ({
            row: path.map((p, i) => {
                const along = normalize(sub(path[Math.min(last, i + 1)], path[Math.max(0, i - 1)]));
                return add(p, scale(cross(out, along), side * half * Math.sin((Math.PI * (i + 0.15)) / (last + 0.3))));
            }),
            colour: side ? toned(lips, 0.35) : () => rgb("#0b0a0a"),
        }));
        this.tonedSheet(rows, "leather", { both: false, shadows: false, ...options });
    }

    /**
     * A plate whose outside goes through `rows` of points (as in sheet, or from wrap): `thickness`
     * deep, with an edge worn down by `bevel` in the colour `rim`. Its back stays open, so lay it
     * on something. A plate from wrap faces away from its line by itself; for another, give a
     * point behind it as `facingFrom` when its rows may run the other way.
     */
    plate(rows, paint, { thickness = 0.014, bevel = 0.007, rim = null, closed = false, facingFrom = rows.facingFrom, ...options } = {}) {
        let { points, faces, normals } = grid(rows, closed);
        if (facingFrom) {
            const facing = points.reduce((sum, { p, n }) => sum + dot(n, normalize(sub(p, facingFrom))), 0);
            if (facing < 0) ({ points, faces, normals } = grid(rows.map((row) => [...row].reverse()), closed));
        }
        const [height, width] = [rows.length, rows[0].length];
        const id = (r, c) => r * width + (c % width);
        const at = (r, c) => points[id(r, c)].p;
        const edge = rim || ((p, n) => scale(paintAt(paint, p, n), 1.7));
        const rimPaint = { kind: paint.kind, colour: edge };
        const out = points.map(({ p, n }) => ({ p, colour: paintAt(paint, p, n), kind: paint.kind }));

        /** Adds the bevel and the wall outside the border `loop` ([row, column, ...directions inwards]). */
        const border = (loop, isLoop) => {
            const rings = loop.map(([r, c, inwards]) => {
                const p = at(r, c);
                const n = normals[id(r, c)];
                let inner = p;
                for (const [dr, dc] of inwards) inner = add(inner, scale(normalize(sub(at(r + dr, c + dc + (c + dc < 0 ? width : 0)), p)), bevel));
                out[id(r, c)].p = inner;
                const low = sub(p, scale(n, bevel));
                const foot = sub(p, scale(n, thickness));
                const first = out.length;
                out.push({ p: low, colour: paintAt(rimPaint, low, n), kind: paint.kind }, { p: foot, colour: scale(paintAt(paint, foot, n), 0.45), kind: paint.kind });
                return [id(r, c), first, first + 1];
            });
            const count = isLoop ? rings.length : rings.length - 1;
            for (let i = 0; i < count; i++) {
                const [a, b] = [rings[i], rings[(i + 1) % rings.length]];
                for (let k = 0; k < 2; k++) faces.push([a[k], a[k + 1], b[k + 1]], [a[k], b[k + 1], b[k]]);
            }
        };
        if (closed) {
            const round = Array.from({ length: width }, (_, c) => c);
            border(round.map((c) => [height - 1, c, height > 1 ? [[-1, 0]] : []]), true);
            border(round.reverse().map((c) => [0, c, [[1, 0]]]), true);
        } else {
            const loop = [];
            const last = [height - 1, width - 1];
            const inwards = (r, c) => [...(r === 0 ? [[1, 0]] : r === last[0] ? [[-1, 0]] : []), ...(c === 0 ? [[0, 1]] : c === last[1] ? [[0, -1]] : [])];
            for (let r = 0; r < last[0]; r++) loop.push([r, 0]);
            for (let c = 0; c < last[1]; c++) loop.push([last[0], c]);
            for (let r = last[0]; r > 0; r--) loop.push([r, last[1]]);
            for (let c = last[1]; c > 0; c--) loop.push([0, c]);
            border(loop.map(([r, c]) => [r, c, inwards(r, c)]), true);
        }
        this.add(out, faces, { crease: 0.5, ...options });
    }

    /** A box with worn edges: `half` its size along its axes `right`, `up` and out (across both), without a back. For buckles, straps and the like. */
    block(centre, half, paint, { right = [1, 0, 0], up = [0, 1, 0], bevel = 0.006, ...options } = {}) {
        const outwards = normalize(cross(right, up));
        const corner = (x, y) => add(centre, add(add(scale(right, x * half[0]), scale(up, y * half[1])), scale(outwards, half[2])));
        this.plate([[corner(-1, 1), corner(1, 1)], [corner(-1, -1), corner(1, -1)]], paint, { thickness: half[2] * 2, bevel, ...options });
    }

    /**
     * A flat piece cut along `outline`, a list of [x, y] counterclockwise as seen from its front:
     * an axe's head, a crest, the limbs of a crossbow. It lies on `right` and `up` through `origin`
     * and is `half` thick to each side. A third number per point thins it there, down to 0 for a
     * cutting edge. Within `bevel` of its outline its faces fall off to the colour `rim`.
     */
    slab(outline, half, paint, { origin = [0, 0, 0], right = [1, 0, 0], up = [0, 1, 0], bevel = 0.012, rim = null, ...options } = {}) {
        const out = normalize(cross(right, up));
        const place = (x, y, z) => add(origin, add(add(scale(right, x), scale(up, y)), scale(out, z)));
        const count = outline.length;
        const inner = outline.map(([x, y], i) => {
            const [a, b] = [outline[(i + count - 1) % count], outline[(i + 1) % count]];
            const [before, after] = [normalize([x - a[0], y - a[1], 0]), normalize([b[0] - x, b[1] - y, 0])];
            // inwards is to the left of the way round; at a corner, half way between its two sides
            const left = normalize([-before[1] - after[1], before[0] + after[0], 0]);
            const reach = bevel / Math.max(0.4, dot(left, [-before[1], before[0], 0]));
            return [x + left[0] * reach, y + left[1] * reach];
        });
        const flat = THREE.ShapeUtils.triangulateShape(inner.map(([x, y]) => new THREE.Vector2(x, y)), []);
        const edge = rim || ((p, n) => scale(paintAt(paint, p, n), 1.7));
        const vertex = (p, n, isEdge) => ({ p, colour: isEdge ? (typeof edge === "function" ? edge(p, n) : edge) : paintAt(paint, p, n), kind: paint.kind });
        const points = [];
        for (const side of [1, -1]) {
            const n = scale(out, side);
            inner.forEach(([x, y]) => points.push(vertex(place(x, y, half * side), n, false)));
            outline.forEach(([x, y, thin = 1]) => points.push(vertex(place(x, y, half * 0.7 * thin * side), n, true)));
        }
        const back = count * 2;
        const faces = flat.flatMap(([a, b, c]) => [[a, b, c], [back + a, back + c, back + b]]);
        for (let i = 0; i < count; i++) {
            const j = (i + 1) % count;
            const [a, b, c, d] = [i, count + i, count + j, j];
            faces.push([a, b, c], [a, c, d], [back + a, back + c, back + b], [back + a, back + d, back + c]);
            faces.push([b, back + b, back + c], [b, back + c, c]);
        }
        const isFlat = ([a, b, c]) => length(cross(sub(points[b].p, points[a].p), sub(points[c].p, points[a].p))) < 1e-9;
        this.add(points, faces.filter((face) => !isFlat(face)), { crease: 0.3, ...options });
    }

    /** Rivets: low studs of `radius` standing out along each point's normal. `points` are { p, n } or, with a `field`, places near its surface. */
    rivets(points, radius, paint, { field = null, ...options } = {}) {
        for (const point of points) {
            const p = field ? onto(field, point, 0) : point.p;
            const n = field ? gradient(field, p, 0.004) : point.n;
            const right = normalize(cross(Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], n));
            const up = cross(n, right);
            const round = allRound(5).map((a) => add(p, add(scale(right, Math.cos(a) * radius), scale(up, Math.sin(a) * radius))));
            const all = [...round, add(p, scale(n, radius * 0.8))].map((q) => ({ p: q, colour: paintAt(paint, q, n), kind: paint.kind }));
            this.add(all, round.map((_, k) => [k, (k + 1) % 5, 5]), { crease: 1.4, ...options });
        }
    }

    /**
     * A tube through `points`, `radius(t)` thick at `t` (0 to 1) along it: a horn, a haft, a strap,
     * a lock of hair. It ends in a point, or flat with `blunt`; its start is open. `squash`
     * flattens it, [across, up] as shares of the radius, with `up` as its upper side.
     */
    tube(points, radius, paint, { sides = 6, squash = [1, 1], up = [0, 1, 0], blunt = false, turn = 0, ...options } = {}) {
        const count = blunt ? points.length : points.length - 1;
        const rows = points.slice(0, count).map((p, i) => {
            const t = i / (points.length - 1);
            const ahead = normalize(sub(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]));
            const across = normalize(cross(Math.abs(dot(ahead, up)) > 0.95 ? [0, 0, 1] : up, ahead));
            const above = cross(ahead, across);
            return Array.from({ length: sides }, (_, k) => {
                const a = (k / sides) * Math.PI * 2 + turn;
                return add(p, add(scale(across, Math.cos(a) * radius(t) * squash[0]), scale(above, Math.sin(a) * radius(t) * squash[1])));
            });
        });
        const all = rows.flat();
        const faces = [];
        for (let i = 0; i < rows.length - 1; i++)
            for (let k = 0; k < sides; k++) {
                const [a, b] = [i * sides + k, i * sides + ((k + 1) % sides)];
                faces.push([a, b, b + sides], [a, b + sides, a + sides]);
            }
        all.push(points[points.length - 1]);
        const last = (rows.length - 1) * sides;
        for (let k = 0; k < sides; k++) faces.push([last + k, last + ((k + 1) % sides), all.length - 1]);
        const middle = (p) => points.reduce((best, q) => (length(sub(p, q)) < length(sub(p, best)) ? q : best));
        this.add(all.map((p) => ({ p, colour: paintAt(paint, p, normalize(sub(p, middle(p)))), kind: paint.kind })), faces, { crease: 0.9, ...options });
    }

    /**
     * A lock of hair through `points`: flat, thin at its root, widest a little way down, and pointed.
     * `width` and `depth` are its half sizes; `up` is the way it faces. It is dark at the root and
     * light at the tip, and throws no shadow, which would only smudge the hair under it.
     */
    lock(points, width, depth, paint, options = {}) {
        const [root, tip] = [points[0], points[points.length - 1]];
        const colour = (p, n) => scale(paintAt(paint, p, n), lerp(0.62, 1.2, clamp(length(sub(p, root)) / length(sub(tip, root)))));
        this.tube(points, (t) => (t < 0.35 ? lerp(0.4, 1, t / 0.35) : 1 - 0.7 * ((t - 0.35) / 0.65) ** 1.4), { ...paint, colour }, { sides: 4, squash: [width, depth], up: [0, 0, 1], crease: 1.2, shadows: false, ...options });
    }

    /** A braid through `points`, `radius` thick, with a bulge for every turn of its strands, and a tuft at its end. `tie`, a paint, puts a ring round that end. */
    braid(points, radius, paint, { tie = null, ...options } = {}) {
        const total = points.slice(1).reduce((sum, p, i) => sum + length(sub(p, points[i])), 0);
        const at = (d) => {
            let i = 0;
            while (i < points.length - 2 && d > length(sub(points[i + 1], points[i]))) d -= length(sub(points[i + 1], points[i++]));
            const ahead = sub(points[i + 1], points[i]);
            return { p: mix(points[i], points[i + 1], clamp(d / length(ahead))), ahead: normalize(ahead) };
        };
        const count = Math.max(3, Math.round(total / (radius * 1.25)));
        for (let i = 0; i < count; i++) {
            const { p, ahead } = at((total * (i + 0.5)) / count);
            const across = normalize(cross(ahead, [0, 0, 1]));
            const side = i % 2 ? 1 : -1;
            const r = radius * lerp(1, 0.75, i / count);
            // each bulge leans across the braid like the strand that goes over
            const along = normalize(add(ahead, scale(across, side * 0.75)));
            const middle = add(p, scale(across, side * r * 0.3));
            this.tube([-1, -0.45, 0.45, 1].map((k) => add(middle, scale(along, k * r * 1.35))), (t) => r * (t < 0.1 ? 0.35 : 0.85), paint, { sides: 5, up: [0, 0, 1], crease: 1.2, ...options });
        }
        const { p: end, ahead } = at(total);
        const tip = add(end, scale(ahead, radius * 2.6));
        this.tube([end, mix(end, tip, 0.35), tip], (t) => radius * (t < 0.2 ? 0.6 : 0.9), paint, { sides: 5, up: [0, 0, 1], ...options });
        if (tie) this.tube([sub(end, scale(ahead, radius * 0.5)), add(end, scale(ahead, radius * 0.5))], () => radius * 0.95, tie, { sides: 6, blunt: true, up: [0, 0, 1], ...options });
    }

    /**
     * Fur along an edge: tufts standing out from each point of `line` ({ p, out }), `length` long
     * and `width` wide, in `rows` rows that overlap. `droop` pulls their tips down.
     */
    fur(line, { length: long, width, rows = 2, droop = 0.5, seed = 1, paint, ...options }) {
        const random = seededRandom(seed);
        for (let row = 0; row < rows; row++)
            for (let i = 0; i < line.length - 1; i++) {
                const [a, b] = [line[i], line[i + 1]];
                const count = Math.max(1, Math.round(length(sub(b.p, a.p)) / width));
                for (let k = 0; k < count; k++) {
                    const t = (k + 0.5 * (row % 2) + 0.25) / count;
                    const root = mix(a.p, b.p, t);
                    const out = normalize(mix(a.out, b.out, t));
                    const along = normalize(sub(b.p, a.p));
                    const reach = long * lerp(0.65, 1.15, random()) * (1 - row * 0.15);
                    const lean = add(add(scale(out, 1 - row * 0.25), [0, -droop - row * 0.35, 0]), scale(along, (random() - 0.5) * 0.6));
                    const tip = add(root, scale(normalize(lean), reach));
                    const half = scale(along, width * 0.75);
                    const ridge = add(mix(root, tip, 0.3), scale(out, width * 0.35));
                    const corners = [sub(root, half), add(root, half), tip, ridge];
                    const facing = dot(cross(sub(corners[1], corners[0]), sub(tip, corners[0])), out) > 0;
                    const faces = facing ? [[0, 1, 3], [1, 2, 3], [2, 0, 3]] : [[1, 0, 3], [2, 1, 3], [0, 2, 3]];
                    this.add(corners.map((p, c) => ({ p, colour: scale(paintAt(paint, p, out), c === 2 ? 1.25 : c === 3 ? 1 : 0.6), kind: paint.kind })), faces, { crease: 1.4, shadows: false, ...options });
                }
            }
    }

    /**
     * Darkens what other parts close in on, so folds and gaps look deep, and rubs dirt into them.
     * `reach` is how far away a part still shades, `depth` how dark the deepest fold gets.
     */
    bakeShadows({ reach = 0.2, depth = 0.72, dirt = rgb("#1d140d") } = {}) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.vertices.flatMap((v) => v.p), 3));
        geometry.setIndex(this.solid);
        const bvh = new MeshBVH(geometry);
        const ray = new THREE.Ray();
        const directions = Array.from({ length: 96 }, (_, i) => {
            // evenly spread over the sphere
            const y = 1 - (2 * i + 1) / 96;
            const turn = i * Math.PI * (3 - Math.sqrt(5));
            return new THREE.Vector3(Math.cos(turn) * Math.sqrt(1 - y * y), y, Math.sin(turn) * Math.sqrt(1 - y * y));
        });
        const darkness = this.vertices.map((v) => {
            ray.origin.set(...add(v.p, scale(v.n, 0.004)));
            let shade = 0;
            let sum = 0;
            for (const d of directions) {
                const facing = d.x * v.n[0] + d.y * v.n[1] + d.z * v.n[2];
                if (facing <= 0.05) continue;
                sum += facing;
                ray.direction.copy(d);
                const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, reach);
                if (hit) shade += facing * (1 - hit.distance / reach);
            }
            return clamp((shade / sum) * 1.5);
        });
        softened(darkness, this.vertices, this.indices).forEach((dark, i) => {
            const v = this.vertices[i];
            v.colour = scale(mix(v.colour, dirt, 0.65 * smoothstep(0.2, 0.85, dark)), 1 - depth * dark);
        });
    }

    /**
     * The attributes of the finished piece, as plain arrays. The colours are stored as square
     * roots, which keeps the dark ones apart in 8 bits, and the alpha says which detail picture
     * the material shows; the shader in ../board/dwarf-model.js undoes both.
     */
    attributes() {
        const kinds = Object.keys(DETAILS);
        const kindOf = (name) => {
            const at = kinds.indexOf(name);
            if (at < 0) throw new Error(`no detail "${name}"; there are ${kinds.join(", ")}`);
            return at / 15;
        };
        return {
            position: new Float32Array(this.vertices.flatMap((v) => v.p)),
            normal: new Float32Array(this.vertices.flatMap((v) => v.n)),
            colour: new Float32Array(this.vertices.flatMap((v) => [...v.colour.map((c) => Math.sqrt(clamp(c))), kindOf(v.kind)])),
            weights: this.weightsAt && this.vertices.map((v) => v.weights),
            indices: new Uint32Array(this.indices),
        };
    }
}

/** Splits the triangles `faces` (indices into `places`, which grows) where the function `cut` of a point passes through 0. */
function cutAlong(cut, places, faces) {
    // a corner almost on the line counts as on it, so no slivers come off
    const values = places.map((p) => (Math.abs(cut(p)) < 0.004 ? 0 : cut(p)));
    const between = new Map();
    const crossing = (a, b) => {
        const key = Math.min(a, b) + " " + Math.max(a, b);
        if (!between.has(key)) {
            between.set(key, places.push(mix(places[a], places[b], values[a] / (values[a] - values[b]))) - 1);
            values.push(0);
        }
        return between.get(key);
    };
    return faces.flatMap((face) => {
        if (!face.some((i) => values[i] > 0) || !face.some((i) => values[i] < 0)) return [face];
        return [1, -1].flatMap((side) => {
            const part = [];
            face.forEach((i, k) => {
                const next = face[(k + 1) % 3];
                if (values[i] * side >= 0) part.push(i);
                if (values[i] * values[next] < 0) part.push(crossing(i, next));
            });
            return part.slice(2).map((i, k) => [part[0], part[k + 1], i]);
        });
    });
}

/** Values of `vertices`, each half way to the middle of its neighbours', so a shadow does not end at the edge of a large triangle. */
function softened(values, vertices, indices) {
    // the vertices on two sides of a seam are one place
    const places = new Map();
    const placeOf = vertices.map(({ p }) => {
        const key = p.map((x) => x.toFixed(4)).join();
        if (!places.has(key)) places.set(key, { sum: 0, count: 0, near: new Set() });
        return places.get(key);
    });
    values.forEach((value, i) => {
        placeOf[i].sum += value;
        placeOf[i].count++;
    });
    for (let i = 0; i < indices.length; i += 3)
        for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
            placeOf[indices[i + a]].near.add(placeOf[indices[i + b]]);
            placeOf[indices[i + b]].near.add(placeOf[indices[i + a]]);
        }
    const own = (place) => place.sum / place.count;
    return values.map((value, i) => {
        const { near } = placeOf[i];
        return near.size ? lerp(value, [...near].reduce((sum, place) => sum + own(place), 0) / near.size, 0.5) : value;
    });
}

/** The points of `rows` with their normals, and the faces between them; see Sculpture.sheet for how the rows run. */
function grid(rows, closed) {
    const [height, width] = [rows.length, rows[0].length];
    const at = (r, c) => rows[clamp(r, 0, height - 1)][closed ? (c + width) % width : clamp(c, 0, width - 1)];
    const normals = [];
    for (let r = 0; r < height; r++) for (let c = 0; c < width; c++) normals.push(normalize(cross(sub(at(r + 1, c), at(r - 1, c)), sub(at(r, c + 1), at(r, c - 1)))));
    return { points: rows.flat().map((p, i) => ({ p, n: normals[i] })), normals, faces: gridFaces(height, width, closed) };
}

/** The faces between the points of `height` rows of `width` each. */
function gridFaces(height, width, closed) {
    const faces = [];
    for (let r = 0; r < height - 1; r++)
        for (let c = 0; c < (closed ? width : width - 1); c++) {
            const [a, b] = [r * width + c, r * width + ((c + 1) % width)];
            faces.push([a, a + width, b], [b, a + width, b + width]);
        }
    return faces;
}

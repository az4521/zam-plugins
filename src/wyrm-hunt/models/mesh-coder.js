// Writes and reads the meshes of the models (see pack-model.mjs and packed-model.js).
//
// A mesh takes about 20 bytes a triangle in the usual formats, compressed. Here every number is guessed
// from the part of the mesh that is known already, and only how far off the guess was is written
// (see number-coder.js): a triangle is nearly always the neighbour of one just before it, a new corner
// lies where the triangle beside it would lead, its normal follows from the triangles around it, and
// its colour and bones are much like its neighbours'. That takes a third less.
//
// The same code writes and reads (see NumberCoder). A mesh is
//   corners   the triangles' corners: three vertices each. The triangles keep their order, which suits the graphics card
//   place     the place of each vertex: vertices with the same position but another normal or colour share one
//   position  the positions, by place, three whole numbers each
//   normal, colour, joints, weights, uv   by vertex; a mesh may lack them
// Vertices and places are numbered in the order in which the corners first name them. Points have no corners.

import { PLACES } from "../number-coder.js";

/** The kinds of numbers there are, each a row of contexts: a number is written by what is known about the guess. */
let kinds = 0;
const kindsFor = (count) => (kinds += count) - count;
const FRESH = kindsFor(1);
const EDGE = kindsFor(12);
const THIRD = kindsFor(12);
const REFERENCE = kindsFor(1);
const SAME_VERTEX = kindsFor(4);
const VERTEX = kindsFor(1);
const POSITION = kindsFor(33);
const NORMAL = kindsFor(12);
const COLOUR = kindsFor(64);
const WEIGHT = kindsFor(24);
const OTHER_BONE = kindsFor(1);
const OTHER_WEIGHT = kindsFor(1);
const UV = kindsFor(2);
/** How many kinds a NumberCoder for meshes tells apart. */
export const MESH_KINDS = kinds;

/** How far back an edge may lie that a triangle joins, in open edges. */
const WINDOW = 32;

/** What the third corner of a triangle is: a new place, the end of the open edge on one side or the other, or any place. */
export const NEW = 0;
export const LEFT = 1;
export const RIGHT = 2;
export const ANY = 3;

/** A number's size in few steps, to tell apart what kind of guess it was. */
const sizeOf = (x, most) => Math.min(most, 32 - Math.clz32(x < 0 ? -x : x));

/**
 * The edges with a triangle on one side only, the newest last. The next triangle joins one of them. Edge i goes from place
 * from[i] to place to[i], as that triangle will have it, between the vertices fromVertex[i] and toVertex[i] of the one it has.
 */
export class OpenEdges {
    /** @param {number} most how many places there can be */
    constructor(most) {
        // how many open edges start and end at each place: most searches need not begin
        this.starts = new Uint8Array(most);
        this.ends = new Uint8Array(most);
        this.from = [];
        this.to = [];
        this.fromVertex = [];
        this.toVertex = [];
    }

    get count() {
        return this.from.length;
    }

    get oldest() {
        return Math.max(0, this.count - WINDOW);
    }

    /** The newest open edge from place `from` to place `to`, where -1 is any place, or -1. `closed` is one that does not count any more. */
    find(from, to, closed = -1) {
        if ((from >= 0 && !this.starts[from]) || (to >= 0 && !this.ends[to])) return -1;
        // once that one is gone, one more is near enough
        const oldest = this.oldest - (closed >= 0 && this.oldest > 0 ? 1 : 0);
        for (let i = this.count - 1; i >= oldest; i--) if (i !== closed && (from < 0 || this.from[i] === from) && (to < 0 || this.to[i] === to)) return i;
        return -1;
    }

    take(i) {
        this.starts[this.from[i]]--;
        this.ends[this.to[i]]--;
        for (const list of [this.from, this.to, this.fromVertex, this.toVertex]) {
            for (let k = i + 1; k < list.length; k++) list[k - 1] = list[k];
            list.pop();
        }
    }

    /** Adds the way back along the edge from place `a` to place `b` of a new triangle, or closes the edge if it was open. */
    join(a, b, vertexA, vertexB) {
        const other = this.find(a, b);
        if (other >= 0) return this.take(other);
        this.starts[b]++;
        this.ends[a]++;
        this.from.push(b);
        this.to.push(a);
        this.fromVertex.push(vertexB);
        this.toVertex.push(vertexA);
    }
}

/**
 * The triangles. A reader leaves out `next(t, open)`, which tells a writer how triangle t joins the others (see joinsOf in pack-model.mjs):
 *   edge      which open edge it joins, or -1
 *   third     what its corner across from that edge is: NEW, LEFT, RIGHT or ANY
 *   places    the places of its corners, starting with that edge, or -1 for one that is new
 *   vertices  its corners, -1 for a new vertex
 *
 * @returns {{ corners: Uint16Array, place: Uint16Array, placeCount: number }}
 */
function codeTriangles(coder, triangleCount, vertexCount, next) {
    const corners = new Uint16Array(triangleCount * 3);
    const place = new Uint16Array(vertexCount);
    const open = new OpenEdges(vertexCount);
    // the vertices of each place, as a chain from the newest on
    const newest = [];
    const older = new Int32Array(vertexCount);
    let placeCount = 0;
    let vertices = 0;
    let lastEdge = 0;
    let lastThird = 0;

    const flag = (kind, bit) => coder.bit(kind * PLACES, bit);
    const addVertex = (at) => {
        place[vertices] = at;
        older[vertices] = at < newest.length ? newest[at] : -1;
        newest[at] = vertices;
        return vertices++;
    };
    /** Which vertex of place `at` a corner is: `likely`, another of them or a new one. */
    const codeVertex = (at, likely, vertex, context) => {
        if (likely >= 0 && flag(SAME_VERTEX + context, vertex === likely ? 1 : 0)) return likely;
        // how many vertices of the place come before it, and 0 for a new one
        let steps = 0;
        if (vertex >= 0) for (let v = newest[at]; ; v = older[v]) if (v !== likely && ++steps && v === vertex) break;
        steps = coder.number(VERTEX, steps);
        if (!steps) return addVertex(at);
        for (let v = newest[at]; ; v = older[v]) if (v !== likely && --steps === 0) return v;
    };
    const codePlace = (at) => {
        const back = coder.number(REFERENCE, at >= 0 ? placeCount - at : 0);
        return back ? placeCount - back : placeCount++;
    };

    const at = [0, 0, 0];
    const vertex = [0, 0, 0];
    for (let t = 0; t < triangleCount; t++) {
        const known = next?.(t, open);
        const wanted = known?.vertices ?? [];
        if (flag(FRESH, known?.edge < 0 ? 1 : 0)) {
            for (let k = 0; k < 3; k++) {
                at[k] = codePlace(known?.places[k]);
                vertex[k] = at[k] < newest.length ? codeVertex(at[k], -1, wanted[k], 0) : addVertex(at[k]);
            }
            lastThird = 0;
        } else {
            const back = coder.number(EDGE + 4 * Math.min(2, lastEdge) + lastThird, known ? open.count - 1 - known.edge : 0);
            const edge = open.count - 1 - back;
            at[0] = open.from[edge];
            at[1] = open.to[edge];
            const likely0 = open.fromVertex[edge];
            const likely1 = open.toVertex[edge];
            open.take(edge);
            const left = open.find(at[1], -1);
            const right = open.find(-1, at[0]);
            const third = coder.number(THIRD + 4 * Math.min(2, back) + (left >= 0 ? 1 : 0) + (right >= 0 ? 2 : 0), known?.third);
            let likely2 = -1;
            if (third === LEFT) {
                at[2] = open.to[left];
                likely2 = open.toVertex[left];
            } else if (third === RIGHT) {
                at[2] = open.from[right];
                likely2 = open.fromVertex[right];
            } else at[2] = third === NEW ? placeCount++ : codePlace(known?.places[2]);
            vertex[0] = codeVertex(at[0], likely0, wanted[0], 0);
            vertex[1] = codeVertex(at[1], likely1, wanted[1], vertex[0] === likely0 ? 1 : 2);
            vertex[2] = at[2] < newest.length ? codeVertex(at[2], likely2, wanted[2], 3) : addVertex(at[2]);
            lastEdge = back;
            lastThird = third;
        }
        for (let k = 0; k < 3; k++) open.join(at[k], at[(k + 1) % 3], vertex[k], vertex[(k + 1) % 3]);
        corners.set(vertex, t * 3);
    }
    return { corners, place, placeCount };
}

/** For each of `count` things, the triangle corners that name it: those of thing i are at list[start[i]] to list[start[i + 1] - 1]. */
function cornersOf(names, count) {
    const start = new Uint32Array(count + 1);
    for (let corner = 0; corner < names.length; corner++) start[names[corner] + 1]++;
    for (let i = 0; i < count; i++) start[i + 1] += start[i];
    const at = start.slice();
    const list = new Uint32Array(names.length);
    for (let corner = 0; corner < names.length; corner++) list[at[names[corner]]++] = corner;
    return { start, list };
}

const nextCorner = (corner) => (corner % 3 === 2 ? corner - 2 : corner + 1);

/** For each corner, the place across the edge from it in a triangle on the other side, or -1. */
function placesAcross(names, { start, list }) {
    const across = new Int32Array(names.length).fill(-1);
    for (let corner = 0; corner < names.length; corner++) {
        const a = names[nextCorner(corner)];
        const b = names[nextCorner(nextCorner(corner))];
        // the other triangle has the edge the other way round, from b to a
        for (let k = start[a]; k < start[a + 1]; k++) {
            const other = nextCorner(list[k]);
            if (names[nextCorner(other)] !== b) continue;
            across[corner] = names[other];
            break;
        }
    }
    return across;
}

/** The most triangles around a place that count for a guess. */
const MOST_AROUND = 16;

/**
 * The positions, by place, each guessed from the triangles beside it: the middle of the edge they share, and on from
 * there `reach` times as far as the triangle beyond that edge reaches to the other side.
 */
function codePositions(coder, names, count, reach, position) {
    const out = new Int32Array(count * 3);
    const byPlace = cornersOf(names, count);
    const { start, list } = byPlace;
    const across = placesAcross(names, byPlace);
    // which triangles place i can be guessed from, as their two other corners and the place beyond the edge between them
    const [as, bs, beyonds] = [0, 1, 2].map(() => new Int32Array(MOST_AROUND));
    for (let i = 0; i < count; i++) {
        let whole = 0;
        let near = 0;
        const last = Math.min(start[i + 1], start[i] + MOST_AROUND);
        for (let k = start[i]; k < last; k++) {
            const a = names[nextCorner(list[k])];
            const b = names[nextCorner(nextCorner(list[k]))];
            const beyond = across[list[k]];
            if (a < i && b < i && beyond >= 0 && beyond < i) {
                as[whole] = a * 3;
                bs[whole] = b * 3;
                beyonds[whole++] = beyond * 3;
            }
        }
        if (!whole) {
            // none: then from the middle of its neighbours, or else the place before it
            for (let k = start[i]; k < last; k++) {
                const a = names[nextCorner(list[k])];
                const b = names[nextCorner(nextCorner(list[k]))];
                if (a < i) as[near++] = a * 3;
                if (b < i && near < MOST_AROUND) as[near++] = b * 3;
                if (near === MOST_AROUND) break;
            }
        }
        for (let c = 0; c < 3; c++) {
            let sum = 0;
            // how far apart lies what it is guessed from: the guess is about that good
            let spread = 0;
            for (let k = 0; k < whole; k++) {
                const a = out[as[k] + c];
                const b = out[bs[k] + c];
                const middle = (a + b) / 2;
                const reached = middle - out[beyonds[k] + c];
                sum += middle + reach * reached;
                spread += Math.abs(a - b) + Math.abs(reached);
            }
            for (let k = 0; k < near; k++) {
                sum += out[as[k] + c];
                spread = Math.max(spread, 2 * Math.abs(out[as[k] + c] - out[as[0] + c]));
            }
            const guess = whole || near ? Math.round(sum / (whole || near)) : i ? out[i * 3 - 3 + c] : 0;
            const context = whole ? 17 + sizeOf(spread / whole, 15) : near ? 1 + sizeOf(spread, 15) : 0;
            out[i * 3 + c] = guess + coder.signed(POSITION + context, position ? position[i * 3 + c] - guess : 0);
        }
    }
    return out;
}

/** A normal as two whole numbers from -127 to 127: where it lies on an octahedron, opened out flat. */
export function flatten(x, y, z) {
    const scale = 127 / (Math.abs(x) + Math.abs(y) + Math.abs(z) || 1);
    const u = x * scale;
    const v = y * scale;
    if (z >= 0) return [Math.round(u), Math.round(v)];
    return [Math.round((127 - Math.abs(v)) * (u < 0 ? -1 : 1)), Math.round((127 - Math.abs(u)) * (v < 0 ? -1 : 1))];
}

/** The normals, by vertex and flattened, each guessed from the triangles that meet there. */
function codeNormals(coder, corners, place, position, normal) {
    const count = place.length;
    const sums = new Float64Array(count * 3);
    for (let t = 0; t < corners.length; t += 3) {
        const a = place[corners[t]] * 3;
        const b = place[corners[t + 1]] * 3;
        const c = place[corners[t + 2]] * 3;
        const ux = position[b] - position[a];
        const uy = position[b + 1] - position[a + 1];
        const uz = position[b + 2] - position[a + 2];
        const vx = position[c] - position[a];
        const vy = position[c + 1] - position[a + 1];
        const vz = position[c + 2] - position[a + 2];
        // as long as the triangle is large
        const x = uy * vz - uz * vy;
        const y = uz * vx - ux * vz;
        const z = ux * vy - uy * vx;
        for (let k = 0; k < 3; k++) {
            const at = corners[t + k] * 3;
            sums[at] += x;
            sums[at + 1] += y;
            sums[at + 2] += z;
        }
    }
    const out = new Int8Array(count * 2);
    let last = 0;
    for (let v = 0; v < count; v++) {
        const guess = flatten(sums[v * 3], sums[v * 3 + 1], sums[v * 3 + 2]);
        let off = 0;
        for (let c = 0; c < 2; c++) {
            const context = Math.min(5, c ? sizeOf(off, 3) + (last > 2 ? 2 : 0) : last);
            const by = coder.signed(NORMAL + 2 * context + c, normal ? normal[v * 2 + c] - guess[c] : 0);
            out[v * 2 + c] = guess[c] + by;
            off = c ? off + Math.abs(by) : by;
        }
        last = sizeOf(off, 5);
    }
    return out;
}

/** The most neighbours that a vertex is guessed from. */
const MOST_NEAR = 6;
/** The count of a vertex that has a twin. */
const TWIN = 255;

/**
 * What each vertex is guessed from: `count[v]` known ones, at near[v * MOST_NEAR] and after. They are its neighbours, or a single
 * one at the same place, a twin: then the count is TWIN.
 */
function neighboursOf(corners, place) {
    const vertices = place.length;
    const { start, list } = cornersOf(corners, vertices);
    const first = new Int32Array(vertices).fill(-1);
    const near = new Uint16Array(vertices * MOST_NEAR);
    const count = new Uint8Array(vertices);
    for (let v = 0; v < vertices; v++) {
        const from = v * MOST_NEAR;
        const twin = first[place[v]];
        if (twin >= 0) {
            near[from] = twin;
            count[v] = TWIN;
            continue;
        }
        first[place[v]] = v;
        let end = from;
        for (let k = start[v]; k < start[v + 1]; k++) {
            for (let other = nextCorner(list[k]); other !== list[k] && end < from + MOST_NEAR; other = nextCorner(other)) {
                const u = corners[other];
                let isNew = u < v;
                for (let i = from; i < end; i++) if (near[i] === u) isNew = false;
                if (isNew) near[end++] = u;
            }
        }
        // the next best thing: the vertex before
        if (end === from && v) near[end++] = v - 1;
        count[v] = end - from;
    }
    return { near, count };
}

/** The channels of a colour in the order in which they are written: in a painted one the alpha first, which says what kind of thing is there. */
const PAINTED = [3, 0, 1, 2];
const PLAIN = [0, 1, 2, 3];

/**
 * The colours. In a `painted` mesh red, green and blue are one colour in more or less shade: green is as much
 * lighter or darker than the neighbours' as red is, and blue as green is. Otherwise the four channels say things of their own.
 */
function codeColours(coder, { near, count }, painted, colour) {
    const out = new Uint8Array(count.length * 4);
    const order = painted ? PAINTED : PLAIN;
    for (let v = 0; v < count.length; v++) {
        const isTwin = count[v] === TWIN;
        const from = v * MOST_NEAR;
        const end = from + (isTwin ? 1 : count[v]);
        let off = 0;
        for (let step = 0; step < 4; step++) {
            const c = order[step];
            let sum = 0;
            let before = 0;
            let alike = 0;
            let least = 255;
            let most = 0;
            for (let k = from; k < end; k++) {
                const at = near[k] * 4;
                // only what is of the same kind has a like colour; what kind it is follows from the nearest
                if (painted && (step ? out[at + 3] !== out[v * 4 + 3] : k > from)) continue;
                const x = out[at + c];
                sum += x;
                before += step ? out[at + order[step - 1]] : 0;
                alike++;
                least = Math.min(least, x);
                most = Math.max(most, x);
            }
            let guess = alike ? sum / alike : 0;
            if (painted && step > 1 && before) guess = (sum * out[v * 4 + c - 1]) / before;
            guess = Math.min(255, Math.round(guess));
            const spread = alike > 1 ? sizeOf(most - least, 4) : 5;
            const isFirst = step === 0 || (painted && step === 1);
            const context = painted && !step ? 0 : (isTwin ? 8 : 0) + (isFirst ? spread : 1 + sizeOf(off, 3) + (spread > 2 ? 3 : 0));
            const by = coder.signed(COLOUR + 4 * context + c, colour ? colour[v * 4 + c] - guess : 0);
            out[v * 4 + c] = guess + by;
            if (!painted || step) off = by;
        }
    }
    return out;
}

/** The bones that move each vertex, the strongest first, and how strongly, of 255 together. A vertex is guessed to follow its neighbours. */
function codeWeights(coder, { near, count }, joints, weights) {
    const outJoints = new Uint8Array(count.length * 4);
    const outWeights = new Uint8Array(count.length * 4);
    // the bones that move the neighbours, the strongest first, and how strongly each does on average
    const likely = new Uint8Array(4 * MOST_NEAR);
    const share = new Float64Array(256);
    /** Puts `bone` with `weight` among those of vertex v, which keep their order. */
    const add = (v, bone, weight) => {
        let at = v * 4 + 3;
        for (; at > v * 4 && (outWeights[at - 1] < weight || (outWeights[at - 1] === weight && outJoints[at - 1] > bone)); at--) {
            outWeights[at] = outWeights[at - 1];
            outJoints[at] = outJoints[at - 1];
        }
        outWeights[at] = weight;
        outJoints[at] = bone;
    };
    /** How strongly `bone` moves vertex v of the numbers `from`. */
    const weightOf = (bones, from, v, bone) => {
        for (let i = v * 4; i < v * 4 + 4; i++) if (from[i] && bones[i] === bone) return from[i];
        return 0;
    };
    for (let v = 0; v < count.length; v++) {
        const isTwin = count[v] === TWIN;
        const from = v * MOST_NEAR;
        const found = isTwin ? 1 : count[v];
        let bones = 0;
        for (let k = from; k < from + found; k++)
            for (let i = near[k] * 4; i < near[k] * 4 + 4 && outWeights[i]; i++) {
                if (!share[outJoints[i]]) likely[bones++] = outJoints[i];
                share[outJoints[i]] += outWeights[i] / found;
            }
        for (let k = 1; k < bones; k++) {
            const bone = likely[k];
            let at = k;
            for (; at > 0 && (share[likely[at - 1]] < share[bone] || (share[likely[at - 1]] === share[bone] && likely[at - 1] > bone)); at--) likely[at] = likely[at - 1];
            likely[at] = bone;
        }

        let left = 255;
        for (let k = 0; k < bones && left; k++) {
            const guess = Math.min(left, Math.round(share[likely[k]]));
            const context = isTwin ? 0 : 1 + sizeOf(Math.min(guess, 255 - guess), 6);
            const weight = guess + coder.signed(WEIGHT + 3 * context + Math.min(2, k), weights ? weightOf(joints, weights, v, likely[k]) - guess : 0);
            if (weight) add(v, likely[k], weight);
            left -= weight;
        }
        // bones that move none of the neighbours
        for (let i = v * 4; left; i++) {
            if (weights) while (weightOf(outJoints, outWeights, v, joints[i])) i++;
            const bone = coder.number(OTHER_BONE, weights ? joints[i] : 0);
            const weight = left - coder.number(OTHER_WEIGHT, weights ? left - weights[i] : 0);
            add(v, bone, weight);
            left -= weight;
        }
        for (let k = 0; k < bones; k++) share[likely[k]] = 0;
    }
    return { joints: outJoints, weights: outWeights };
}

/** The places in a picture, two whole numbers each. */
function codeUv(coder, { near, count }, uv) {
    const out = new Uint16Array(count.length * 2);
    for (let v = 0; v < count.length; v++) {
        const found = count[v] === TWIN ? 1 : count[v];
        for (let c = 0; c < 2; c++) {
            let sum = 0;
            for (let k = 0; k < found; k++) sum += out[near[v * MOST_NEAR + k] * 2 + c];
            const guess = found ? Math.round(sum / found) : 0;
            out[v * 2 + c] = guess + coder.signed(UV + c, uv ? uv[v * 2 + c] - guess : 0);
        }
    }
    return out;
}

/**
 * Writes or reads a mesh. `about` is what a reader has to know before:
 *   triangles, vertices   how many there are
 *   parts                 which of normal, colour, weights and uv it has
 *   reach                 see codePositions
 *   painted               see codeColours
 * A writer also gives the `mesh` and `next` (see codeTriangles); its vertices and places must have the numbers they get here.
 */
export function codeMesh(coder, about, mesh, next) {
    const { triangles, vertices, parts, reach, painted } = about;
    // each point has a place of its own
    const { corners, place, placeCount } = triangles
        ? codeTriangles(coder, triangles, vertices, next)
        : { corners: new Uint16Array(0), place: Uint16Array.from({ length: vertices }, (_, v) => v), placeCount: vertices };
    const names = new Uint16Array(corners.length);
    for (let i = 0; i < corners.length; i++) names[i] = place[corners[i]];
    const position = codePositions(coder, names, placeCount, reach, mesh?.position);
    const near = neighboursOf(corners, place);
    const out = { corners, place, position };
    if (parts.includes("normal")) out.normal = codeNormals(coder, corners, place, position, mesh?.normal);
    if (parts.includes("colour")) out.colour = codeColours(coder, near, painted, mesh?.colour);
    if (parts.includes("weights")) Object.assign(out, codeWeights(coder, near, mesh?.joints, mesh?.weights));
    if (parts.includes("uv")) out.uv = codeUv(coder, near, mesh?.uv);
    return out;
}

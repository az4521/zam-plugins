// Sculpting with signed distance fields: soft shapes that melt into each other, and the
// mesher that turns them into triangles. sculpt.mjs builds the dragon's body with it, dwarf-body.mjs the dwarves'
// and valley.mjs the cliffs.
//
// A field is a function of a point that is negative inside the body and positive outside,
// and grows about as fast as the distance to the surface. Points are [x, y, z] arrays.

/**
 * How the .glb files are compressed (`level` in gltf-transform's meshopt): "high" rounds the normals
 * to 8 bits, which turns them by 1.2 degrees at most. "medium", as in versions up to 1.24, keeps 10
 * bits, and the dragon and the dwarves then take 110 KB more of the widget. After a change, sculpt all four again.
 */
export const MESHOPT_LEVEL = "high";

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a) => scale(a, 1 / (length(a) || 1));
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const smoothstep = (lo, hi, x) => {
    const t = clamp((x - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
};

/** The union of two fields, rounded over a width of about `k` where they meet. */
export function blend(a, b, k) {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - (h * h * k) / 4;
}

/** A limb from `a` to `b` whose radius goes from `ra` to `rb`. */
export function cone(a, b, ra, rb) {
    const ab = sub(b, a);
    const len2 = dot(ab, ab);
    return (p) => {
        const ap = sub(p, a);
        const t = clamp(dot(ap, ab) / len2);
        return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t) - lerp(ra, rb, t);
    };
}

/** An ellipsoid with radii `r`, tilted by `tilt` radians about x (its front goes down). */
export function ellipsoid(centre, r, tilt = 0) {
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const least = Math.min(...r);
    return (p) => {
        const [x, y, z] = sub(p, centre);
        const k = Math.hypot(x / r[0], (y * c + z * s) / r[1], (z * c - y * s) / r[2]);
        return (k - 1) * lerp(least, Math.hypot(x, y, z) / (k || 1), 0.5);
    };
}

/** A Catmull-Rom spline through rows of numbers, sampled `per` times between two rows. */
export function spline(rows, per = 4) {
    const out = [];
    for (let i = 0; i < rows.length - 1; i++) {
        const [a, b, c, d] = [rows[Math.max(0, i - 1)], rows[i], rows[i + 1], rows[Math.min(rows.length - 1, i + 2)]];
        for (let k = 0; k < per; k++) {
            const t = k / per;
            out.push(b.map((_, n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t)));
        }
    }
    out.push(rows[rows.length - 1]);
    return out;
}

/**
 * A body along a line in the plane x = 0. Each row gives a station: [y, z, half width, height
 * above the line, depth below it]. The result measures the distance and also tells where
 * along the line a point lies (`at`, in units of length from the first station).
 */
export function loft(rows, per = 4) {
    const stations = spline(rows, per);
    const starts = [0];
    for (let i = 1; i < stations.length; i++) starts.push(starts[i - 1] + Math.hypot(stations[i][0] - stations[i - 1][0], stations[i][1] - stations[i - 1][1]));
    /** The nearest station line segment to (y, z), and how far along it. */
    const nearest = (y, z) => {
        let best = Infinity;
        let index = 0;
        let part = 0;
        for (let i = 0; i < stations.length - 1; i++) {
            const a = stations[i];
            const b = stations[i + 1];
            const dy = b[0] - a[0];
            const dz = b[1] - a[1];
            const t = clamp(((y - a[0]) * dy + (z - a[1]) * dz) / (dy * dy + dz * dz));
            const d = (y - a[0] - dy * t) ** 2 + (z - a[1] - dz * t) ** 2;
            if (d < best) [best, index, part] = [d, i, t];
        }
        return [index, part];
    };
    const field = (p) => {
        const [i, t] = nearest(p[1], p[2]);
        const a = stations[i];
        const b = stations[i + 1];
        const len = starts[i + 1] - starts[i];
        const [ty, tz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        const [oy, oz] = [p[1] - lerp(a[0], b[0], t), p[2] - lerp(a[1], b[1], t)];
        // up is square to the line; what is left along it counts only past the ends
        const up = oy * tz - oz * ty;
        const along = oy * ty + oz * tz;
        const width = lerp(a[2], b[2], t);
        const height = up > 0 ? lerp(a[3], b[3], t) : lerp(a[4], b[4], t);
        const k = Math.hypot(p[0] / width, up / height, along / Math.min(width, height));
        return (k - 1) * lerp(Math.min(width, height), Math.hypot(p[0], up, along) / (k || 1), 0.5);
    };
    field.at = (p) => {
        const [i, t] = nearest(p[1], p[2]);
        return lerp(starts[i], starts[i + 1], t);
    };
    field.extent = starts[starts.length - 1];
    /** The line's point and direction at `s` along it. */
    field.line = (s) => {
        let i = 0;
        while (i < starts.length - 2 && starts[i + 1] < s) i++;
        const t = (s - starts[i]) / (starts[i + 1] - starts[i]);
        const [a, b] = [stations[i], stations[i + 1]];
        return { point: [0, lerp(a[0], b[0], t), lerp(a[1], b[1], t)], along: normalize([0, b[0] - a[0], b[1] - a[1]]), width: lerp(a[2], b[2], t) };
    };
    return field;
}

/** The direction in which `field` grows fastest at `p`: the surface's normal there. */
export function gradient(field, p, e = 0.12) {
    return normalize([
        field([p[0] + e, p[1], p[2]]) - field([p[0] - e, p[1], p[2]]),
        field([p[0], p[1] + e, p[2]]) - field([p[0], p[1] - e, p[2]]),
        field([p[0], p[1], p[2] + e]) - field([p[0], p[1], p[2] - e]),
    ]);
}

/** Cells to a side of the blocks that `polygonize` skips when they lie clear of the surface. */
const BLOCK = 8;
/** How much faster than the distance a field may grow. */
const STEEPNESS = 2;

/**
 * The surface of `field` inside the box from `min` to `max` as triangles, by surface nets on
 * a grid with cells `h` wide: { positions, indices }.
 */
export function polygonize(field, min, max, h) {
    const n = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / h / BLOCK) * BLOCK + 1);
    const values = new Float32Array(n[0] * n[1] * n[2]).fill(1);
    const id = (i, j, k) => i + n[0] * (j + n[1] * k);
    const at = (i, j, k) => [min[0] + i * h, min[1] + j * h, min[2] + k * h];
    const half = BLOCK / 2;
    const reach = Math.sqrt(3) * (half + 1) * h * STEEPNESS;
    for (let K = 0; K < n[2]; K += BLOCK)
        for (let J = 0; J < n[1]; J += BLOCK)
            for (let I = 0; I < n[0]; I += BLOCK) {
                const middle = field(at(I + half, J + half, K + half));
                const clear = Math.abs(middle) > reach;
                for (let k = K; k < Math.min(K + BLOCK, n[2]); k++)
                    for (let j = J; j < Math.min(J + BLOCK, n[1]); j++)
                        for (let i = I; i < Math.min(I + BLOCK, n[0]); i++) values[id(i, j, k)] = clear ? middle : field(at(i, j, k));
            }

    const positions = [];
    const vertexOf = new Map();
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, c >> 2]);
    /** The vertex in cell (i, j, k): the middle of where the surface crosses its edges. */
    const vertex = (i, j, k) => {
        const key = id(i, j, k);
        if (vertexOf.has(key)) return vertexOf.get(key);
        const v = corners.map(([a, b, c]) => values[id(i + a, j + b, k + c)]);
        const sum = [0, 0, 0];
        let count = 0;
        for (let a = 0; a < 8; a++)
            for (let axis = 0; axis < 3; axis++) {
                const b = a | (1 << axis);
                if (b === a || v[a] < 0 === v[b] < 0) continue;
                const t = v[a] / (v[a] - v[b]);
                for (let c = 0; c < 3; c++) sum[c] += corners[a][c] + (c === axis ? t : 0);
                count++;
            }
        const index = positions.length / 3;
        positions.push(...at(i + sum[0] / count, j + sum[1] / count, k + sum[2] / count));
        vertexOf.set(key, index);
        return index;
    };
    const indices = [];
    const step = [1, n[0], n[0] * n[1]];
    for (let k = 1; k < n[2] - 1; k++)
        for (let j = 1; j < n[1] - 1; j++)
            for (let i = 1; i < n[0] - 1; i++) {
                const here = id(i, j, k);
                const inside = values[here] < 0;
                for (let axis = 0; axis < 3; axis++) {
                    if (values[here + step[axis]] < 0 === inside) continue;
                    // the four cells around this edge make a square across it
                    const [u, w] = [(axis + 1) % 3, (axis + 2) % 3];
                    const cell = (du, dw) => {
                        const c = [i, j, k];
                        c[u] -= du;
                        c[w] -= dw;
                        return vertex(...c);
                    };
                    const [a, b, c, d] = [cell(0, 0), cell(1, 0), cell(1, 1), cell(0, 1)];
                    if (inside) indices.push(a, b, c, a, c, d);
                    else indices.push(a, c, b, a, d, c);
                }
            }
    return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

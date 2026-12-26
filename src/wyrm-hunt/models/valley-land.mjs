// The shape of the valley's land, which its scripts share: the playable hexes, the ground, the pool, and
// where the cliffs stand and how high. valley.mjs makes the ground and the rock from it, valley-remains.mjs
// puts trees and the remains of old fights on it, and in the game board/weather.js blows dust over it and sets it on fire. The units are the board's (see valley.mjs).

import { clamp, lerp, smoothstep } from "./field.mjs";

const SQRT3 = Math.sqrt(3);

// ---- repeatable chance -----------------------------------------------------------------------

/** A number in [0, 1) for whole numbers a, b, c: always the same one. */
export function chance(a, b = 0, c = 0) {
    let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1440662683);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 15), 1911520717);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise over the ground, from -1 to 1, with bumps about 1 / `frequency` apart. */
export function noise(x, z, frequency, seed) {
    x = x * frequency + 100;
    z = z * frequency + 100;
    const [i, k] = [Math.floor(x), Math.floor(z)];
    const [u, w] = [smoothstep(0, 1, x - i), smoothstep(0, 1, z - k)];
    const near = lerp(chance(i, k, seed), chance(i + 1, k, seed), u);
    const far = lerp(chance(i, k + 1, seed), chance(i + 1, k + 1, seed), u);
    return lerp(near, far, w) * 2 - 1;
}

/** Noise with finer noise on it. */
export const rough = (x, z, frequency, seed) => 0.6 * noise(x, z, frequency, seed) + 0.27 * noise(x, z, frequency * 2.3, seed + 1) + 0.13 * noise(x, z, frequency * 5.1, seed + 2);

// ---- the shape of the land -------------------------------------------------------------------

/** The middles of the 19 playable hexes. */
export const HEXES = [];
for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) if (Math.abs(q + r) <= 2) HEXES.push([1.5 * q, SQRT3 * (r + q / 2)]);

/** How far (x, z) lies outside the playable hexes; negative on them. */
export function offBoard(x, z) {
    let least = Infinity;
    for (const [cx, cz] of HEXES) {
        const [dx, dz] = [Math.abs(x - cx), Math.abs(z - cz)];
        least = Math.min(least, Math.max(dz, (SQRT3 * dx + dz) / 2) - SQRT3 / 2);
    }
    return least;
}

/** Where the dragon's fire has burnt the ground: x, z and how far. All of them lie outside the playable hexes; some reach up the heaps at the foot of the cliffs. */
export const SCORCHED = [
    [5.05, -0.2, 0.95],
    [-2.5, 5.0, 1.15],
    [-3.8, -4.05, 1.1],
    [2.4, -4.6, 0.85],
];

/** How burnt the ground is at (x, z), from 0 to 1. */
export function scorched(x, z) {
    const ragged = 0.4 * rough(x, z, 1.3, 161);
    return clamp(Math.max(...SCORCHED.map(([cx, cz, r]) => 1.25 - Math.hypot(x - cx, z - cz) / r + ragged))) * smoothstep(0.2, 0.7, offBoard(x, z));
}

/** The dead trees: which one (see SHAPES in valley-remains.mjs), its place (x, z), and how it is turned and how large it is. */
export const TREES = [
    // the corners behind the board
    ["crooked", [-6.1, -3.4], { size: 0.9 }],
    ["swept", [5.0, -3.9], {}],
    ["burnt", [-3.5, -5.3], {}],
    ["snapped", [2.4, -5.6], { turn: 0.5 }],
    ["fallen", [3.3, -5.4], { turn: 0.3, size: 0.9 }],
    // the sides
    ["swept", [-7.9, 0.5], { turn: 0.5, size: 0.82 }],
    ["snapped", [-6.2, 3.3], {}],
    ["fallen", [-6.7, 2.3], { turn: 1.05 }],
    ["crooked", [8.2, 1.7], { turn: 0.6 }],
    ["young", [6.3, 4.6], {}],
    ["fallen", [7.5, 2.9], { turn: Math.PI + 0.4 }],
    // behind the player's back
    ["young", [-3.4, 6.2], { turn: 0.5, size: 0.95 }],
];

/** The thorn bushes: x, z and how large. */
export const THORNS = [
    [-4.95, -4.75, 1.1], [-5.8, -2.0, 1.25], [-6.4, -0.6, 1.0], [-5.5, 0.1, 0.7], [-6.0, 1.7, 1.15], [-5.0, 3.7, 1.0], [-4.1, 4.7, 0.9],
    [-1.9, -5.5, 0.95], [0.5, -5.5, 0.8], [4.0, -4.6, 1.1], [5.7, -2.9, 1.2], [6.6, 1.9, 1.2], [5.2, 4.8, 1.0], [7.7, 0.9, 1.0], [1.8, 5.6, 0.9],
    // out in the mist
    [-7.5, -1.0, 1.25], [-7.7, 2.7, 1.15], [7.5, 3.3, 1.25], [5.7, 3.8, 1.0], [8.2, -1.2, 0.8],
];

/** The wind has blown this way for as long as the trees have stood. */
export const LEEWARD = [0.94, 0, 0.34];

/** The pool: its middle, its radii, and how high its water stands. */
export const POOL = { x: 6.7, z: -0.45, rx: 1.15, rz: 1.65, level: -0.16 };

/** How far (x, z) lies from the middle of the pool, as a share of the way to its shore. */
export const poolward = (x, z) => Math.hypot((x - POOL.x) / POOL.rx, (z - POOL.z) / POOL.rz) + 0.28 * noise(x, z, 0.9, 71) + 0.1 * noise(x, z, 2.7, 72);

/** The height of the ground, without the cliffs and the rocks on it. The playable part lies just below 0. */
export function groundHeight(x, z) {
    const off = offBoard(x, z);
    const level = -0.009 + 0.006 * noise(x, z, 1.4, 1);
    if (off < 0.3) return level;
    // it climbs from the trampled ground over humps and broken steps
    const wild = smoothstep(0.3, 2.4, off);
    const step = 0.16;
    const humps = 0.12 + 0.3 * rough(x, z, 0.55, 5);
    const steps = Math.round(humps / step + 0.35 * noise(x, z, 3.1, 8)) * step;
    let y = level + wild * (Math.max(-0.03, lerp(humps, steps, 0.45)) + 0.13 * Math.max(0, off - 0.8));
    const shore = poolward(x, z);
    if (shore < 1.8) y = lerp(Math.min(y, POOL.level + 0.35 * (shore - 1)), y, smoothstep(1.05, 1.8, shore));
    return y;
}

/**
 * The cliffs, by direction from the back over the right: where their foot stands from the middle of
 * the board, and how high they are. They are low towards the player, so that they hide nothing.
 */
const CLIFFS = [
    { foot: 5.3, top: 3.4 },
    { foot: 5.9, top: 4.2 },
    { foot: 7.2, top: 3.4 },
    { foot: 9.1, top: 2.5 },
    { foot: 7.7, top: 2.3 },
    { foot: 7.3, top: 1.8 },
    { foot: 7.1, top: 1.2 },
    { foot: 7.2, top: 1.5 },
    { foot: 6.7, top: 2.3 },
    { foot: 6.0, top: 3.3 },
    { foot: 6.4, top: 4.2 },
    { foot: 5.7, top: 4.4 },
];

/** How far (x, z) lies behind the foot of the cliffs, and how high they stand there. */
export function cliffAt(x, z) {
    const part = ((Math.atan2(x, -z) / (2 * Math.PI) + 1) % 1) * CLIFFS.length;
    const i = Math.floor(part);
    const [a, b] = [CLIFFS[i], CLIFFS[(i + 1) % CLIFFS.length]];
    const t = smoothstep(0, 1, part - i);
    const behind = Math.hypot(x, z) - lerp(a.foot, b.foot, t) + 0.75 * noise(x, z, 0.42, 21) + 0.35 * noise(x, z, 1.1, 22);
    // wherever they bend, they leave the board and the pool some room
    return { behind: Math.min(behind, offBoard(x, z) - 0.95, 1.6 * (poolward(x, z) - 1.3) - 1.3), top: lerp(a.top, b.top, t) };
}

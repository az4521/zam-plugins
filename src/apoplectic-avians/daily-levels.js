// Daily challenge levels: DAILY_DAYS days x 3 slots (0 easy, 1 medium, 2 hard). Each level is built
// from a seed stored in daily-data.js (written by daily-bake.mjs), which also holds the star scores.
// Browser bundle: no node imports, no Math.random, Date or trig, so every browser builds the same level.
// The generator is frozen: any change invalidates the baked seeds. Re-bake, then re-pin the hash in
// daily-levels.test.js.
import { DAILY_PACKED } from "./daily-data.js";

export const DAILY_DAYS = 366;

const T = 0.35; // plank and post thickness
const X_LO = 12; // the first piece starts here
const X_HI = 30.5; // the last piece ends here (view is 0..32, slingshot at 4.5)
const MIN_GAP = 0.4;
const CAT_R = { kitten: 0.4, tabby: 0.55, fatcat: 0.75 };

const CAT_NAMES = ["Tabby", "Marmalade", "Biscuit", "Mabel", "Pickle", "Mittens", "Socks", "Clementine", "Sooty", "Tiddles", "Ginger", "Hobbes", "Peanut", "Nugget", "Pippin", "Dumpling"];
const ADJ = ["Crooked", "Tumbledown", "Sleepy", "Mossy", "Lopsided", "Wobbly", "Gilded", "Dusty", "Whiskered", "Hollow", "Fuzzy", "Sunny", "Soggy", "Brambly", "Rickety", "Pebbled", "Cosy", "Hushed", "Teetering", "Tidy", "Wonky", "Patchy"];

// per slot: piece/bird/cat/block ranges and weights (0 means never)
const SLOTS = [
    { birds: [3, 4], cats: [2, 3], blocks: [6, 14], pieces: [2, 3], mat: { straw: 4, wood: 4, ice: 2, stone: 1 }, cat: { kitten: 5, tabby: 3, fatcat: 0 }, bird: { robin: 4, tit: 3, swift: 3, puffin: 1, goose: 1 } },
    { birds: [4, 5], cats: [3, 4], blocks: [10, 20], pieces: [2, 4], mat: { straw: 2, wood: 3, ice: 2, stone: 3 }, cat: { kitten: 3, tabby: 3, fatcat: 2 }, bird: { robin: 2, tit: 2, swift: 2, puffin: 2, goose: 2 } },
    { birds: [4, 6], cats: [4, 6], blocks: [14, 30], pieces: [3, 5], mat: { straw: 1, wood: 2, ice: 2, stone: 4 }, cat: { kitten: 2, tabby: 3, fatcat: 3 }, bird: { robin: 1, tit: 2, swift: 2, puffin: 3, goose: 3 } },
];

const box = (m, x, y, w, h) => [m, "box", x, y, w, h];
const ball = (m, x, y, d) => [m, "circle", x, y, d, d];
const tri = (m, x, y, w, h) => [m, "tri", x, y, w, h];
const post = (m, x, y0, h) => box(m, x, y0 + h / 2, T, h);
const plank = (m, x0, x1, y0) => box(m, (x0 + x1) / 2, y0 + T / 2, x1 - x0, T);
const roof = (m, x0, x1, base, h) => tri(m, (x0 + x1) / 2, base + h / 2, x1 - x0, h);
// one storey on a floor at base: floor plank, two walls, ceiling plank. Interior is T..T+h above base.
const house = (m, x0, x1, base, h) => [plank(m, x0, x1, base), post(m, x0 + T / 2, base + T, h), post(m, x1 - T / 2, base + T, h), plank(m, x0, x1, base + T + h)];
// storey standing on y0 with no floor of its own
const rise = (m, x0, x1, y0, h) => [post(m, x0 + T / 2, y0, h), post(m, x1 - T / 2, y0, h), plank(m, x0, x1, y0 + h)];

// Piece templates. build(k) returns { b: blocks, c: cats [type, x, y], g: ledges [x, y, w, h], w: width }
// in local x from 0. k is the seeded context (see makeCtx).
const TEMPLATES = [
    {
        noun: ["Larder", "Parlour", "Cottage"],
        build(k) {
            const W = k.num(2.6, 3.6);
            const h = k.num(1.5, 1.9);
            const x0 = 0.3;
            const x1 = x0 + W;
            const t = k.cat(h / 2 - 0.02);
            return { b: [...house(k.wall(), x0, x1, 0, h), roof(k.wall(), 0, W + 0.6, 2 * T + h, k.num(0.8, 1.3))], c: [[t, (x0 + x1) / 2, T + CAT_R[t]]], g: [], w: W + 0.6 };
        },
    },
    {
        noun: ["Turret", "Tower", "Spire"],
        build(k) {
            const W = k.num(2.2, 3.0);
            const x0 = 0.3;
            const x1 = x0 + W;
            const mid = (x0 + x1) / 2;
            const n = k.R() < 0.5 ? 2 : 3;
            const b = [];
            const c = [];
            let y = 0;
            for (let s = 0; s < n; s++) {
                const h = k.num(1.0, 1.25);
                const fl = s === 0 ? T : y;
                if (s === 0) b.push(...house(k.wall(), x0, x1, 0, h));
                else b.push(...rise(k.wall(), x0, x1, y, h));
                if (s === 0 || s === n - 1) {
                    const t = k.cat(h / 2 - 0.02);
                    c.push([t, mid, fl + CAT_R[t]]);
                }
                y = s === 0 ? 2 * T + h : y + h + T;
            }
            b.push(roof(k.wall(), 0, W + 0.6, y, k.num(0.8, 1.1)));
            return { b, c, g: [], w: W + 0.6 };
        },
    },
    {
        noun: ["Bunker", "Vault", "Cellar"],
        tnt: true,
        build(k) {
            const W = k.num(2.3, 2.7);
            const h = k.num(1.0, 1.2);
            const x0 = 0.3;
            const x1 = x0 + W;
            const mid = (x0 + x1) / 2;
            const b = [...house("stone", x0, x1, 0, h), box("tnt", mid, T + 0.3, 0.6, 0.6)];
            const t = k.cat(1);
            return { b, c: [[t, mid, 2 * T + h + CAT_R[t]]], g: [], w: W + 0.6 };
        },
    },
    {
        noun: ["Bridge", "Footbridge", "Crossing"],
        build(k) {
            const W = k.num(3.0, 4.0);
            const ph = k.num(1.0, 1.4);
            const pm = k.wall();
            const b = [post(pm, 0.175, 0, ph), post(pm, W - 0.175, 0, ph), plank(k.wall(), 0, W, ph)];
            if (W > 3.5) b.push(post(pm, W / 2, 0, ph));
            if (k.R() < 0.6) {
                const d = k.num(0.6, 0.8);
                b.push(ball(k.wall(), W * 0.25, ph + T + d / 2, d));
            }
            const t = k.cat(0.75);
            return { b, c: [[t, W * 0.7, ph + T + CAT_R[t]]], g: [], w: W };
        },
    },
    {
        noun: ["Alley", "Row", "Skittles"],
        build(k) {
            const n = k.int(4, 6);
            const ph = k.num(1.8, 2.3);
            const m = k.R() < 0.5 ? "wood" : "ice";
            const b = [];
            for (let i = 0; i < n; i++) b.push(post(m, 0.175 + i * 0.5, 0, ph));
            const last = 0.175 + (n - 1) * 0.5;
            const t = k.cat(0.55);
            return { b, c: [[t, last + 1.1, CAT_R[t]]], g: [], w: last + 1.65 };
        },
    },
    {
        noun: ["Pile", "Stack", "Pyramid"],
        build(k) {
            const b = [];
            for (const [x, y] of [[0.4, 0.4], [1.2, 0.4], [2.0, 0.4], [0.8, 1.2], [1.6, 1.2], [1.2, 2.0]]) b.push(box(k.wall(), x, y, 0.8, 0.8));
            const t = k.cat(0.55);
            return { b, c: [[t, 1.2, 2.4 + CAT_R[t]]], g: [], w: 2.4 };
        },
    },
    {
        noun: ["Table", "Sideboard", "Dresser"],
        build(k) {
            const W = k.num(2.1, 2.5);
            const lh = k.num(0.9, 1.3);
            const m = k.wall();
            const top = k.cat(0.6);
            const under = k.cat(Math.min(lh / 2 - 0.02, W / 2 - 0.45));
            return {
                b: [post(m, 0.2, 0, lh), post(m, W - 0.2, 0, lh), plank(k.wall(), 0, W, lh)],
                c: [[top, W / 2, lh + T + CAT_R[top]], [under, W / 2, CAT_R[under]]],
                g: [],
                w: W,
            };
        },
    },
    {
        noun: ["Arch", "Gateway", "Doorway"],
        build(k) {
            const W = k.num(3.0, 3.6);
            const ph = k.num(1.6, 1.9);
            const m = "stone";
            const b = [post(m, 0.3, 0, ph), post(m, W - 0.3, 0, ph), plank(m, 0, W, ph), tri(k.wall(), W / 2, ph + T + 0.2, 0.5, 0.4)];
            const a = k.cat(0.55);
            const z = k.cat(0.55);
            return { b, c: [[a, 0.5, ph + T + CAT_R[a]], [z, W - 0.5, ph + T + CAT_R[z]]], g: [], w: W };
        },
    },
    {
        noun: ["Watch", "Lookout", "Post"],
        build(k) {
            const n = k.int(4, 6);
            const bw = k.num(0.7, 0.9);
            const bh = 0.6;
            const b = [];
            for (let i = 0; i < n; i++) b.push(box(k.wall(), bw / 2, bh * (i + 0.5), bw, bh));
            const top = k.cat(0.55);
            const side = k.cat(0.4);
            return { b, c: [[top, bw / 2, n * bh + CAT_R[top]], [side, bw + 0.6, CAT_R[side]]], g: [], w: bw + 1.2 };
        },
    },
    {
        noun: ["Perch", "Terrace", "Balcony"],
        build(k) {
            const W = k.num(2.2, 2.8);
            const Y = k.num(1.0, 1.4);
            const L = W + 1.6;
            const h = k.num(1.4, 1.7);
            const x0 = 0.3;
            const x1 = x0 + W;
            const inside = k.cat(h / 2 - 0.02);
            const beside = k.cat(0.55);
            return {
                b: [...house(k.wall(), x0, x1, Y, h), roof(k.wall(), 0, W + 0.6, Y + 2 * T + h, k.num(0.7, 1.0))],
                c: [[inside, (x0 + x1) / 2, Y + T + CAT_R[inside]], [beside, L - 0.45, Y + CAT_R[beside]]],
                g: [[L / 2, Y / 2, L, Y]],
                w: L,
            };
        },
    },
    {
        noun: ["Ledge", "Shelf", "Overhang"],
        build(k) {
            const L = k.num(2.2, 2.8);
            const Yl = k.num(2.0, 2.4);
            const d = k.num(0.8, 1.0);
            const t = k.cat(0.75);
            return {
                b: [ball("stone", 0.9, Yl + d / 2, d), box("stone", 0.2, Yl + 0.25, 0.35, 0.5), box("stone", L - 0.3, Yl + 0.25, 0.35, 0.5)],
                c: [[t, L / 2, CAT_R[t]]],
                g: [[L / 2, Yl - 0.25, L, 0.5]],
                w: L,
            };
        },
    },
    {
        noun: ["Woodpile", "Logs", "Woodshed"],
        build(k) {
            const c0 = 1.2;
            const m = k.wall();
            const t = k.cat(0.55);
            return {
                b: [ball(m, c0 - 0.41, 0.4, 0.8), ball(m, c0 + 0.41, 0.4, 0.8), ball(m, c0, 1.1, 0.8), box("wood", c0 - 0.96, 0.25, 0.3, 0.5), box("wood", c0 + 0.96, 0.25, 0.3, 0.5)],
                c: [[t, c0, 1.5 + CAT_R[t]]],
                g: [],
                w: 2.4,
            };
        },
    },
    {
        noun: ["Gate", "Towers", "Pass"],
        build(k) {
            const W = k.num(2.8, 3.2);
            const m = k.wall();
            const t1 = k.cat(0.55);
            const t2 = k.cat(W / 2 - 0.8);
            return {
                b: [box(m, 0.4, 0.5, 0.7, 1.0), box(m, 0.4, 1.5, 0.7, 1.0), box(m, W - 0.4, 0.5, 0.7, 1.0), box(m, W - 0.4, 1.5, 0.7, 1.0), plank("wood", 0, W, 2.0)],
                c: [[t1, W / 2, 2.35 + CAT_R[t1]], [t2, W / 2, CAT_R[t2]]],
                g: [],
                w: W,
            };
        },
    },
    {
        noun: ["Crates", "Hideout", "Crate Den"],
        build(k) {
            const W = k.num(2.6, 3.0);
            const m = k.wall();
            const inside = k.cat(0.58);
            const top = k.cat(0.75);
            return {
                b: [box(m, 0.3, 0.3, 0.6, 0.6), box(m, 0.3, 0.9, 0.6, 0.6), box(m, W - 0.3, 0.3, 0.6, 0.6), box(m, W - 0.3, 0.9, 0.6, 0.6), plank(k.wall(), 0, W, 1.2)],
                c: [[inside, W / 2, CAT_R[inside]], [top, W / 2, 1.55 + CAT_R[top]]],
                g: [],
                w: W,
            };
        },
    },
    {
        noun: ["Powder Store", "Firework Shed", "Keg Room"],
        tnt: true,
        build(k) {
            const a = k.cat(0.4);
            const z = k.cat(0.55);
            return {
                b: [box("stone", 1.1, 1.2, 0.5, 2.4), box("tnt", 1.7, 0.35, 0.7, 0.7), box("tnt", 2.4, 0.35, 0.7, 0.7), box("tnt", 2.05, 1.05, 0.7, 0.7)],
                c: [[a, 0.4, CAT_R[a]], [z, 3.4, CAT_R[z]]],
                g: [],
                w: 4.0,
            };
        },
    },
    {
        noun: ["Wall", "Fence", "Rampart"],
        build(k) {
            const f = k.cat(0.4);
            const z = k.cat(0.55);
            return {
                b: [box("stone", 1.1, 1.1, 0.5, 2.2), box(k.wall(), 1.1, 2.45, 0.5, 0.5)],
                c: [[f, 0.4, CAT_R[f]], [z, 2.1, CAT_R[z]]],
                g: [],
                w: 2.8,
            };
        },
    },
];

function mulberry32(seed) {
    let a = seed | 0;
    return function () {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// weighted pick over an object of {key: weight}; zero weights are never chosen
function pick(R, w) {
    let total = 0;
    for (const key in w) total += w[key];
    let r = R() * total;
    let last = null;
    for (const key in w) {
        if (w[key] <= 0) continue;
        last = key;
        r -= w[key];
        if (r < 0) return key;
    }
    return last;
}

function makeCtx(R, spec) {
    return {
        R,
        num: (lo, hi) => lo + (hi - lo) * R(),
        int: (lo, hi) => lo + Math.floor(R() * (hi - lo + 1)),
        pick: (w) => pick(R, w),
        wall: () => pick(R, spec.mat),
        // a cat type no wider than maxR (a radius), by slot weights
        cat: (maxR) => {
            const w = {};
            for (const t in spec.cat) if (spec.cat[t] > 0 && CAT_R[t] <= maxR + 1e-9) w[t] = spec.cat[t];
            return Object.keys(w).length ? pick(R, w) : "kitten";
        },
    };
}

const r4 = (v) => Math.round(v * 10000) / 10000;

// Returns null when the level is valid, else a short reason. Checks counts, cat types, overlaps and support.
export function checkLevel(level, slot) {
    const spec = SLOTS[slot];
    if (!spec) return "slot";
    const nb = level.birds.length;
    const nc = level.cats.length;
    const nk = level.blocks.length;
    if (nb < spec.birds[0] || nb > spec.birds[1]) return "birds";
    if (nc < spec.cats[0] || nc > spec.cats[1]) return "cats";
    if (nk < spec.blocks[0] || nk > spec.blocks[1]) return "blocks";
    if (new Set(level.cats.map((c) => c[0])).size < 2) return "cat types";
    for (const [type, x] of level.cats) {
        if (!CAT_R[type]) return "cat type";
        if (x < 1 || x > 31) return "cat x";
    }
    const solids = [];
    for (const [, shape, x, y, w, h] of level.blocks) {
        if (shape === "circle") solids.push({ c: true, x, y, r: w / 2 });
        else solids.push({ c: false, x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 });
    }
    for (const [type, x, y] of level.cats) solids.push({ c: true, x, y, r: CAT_R[type] });
    const ledges = (level.ground || []).map(([x, y, w, h]) => ({ c: false, x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 }));
    const all = [...solids, ...ledges];
    for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
            const a = all[i];
            const b = all[j];
            if (a.c && b.c) {
                if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 0.002) return "overlap";
            } else if (a.c || b.c) {
                const c = a.c ? a : b;
                const r = a.c ? b : a;
                const nx = Math.min(Math.max(c.x, r.x0), r.x1);
                const ny = Math.min(Math.max(c.y, r.y0), r.y1);
                if (Math.hypot(c.x - nx, c.y - ny) < c.r - 0.002) return "overlap";
            } else {
                const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
                const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
                if (ox > 0.002 && oy > 0.002) return "overlap";
            }
        }
    }
    // support: the bottom sits on the ground, a ledge or a top; a circle may also sit on a circle
    for (const s of solids) {
        const bottom = s.c ? s.y - s.r : s.y0;
        if (Math.abs(bottom) <= 0.011) continue;
        let ok = false;
        for (const t of all) {
            if (t === s) continue;
            if (t.c) {
                if (s.c && s.y > t.y && Math.abs(Math.hypot(s.x - t.x, s.y - t.y) - (s.r + t.r)) <= 0.02) ok = true;
            } else {
                if (Math.abs(bottom - t.y1) > 0.011) continue;
                if (s.c) {
                    if (s.x >= t.x0 && s.x <= t.x1) ok = true;
                } else if (Math.min(s.x1, t.x1) - Math.max(s.x0, t.x0) > 0.01) ok = true;
            }
            if (ok) break;
        }
        if (!ok) return "unsupported";
    }
    return null;
}

// Builds the level for a seed. Retries (deterministically, from the same stream) until checkLevel passes.
function buildLevel(seed, slot) {
    const R = mulberry32(seed);
    const spec = SLOTS[slot];
    const k = makeCtx(R, spec);
    const pool = [];
    for (let i = 0; i < TEMPLATES.length; i++) if (slot > 0 || !TEMPLATES[i].tnt) pool.push(i);
    for (let attempt = 0; attempt < 500; attempt++) {
        const n = k.int(spec.pieces[0], spec.pieces[1]);
        const ids = pool.slice();
        const chosen = [];
        for (let i = 0; i < n; i++) chosen.push(ids.splice(Math.floor(R() * ids.length), 1)[0]);
        const pieces = chosen.map((id) => TEMPLATES[id].build(k));
        const total = pieces.reduce((t, p) => t + p.w, 0);
        if (total + MIN_GAP * (n - 1) > X_HI - X_LO) continue;
        const blocks = [];
        const cats = [];
        const ground = [];
        let x = X_LO;
        let fits = true;
        for (let i = 0; i < n; i++) {
            const p = pieces[i];
            for (const [m, shape, bx, by, bw, bh] of p.b) blocks.push([m, shape, r4(bx + x), r4(by), r4(bw), r4(bh)]);
            for (const [t, cx, cy] of p.c) cats.push([t, r4(cx + x), r4(cy)]);
            for (const [gx, gy, gw, gh] of p.g) ground.push([r4(gx + x), r4(gy), r4(gw), r4(gh)]);
            const end = x + p.w;
            if (i < n - 1) {
                const restW = pieces.slice(i + 1).reduce((t, q) => t + q.w, 0);
                const maxGap = X_HI - end - restW - MIN_GAP * (n - 2 - i);
                if (maxGap < MIN_GAP) {
                    fits = false;
                    break;
                }
                x = end + MIN_GAP + (maxGap - MIN_GAP) * R();
            }
        }
        if (!fits) continue;
        const birds = [];
        const nb = k.int(spec.birds[0], spec.birds[1]);
        for (let i = 0; i < nb; i++) birds.push(k.pick(spec.bird));
        const pieceId = chosen[k.int(0, n - 1)];
        const noun = TEMPLATES[pieceId].noun[k.int(0, 2)];
        const catName = CAT_NAMES[k.int(0, CAT_NAMES.length - 1)];
        const adj = ADJ[k.int(0, ADJ.length - 1)];
        const style = k.R();
        const name = style < 0.4 ? `${adj} ${noun}` : style < 0.7 ? `${catName}'s ${noun}` : `${adj} ${catName}'s ${noun}`;
        const level = { name, birds, blocks, cats };
        if (ground.length) level.ground = ground;
        if (checkLevel(level, slot) !== null) continue;
        return { level, tpl: chosen, mats: [...new Set(blocks.map((b) => b[0]))] };
    }
    throw new Error("no valid level for seed " + seed);
}

// Level for a seed and slot, without stars.
export function generateLevel(seed, slot) {
    return buildLevel(seed, slot).level;
}

// Template ids and materials of the level for a seed and slot (for the verify histograms).
export function describeLevel(seed, slot) {
    const { tpl, mats } = buildLevel(seed, slot);
    return { tpl, mats };
}

const DATA = DAILY_PACKED ? DAILY_PACKED.split(",").map((e) => e.split(".").map((v) => parseInt(v, 36))) : [];
const memo = new Map();

// Daily level for any integer day (wrapped mod DAILY_DAYS) and slot 0, 1 or 2.
export function dailyLevel(n, slot) {
    if (slot !== 0 && slot !== 1 && slot !== 2) throw new RangeError("slot must be 0, 1 or 2");
    const day = ((n % DAILY_DAYS) + DAILY_DAYS) % DAILY_DAYS;
    const key = day * 3 + slot;
    let lv = memo.get(key);
    if (!lv) {
        const [seed, s2, s3] = DATA[key];
        const g = generateLevel(seed, slot);
        lv = { name: g.name, birds: g.birds, stars: [1, s2 * 10, s3 * 10], blocks: g.blocks, cats: g.cats };
        if (g.ground) lv.ground = g.ground;
        memo.set(key, lv);
    }
    return lv;
}

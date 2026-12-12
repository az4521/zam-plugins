/* ----------------------------------------------------------------------------
 * Wyrm Hunt rules. Pure functions only: no DOM, no network, no clock. Every device
 * replays the same moves and so gets the same board, hands and decks.
 *
 * Board: hexes of radius 2, axial coordinates (q, r). Side 0 is the dragon, side 1
 * the dwarves. A card carries one or two options. Playing a card as an action uses
 * one option (chosen by the player); a Guard or Shield option is a reaction and is
 * spent to block a hit instead.
 * ------------------------------------------------------------------------- */
// ---- SHA-256 (synchronous; crypto.subtle is not always there in a sandbox) ----
export const sha256 = (() => {
    const K = new Uint32Array(64);
    const H0 = new Uint32Array(8);
    const primes = [];
    for (let n = 2; primes.length < 64; n++)
        if (primes.every((p) => n % p)) primes.push(n);
    const frac = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
    for (let i = 0; i < 64; i++) K[i] = frac(Math.cbrt(primes[i]));
    for (let i = 0; i < 8; i++) H0[i] = frac(Math.sqrt(primes[i]));
    const W = new Uint32Array(64);
    const rot = (x, n) => (x >>> n) | (x << (32 - n));
    return function (text) {
        const msg = new TextEncoder().encode(String(text));
        const len = msg.length;
        const n = ((len + 9 + 63) >> 6) << 6;
        const buf = new Uint8Array(n);
        buf.set(msg);
        buf[len] = 0x80;
        const dv = new DataView(buf.buffer);
        dv.setUint32(n - 4, (len * 8) >>> 0);
        dv.setUint32(n - 8, Math.floor(len / 0x20000000));
        const H = H0.slice();
        for (let off = 0; off < n; off += 64) {
            for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
            for (let i = 16; i < 64; i++) {
                const x = W[i - 15],
                    y = W[i - 2];
                W[i] =
                    (W[i - 16] +
                        (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) +
                        W[i - 7] +
                        (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10))) |
                    0;
            }
            let a = H[0],
                b = H[1],
                c = H[2],
                d = H[3],
                e = H[4],
                f = H[5],
                g = H[6],
                h = H[7];
            for (let i = 0; i < 64; i++) {
                const t1 =
                    (h +
                        (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) +
                        ((e & f) ^ (~e & g)) +
                        K[i] +
                        W[i]) |
                    0;
                const t2 =
                    ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) +
                        ((a & b) ^ (a & c) ^ (b & c))) |
                    0;
                h = g;
                g = f;
                f = e;
                e = (d + t1) | 0;
                d = c;
                c = b;
                b = a;
                a = (t1 + t2) | 0;
            }
            H[0] += a;
            H[1] += b;
            H[2] += c;
            H[3] += d;
            H[4] += e;
            H[5] += f;
            H[6] += g;
            H[7] += h;
        }
        return Array.from(H, (x) => x.toString(16).padStart(8, "0")).join("");
    };
})();
export function randomHex(bytes) {
    const a = new Uint8Array(bytes);
    if (window.crypto && window.crypto.getRandomValues)
        window.crypto.getRandomValues(a);
    else for (let i = 0; i < bytes; i++) a[i] = (Math.random() * 256) | 0;
    return Array.from(a, (x) => x.toString(16).padStart(2, "0")).join("");
}
/** A small integer generator (sfc32) seeded from 32 hex digits. */
export function rng(hex) {
    let a = parseInt(hex.slice(0, 8), 16) | 0,
        b = parseInt(hex.slice(8, 16), 16) | 0,
        c = parseInt(hex.slice(16, 24), 16) | 0,
        d = parseInt(hex.slice(24, 32), 16) | 0;
    const next = () => {
        const t = (((a + b) | 0) + d) | 0;
        d = (d + 1) | 0;
        a = b ^ (b >>> 9);
        b = (c + (c << 3)) | 0;
        c = (c << 21) | (c >>> 11);
        c = (c + t) | 0;
        return t >>> 0;
    };
    for (let i = 0; i < 12; i++) next();
    return next;
}
export function shuffle(list, hex) {
    const r = rng(hex);
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = r() % (i + 1);
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
    }
    return a;
}

export const RADIUS = 2;
export const DIRS = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
];
export const SIDE_DRAGON = 0;
export const SIDE_DWARVES = 1;
export const WOUNDS = 11;
// Setup: each dwarf is placed at least this many hexes from the dragon.
export const SETUP_MIN_DIST = 2;
export const HAND_MAX = 6;
export const AREAS = [
    { name: "Armor", cap: 4 },
    { name: "Flight", cap: 2 },
    { name: "Fire", cap: 2 },
    { name: "Move", cap: 3 },
];
// wound spaces per dwarf, as on the original dwarf mat (with the dragon's 11, 25 wound markers in all)
export const DWARVES = [
    { name: "Archer", hp: 5 },
    { name: "Warden", hp: 6 },
    { name: "Netter", hp: 4 },
];
export const KIND_NAME = {
    move: "Move",
    flight: "Flight",
    bite: "Bite",
    fire: "Fire",
    guard: "Guard",
    step: "Step",
    march: "March",
    strike: "Strike",
    rally: "Rally",
    crossbow: "Crossbow",
    net: "Net",
    shield: "Shield",
};
// [side, options as [kind, n] pairs, copies]
// The decks follow the original game: a card-by-card tally of both decks laid out in piles
// (BoardGameGeek gallery), checked against the German rulebook's count of cards per symbol
// (p. 6 and p. 9) and close-ups from a video. See _artifacts/drako-rules.md.
// One dragon card is missing from the tally; the symbol counts make it a fourteenth
// Bite 2 / Move 2 card. The photo shows two Fire 1 and two Fire 2 cards; the fifth fire
// card is hidden, and we count it as Fire 1.
export const CARD_SPEC = [
    [SIDE_DRAGON, [["flight", 0]], 5],
    [SIDE_DRAGON, [["move", 2]], 3],
    [SIDE_DRAGON, [["guard", 0]], 5],
    [SIDE_DRAGON, [["move", 1], ["guard", 0]], 3],
    [SIDE_DRAGON, [["bite", 2], ["move", 2]], 14],
    [SIDE_DRAGON, [["fire", 1]], 3],
    [SIDE_DRAGON, [["fire", 2]], 2],
    [SIDE_DRAGON, [["bite", 3]], 3],
    [SIDE_DWARVES, [["march", 1]], 2],
    [SIDE_DWARVES, [["strike", 1], ["step", 1]], 5],
    [SIDE_DWARVES, [["strike", 1]], 1],
    // the tally has 7 and 4; the German rulebook's counts (Step 13, March 8) make it 6 and 5
    [SIDE_DWARVES, [["step", 1], ["shield", 0]], 6],
    [SIDE_DWARVES, [["march", 1], ["shield", 0]], 5],
    [SIDE_DWARVES, [["strike", 2]], 3],
    [SIDE_DWARVES, [["crossbow", 1], ["strike", 1]], 1],
    [SIDE_DWARVES, [["crossbow", 1], ["step", 1]], 1],
    [SIDE_DWARVES, [["crossbow", 1]], 2],
    [SIDE_DWARVES, [["rally", 1]], 4],
    [SIDE_DWARVES, [["shield", 0]], 4],
    [SIDE_DWARVES, [["net", 0]], 1],
    [SIDE_DWARVES, [["net", 0], ["step", 1]], 1],
    [SIDE_DWARVES, [["crossbow", 1], ["march", 1]], 1],
    [SIDE_DWARVES, [["net", 0], ["shield", 0]], 1],
];
// Card id = index here. Dragon cards come first (ids 0 to 37), then the dwarves'.
export const CARDS = [];
for (const [side, opts, copies] of CARD_SPEC)
    for (let i = 0; i < copies; i++)
        CARDS.push({ side, opts: opts.map(([k, n]) => ({ k, n })) });

export function cardIds(side) {
    const out = [];
    CARDS.forEach((c, i) => {
        if (c.side === side) out.push(i);
    });
    return out;
}
export function optName(o) {
    return KIND_NAME[o.k] + (o.n ? " " + o.n : "");
}
export function cardName(id) {
    return CARDS[id].opts.map(optName).join(" / ");
}
/** The defensive kind a side answers with: the dragon blocks with Guard, the dwarves with Shield. */
export function defenceKind(side) {
    return side === SIDE_DWARVES ? "shield" : "guard";
}
export function hasDefence(id, side) {
    return CARDS[id].opts.some((o) => o.k === defenceKind(side));
}
export function onBoard(q, r) {
    return (
        Math.abs(q) <= RADIUS &&
        Math.abs(r) <= RADIUS &&
        Math.abs(q + r) <= RADIUS
    );
}
export function hk(q, r) {
    return (q + RADIUS) * 9 + (r + RADIUS);
}
export const ALL_HEXES = [];
for (let q = -RADIUS; q <= RADIUS; q++)
    for (let r = -RADIUS; r <= RADIUS; r++)
        if (onBoard(q, r)) ALL_HEXES.push([q, r]);

export function adjacent(a, b) {
    const dq = a[0] - b[0],
        dr = a[1] - b[1];
    return DIRS.some(([x, y]) => x === dq && y === dr);
}
/** Hex distance between two axial hexes. */
export function hexDist(a, b) {
    const dq = a[0] - b[0],
        dr = a[1] - b[1];
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
}
/** A legal setup hex for a dwarf: on the board and at least SETUP_MIN_DIST from the dragon. */
export function setupHexOk(st, q, r) {
    return onBoard(q, r) && hexDist([q, r], st.dragon.pos) >= SETUP_MIN_DIST;
}
/** Positions of every piece: P.d the dragon, P.w[i] dwarf i or null once slain. */
export function layout(st) {
    return {
        d: st.dragon.pos,
        w: st.dwarves.map((x) => (x.alive ? x.pos : null)),
    };
}
export function occupied(P, q, r) {
    if (P.d[0] === q && P.d[1] === r) return true;
    for (const p of P.w) if (p && p[0] === q && p[1] === r) return true;
    return false;
}
/** Hexes a piece at `from` can end on in up to n steps through empty hexes (from itself included). */
export function reach(P, from, n) {
    const seen = new Set([hk(from[0], from[1])]);
    let frontier = [from];
    const out = [[from[0], from[1]]];
    for (let step = 0; step < n; step++) {
        const next = [];
        for (const [q, r] of frontier)
            for (const [dq, dr] of DIRS) {
                const nq = q + dq,
                    nr = r + dr;
                if (
                    !onBoard(nq, nr) ||
                    seen.has(hk(nq, nr)) ||
                    occupied(P, nq, nr)
                )
                    continue;
                seen.add(hk(nq, nr));
                next.push([nq, nr]);
                out.push([nq, nr]);
            }
        frontier = next;
    }
    return out;
}
export function totalWounds(st) {
    return st.dragon.w.reduce((s, x) => s + x, 0);
}
export function actorOf(st) {
    return st.pending ? st.pending.defender : st.turn;
}
/** Both players' seeds in seat order (dragon, dwarves) give the one deal seed. */
export function dealSeed(seedDragon, seedDwarves) {
    return sha256(seedDragon + ":" + seedDwarves);
}

export function initialState(seed) {
    const decks = [];
    const hands = [];
    for (const side of [SIDE_DRAGON, SIDE_DWARVES]) {
        const d = shuffle(cardIds(side), sha256(seed + ":deck:" + side));
        hands.push(d.splice(0, 4));
        decks.push(d);
    }
    return {
        n: 0,
        decks,
        hands,
        dragon: { pos: [0, 0], w: [0, 0, 0, 0], netted: false },
        // "hands": the dragon keeps or exchanges its starting hand; "setup": the dwarves may
        // exchange theirs and take position; then "play"
        phase: "hands",
        redrawn: [false, false], // each side may exchange its starting hand once
        dwarves: DWARVES.map((d) => ({ pos: null, hp: d.hp, alive: true })), // pos is set by the place act
        turn: SIDE_DRAGON,
        actionsUsed: 0,
        actionsMax: 0,
        dragonFirstDone: false,
        furyUsed: false,
        needDiscard: 0,
        pending: null,
        reason: null, // why the game ended, when the rules say so
        winner: -1, // -1 playing, 0 dragon, 1 dwarves
        fx: [],
    };
}

/** Dwarves on the straight line from the dragon in direction dir, nearest first. */
export function rayDwarves(st, dir) {
    const out = [];
    let q = st.dragon.pos[0],
        r = st.dragon.pos[1];
    for (;;) {
        q += DIRS[dir][0];
        r += DIRS[dir][1];
        if (!onBoard(q, r)) break;
        st.dwarves.forEach((d, i) => {
            if (d.alive && d.pos[0] === q && d.pos[1] === r) out.push(i);
        });
    }
    return out;
}
/** Dwarf i is on a straight line from the dragon with no other piece between. */
export function inLine(st, i) {
    const target = st.dwarves[i].pos;
    const P = layout(st);
    for (const [dq, dr] of DIRS) {
        let q = P.d[0] + dq,
            r = P.d[1] + dr;
        while (onBoard(q, r)) {
            if (q === target[0] && r === target[1]) return true;
            if (occupied(P, q, r)) break;
            q += dq;
            r += dr;
        }
    }
    return false;
}
export function dragonDamage(o) {
    return (o.hits || [])
        .filter((h) => h.target === -1)
        .reduce((s, h) => s + h.dmg, 0);
}
/** The canonical key of an action, ignoring hits and alloc (which the rules derive). */
export function keyOf(a) {
    const f = (v) => (v === undefined ? null : v);
    return JSON.stringify([
        f(a.t),
        f(a.card),
        f(a.opt),
        f(a.to),
        f(a.target),
        f(a.dir),
        f(a.moves),
        f(a.dwarves),
    ]);
}

/**
 * Every way to play one card as an action: one entry per option and target.
 * Each entry carries its hits (attacks) so applying it needs no second look.
 */
export function playOptions(st, side, id) {
    const card = CARDS[id];
    const out = [];
    if (card.side !== side) return out;
    const D = st.dragon;
    const P = layout(st);
    card.opts.forEach((opt, oi) => {
        const k = opt.k,
            n = opt.n;
        const add = (fields) =>
            out.push(
                Object.assign({ t: "play", card: id, opt: oi, k, n }, fields),
            );
        switch (k) {
            case "move":
                if (side !== SIDE_DRAGON || D.netted || D.w[3] >= AREAS[3].cap)
                    break;
                for (const to of reach(P, D.pos, n)) add({ to });
                break;
            case "flight":
                if (side !== SIDE_DRAGON || D.netted || D.w[1] >= AREAS[1].cap)
                    break;
                for (const [q, r] of ALL_HEXES)
                    if (!occupied(P, q, r)) add({ to: [q, r] });
                break;
            case "bite":
                if (side !== SIDE_DRAGON) break;
                st.dwarves.forEach((d, i) => {
                    if (d.alive && adjacent(D.pos, d.pos))
                        add({ target: i, hits: [{ target: i, dmg: n }] });
                });
                break;
            case "fire":
                if (side !== SIDE_DRAGON || D.w[2] >= AREAS[2].cap) break;
                for (let dir = 0; dir < 6; dir++) {
                    const hits = rayDwarves(st, dir).map((i) => ({
                        target: i,
                        dmg: n,
                    }));
                    if (hits.length) add({ dir, hits });
                }
                break;
            case "step":
                if (side !== SIDE_DWARVES) break;
                st.dwarves.forEach((d, i) => {
                    if (!d.alive) return;
                    for (const to of reach(P, d.pos, n))
                        add({ moves: [[i, to[0], to[1]]] });
                });
                break;
            case "march": {
                if (side !== SIDE_DWARVES) break;
                const alive = [];
                st.dwarves.forEach((d, i) => {
                    if (d.alive) alive.push(i);
                });
                for (const i of alive) {
                    for (const a of reach(P, st.dwarves[i].pos, n)) {
                        add({ moves: [[i, a[0], a[1]]] });
                        const P2 = { d: P.d, w: P.w.slice() };
                        P2.w[i] = a;
                        for (const j of alive) {
                            if (j === i) continue;
                            for (const b of reach(P2, st.dwarves[j].pos, n))
                                add({
                                    moves: [
                                        [i, a[0], a[1]],
                                        [j, b[0], b[1]],
                                    ],
                                });
                        }
                    }
                }
                break;
            }
            case "strike":
                if (side !== SIDE_DWARVES) break;
                st.dwarves.forEach((d, i) => {
                    if (d.alive && adjacent(D.pos, d.pos))
                        add({ dwarves: [i], hits: [{ target: -1, dmg: n }] });
                });
                break;
            case "rally": {
                if (side !== SIDE_DWARVES) break;
                const adj = [];
                st.dwarves.forEach((d, i) => {
                    if (d.alive && adjacent(D.pos, d.pos)) adj.push(i);
                });
                for (const i of adj)
                    add({ dwarves: [i], hits: [{ target: -1, dmg: 1 }] });
                for (const i of adj)
                    for (const j of adj)
                        if (j > i)
                            add({
                                dwarves: [i, j],
                                hits: [
                                    { target: -1, dmg: 1 },
                                    { target: -1, dmg: 1 },
                                ],
                            });
                break;
            }
            case "crossbow":
                if (
                    side !== SIDE_DWARVES ||
                    !st.dwarves[0].alive ||
                    !inLine(st, 0)
                )
                    break;
                add({ dwarves: [0], hits: [{ target: -1, dmg: n }] });
                break;
            case "net":
                if (side !== SIDE_DWARVES || D.netted || !st.dwarves[2].alive)
                    break;
                add({});
                break;
            default:
                break; // guard and shield are reactions only
        }
    });
    return out;
}

export function combos(arr, k) {
    const out = [];
    const rec = (start, cur) => {
        if (cur.length === k) {
            out.push(cur.slice());
            return;
        }
        for (let i = start; i < arr.length; i++) {
            cur.push(arr[i]);
            rec(i + 1, cur);
            cur.pop();
        }
    };
    rec(0, []);
    return out;
}

/** Every legal action for the side that has to act now (the dragon or dwarves, or the defender). */
export function legalActions(st) {
    if (st.winner !== -1) return [];
    if (st.phase === "hands") return [{ t: "keep" }, { t: "redraw" }];
    if (st.phase === "setup") {
        const hexes = ALL_HEXES.filter(([q, r]) => setupHexOk(st, q, r));
        const out = st.redrawn[SIDE_DWARVES] ? [] : [{ t: "redraw" }];
        for (const a of hexes)
            for (const b of hexes)
                for (const c of hexes) {
                    if (a === b || b === c || a === c) continue;
                    out.push({
                        t: "place",
                        pos: [a.slice(), b.slice(), c.slice()],
                    });
                }
        return out;
    }
    if (st.pending) {
        const P = st.pending;
        const avail = st.hands[P.defender].filter((id) =>
            hasDefence(id, P.defender),
        ).length;
        const out = [];
        const n = P.hits.length;
        for (let mask = 0; mask < 1 << n; mask++) {
            const block = [];
            for (let i = 0; i < n; i++) if (mask & (1 << i)) block.push(i);
            if (block.length <= avail) out.push({ t: "respond", block });
        }
        return out;
    }
    const side = st.turn;
    if (st.needDiscard)
        return combos(st.hands[side], st.needDiscard).map((cards) => ({
            t: "discard",
            cards,
        }));
    if (st.actionsUsed >= st.actionsMax) return [];
    const out = [];
    if (st.decks[side].length) out.push({ t: "draw" });
    if (
        side === SIDE_DRAGON &&
        st.dragon.netted &&
        st.actionsUsed === 0 &&
        st.actionsMax === 2
    )
        out.push({ t: "breakfree" });
    if (side === SIDE_DWARVES && canFury(st)) out.push({ t: "fury" });
    for (const id of st.hands[side])
        for (const o of playOptions(st, side, id)) out.push(o);
    return out;
}
export function canFury(st) {
    const W = st.dwarves[1];
    return (
        !st.furyUsed && W.alive && W.hp > 1 && st.actionsUsed < st.actionsMax
    );
}

/** Applies hits. blocked lists the hit indices that were blocked; alloc gives the area for each dragon wound point. */
export function resolveHits(st, hits, blocked, alloc) {
    let idx = 0;
    hits.forEach((h, i) => {
        if (blocked.indexOf(i) !== -1) {
            st.fx.push({ t: "block", target: h.target });
            return;
        }
        if (h.target === -1) {
            for (let p = 0; p < h.dmg; p++, idx++) {
                if (totalWounds(st) >= WOUNDS) break;
                const w = st.dragon.w;
                if (w[0] < AREAS[0].cap) {
                    w[0]++;
                    st.fx.push({ t: "wound", area: 0 });
                    continue;
                }
                let a = alloc[idx];
                if (!(a >= 1 && a <= 3) || w[a] >= AREAS[a].cap)
                    a = [1, 2, 3].find((x) => w[x] < AREAS[x].cap);
                if (a === undefined) break;
                w[a]++;
                st.fx.push({ t: "wound", area: a });
            }
        } else {
            const d = st.dwarves[h.target];
            if (!d.alive) return;
            d.hp = Math.max(0, d.hp - h.dmg);
            st.fx.push({ t: "hit", target: h.target, dmg: h.dmg });
            if (d.hp === 0) {
                d.alive = false;
                st.fx.push({ t: "dead", target: h.target });
            }
        }
    });
}
/** What hits would do, without changing `st`: the wounds each dragon area gains and the health each dwarf loses. */
export function hitPreview(st, hits, blocked = [], alloc = []) {
    const after = { dragon: { w: st.dragon.w.slice() }, dwarves: st.dwarves.map((d) => ({ ...d })), fx: [] };
    resolveHits(after, hits, blocked, alloc);
    return {
        areas: after.dragon.w.map((w, a) => w - st.dragon.w[a]),
        dwarves: after.dwarves.map((d, i) => st.dwarves[i].hp - d.hp),
    };
}
/** `k` is the attack's kind (e.g. "fire"); `by` lists the dwarf behind each hit of a dwarf attack. */
export function startAttack(st, side, hits, alloc, k, by = []) {
    const defender = 1 - side;
    const avail = st.hands[defender].filter((id) =>
        hasDefence(id, defender),
    ).length;
    if (hits.length && avail > 0)
        st.pending = {
            attacker: side,
            defender,
            k,
            by,
            hits: hits.map((h) => ({ target: h.target, dmg: h.dmg })),
            alloc,
        };
    else resolveHits(st, hits, [], alloc);
}

export function doDraw(st, side) {
    if (
        st.pending ||
        st.needDiscard ||
        st.actionsUsed >= st.actionsMax ||
        st.decks[side].length === 0
    )
        return false;
    const k = Math.min(2, st.decks[side].length);
    for (let i = 0; i < k; i++) st.hands[side].push(st.decks[side].shift());
    st.actionsUsed++;
    if (st.hands[side].length > HAND_MAX)
        st.needDiscard = st.hands[side].length - HAND_MAX;
    st.fx.push({ t: "draw", side, k });
    return true;
}
export function doDiscard(st, side, cards) {
    if (
        !st.needDiscard ||
        side !== st.turn ||
        !Array.isArray(cards) ||
        cards.length !== st.needDiscard
    )
        return false;
    const hand = st.hands[side];
    const set = new Set(cards);
    if (set.size !== cards.length || !cards.every((id) => hand.includes(id)))
        return false;
    st.hands[side] = hand.filter((id) => !set.has(id));
    st.needDiscard = 0;
    return true;
}
export function doRespond(st, side, block) {
    const P = st.pending;
    if (!P || side !== P.defender || !Array.isArray(block)) return false;
    const seen = new Set();
    for (const i of block) {
        if (!Number.isInteger(i) || i < 0 || i >= P.hits.length || seen.has(i))
            return false;
        seen.add(i);
    }
    if (block.length > st.hands[side].filter((id) => hasDefence(id, side)).length) return false;
    const used = blockCards(st.hands[side], side, block.length);
    st.hands[side] = st.hands[side].filter((id) => used.indexOf(id) === -1);
    st.pending = null;
    resolveHits(st, P.hits, block.slice(), P.alloc);
    return true;
}
export function doBreakfree(st, side) {
    if (
        side !== SIDE_DRAGON ||
        st.pending ||
        st.needDiscard ||
        !st.dragon.netted ||
        st.actionsUsed !== 0 ||
        st.actionsMax !== 2
    )
        return false;
    st.dragon.netted = false;
    st.actionsUsed = st.actionsMax;
    st.fx.push({ t: "free" });
    return true;
}
export function doFury(st, side) {
    if (
        side !== SIDE_DWARVES ||
        st.pending ||
        st.needDiscard ||
        !canFury(st) ||
        st.dwarves[1].hp <= 1
    )
        return false;
    st.furyUsed = true;
    st.dwarves[1].hp -= 1;
    st.actionsMax = 3;
    st.fx.push({ t: "fury" });
    return true;
}
export function doPlay(st, side, act) {
    if (st.pending || st.needDiscard || st.actionsUsed >= st.actionsMax)
        return false;
    if (
        !Number.isInteger(act.card) ||
        !Number.isInteger(act.opt) ||
        !st.hands[side].includes(act.card)
    )
        return false;
    const want = keyOf(act);
    const o = playOptions(st, side, act.card).find((x) => keyOf(x) === want);
    if (!o) return false;
    const need = dragonDamage(o);
    let alloc = [];
    if (need) {
        if (
            !Array.isArray(act.alloc) ||
            act.alloc.length !== need ||
            !act.alloc.every((a) => a === 1 || a === 2 || a === 3)
        )
            return false;
        alloc = act.alloc.slice();
    }
    st.hands[side] = st.hands[side].filter((x) => x !== act.card); // played cards leave the game
    st.actionsUsed++;
    if (o.k === "move" || o.k === "flight") {
        st.dragon.pos = o.to.slice();
        st.fx.push({ t: "dragon", to: o.to.slice(), fly: o.k === "flight" });
    } else if (o.k === "step" || o.k === "march") {
        for (const [i, q, r] of o.moves) st.dwarves[i].pos = [q, r];
        st.fx.push({ t: "dwarves" });
    } else if (o.k === "net") {
        st.dragon.netted = true;
        st.fx.push({ t: "net" });
    } else {
        if (o.k === "fire") st.fx.push({ t: "fire", dir: o.dir });
        // who attacks whom, for the board's animations
        st.fx.push({
            t: "attack",
            k: o.k,
            by: o.dwarves ? o.dwarves.slice() : [],
            targets: o.hits.map((h) => h.target),
        });
        startAttack(st, side, o.hits, alloc, o.k, o.dwarves ? o.dwarves.slice() : []);
    }
    return true;
}

/**
 * The advanced rule of the original: before play begins, each side may exchange its whole
 * starting hand once. The hand goes back into the deck, which is shuffled, and four new cards
 * are drawn. The dragon decides first ("hands" phase), the dwarves before they take position.
 */
export function doRedraw(st, side) {
    const dragonDecides = st.phase === "hands" && side === SIDE_DRAGON;
    const dwarvesDecide = st.phase === "setup" && side === SIDE_DWARVES;
    if (!(dragonDecides || dwarvesDecide) || st.redrawn[side]) return false;
    // the deck's order is as secret as the deal, so it seeds the new shuffle
    const pool = st.hands[side].concat(st.decks[side]);
    const cards = shuffle(pool, sha256("redraw:" + side + ":" + pool.join(",")));
    st.hands[side] = cards.splice(0, 4);
    st.decks[side] = cards;
    st.redrawn[side] = true;
    st.fx.push({ t: "redraw", side });
    if (dragonDecides) startSetup(st);
    return true;
}
/** The dragon keeps its starting hand. */
export function doKeep(st, side) {
    if (st.phase !== "hands" || side !== SIDE_DRAGON) return false;
    startSetup(st);
    return true;
}
function startSetup(st) {
    st.phase = "setup";
    st.turn = SIDE_DWARVES;
}

/** Setup: the dwarves take position (Archer, Warden, Netter) on three different legal hexes, then the dragon's first turn starts. */
export function doPlace(st, side, pos) {
    if (
        st.phase !== "setup" ||
        side !== SIDE_DWARVES ||
        !Array.isArray(pos) ||
        pos.length !== st.dwarves.length
    )
        return false;
    const seen = new Set();
    for (const p of pos) {
        if (
            !Array.isArray(p) ||
            p.length !== 2 ||
            !Number.isInteger(p[0]) ||
            !Number.isInteger(p[1])
        )
            return false;
        if (!setupHexOk(st, p[0], p[1])) return false;
        const k = hk(p[0], p[1]);
        if (seen.has(k)) return false;
        seen.add(k);
    }
    st.dwarves.forEach((d, i) => {
        d.pos = [pos[i][0], pos[i][1]];
    });
    st.phase = "play";
    st.turn = SIDE_DRAGON;
    st.actionsUsed = 0;
    st.actionsMax = 1; // the dragon's very first turn has one action
    st.fx.push({ t: "setup" });
    return true;
}
export function checkWin(st) {
    if (st.winner !== -1) return;
    if (totalWounds(st) >= WOUNDS) st.winner = SIDE_DWARVES;
    else if (st.dwarves.every((d) => !d.alive)) st.winner = SIDE_DRAGON;
    else if (
        // the dwarves' last card still resolves: an attack waiting for blocks may yet kill the dragon
        !st.pending &&
        st.decks[SIDE_DWARVES].length + st.hands[SIDE_DWARVES].length === 0
    ) {
        st.winner = SIDE_DRAGON;
        st.reason = "time";
    }
}

/** What playing card `id` as a defence gives up: the value of its best other option. */
const SPARE_COST = { move: 1, step: 1, flight: 2, march: 2, bite: 2, strike: 2, rally: 2, crossbow: 2, fire: 3, net: 3 };
function spareCost(id, side) {
    const kind = defenceKind(side);
    let cost = 0;
    for (const o of CARDS[id].opts) if (o.k !== kind) cost = Math.max(cost, (SPARE_COST[o.k] || 1) * 10 + o.n);
    return cost;
}
/** The defence cards that blocking `n` hits spends: plain defence cards first, then those whose other option is worth least. */
export function blockCards(hand, side, n) {
    return hand
        .filter((id) => hasDefence(id, side))
        .sort((a, b) => spareCost(a, side) - spareCost(b, side))
        .slice(0, n);
}
export function hasRealAction(st) {
    const side = st.turn;
    if (st.decks[side].length) return true;
    if (
        side === SIDE_DRAGON &&
        st.dragon.netted &&
        st.actionsUsed === 0 &&
        st.actionsMax === 2
    )
        return true;
    for (const id of st.hands[side])
        if (playOptions(st, side, id).length) return true;
    return false;
}
/**
 * Ends turns that are used up or have nothing legal to do. The dragon passes when it has
 * nothing to do. The dwarves are on a clock: a dwarf turn with no legal action means the
 * dwarves ran out of time, and the dragon wins at once. So a game never ends in a draw.
 */
export function advance(st) {
    for (let guard = 0; guard < 6; guard++) {
        if (
            st.winner !== -1 ||
            st.pending ||
            st.needDiscard ||
            st.phase !== "play"
        )
            return;
        const side = st.turn;
        if (st.actionsUsed < st.actionsMax && hasRealAction(st)) return;
        if (side === SIDE_DWARVES && st.actionsUsed < st.actionsMax) {
            st.winner = SIDE_DRAGON;
            st.reason = "time";
            return;
        }
        if (side === SIDE_DRAGON) st.dragonFirstDone = true;
        st.turn = 1 - side;
        st.actionsUsed = 0;
        st.actionsMax =
            st.turn === SIDE_DRAGON ? (st.dragonFirstDone ? 2 : 1) : 2;
        st.fx.push({ t: "turn", side: st.turn });
    }
}
/** The state after `act` by the side that must act now, or null when the act is not legal. */
export function applyAct(st0, act) {
    if (!st0 || st0.winner !== -1 || !act || typeof act !== "object")
        return null;
    const setupActs = { hands: ["keep", "redraw"], setup: ["place", "redraw"] }[st0.phase];
    if (setupActs && !setupActs.includes(act.t)) return null;
    const side = actorOf(st0);
    const st = JSON.parse(JSON.stringify(st0));
    st.fx = [];
    let ok = false;
    switch (act.t) {
        case "draw":
            ok = doDraw(st, side);
            break;
        case "discard":
            ok = doDiscard(st, side, act.cards);
            break;
        case "respond":
            ok = doRespond(st, side, act.block);
            break;
        case "breakfree":
            ok = doBreakfree(st, side);
            break;
        case "fury":
            ok = doFury(st, side);
            break;
        case "play":
            ok = doPlay(st, side, act);
            break;
        case "place":
            ok = doPlace(st, side, act.pos);
            break;
        case "keep":
            ok = doKeep(st, side);
            break;
        case "redraw":
            ok = doRedraw(st, side);
            break;
    }
    if (!ok) return null;
    st.n = st0.n + 1;
    checkWin(st);
    advance(st);
    return st;
}
/** How many dragon wound points an attack needs an area for, and which of them are a real choice. */
export function woundPlan(st, o) {
    const total = dragonDamage(o);
    if (!total) return null;
    const armorLeft = Math.min(AREAS[0].cap - st.dragon.w[0], total);
    return { total, armorLeft, choose: total > armorLeft };
}

/**
 * The wound areas for a play's dragon damage, with every wound past the armour in an area
 * that still has room once the earlier wounds are counted. A wound whose wanted area is
 * full (or not given) goes to the first area with room, in the order Flight, Fire, Move.
 */
export function fitAlloc(st, plan, wanted = []) {
    const filled = st.dragon.w.slice();
    const alloc = Array(plan.total).fill(1);
    for (let k = plan.armorLeft; k < plan.total; k++) {
        const free = (a) => a >= 1 && a <= 3 && filled[a] < AREAS[a].cap;
        const a = free(wanted[k]) ? wanted[k] : [1, 2, 3].find(free);
        if (a === undefined) break;
        alloc[k] = a;
        filled[a]++;
    }
    return alloc;
}

/** The move event body for a play option; alloc gives the area for each dragon wound point. */
export function wireAct(o, alloc) {
    const a = { t: "play", card: o.card, opt: o.opt };
    for (const k of ["to", "target", "dir", "moves", "dwarves"])
        if (o[k] !== undefined) a[k] = o[k];
    if (dragonDamage(o) > 0)
        a.alloc =
            alloc && alloc.length === dragonDamage(o)
                ? alloc.slice()
                : Array(dragonDamage(o)).fill(1);
    return a;
}

// The computer player of practice games. It plays to help people learn the rules, so it
// never looks at hidden cards: before it thinks, the opponent's hand and both decks are
// shuffled away into an arrangement that depends only on what a player at the table could
// work out (which cards are still unplayed, and how many each hand holds).
//
// It tries each legal action, plays out the rest of its turn from the most promising ones
// (an attack branches into "blocked" and "lands", weighted by the odds) and scores where
// each line ends. The score counts what has happened (wounds, health, cards) and a rough
// idea of what each side could do next turn. DIFFICULTY.md says how each strength should
// feel; SETTINGS below is what makes them differ.

import {
    SIDE_DRAGON,
    SIDE_DWARVES,
    ALL_HEXES,
    AREAS,
    CARDS,
    DIRS,
    DWARVES,
    HAND_MAX,
    advance,
    checkWin,
    defenceKind,
    doBreakfree,
    doDiscard,
    doDraw,
    doFury,
    doKeep,
    doPlace,
    doRespond,
    hasDefence,
    hexDist,
    hk,
    inLine,
    legalActions,
    onBoard,
    resolveHits,
    actorOf,
    setupHexOk,
    woundPlan,
    wireAct,
} from "./rules.js";

export const LEVELS = ["easy", "medium", "hard"];

/* ---- settings per strength and side --------------------------------------------------- */

/**
 * What the computer cares about. Every weight counts in the dwarves' favour; the dragon
 * wants the opposite of the total.
 */
const WEIGHTS = {
    wound: 12, // each wound on the dragon
    flightGone: 6, // the dragon can no longer fly
    fireGone: 6, // ... or breathe fire
    moveGone: 6, // ... or walk
    health: 3, // each point of dwarf health
    death: 15, // each slain dwarf
    focus: 0.5, // health lost, squared per dwarf: damage piled on one dwarf costs the dwarves more
    net: 6, // the dragon is netted
    netClose: 2, // ... with each dwarf next to it
    dwarfCard: 1.2, // the dwarves' cards are their time
    dragonCard: 0.5,
    dwarfHand: 1, // the worth of the cards in hand
    dragonHand: 1,
    dwarfBlock: 2, // each block kept (the second counts half)
    dragonBlock: 2,
    near: 0.6, // each step a dwarf stands closer to the dragon
    caution: 1.5, // ... and, for a badly hurt dwarf, farther from it
    adjacent: 2, // each dwarf next to the dragon
    archer: 1.5, // the Archer has a clear shot
    dragonThreat: 3, // health the dragon may take next turn
    dwarfThreat: 6, // wounds the dwarves may give next turn
    fury: 3, // the Warden's fury is still unused
};

/**
 * How each strength plays, the dragon's and the dwarves' side apart: the game favours them
 * differently, so the same strength needs different settings.
 *
 * - noise: random points added to each choice, so near-equal choices vary.
 * - slip: the chance of taking the second-best choice instead.
 * - miss: the chance of overlooking the attacks it has at one action, and doing something else.
 * - weak: swings small: of the attacks it sees, it takes the one that does the least.
 * - shield: the chance that it bothers to block an attack.
 * - beam: how many first actions get the rest of the turn played out (0: none).
 * - probe: expects a block to use up the defender's card, so a weak attack can draw it out.
 * - threats / setup: how much it weighs what the opponent / itself could do next turn.
 * - redrawBelow: exchanges a starting hand weaker than this share of an average one.
 * - areas: the order it fills the dragon's wound rows in (1 flight, 2 fire, 3 move).
 * - weights: what differs from WEIGHTS above.
 */
const EASY = { noise: 10, slip: 0.2, miss: 0, weak: false, shield: 1, beam: 0, probe: false, threats: 0, setup: 0, redrawBelow: 0, areas: [2, 1, 3] };
const MEDIUM = { noise: 3, slip: 0.05, miss: 0, weak: false, shield: 1, beam: 6, probe: false, threats: 0.3, setup: 0.5, redrawBelow: 0.6, areas: [2, 1, 3] };
const HARD = { noise: 0.8, slip: 0, miss: 0, weak: false, shield: 1, beam: 10, probe: true, threats: 1, setup: 1, redrawBelow: 0.8, areas: [1, 2, 3] };

const tune = (base, changes, weights) => ({ ...base, ...changes, weights: { ...WEIGHTS, ...weights } });

/** [the dragon's settings, the dwarves' settings] per strength. */
export const SETTINGS = {
    easy: [
        // comes to the dwarves and stays there, with no eye on the clock, and lets some attacks through
        tune(EASY, { noise: 14, miss: 0.15, shield: 0.7 }, { adjacent: -4.8, near: -1, dwarfCard: 0, dragonThreat: 0.5 }),
        // clumsy: crowds the dragon, seldom raises a shield and sometimes overlooks an attack
        tune(EASY, { noise: 2, miss: 0.45, shield: 0.15, threats: 0.3 }, { adjacent: 8, dwarfBlock: 8, dragonThreat: -1 }),
    ],
    medium: [
        // goes right up to a dwarf or keeps its distance, and holds on to its Guard cards
        tune(MEDIUM, {}, { adjacent: -2.8, near: 0.6, dwarfCard: 0.3, dragonBlock: 5 }),
        // reckless: its own dwarves' health and the dragon's next turn hardly count, and it lets some attacks through
        tune(MEDIUM, { noise: 5, shield: 0.73, threats: 0 }, { health: 0, death: 0, focus: 0, caution: 0 }),
    ],
    hard: [
        // picks fights when it pays: a dragon that only runs away is no challenge to good dwarves
        tune(HARD, {}, { adjacent: -2, near: -0.35, dwarfCard: 0.25 }),
        // chooses a little loosely and lets the odd attack through, so that a skilled dragon wins about half
        tune(HARD, { noise: 9, shield: 0.9 }, {}),
    ],
};

/** How many positions the computer may score while choosing one action. */
const WORK_LIMIT = 4000;
const PAUSE_EVERY = 48; // positions scored between two chances to let the page draw

/* ---- what a player may know ----------------------------------------------------------- */

/** A copy of the state the rules can change, much cheaper than the JSON round trip. */
function copy(st) {
    return {
        ...st,
        decks: [st.decks[0].slice(), st.decks[1].slice()],
        hands: [st.hands[0].slice(), st.hands[1].slice()],
        dragon: { pos: st.dragon.pos, w: st.dragon.w.slice(), netted: st.dragon.netted },
        dwarves: st.dwarves.map((d) => ({ pos: d.pos, hp: d.hp, alive: d.alive })),
        redrawn: st.redrawn.slice(),
        fx: [],
    };
}

/**
 * The state as `side` may know it: its own hand, and every other hidden card (the other
 * hand and both decks) put back in card order. Nothing the computer does can depend on
 * where those cards really are.
 */
export function conceal(st, side) {
    const out = copy(st);
    const other = 1 - side;
    const unseen = st.hands[other].concat(st.decks[other]).sort((a, b) => a - b);
    // spread the stand-in hand over the whole pool, so it looks like any other hand
    const hand = [];
    const n = st.hands[other].length;
    for (let i = 0; i < n; i++) hand.push(unseen[Math.floor(((i + 0.5) * unseen.length) / n)]);
    out.hands[other] = hand;
    out.decks[other] = unseen.filter((id) => !hand.includes(id));
    out.decks[side].sort((a, b) => a - b);
    return out;
}

/** The chance that a hand of `n` cards out of `pool` cards holds at least one of `wanted`. */
function chanceOfAny(wanted, n, pool) {
    if (!wanted || !n) return 0;
    let none = 1;
    for (let i = 0; i < n; i++) none *= Math.max(0, pool - wanted - i) / (pool - i);
    return 1 - none;
}

/** The chances that a hand of `n` cards out of `pool` holds at least 1, 2, ..., `most` of `wanted`. */
function chancesOfEach(wanted, n, pool, most) {
    const chances = [];
    // P(exactly j), starting at j = 0
    let exact = 1 - chanceOfAny(wanted, n, pool);
    let below = 0;
    for (let j = 0; j < most; j++) {
        below += exact;
        chances.push(Math.max(0, 1 - below));
        const left = pool - wanted - n + j + 1;
        exact = left > 0 ? (exact * (wanted - j) * (n - j)) / ((j + 1) * left) : Math.max(0, 1 - below);
    }
    return chances;
}

/* ---- cards ------------------------------------------------------------------------------ */

const KINDS = ["move", "flight", "bite", "fire", "guard", "step", "march", "strike", "rally", "crossbow", "net", "shield"];
const [MOVE, FLIGHT, BITE, FIRE, , STEP, MARCH, STRIKE, RALLY, CROSSBOW, NET] = KINDS.keys();
/** For each card, the kinds it carries as bits (by index in KINDS). */
const CARD_KINDS = CARDS.map((c) => c.opts.reduce((bits, o) => bits | (1 << KINDS.indexOf(o.k)), 0));
const DWARF_ATTACKS = (1 << STRIKE) | (1 << RALLY) | (1 << CROSSBOW);
/** Equal cards share a number: playing either gives the same result. */
const specs = [];
const CARD_SPECS = CARDS.map((c) => {
    const spec = c.side + c.opts.map((o) => o.k + o.n).join();
    if (!specs.includes(spec)) specs.push(spec);
    return specs.indexOf(spec);
});
const OPTION_WORTH = { flight: 0.9, march: 0.7, net: 1.6, guard: 0.2, shield: 0.2 };
/** The worth of the options that come in several values, by value. */
const VALUE_WORTH = {
    move: [0, 0.4, 0.5],
    step: [0, 0.4, 0.5],
    bite: [0, 1, 1.4, 2],
    fire: [0, 1, 1.6],
    strike: [0, 1, 1.6],
    rally: [0, 1.5],
    crossbow: [0, 1],
};

/** The average value of the cards of a kind. */
function averageValue(kind) {
    const options = CARDS.flatMap((c) => c.opts).filter((o) => o.k === kind);
    return options.reduce((sum, o) => sum + o.n, 0) / options.length;
}
const BITE_DAMAGE = averageValue("bite");
const FIRE_DAMAGE = averageValue("fire");
const STRIKE_DAMAGE = averageValue("strike");

/** How useful a card is to hold, by its best option that can still be used. */
function cardWorth(st, id) {
    const D = st.dragon;
    let best = 0;
    for (const o of CARDS[id].opts) {
        if (o.k === "crossbow" && !st.dwarves[0].alive) continue;
        if (o.k === "net" && !st.dwarves[2].alive) continue;
        if (o.k === "fire" && D.w[2] >= AREAS[2].cap) continue;
        if (o.k === "move" && D.w[3] >= AREAS[3].cap) continue;
        let worth = VALUE_WORTH[o.k] ? VALUE_WORTH[o.k][o.n] : OPTION_WORTH[o.k];
        // one more wound and flight cards are waste paper: spend them first
        if (o.k === "flight") worth = D.w[1] >= AREAS[1].cap ? 0 : D.w[1] ? 0.3 : worth;
        best = Math.max(best, worth);
    }
    return best;
}

/**
 * The worth of a hand's six best cards (the rest must be thrown away) and the blocks in it.
 * The last `blind` cards of the hand are unknown to the computer (the other side's hand,
 * or cards it would only see after drawing) and count at the average of the unseen cards.
 */
function judgeHand(st, side, blind) {
    const hand = st.hands[side];
    const known = hand.length - blind;
    const worths = [];
    let blocks = 0;
    for (let i = 0; i < known; i++) {
        worths.push(cardWorth(st, hand[i]));
        if (hasDefence(hand[i], side)) blocks++;
    }
    if (blind) {
        const deck = st.decks[side];
        const pool = blind + deck.length;
        let worth = 0;
        let defences = 0;
        for (let i = known; i < known + pool; i++) {
            const id = i < hand.length ? hand[i] : deck[i - hand.length];
            worth += cardWorth(st, id);
            if (hasDefence(id, side)) defences++;
        }
        for (let i = 0; i < blind; i++) worths.push(worth / pool);
        blocks += (blind * defences) / pool;
    }
    if (worths.length > HAND_MAX) worths.sort((a, b) => b - a).length = HAND_MAX;
    return { worth: worths.reduce((sum, w) => sum + w, 0), blocks: Math.min(blocks, 1) + 0.5 * Math.min(Math.max(blocks - 1, 0), 2) };
}

/**
 * For each kind, the chance that `side` holds it: certain for the computer's own cards,
 * worked out from the unseen cards for the other hand.
 */
function holdings(st, side, hidden) {
    const hand = st.hands[side];
    const chances = Array(KINDS.length).fill(0);
    if (!hidden) {
        for (const id of hand) for (let k = 0; k < KINDS.length; k++) if (CARD_KINDS[id] & (1 << k)) chances[k] = 1;
        return chances;
    }
    const pool = hand.length + st.decks[side].length;
    const counts = Array(KINDS.length).fill(0);
    for (const cards of [hand, st.decks[side]])
        for (const id of cards) for (let k = 0; k < KINDS.length; k++) if (CARD_KINDS[id] & (1 << k)) counts[k]++;
    for (let k = 0; k < KINDS.length; k++) chances[k] = chanceOfAny(counts[k], hand.length, pool);
    return chances;
}

/* ---- what each side could do next turn -------------------------------------------------- */

/** For every hex (by hk) the hexes on each straight line out of it, nearest first. */
const RAYS = [];
for (const [q, r] of ALL_HEXES)
    RAYS[hk(q, r)] = DIRS.map(([dq, dr]) => {
        const ray = [];
        for (let i = 1; onBoard(q + i * dq, r + i * dr); i++) ray.push(hk(q + i * dq, r + i * dr));
        return ray;
    });

/** The most dwarves one breath of fire from `from` would burn; `held` has 1 at each dwarf's hex. */
function mostInLine(from, held) {
    let most = 0;
    for (const ray of RAYS[from]) {
        let count = 0;
        for (const key of ray) count += held[key];
        if (count > most) most = count;
    }
    return most;
}

const held = new Uint8Array(45);

/** Health the dragon may take from the dwarves on its next turn: biting, or burning a line. */
function dragonThreat(st, has) {
    const D = st.dragon;
    const walk = !D.netted && D.w[3] < AREAS[3].cap ? has[MOVE] : 0;
    const fly = !D.netted && D.w[1] < AREAS[1].cap ? has[FLIGHT] : 0;
    let adjacent = 0;
    let weak = false;
    for (const d of st.dwarves) {
        if (!d.alive) continue;
        held[hk(d.pos[0], d.pos[1])] = 1;
        const distance = hexDist(d.pos, D.pos);
        if (distance === 1) adjacent++;
        if (d.hp <= 2 && (distance === 1 || walk || fly)) weak = true;
    }
    const reach = Math.max(walk, fly);
    let threat = has[BITE] * BITE_DAMAGE * (adjacent ? 1 : reach);
    if (weak) threat += has[BITE] * 2;
    if (has[FIRE] && D.w[2] < AREAS[2].cap) {
        const here = mostInLine(hk(D.pos[0], D.pos[1]), held);
        let walking = here;
        let flying = here;
        if (walk || fly)
            for (const [q, r] of ALL_HEXES) {
                if (held[hk(q, r)]) continue;
                const count = mostInLine(hk(q, r), held);
                if (count > flying) flying = count;
                if (count > walking && hexDist([q, r], D.pos) <= 2) walking = count;
            }
        const lined = here + walk * (walking - here) + fly * Math.max(0, flying - here - walk * (walking - here));
        // two or three burning at once is what the dragon waits for
        threat += has[FIRE] * FIRE_DAMAGE * (lined + Math.max(0, lined - 1));
    }
    for (const d of st.dwarves) if (d.alive) held[hk(d.pos[0], d.pos[1])] = 0;
    return threat;
}

/** Wounds the dwarves may give on their next turn: a step closer, then a strike, a volley or a bolt. */
function dwarfThreat(st, has) {
    const walk = Math.max(has[STEP], has[MARCH]);
    let adjacent = 0;
    let close = 0;
    for (const d of st.dwarves) {
        if (!d.alive) continue;
        const distance = hexDist(d.pos, st.dragon.pos);
        if (distance === 1) adjacent++;
        else if (distance === 2) close++;
    }
    const reaching = Math.min(2, adjacent + walk * close);
    let threat = has[STRIKE] * STRIKE_DAMAGE * Math.min(1, reaching) + has[RALLY] * reaching;
    if (has[CROSSBOW] && st.dwarves[0].alive) threat += has[CROSSBOW] * (inLine(st, 0) ? 1 : 0.6 * walk);
    if (has[NET] && st.dwarves[2].alive && !st.dragon.netted) threat += has[NET];
    return threat;
}

/* ---- scoring a position ----------------------------------------------------------------- */

const WIN = 10000;

/**
 * How good a position is for `side` under settings `s`. The last `blind` cards of its own
 * hand were just drawn and are judged unseen, as the other hand always is.
 */
function evaluate(st, side, s, blind) {
    if (st.winner !== -1) return st.winner === side ? WIN : -WIN;
    const w = s.weights;
    const D = st.dragon;
    let v = w.wound * (D.w[0] + D.w[1] + D.w[2] + D.w[3]);
    if (D.w[1] >= AREAS[1].cap) v += w.flightGone;
    if (D.w[2] >= AREAS[2].cap) v += w.fireGone;
    if (D.w[3] >= AREAS[3].cap) v += w.moveGone;
    if (D.netted) v += w.net;
    for (let i = 0; i < st.dwarves.length; i++) {
        const d = st.dwarves[i];
        const lost = DWARVES[i].hp - d.hp;
        v -= w.focus * lost * lost;
        if (!d.alive) {
            v -= w.death;
            continue;
        }
        v += w.health * d.hp;
        if (!d.pos) continue;
        const distance = hexDist(d.pos, D.pos);
        if (distance === 1) {
            v += w.adjacent;
            if (D.netted) v += w.netClose;
        }
        if (d.hp <= 2) v += w.caution * Math.min(distance, 3);
        else v -= w.near * distance;
    }
    if (st.phase === "play" && st.dwarves[0].alive && inLine(st, 0)) v += w.archer;
    if (!st.furyUsed) v += w.fury;

    const dwarfCards = st.decks[SIDE_DWARVES].length + Math.min(HAND_MAX, st.hands[SIDE_DWARVES].length);
    const dragonCards = st.decks[SIDE_DRAGON].length + Math.min(HAND_MAX, st.hands[SIDE_DRAGON].length);
    v += w.dwarfCard * dwarfCards - w.dragonCard * dragonCards;

    const dwarfHidden = side !== SIDE_DWARVES;
    const dwarfHand = judgeHand(st, SIDE_DWARVES, dwarfHidden ? st.hands[SIDE_DWARVES].length : blind);
    const dragonHand = judgeHand(st, SIDE_DRAGON, dwarfHidden ? blind : st.hands[SIDE_DRAGON].length);
    v += w.dwarfHand * dwarfHand.worth + w.dwarfBlock * dwarfHand.blocks;
    v -= w.dragonHand * dragonHand.worth + w.dragonBlock * dragonHand.blocks;

    const dragonScale = dwarfHidden ? s.setup : s.threats;
    if (dragonScale && st.phase === "play") v -= dragonScale * w.dragonThreat * dragonThreat(st, holdings(st, SIDE_DRAGON, !dwarfHidden));
    const dwarfScale = dwarfHidden ? s.threats : s.setup;
    if (dwarfScale && st.phase === "play") v += dwarfScale * w.dwarfThreat * dwarfThreat(st, holdings(st, SIDE_DWARVES, dwarfHidden));

    return side === SIDE_DWARVES ? v : -v;
}

/* ---- trying actions --------------------------------------------------------------------- */

/** Wound areas for a dwarf attack: armour takes what it can, then the rows in `areas` order. */
function allocate(st, option, areas) {
    const plan = woundPlan(st, option);
    if (!plan) return [];
    const w = st.dragon.w.slice();
    const alloc = [];
    for (let i = 0; i < plan.total; i++) {
        if (i < plan.armorLeft) {
            alloc.push(1); // armour takes this point, the area is not used
            continue;
        }
        const area = areas.find((a) => w[a] < AREAS[a].cap) || 1;
        w[area]++;
        alloc.push(area);
    }
    return alloc;
}

function settle(st) {
    checkWin(st);
    advance(st);
    return st;
}

/** Moves one unseen block card out of a concealed hand, as a blocked hit would. */
function spendBlock(st, side) {
    const kind = defenceKind(side);
    const isBlock = (id) => CARDS[id].opts.some((o) => o.k === kind);
    const hand = st.hands[side];
    const index = hand.findIndex(isBlock);
    if (index !== -1) {
        hand.splice(index, 1);
        return;
    }
    const inDeck = st.decks[side].findIndex(isBlock);
    if (inDeck === -1) return;
    st.decks[side][inDeck] = hand.pop();
}

/** The blocked and unblocked ways an attack can turn out, as [chance, state] pairs. */
function attackOutcomes(st, a, side, s) {
    const next = copy(st);
    next.hands[side] = next.hands[side].filter((id) => id !== a.card);
    next.actionsUsed++;
    const defender = 1 - side;
    const kind = defenceKind(defender);
    const unseen = st.hands[defender].concat(st.decks[defender]);
    const defences = unseen.reduce((count, id) => count + (hasDefence(id, defender) ? 1 : 0), 0);
    const chances = chancesOfEach(defences, st.hands[defender].length, unseen.length, a.hits.length);
    const alloc = a.hits.some((h) => h.target === -1) ? allocate(st, a, s.areas) : [];
    // the defender blocks what hurts most: hits that would kill, then the biggest
    const harm = (i) => {
        const h = a.hits[i];
        return h.target !== -1 && h.dmg >= st.dwarves[h.target].hp ? 10 + h.dmg : h.dmg;
    };
    const order = a.hits.map((h, i) => i).sort((x, y) => harm(y) - harm(x));
    const out = [];
    for (let blocked = 0; blocked <= a.hits.length; blocked++) {
        // people do not block every time, and less often a small hit
        const willing = (n) => (n ? chances[n - 1] * (a.hits[order[0]].dmg > 1 || kind === "shield" ? 0.85 : 0.7) : 1);
        const chance = willing(blocked) - (blocked < a.hits.length ? willing(blocked + 1) : 0);
        if (chance < 0.02) continue;
        const state = blocked === a.hits.length ? next : copy(next);
        if (s.probe) for (let i = 0; i < blocked; i++) spendBlock(state, defender);
        resolveHits(state, a.hits, order.slice(0, blocked), alloc);
        out.push([chance, settle(state)]);
    }
    return out;
}

/** The ways action `a` can turn out, as [chance, state] pairs. */
function outcomes(st, a, side, s) {
    if (a.t === "play" && a.hits && a.hits.length) return attackOutcomes(st, a, side, s);
    const next = copy(st);
    if (a.t === "play") {
        // moves and the net, without the rules' replay of every option to check them
        next.hands[side] = next.hands[side].filter((id) => id !== a.card);
        next.actionsUsed++;
        if (a.to) next.dragon.pos = a.to;
        else if (a.moves) for (const [i, q, r] of a.moves) next.dwarves[i].pos = [q, r];
        else next.dragon.netted = true;
    } else if (a.t === "draw") doDraw(next, side);
    else if (a.t === "discard") doDiscard(next, side, a.cards);
    else if (a.t === "respond") doRespond(next, side, a.block);
    else if (a.t === "breakfree") doBreakfree(next, side);
    else if (a.t === "fury") doFury(next, side);
    else if (a.t === "keep") doKeep(next, side);
    else doPlace(next, side, a.pos);
    return [[1, settle(next)]];
}

/** Where the dwarves stand after march or step `moves`, as one number. */
function standing(st, moves) {
    let code = 0;
    for (let i = 0; i < st.dwarves.length; i++) {
        const move = moves.find((m) => m[0] === i);
        const pos = move ? [move[1], move[2]] : st.dwarves[i].pos;
        code = code * 50 + (pos ? hk(pos[0], pos[1]) : 45);
    }
    return code;
}

/** Whether a move leaves every piece where it is, which only wastes the card. */
function goesNowhere(st, a) {
    const stays = (pos, q, r) => pos[0] === q && pos[1] === r;
    if (a.to) return stays(st.dragon.pos, a.to[0], a.to[1]);
    return !!a.moves && a.moves.every(([i, q, r]) => stays(st.dwarves[i].pos, q, r));
}

/**
 * The actions worth telling apart: equal cards give equal plays, and two dwarves marching
 * in either order end up the same. Cards drawn while planning (the last `blind` in hand)
 * cannot be played: the computer does not know them yet. Standing still on a move card,
 * and dwarves drawing while a full hand already holds an attack, are left out when there
 * is better. Fury is only worth the Warden's health with an attack ready.
 */
function distinctActions(st, side, blind) {
    const hand = st.hands[side];
    const drawing = st.phase === "play" && st.decks[side].length > 0;
    const full = side === SIDE_DWARVES && hand.length >= HAND_MAX && hand.some((id) => CARD_KINDS[id] & DWARF_ATTACKS);
    const unknown = blind ? new Set(hand.slice(-blind)) : null;
    const seen = new Set();
    const out = [];
    const legal = legalActions(st);
    const ready = legal.some((a) => (a.hits && a.hits.length) || a.k === "net");
    for (const a of legal) {
        let key = a.t;
        if (a.t === "fury" && !ready) continue;
        if (a.t === "play") {
            if ((unknown && unknown.has(a.card)) || (drawing && goesNowhere(st, a))) continue;
            key = CARD_SPECS[a.card] + "," + a.opt + "," + a.to + "," + a.target + "," + a.dir + "," + (a.moves ? standing(st, a.moves) : "") + "," + a.dwarves;
        } else if (a.t === "discard") key = "discard " + a.cards.map((id) => CARD_SPECS[id]).sort();
        else if (a.t === "respond") key = "respond " + a.block;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(a);
    }
    if (full && out.length > 1) return out.filter((a) => a.t !== "draw");
    return out;
}

/** Whether `side` still chooses the next action of this turn. */
function stillActing(st, side) {
    return st.winner === -1 && st.phase === "play" && !st.pending && !st.needDiscard && st.turn === side;
}

/** Scores each action by where it leads at once, best first. */
function* rankActions(thought, st, actions, blind) {
    const { side, s } = thought;
    const ranked = [];
    for (const a of actions) {
        const drawn = a.t === "draw" ? Math.min(2, st.decks[side].length) : 0;
        const ends = outcomes(st, a, side, s);
        let value = 0;
        let total = 0;
        for (const [chance, state] of ends) {
            value += chance * evaluate(state, side, s, blind + drawn);
            total += chance;
        }
        ranked.push({ a, ends, blind: blind + drawn, value: value / total });
        thought.work += ends.length;
        if (thought.work >= thought.pauseAt) {
            thought.pauseAt = thought.work + PAUSE_EVERY;
            yield;
        }
    }
    return ranked.sort((x, y) => y.value - x.value);
}

/** How much a turn that calls up the fury and then attacks nothing counts against it. */
const WASTED_FURY = 30;

const strikes = (a) => (a.hits && a.hits.length > 0) || a.k === "net";
const damage = (a) => (a.hits ? a.hits.reduce((sum, h) => sum + h.dmg, 0) : 0);
const inFury = (st) => st.turn === SIDE_DWARVES && st.furyUsed && st.actionsMax === 3;

/** The ranked actions worth playing on. A fury turn that has not struck yet always tries a strike. */
function promising(st, ranked, beam, struck) {
    const best = ranked.slice(0, beam);
    if (!struck && inFury(st) && !best.some((choice) => strikes(choice.a))) {
        const strike = ranked.find((choice) => strikes(choice.a));
        if (strike) best.push(strike);
    }
    return best;
}

/**
 * The value of `choice` when the rest of the turn is played out as well as it can be.
 * `attacked` tells whether the line so far has attacked.
 */
function* playOut(thought, choice, beam, attacked = false) {
    const { side, s } = thought;
    const striking = attacked || strikes(choice.a);
    let value = 0;
    let total = 0;
    for (const [chance, state] of choice.ends) {
        let best = null;
        if (stillActing(state, side) && thought.work < WORK_LIMIT) {
            const ranked = yield* rankActions(thought, state, distinctActions(state, side, choice.blind), choice.blind);
            for (const next of promising(state, ranked, beam, striking)) {
                const reached = yield* playOut(thought, next, Math.ceil(beam / 3), striking);
                if (best === null || reached > best) best = reached;
            }
        }
        if (best === null) {
            const wasted = side === SIDE_DWARVES && !striking && inFury(state);
            best = evaluate(state, side, s, choice.blind) - (wasted ? WASTED_FURY : 0);
        }
        value += chance * best;
        total += chance;
    }
    return value / total;
}

/* ---- the dwarves' starting places -------------------------------------------------------- */

/** The twelve ways to turn and mirror the board around the dragon, which starts in the middle. */
function transform([q, r], way) {
    let [x, y] = way >= 6 ? [r, q] : [q, r];
    for (let turn = way % 6; turn > 0; turn--) [x, y] = [-y, x + y];
    return [x, y];
}

let placements = null;
/** One placement of each kind: the others are turned or mirrored copies. */
function distinctPlacements(st) {
    if (placements) return placements;
    const hexes = ALL_HEXES.filter(([q, r]) => setupHexOk(st, q, r));
    const seen = new Set();
    placements = [];
    for (const a of hexes)
        for (const b of hexes)
            for (const c of hexes) {
                if (a === b || b === c || a === c || seen.has(hk(...a) + " " + hk(...b) + " " + hk(...c))) continue;
                for (let way = 0; way < 12; way++)
                    seen.add([a, b, c].map((hex) => hk(...transform(hex, way))).join(" "));
                placements.push({ t: "place", pos: [a, b, c] });
            }
    return placements;
}

/* ---- choosing ---------------------------------------------------------------------------- */

/** A small seeded generator (mulberry32) for one decision's random choices. */
function randomFrom(seed) {
    let x = seed | 0;
    return () => {
        x = (x + 0x6d2b79f5) | 0;
        let t = Math.imul(x ^ (x >>> 15), 1 | x);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Whether to exchange the starting hand: when it is clearly weaker than an average one. */
function wantsRedraw(st, side, s) {
    if (!s.redrawBelow) return false;
    const pool = st.hands[side].concat(st.decks[side]);
    const average = (pool.reduce((sum, id) => sum + cardWorth(st, id), 0) / pool.length) * st.hands[side].length;
    return judgeHand(st, side, 0).worth < s.redrawBelow * average;
}

/** One of the ranked choices: noise mixes near-equal ones, and a slip takes the runner-up. */
function pick(ranked, s, random) {
    let best = null;
    let second = null;
    for (const choice of ranked) {
        choice.score = choice.value + random() * s.noise;
        if (!best || choice.score > best.score) [best, second] = [choice, best];
        else if (!second || choice.score > second.score) second = choice;
    }
    // never slip away from a win or into a loss
    const slip = random() < s.slip && second && best.value < WIN / 2 && second.value > -WIN / 2;
    return slip ? second : best;
}

/**
 * Works out the computer's action, yielding now and then so the page can draw. How much
 * it thinks depends only on the positions it scores, never on the time taken.
 */
function* think(real, level, seed) {
    const side = actorOf(real);
    const s = (SETTINGS[level] || SETTINGS.easy)[side];
    const st = conceal(real, side);
    const random = randomFrom(seed);
    if (st.phase === "hands") return { t: wantsRedraw(st, side, s) ? "redraw" : "keep" };
    const thought = { side, s, work: 0, pauseAt: PAUSE_EVERY };

    if (st.phase === "setup") {
        if (!st.redrawn[side] && wantsRedraw(st, side, s)) return { t: "redraw" };
        const ranked = yield* rankActions(thought, st, distinctPlacements(st), 0);
        const way = Math.floor(random() * 12);
        return { t: "place", pos: pick(ranked, s, random).a.pos.map((hex) => transform(hex, way)) };
    }

    let actions = distinctActions(st, side, 0);
    if (st.pending && random() >= s.shield) return { t: "respond", block: [] };
    const attacks = actions.filter(strikes);
    const calm = actions.filter((a) => !strikes(a) && a.t !== "fury");
    if (calm.length && random() < s.miss) actions = calm;
    else if (s.weak && attacks.length) {
        const least = Math.min(...attacks.map(damage));
        actions = actions.filter((a) => !strikes(a) || damage(a) === least);
    }
    let ranked = yield* rankActions(thought, st, actions, 0);
    if (s.beam && !st.pending) {
        // the most promising first actions get the rest of the turn played out
        const planned = promising(st, ranked, s.beam, false);
        for (const choice of planned) choice.value = yield* playOut(thought, choice, s.beam);
        ranked = planned;
    }
    const { a } = pick(ranked, s, random);
    return a.t === "play" ? wireAct(a, allocate(st, a, s.areas)) : a;
}

const seedFrom = () => (Math.random() * 4294967296) | 0;

/** The computer's next action at strength `level` ("easy", "medium" or "hard"), at once. */
export function botChoose(st, level = "easy") {
    const thought = think(st, level, seedFrom());
    for (;;) {
        const step = thought.next();
        if (step.done) return step.value;
    }
}

const SLICE_MS = 4;

/** Lets the page handle input and draw before the thinking goes on. */
function breathe() {
    if (globalThis.scheduler && globalThis.scheduler.yield) return globalThis.scheduler.yield();
    return new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => {
            channel.port1.close();
            resolve();
        };
        channel.port2.postMessage(null);
    });
}

/** The same choice as botChoose, worked out in slices of a few milliseconds. */
export async function thinkMove(st, level = "easy") {
    const thought = think(st, level, seedFrom());
    let sliceEnd = performance.now() + SLICE_MS;
    for (;;) {
        const step = thought.next();
        if (step.done) return step.value;
        if (performance.now() >= sliceEnd) {
            await breathe();
            sliceEnd = performance.now() + SLICE_MS;
        }
    }
}

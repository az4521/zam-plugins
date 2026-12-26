// The scenes film.mjs records. Each stands the figures on the board (`game`) and then plays
// `moves`: at `at` seconds, `fx` are the effects the rules report for the move (see rules.js), as the game
// passes them to Board.play, and `change` edits the game where they don't say it: where the dwarves went. `title` is its
// caption in the reel (film.mjs reel), which shows it from its first view, or from the view `reel`
// names; `reel: false` leaves it out.

/** The dragon in the middle and a dwarf on each of three hexes: the Archer two hexes away, the others next to it, all clear of the side camera. */
const FACE_OFF = { dragon: { pos: [0, 0] }, dwarves: [{ pos: [-2, 1] }, { pos: [0, 1] }, { pos: [-1, 0] }] };

const DRAGON = 0;
const DWARVES = 1;

const bite = (target, dmg = 2) => ({ t: "attack", k: "bite", by: [], targets: [target], dmg });
const strike = (by) => ({ t: "attack", k: by.length > 1 ? "rally" : "strike", by, targets: [-1] });

/** From the dragon's left, close: its whole body and the dwarf on hex (0, 1), whom it faces. */
const SIDE = { eye: [5.2, 1.7, 1.0], at: [0, 0.75, 0.8] };
/** From in front, over the dwarf's shoulder. */
const FRONT = { eye: [2.4, 1.9, 5.0], at: [0, 0.75, 0.6] };
/** Close behind and beside the dwarf on hex (0, 1). */
const DWARF = { eye: [2.6, 1.3, 3.6], at: [0, 0.55, 1.6] };
/** About where the game's camera stands. */
const GAME = { eye: [0, 8.6, 6.4], at: [0, 0, 0.3] };

/** Dwarf `i` strikes the dragon and wounds it. */
const struckBy = (i) => [
    { at: 0.4, fx: [strike([i])] },
    { at: 1.4, fx: [{ t: "wound", area: 0 }] },
];
/** The dragon breathes along a line of hexes. The `lined` dwarves, nearest to it first, answer with `fx`. */
const breath = (lined, fx) => [
    { at: 0.4, fx: [{ t: "fire", dir: 5 }, { t: "attack", k: "fire", by: [], targets: lined }] },
    { at: 2.4, fx },
];
/** From the side, from behind the dwarves, and from about where the game's camera stands, on a desktop and on a phone. */
const FIRE_VIEWS = {
    side: { eye: [7.4, 2.4, -0.3], at: [0, 0.55, 0.1] },
    dwarf: { eye: [2.6, 1.8, 5.4], at: [0, 0.55, 0.2] },
    game: { eye: [0, 10.4, 8.3], at: [0, 0, 0.4] },
    phone: { eye: [0, 14, 10.8], at: [0, 0, 0.4] },
};

const STRUCK_VIEWS = { front: { eye: [0, 2.6, 5.6], at: [0, 0.8, 0] }, side: { eye: [-4.6, 2, 1.8], at: [0, 0.8, 0.3] }, game: GAME };

export const SCENES = {
    idle: {
        title: "Standing watch",
        game: FACE_OFF,
        moves: [],
        length: 6,
        views: { side: SIDE, front: FRONT, dwarf: DWARF, game: GAME },
    },
    bite: {
        title: "Bite",
        reel: "front",
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [bite(1)] },
            { at: 2.0, fx: [{ t: "hit", target: 1, dmg: 2 }] },
        ],
        length: 5,
        views: { side: SIDE, front: FRONT, dwarf: DWARF, game: GAME },
    },
    "bite-shield": {
        title: "Bite on the Warden's shield",
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [bite(1)] },
            { at: 2.0, fx: [{ t: "block", target: 1 }] },
        ],
        length: 5,
        views: { side: SIDE, front: FRONT, dwarf: DWARF, game: GAME },
    },
    "bite-axes": {
        title: "Bite on the Netter's axes",
        reel: "dwarf",
        game: { dragon: { pos: [0, 0] }, dwarves: [{ pos: [-2, 1] }, { pos: [2, -1] }, { pos: [0, 1] }] },
        moves: [
            { at: 0.4, fx: [bite(2)] },
            { at: 2.0, fx: [{ t: "block", target: 2 }] },
        ],
        length: 5,
        views: { side: SIDE, front: FRONT, dwarf: DWARF, game: GAME },
    },
    fire: {
        title: "Breath of fire down a line",
        game: { dragon: { pos: [0, -1] }, dwarves: [{ pos: [0, 2] }, { pos: [0, 1] }, { pos: [2, 0] }] },
        moves: [
            { at: 0.4, fx: [{ t: "fire", dir: 5 }, { t: "attack", k: "fire", by: [], targets: [1, 0] }] },
            { at: 2.6, fx: [{ t: "block", target: 1 }, { t: "hit", target: 0, dmg: 2 }] },
        ],
        length: 6.2,
        views: { side: { eye: [6.6, 2.6, 1.4], at: [0, 0.7, 0.9] }, dwarf: { eye: [2.8, 1.7, 5.6], at: [0, 0.5, 2.3] }, game: FIRE_VIEWS.game, phone: FIRE_VIEWS.phone },
    },
    "fire-ducks": {
        reel: false,
        game: { dragon: { pos: [0, -2] }, dwarves: [{ pos: [0, 1] }, { pos: [0, 0] }, { pos: [0, -1] }] },
        moves: breath([2, 1, 0], [{ t: "block", target: 2 }, { t: "block", target: 1 }, { t: "block", target: 0 }]),
        length: 5.6,
        views: { ...FIRE_VIEWS, side: { eye: [7.6, 2.4, -0.9], at: [0, 0.55, -0.7] } },
    },
    "fire-far": {
        reel: false,
        game: { dragon: { pos: [0, -1] }, dwarves: [{ pos: [2, -1] }, { pos: [0, 1] }, { pos: [-2, 1] }] },
        moves: breath([1], [{ t: "block", target: 1 }]),
        length: 5.6,
        views: FIRE_VIEWS,
    },
    "fire-hits": {
        reel: false,
        game: { dragon: { pos: [0, -1] }, dwarves: [{ pos: [0, 2] }, { pos: [2, -2] }, { pos: [0, 0] }] },
        moves: breath([2, 0], [{ t: "hit", target: 2, dmg: 1 }, { t: "hit", target: 0, dmg: 1 }]),
        length: 5.6,
        views: FIRE_VIEWS,
    },
    "fire-nobody": {
        reel: false,
        game: { dragon: { pos: [0, -1] }, dwarves: [{ pos: [2, -1] }, { pos: [-2, 1] }, { pos: [2, 0] }] },
        moves: [{ at: 0.4, fx: [{ t: "fire", dir: 5 }, { t: "attack", k: "fire", by: [], targets: [] }] }],
        length: 3.8,
        views: FIRE_VIEWS,
    },
    "fire-close": {
        title: "Fire on a raised shield",
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [{ t: "fire", dir: 5 }, { t: "attack", k: "fire", by: [], targets: [1] }] },
            { at: 2.4, fx: [{ t: "block", target: 1 }] },
        ],
        length: 5.6,
        views: { side: SIDE, front: FRONT, dwarf: DWARF, game: GAME, phone: FIRE_VIEWS.phone },
    },
    flight: {
        title: "Flight",
        reel: "front",
        game: { dragon: { pos: [-2, 1] }, dwarves: [{ pos: [2, -2] }, { pos: [0, 1] }, { pos: [1, 1] }] },
        moves: [{ at: 0.4, fx: [{ t: "dragon", to: [1, 0], fly: true }] }],
        length: 5,
        views: { side: { eye: [0.5, 2.8, 9.4], at: [-0.7, 1.1, 0.4] }, front: { eye: [6.2, 2.4, 4.4], at: [-0.4, 1.1, 0.4] }, game: GAME },
    },
    prowl: {
        title: "The dragon stalks to another hex",
        reel: "front",
        game: { dragon: { pos: [-1, 0] }, dwarves: [{ pos: [2, -2] }, { pos: [0, 1] }, { pos: [2, -1] }] },
        moves: [
            { at: 0.4, fx: [{ t: "dragon", to: [0, 0], fly: false }] },
            { at: 2.6, fx: [{ t: "dragon", to: [-2, 1], fly: false }] },
        ],
        length: 6,
        views: { side: { eye: [-0.4, 2.2, 7.4], at: [-0.8, 0.7, 0] }, front: { eye: [4.6, 2.0, 4.2], at: [-0.7, 0.7, 0] }, game: GAME },
    },
    march: {
        title: "The dwarves march",
        game: { dragon: { pos: [0, -1] }, dwarves: [{ pos: [-2, 1] }, { pos: [-1, 2] }, { pos: [2, 0] }] },
        moves: [
            { at: 0.4, fx: [{ t: "dwarves" }], change: (g) => (g.dwarves[1].pos = [0, 1]) },
            { at: 0.7, fx: [{ t: "dwarves" }], change: (g) => (g.dwarves[0].pos = [-1, 1]) },
            { at: 1.0, fx: [{ t: "dwarves" }], change: (g) => (g.dwarves[2].pos = [0, 2]) },
        ],
        length: 4.5,
        views: { front: { eye: [1.8, 2.0, 6.6], at: [-0.2, 0.5, 1.8] }, side: { eye: [5.2, 1.8, 3.2], at: [-0.4, 0.5, 1.9] }, game: GAME },
    },
    strike: {
        title: "Strike",
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [strike([1, 2])] },
            { at: 1.8, fx: [{ t: "wound", area: 0 }, { t: "wound", area: 1 }] },
        ],
        length: 4.5,
        views: { side: SIDE, front: FRONT, dwarf: DWARF, game: GAME },
    },
    // one dwarf strikes while another holds the dragon's eye, so the blow comes from its left or right
    "strike-front": {
        reel: false,
        game: FACE_OFF,
        moves: struckBy(1),
        length: 3.6,
        views: STRUCK_VIEWS,
    },
    "strike-left": {
        reel: false,
        game: { dragon: { pos: [0, 0] }, dwarves: [{ pos: [-2, 1] }, { pos: [0, 1] }, { pos: [1, 0] }] },
        moves: struckBy(2),
        length: 3.6,
        views: STRUCK_VIEWS,
    },
    "strike-right": {
        reel: false,
        game: { dragon: { pos: [0, 0] }, dwarves: [{ pos: [2, 0] }, { pos: [0, 1] }, { pos: [-1, 1] }] },
        moves: struckBy(2),
        length: 3.6,
        views: STRUCK_VIEWS,
    },
    "bolt-front": {
        reel: false,
        game: { dragon: { pos: [0, 0] }, dwarves: [{ pos: [0, 2] }, { pos: [2, -2] }, { pos: [-2, 0] }] },
        moves: [
            { at: 0.4, fx: [{ t: "attack", k: "crossbow", by: [0], targets: [-1] }] },
            { at: 1.4, fx: [{ t: "wound", area: 0 }] },
        ],
        length: 3.6,
        views: STRUCK_VIEWS,
    },
    "strike-guard": {
        title: "Strike on the dragon's guard",
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [strike([1])] },
            { at: 1.8, fx: [{ t: "block", target: -1 }] },
        ],
        length: 4.6,
        views: { side: SIDE, front: FRONT, dwarf: DWARF, game: GAME },
    },
    crossbow: {
        title: "Crossbow shot and reload",
        reel: "archer",
        game: { dragon: { pos: [0, 0] }, dwarves: [{ pos: [0, 2] }, { pos: [-2, 1] }, { pos: [1, 0] }] },
        moves: [
            { at: 0.4, fx: [{ t: "attack", k: "crossbow", by: [0], targets: [-1] }] },
            { at: 2.0, fx: [{ t: "wound", area: 0 }] },
        ],
        length: 6.6,
        views: { side: { eye: [6.2, 2.0, 1.8], at: [0, 0.7, 1.5] }, dwarf: { eye: [2.3, 1.3, 5.2], at: [0, 0.6, 3.3] }, archer: { eye: [2.1, 1.25, 1.75], at: [-0.1, 0.5, 3.2] } },
    },
    net: {
        title: "The net, and breaking free",
        reel: "front",
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [{ t: "net" }] },
            { at: 2.8, fx: [{ t: "free" }] },
        ],
        length: 6.4,
        views: { side: SIDE, front: { eye: [-1.8, 2.0, 5.6], at: [0.4, 0.75, 0.5] } },
    },
    roar: {
        title: "Fury",
        reel: "front",
        game: FACE_OFF,
        moves: [{ at: 0.4, fx: [{ t: "fury" }] }],
        length: 4,
        views: { side: SIDE, front: FRONT },
    },
    "dwarf-dies": {
        title: "A dwarf falls",
        reel: "dwarf",
        game: { dragon: { pos: [0, 0] }, dwarves: [{ pos: [-2, 1] }, { pos: [0, 1], hp: 2 }, { pos: [2, -1] }] },
        moves: [
            { at: 0.4, fx: [bite(1)] },
            { at: 1.6, fx: [{ t: "hit", target: 1, dmg: 2 }, { t: "dead", target: 1 }] },
        ],
        length: 5.4,
        views: { side: SIDE, front: FRONT, dwarf: { eye: [3.4, 1.9, 3.6], at: [0, 0.35, 1.7] } },
    },
    burnt: {
        title: "Two dwarves die in the fire",
        game: { dragon: { pos: [0, -1] }, dwarves: [{ pos: [0, 2] }, { pos: [-2, 1] }, { pos: [0, 1] }] },
        moves: [
            { at: 0.4, fx: [{ t: "fire", dir: 5 }, { t: "attack", k: "fire", by: [], targets: [2, 0] }] },
            {
                at: 1.8,
                fx: [{ t: "hit", target: 2, dmg: 3 }, { t: "dead", target: 2 }, { t: "hit", target: 0, dmg: 3 }, { t: "dead", target: 0 }],
            },
        ],
        length: 5.6,
        views: { side: { eye: [6.8, 3.4, 4.2], at: [0, 0.4, 1.9] } },
    },
    "dragon-dies": {
        title: "The dragon falls and the dwarves cheer",
        game: { dragon: { pos: [0, 0], left: 1, wounds: [4, 2, 2, 2] }, dwarves: [{ pos: [-2, 1], hp: 1 }, { pos: [0, 1], hp: 2 }, { pos: [-1, 0] }] },
        moves: [
            { at: 0.4, fx: [strike([1, 2])] },
            { at: 1.6, fx: [{ t: "wound", area: 3 }], winner: DWARVES, reason: "wounds" },
        ],
        length: 10.5,
        views: { front: { eye: [1.8, 3.0, 6.4], at: [0, 0.6, 0.6] }, side: { eye: [6.4, 2.4, 2.2], at: [0, 0.6, 0.7] } },
    },
    leave: {
        title: "The dragon leaves the valley",
        game: FACE_OFF,
        moves: [{ at: 0.4, fx: [], winner: DRAGON, reason: "time" }],
        length: 7,
        views: { front: { eye: [1.2, 2.2, 5.9], at: [0, 1.5, 0] } },
    },
    weather: {
        title: "Wind, embers and dust",
        game: FACE_OFF,
        moves: [],
        length: 10,
        views: { valley: { eye: [0, 11.6, 7.4], at: [0, 0, 0.1] }, corner: { eye: [6.4, 3.6, 6.6], at: [2.2, 0.3, -0.6] } },
    },
    tide: {
        title: "From the dragon's lead to the dwarves'",
        game: { ...FACE_OFF, tide: 1, progress: 0.8 },
        moves: [{ at: 2, fx: [], change: (g) => (g.tide = -1) }],
        length: 9,
        views: { valley: { eye: [0, 11.6, 7.4], at: [0, 0, 0.1] }, corner: { eye: [6.4, 3.6, 6.6], at: [2.2, 0.3, -0.6] }, cliffs: { eye: [1.5, 3.4, 9.5], at: [0, 1.1, -1.5] } },
    },
    storm: {
        title: "The storm at the end of a game",
        game: { ...FACE_OFF, tide: 0, progress: 0.1 },
        moves: [{ at: 2, fx: [], change: (g) => (g.progress = 1) }],
        length: 24,
        views: { valley: { eye: [0, 11.6, 7.4], at: [0, 0, 0.1] }, cliffs: { eye: [1.5, 3.4, 9.5], at: [0, 1.1, -1.5] } },
    },
    // moves that come before the last one has played out: each waits for its figures, and the board hurries
    "hurry-dragon": {
        reel: false,
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [{ t: "fury" }] },
            { at: 1.4, fx: [strike([1]), { t: "wound", area: 0 }] },
            { at: 2.0, fx: [strike([1]), { t: "wound", area: 0 }] },
            { at: 4.0, fx: [{ t: "dragon", to: [1, 0], fly: false }] },
        ],
        length: 7,
        views: { side: SIDE, front: FRONT, game: GAME },
    },
    // two of the same in a row, with nobody able to block the first: the second begins while the first ends
    "bite-twice": {
        reel: false,
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [bite(1, 1), { t: "hit", target: 1, dmg: 1 }] },
            { at: 0.6, fx: [bite(2, 1), { t: "hit", target: 2, dmg: 1 }] },
        ],
        length: 6,
        views: { side: SIDE, front: FRONT, game: GAME },
    },
    "fire-twice": {
        reel: false,
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [{ t: "fire", dir: 5 }, { t: "attack", k: "fire", by: [], targets: [1] }, { t: "hit", target: 1, dmg: 1 }] },
            { at: 0.6, fx: [{ t: "fire", dir: 5 }, { t: "attack", k: "fire", by: [], targets: [1] }] },
            { at: 5.2, fx: [{ t: "block", target: 1 }] },
        ],
        length: 9,
        views: { side: SIDE, front: FRONT, game: GAME },
    },
    "hurry-dwarves": {
        reel: false,
        game: { dragon: { pos: [0, -1] }, dwarves: [{ pos: [0, 1] }, { pos: [0, 0] }, { pos: [2, 0] }] },
        moves: [
            { at: 0.4, fx: [{ t: "fire", dir: 5 }, { t: "attack", k: "fire", by: [], targets: [1, 0] }] },
            { at: 1.6, fx: [{ t: "block", target: 1 }, { t: "hit", target: 0, dmg: 1 }] },
            { at: 2.4, fx: [{ t: "dwarves" }], change: (g) => (g.dwarves[1].pos = [-1, 1]) },
            { at: 2.6, fx: [{ t: "dwarves" }], change: (g) => (g.dwarves[0].pos = [0, 2]) },
        ],
        length: 6,
        views: { side: FIRE_VIEWS.side, game: GAME },
    },
    game: {
        title: "A turn from the game's camera",
        reel: false,
        game: FACE_OFF,
        moves: [
            { at: 0.4, fx: [bite(1)] },
            { at: 2.0, fx: [{ t: "hit", target: 1, dmg: 2 }] },
            { at: 4.6, fx: [{ t: "dragon", to: [-1, -1], fly: true }] },
            { at: 8.4, fx: [{ t: "dwarves" }], change: (g) => (g.dwarves[1].pos = [0, -1]) },
            { at: 9.8, fx: [strike([1])] },
            { at: 11.0, fx: [{ t: "wound", area: 0 }] },
        ],
        length: 13,
        views: { game: GAME },
    },
};

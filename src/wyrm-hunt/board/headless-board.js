// The game's real 3D board in plain Node, for tests: no browser, no WebGL. A test makes moves as the
// game does, steps the board's clock and looks at what a player would see.
//
//     import { openBoard } from "./headless-board.js"; // before any import that leads to models.js
//
//     const game = await openBoard({ dwarves: [[-1, 0], [0, 1], [2, -2]] });
//     game.make([{ t: "attack", k: "bite", by: [], targets: [1] }, { t: "hit", target: 1, dmg: 2 }]);
//     game.step(2, () => expect(game.tilt(1)).toBeLessThan(1));
//     game.make([{ t: "dwarves" }], (st) => (st.dwarves[1].pos = [0, 2]));
//     game.takeBack();
//
// Everything is mocked in here (see "what draws"), so a test file needs no vi.mock of its own. The mocks
// hold for modules that are imported after this one: import it first, and take what you need of dwarves.js, dragon.js
// or models.js below it.
//
// Real: board3d.js, play.js, dragon.js, dwarves.js, fire.js, effects.js, hexes.js, all of anim/ with its recorded
// clips, and the models of the dragon and the dwarves with their skeletons, bases, weapons and nets.
// Not real: the renderer and its passes, the camera, light, sky, weather and valley, the card pictures, the
// writing on the tags (`label.shown` has what a tag would say), and the clips the dwarves got from KayKit, which only
// the build downloads: see CLIP_LENGTHS.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { vi } from "vitest";
import { recordClip } from "../anim/recording.js";
import { figuresOf } from "../ui/scenes.js";
import { dwarfModelPath } from "../model-source.mjs";
import { readGlb } from "../models/pack-model.mjs";
import { AREAS, WOUNDS, checkWin, hk, initialState, onBoard, sha256, totalWounds } from "../rules.js";
import { tideOf } from "./tide.js";

/** The seconds between two frames: a screen with 60 of them a second. */
export const FRAME = 1 / 60;

/** As in the game (ui/state.js, which needs a page). */
const DWARVES = [
    { name: "Archer", letter: "A", colour: "#3f8f5a" },
    { name: "Warden", letter: "W", colour: "#c9a227" },
    { name: "Netter", letter: "N", colour: "#3d6fb0" },
];

/* ---- what draws ---------------------------------------------------------------------------------- */

/** An element of a page that nobody sees. */
function element() {
    return {
        style: { setProperty() {} },
        dataset: {},
        clientWidth: 900,
        clientHeight: 700,
        appendChild() {},
        append() {},
        setAttribute() {},
        querySelectorAll: () => [],
        remove() {},
        addEventListener() {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 700 }),
        // for the check of the graphics card, and for the soft shadow under each figure
        getContext: () => ({ isContextLost: () => false, getExtension: () => null, getParameter: () => "none", createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
    };
}

class Renderer {
    domElement = element();
    shadowMap = {};
    info = { programs: [] };
    debug = {};
    setPixelRatio() {}
    setClearAlpha() {}
    getPixelRatio() {
        return 1;
    }
    setSize() {}
    getRenderTarget() {
        return null;
    }
    setRenderTarget() {}
    // the test calls the board's loop itself (see step)
    setAnimationLoop() {}
    async compileAsync() {}
    getContext() {
        return { fenceSync: () => null, flush() {}, deleteSync() {} };
    }
}

/** Draws nothing, but puts every bone where it is in the world, as three.js does with each picture: the board reads that in the next frame. */
const post = {
    addPostprocessing() {
        const drawn = [this.scene, this.camera];
        this.composer = {
            setSize() {},
            render() {
                for (const part of drawn) part.updateMatrixWorld();
            },
        };
    },
    requestEffectShaders() {},
    useFxaa() {},
};

const camera = {
    addControls() {
        this.controls = { target: new THREE.Vector3(), update() {} };
        this.zoomGoal = null;
    },
    stepZoom: () => false,
    stepRecentre: () => false,
    recentre() {},
    limitPan() {},
    reportPan() {},
    keepCameraClear() {},
    fitFog() {},
    fitCamera() {
        const nowhere = { left: 0, top: 0, right: 0, bottom: 0 };
        this.areas = { board: { ...nowhere, right: this.width, bottom: this.height }, actions: nowhere, handCount: nowhere, deck: nowhere };
        this.camera.aspect = this.width / this.height;
        this.camera.position.set(0, 11, 7);
        this.camera.lookAt(0, 0, 0);
        this.camera.updateProjectionMatrix();
    },
};

const light = {
    addLights() {
        this.hemi = new THREE.HemisphereLight();
        this.sun = new THREE.DirectionalLight();
        this.fireLight = new THREE.PointLight();
    },
    addSky() {},
    lightFigures() {},
    setTheme() {},
    animateLight() {},
};

const weather = {
    addWind() {
        this.weather = { uniforms: { lightning: { value: new THREE.Vector3() } }, lightning: { hush() {} } };
    },
    addWeather() {},
    followGame() {},
    animateWeather() {},
};

const cardArt = {
    addCardArt() {},
    sharpenLobby() {},
    cardArt: () => null,
};

/* ---- the models and the dwarves' clips ------------------------------------------------------------- */

const HERE = fileURLToPath(new URL("..", import.meta.url));
const NO_VALLEY = { nodes: [], roots: [], meshes: [], materials: [] };

const loadModel = async (name) => (name === "valley" ? NO_VALLEY : readGlb(readFileSync(join(HERE, name === "dragon" ? "models/dragon.glb" : dwarfModelPath(name)))));

/** How long the dwarves' clips from KayKit's pack last, in seconds. The stand-ins here last as long, but only hold his arms (see standIn). */
const CLIP_LENGTHS = {
    Idle: 32 / 30,
    "2H_Melee_Idle": 32 / 30,
    Walking_A: 32 / 30,
    Running_A: 24 / 30,
    "1H_Melee_Attack_Chop": 32 / 30,
    "2H_Melee_Attack_Slice": 33 / 30,
    Dualwield_Melee_Attack_Slice: 35 / 30,
    Dodge_Backward: 12 / 30,
    "2H_Ranged_Aiming": 48 / 30,
    "2H_Ranged_Shoot": 32 / 30,
    Throw: 41 / 30,
    Block: 32 / 30,
    Block_Hit: 32 / 30,
    Hit_B: 26 / 30,
    Jump_Land: 20 / 30,
    Jump_Full_Short: 35 / 30,
    Cheer: 50 / 30,
};
/** How his arms hang in Idle. */
const ARMS = { upperarml: [-0.56, -0.061, -0.644, 0.518], lowerarml: [0, 0, -0.495, 0.869], upperarmr: [-0.618, 0.081, 0.618, 0.479], lowerarmr: [0, 0, 0.518, 0.855] };
/** How Block lifts the arm with the shield, a key every tenth of a second: it is up after 0.3 s. */
const BLOCK = {
    upperarml: [ARMS.upperarml, [-0.667, -0.028, -0.519, 0.534], [-0.752, -0.224, -0.427, 0.449], [-0.679, -0.495, -0.367, 0.4]],
    lowerarml: [ARMS.lowerarml, [0, 0, -0.682, 0.732], [0, 0, -0.809, 0.588], [0, 0, -0.744, 0.668]],
};

/** A clip as long as the real one, in which he stands upright with hanging arms, and lifts his shield if it is a Block. */
function standIn(name) {
    const moves = name.startsWith("Block") ? { ...BLOCK } : {};
    // struck on his shield, he has it up already
    if (name === "Block_Hit") for (const bone in moves) moves[bone] = moves[bone].slice(-1);
    const tracks = Object.entries(ARMS).map(([bone, still]) => {
        const keys = moves[bone] || [still];
        return new THREE.QuaternionKeyframeTrack(bone + ".quaternion", keys.map((_, k) => k / 10), keys.flat());
    });
    return new THREE.AnimationClip(name, CLIP_LENGTHS[name], tracks);
}

const dwarfClips = async () => Object.fromEntries(Object.keys(CLIP_LENGTHS).map((name) => [name, recordClip(standIn(name))]));

/* ---- the mocks ------------------------------------------------------------------------------------- */

// the first test of a file loads the whole board and its models, which takes a busy computer more than the usual 5 s
vi.setConfig({ testTimeout: 60_000 });

vi.doMock("three", async (original) => ({ ...(await original()), WebGLRenderer: Renderer }));
vi.doMock("wyrm-assets", () => ({ loadModel, dwarfClips }));
vi.doMock("./camera.js", () => ({ cameraMethods: camera }));
vi.doMock("./light.js", () => ({ lightMethods: light }));
vi.doMock("./weather.js", () => ({ weatherMethods: weather }));
vi.doMock("./post.js", () => ({ postMethods: post }));
vi.doMock("./valley.js", () => ({ valleyMethods: { addValley() {}, paintValley() {} } }));
vi.doMock("./card-art.js", () => ({ cardArtMethods: cardArt }));
vi.doMock("./labels.js", async (original) => ({
    ...(await original()),
    makeLabel: () => ({ ...element(), hidden: true }),
    fillLabel: (label, shown) => (label.shown = shown),
    setHidden: (label, hidden) => (label.hidden = hidden),
    tagTransform: () => "",
}));
globalThis.window ??= { devicePixelRatio: 1, addEventListener() {} };
globalThis.document ??= { createElement: element };
globalThis.requestAnimationFrame ??= () => 0;

/* ---- the game -------------------------------------------------------------------------------------- */

/** What each effect does to the state (see resolveHits, doPlay and doFury in rules.js). "dwarves" does not say who went where: `change` does (see make). */
const EFFECTS = {
    hit: (st, { target, dmg }) => (st.dwarves[target].hp = Math.max(0, st.dwarves[target].hp - dmg)),
    dead: (st, { target }) => (st.dwarves[target].alive = false),
    wound: (st, { area }) => st.dragon.w[area]++,
    net: (st) => (st.dragon.netted = true),
    free: (st) => (st.dragon.netted = false),
    dragon: (st, { to }) => (st.dragon.pos = to.slice()),
    fury(st) {
        st.furyUsed = true;
        st.actionsMax = 3;
        st.dwarves[1].hp--;
    },
};
const OUTCOMES = new Set(["hit", "block", "wound"]);

/** All of a state that the effects tell, but where the dwarves stand. */
const toldOf = ({ dragon, dwarves }) => JSON.stringify([dragon, dwarves.map(({ hp, alive }) => [hp, alive])]);
const placesOf = ({ dwarves }) => JSON.stringify(dwarves.map(({ pos }) => pos));

/** The state after effects `fx` and `change`. Throws when the rules could not have made such a move: a test of it would show nothing. */
function stateAfter(before, fx, change, winner, reason) {
    const wrong = (what) => {
        throw new Error(`the rules make no such move: ${what} (${JSON.stringify(fx)})`);
    };
    const st = structuredClone(before);
    const attack = fx.find((f) => f.t === "attack");
    const isAnswered = fx.some((f) => OUTCOMES.has(f.t));
    if (isAnswered && !attack && !st.attack) wrong("a hit, a block or a wound without an attack");
    if (attack && st.attack) wrong("an attack while another one waits for its answer");
    if (isAnswered) st.attack = null;
    else if (attack?.targets.length) {
        const fire = fx.find((f) => f.t === "fire");
        st.attack = { k: attack.k, by: attack.by, targets: attack.targets, ...(fire && { dir: fire.dir }) };
    }
    for (const f of fx) EFFECTS[f.t]?.(st, f);

    const told = toldOf(st);
    change?.(st);
    if (toldOf(st) !== told) wrong("`change` is only for what the effects do not say");
    if ((placesOf(st) !== placesOf(before)) !== fx.some((f) => f.t === "dwarves")) wrong('dwarves move with the effect "dwarves", and only with it');
    st.dwarves.forEach(({ hp, alive }, i) => alive !== hp > 0 && wrong(`dwarf ${i} has ${hp} health and is ${alive ? "alive" : "dead"}`));
    st.dragon.w.forEach((n, area) => n > AREAS[area].cap && wrong(`${n} wounds to the ${AREAS[area].name}`));
    checkPlaces(st, wrong);

    checkWin(st);
    if (winner !== undefined) {
        if (st.winner !== -1 && st.winner !== winner) wrong(`side ${st.winner} has won`);
        Object.assign(st, { winner, reason: reason ?? null });
    }
    return st;
}

function checkPlaces({ dragon, dwarves }, wrong) {
    const taken = [dragon.pos, ...dwarves.filter((d) => d.alive).map((d) => d.pos)];
    if (!taken.every(([q, r]) => onBoard(q, r)) || new Set(taken.map(([q, r]) => hk(q, r))).size < taken.length) wrong("two figures on one hex, or one off the board");
}

/** What the board shows of state `st` (see draw in ui/board-view.js). */
function viewOf(st) {
    const { dragon, dwarves } = structuredClone(st);
    return {
        snap: false,
        dragon: { pos: dragon.pos, netted: figuresOf(st).dragon.netted, left: WOUNDS - totalWounds(st), wounds: dragon.w },
        dwarves: dwarves.map(({ pos, hp, alive }) => ({ pos, ghost: false, preview: null, hp, alive })),
        targetHexes: [],
        targetDwarves: [],
        reachHexes: [],
        reachDwarves: [],
        pickedDwarves: [],
        threats: [],
        hover: null,
        attack: structuredClone(st.attack),
        over: st.winner !== -1,
        placing: false,
        ...tideOf(st),
    };
}

/** A game on the board. `board` is the real one, `state` the game's (see initialState in rules.js), and `cues` the sounds so far: { name, volume, at (this.time), clip (what the dragon played) }. */
class Game {
    /** The seconds that have passed since the board opened, by the player's clock and not by the board's own. */
    time = 0;
    cues = [];
    past = [];

    constructor(state) {
        this.state = state;
    }

    /** Runs `fn` with the page's clock at this game's time. */
    now(fn) {
        const { now } = performance;
        performance.now = () => 1000 * (1 + this.time);
        try {
            return fn();
        } finally {
            performance.now = now;
        }
    }

    /** Has the board show the state, as the game does after each move and whenever the pointer moves; `more` are other fields of the view. */
    refresh(more) {
        this.now(() => this.board.update({ ...viewOf(this.state), ...more }));
    }

    /**
     * Makes a move as the game does: the board plays the effects `fx`, and then shows the state they lead
     * to. `change(state)` does what the effects do not say: where the dwarves went. The side that wins by
     * the wounds or the deaths wins by itself; `winner` and `reason` are for the other ends, such as "time".
     */
    make(fx, change, { winner, reason } = {}) {
        const next = stateAfter(this.state, fx, change, winner, reason);
        this.past.push(this.state);
        this.state = next;
        this.now(() => this.board.play(fx, next.winner === -1 ? undefined : next.winner, next.reason, () => {}));
        this.refresh();
    }

    /** The room takes back the last moves: the board is shown the state before them, and no effects. */
    takeBack(moves = 1) {
        this.state = this.past.splice(-moves)[0];
        this.refresh();
    }

    /** Lets `seconds` pass, frame by frame, and calls `eachFrame(game)` after each. */
    step(seconds, eachFrame) {
        for (let n = Math.round(seconds / FRAME); n > 0; n--) {
            this.time += FRAME;
            this.now(() => this.board.loop(performance.now()));
            eachFrame?.(this);
        }
    }

    /** Lets time pass until `isSo(game)`, for `limit` seconds at most. */
    until(isSo, limit = 10) {
        for (const end = this.time + limit; !isSo(this); this.step(FRAME)) if (this.time > end) throw new Error(`not within ${limit} s: ${isSo}`);
    }

    /** The name of the clip that dwarf i plays. The dragon's is `board.dragon.clip`. */
    clip(i) {
        return this.board.dwarves[i].clip;
    }

    /** Where dwarf i's feet are in the world: with his base, or leaping or thrown away from it. */
    body(i) {
        return this.board.dwarves[i].root.getWorldPosition(new THREE.Vector3());
    }

    /** How far dwarf i's body leans from upright, from his hips to his head, in radians: about 1.5 when he lies. */
    tilt(i) {
        const { hips, head } = this.board.dwarves[i].bones;
        return head.getWorldPosition(new THREE.Vector3()).sub(hips.getWorldPosition(new THREE.Vector3())).angleTo(THREE.Object3D.DEFAULT_UP);
    }

    /** The flames in the air now, without smoke and embers, each as its two ends in the world: [tail, head]. */
    flames() {
        const { t, data, mesh } = this.board.fire;
        const found = [];
        // twelve numbers each: tail, half its width, head, form (0 is a flame), and four for its looks (see STRIDE in fire.js)
        for (let o = 0; t >= 0 && o < mesh.geometry.instanceCount * 12; o += 12) if (data[o + 7] === 0) found.push([new THREE.Vector3().fromArray(data, o), new THREE.Vector3().fromArray(data, o + 4)]);
        return found;
    }
}

/**
 * Opens a board on a game in which nobody has moved yet, and lets a second pass, so that the figures have turned to each
 * other. Hexes are [q, r]; `wounds` are the dragon's by area, and `health` the dwarves'.
 */
export async function openBoard({ dragon = [0, 0], dwarves = [[-1, 0], [0, 1], [2, -2]], wounds = [0, 0, 0, 0], health, netted = false } = {}) {
    const { create } = await import("../board3d.js");
    const state = Object.assign(initialState(sha256("board")), { phase: "play", actionsMax: 2, attack: null });
    Object.assign(state.dragon, { pos: dragon, w: wounds, netted });
    state.dwarves.forEach((d, i) => Object.assign(d, { pos: dwarves[i], hp: health?.[i] ?? d.hp }));
    for (const d of state.dwarves) d.alive = d.hp > 0;
    checkPlaces(state, (what) => {
        throw new Error("no such position: " + what);
    });

    const game = new Game(structuredClone(state));
    const onCue = (name, volume) => game.cues.push({ name, volume, at: game.time, clip: game.board.dragon.clip });
    // each dwarf starts somewhere in his breath: always at the same place here. three.js tells clips apart by random names, so the numbers must differ
    let seed = 0x2f6b1d;
    const random = vi.spyOn(Math, "random").mockImplementation(() => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
    game.board = await create(element(), { dwarves: DWARVES, allowEmulated: true, onCue }).finally(() => random.mockRestore());
    game.refresh({ snap: true });
    game.step(1);
    return game;
}

// The page film.mjs records: the game's own 3D board, driven by a synthetic clock, playing the
// same moves the game sends it. Nothing here poses a figure, so a film shows what a player sees,
// crossfades and effects included.
import * as THREE from "three";
import { create } from "wyrm-board";
import { castAfter } from "../ui/scenes.js";
import { SCENES } from "./film-scenes.js";

/** As in the game (ui/state.js). */
const DWARVES = [
    { name: "Archer", letter: "A", colour: "#3f8f5a" },
    { name: "Warden", letter: "W", colour: "#c9a227" },
    { name: "Netter", letter: "N", colour: "#3d6fb0" },
];

/** Replaces the page's random numbers with a fixed sequence, so every film of a scene is the same. */
function seedRandom() {
    let x = 0x2f6b1d;
    Math.random = () => {
        x = (Math.imul(x, 1103515245) + 12345) >>> 0;
        return x / 4294967296;
    };
}

seedRandom();
const stage = document.getElementById("stage") || document.body.appendChild(Object.assign(document.createElement("div"), { style: "position:relative;width:800px;height:520px" }));
const board = await create(stage, { dwarves: DWARVES, allowEmulated: true });
// the film steps the board itself (see record)
board.renderer.setAnimationLoop(null);
// the scene places the camera
board.controls.update = () => {};
board.limitPan = board.keepCameraClear = () => {};
// a slow software renderer must not lower the resolution
board.adjustResolution = () => {};

/** Shows only the figures and their effects, brightly lit on bare ground: quicker to draw, and faults are easier to see. */
function showPlain() {
    const { scene, dragon, dwarves, crew, ghosts, bases, fire, camera, renderer, composer, weather, particles } = board;
    // what flies from a blow, and the fire; an older checkout (SOURCE) adds the first to the scene as it needs it, and has points for the second.
    // Its dwarves and bases are drawn figure by figure
    const kept = new Set([dragon.figure, crew, ghosts, bases, fire.mesh || fire.points, particles?.mesh, ...dwarves.map((d) => d.figure)]);
    for (const object of scene.children) if (!object.isLight && !kept.has(object)) object.visible = false;
    // the weather shows its own parts again in every frame; an older checkout (SOURCE) has none
    for (const effect of Object.keys(weather?.effects || {})) weather.effects[effect] = false;
    scene.background = new THREE.Color("#3a4048");
    scene.fog.near = 1e5;
    scene.fog.far = 1e6;
    // an older checkout (SOURCE) has none
    if (board.mist) board.mist.amount = 0;
    const light = new THREE.DirectionalLight("#ffffff", 2);
    light.position.set(5, 6, 6);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshLambertMaterial({ color: "#5d6b4a" }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.002;
    scene.add(light, ground);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    composer.render = () => {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
    };
}
if (new URLSearchParams(location.search).has("plain")) showPlain();

let now = 0;

/** A scene's game, with what it leaves out. */
function gameOf({ game }) {
    const { dragon, dwarves, ...world } = structuredClone(game);
    return { ...world, dragon: { netted: false, left: 11, wounds: [0, 0, 0, 0], ...dragon }, dwarves: dwarves.map((d) => ({ hp: 3, alive: true, ...d })) };
}

/** What the board shows of a scene's game: its `game` with the fields the game always sends. */
function viewOf(game, snap) {
    return {
        snap,
        dragon: game.dragon,
        dwarves: game.dwarves,
        targetHexes: [],
        targetDwarves: [],
        hover: null,
        tide: game.tide,
        progress: game.progress,
    };
}

function placeCamera({ eye, at, fov = 32 }) {
    board.camera.clearViewOffset();
    board.camera.fov = fov;
    board.camera.updateProjectionMatrix();
    board.controls.target.fromArray(at);
    board.camera.position.fromArray(eye);
    board.camera.lookAt(board.controls.target);
}

let running = null;

/** Stands scene `name` up, ready to record; returns how many seconds it lasts. */
window.openScene = (name, width, height, view) => {
    const scene = SCENES[name];
    stage.style.width = width + "px";
    stage.style.height = height + "px";
    seedRandom();
    board.resetEnding();
    board.resize();
    const game = gameOf(scene);
    running = { scene, game, t: 0, next: 0 };
    board.update(viewOf(game, true));
    placeCamera(scene.views[view] || Object.values(scene.views)[0]);
    board.time = 0;
    now = board.lastFrame = board.lastTick = board.lastIdle = 1e6;
    // a second of standing still, so the figures have turned to each other when it starts
    for (let i = 0; i < 60; i++) step(1 / 60, false);
    return scene.length;
};

/** Steps the board by `dt` seconds and, if `draw`, renders it. */
function step(dt, draw) {
    const render = board.composer.render;
    if (!draw) board.composer.render = () => {};
    now += dt * 1000;
    board.cameraChanged = true;
    board.loop(now);
    board.composer.render = render;
}

/** Plays the next 60th of a second of the open scene, with the moves due in it. */
export function advance(draw) {
    const { scene, game } = running;
    while (running.next < scene.moves.length && scene.moves[running.next].at <= running.t + 1e-6) {
        const move = scene.moves[running.next++];
        const { dragon, dwarves } = castAfter(game, move.fx);
        Object.assign(game, { dragon, dwarves });
        move.change?.(game);
        board.play(move.fx, move.winner, move.reason, () => {});
        const { reset } = board;
        // the board would jump there, and the film show nothing of the move
        board.reset = () => {
            throw new Error(`the game after the move at ${move.at} s does not follow from its effects`);
        };
        board.update(viewOf(game, false));
        board.reset = reset;
    }
    step(1 / 60, draw);
    running.t += 1 / 60;
}

/**
 * Plays the open scene without drawing it and returns its hardest jolts: where a joint's
 * velocity changes most from one 60th of a second to the next (units a second), as
 * { figure, bone, t, jolt }, the worst of each figure in each fifth of a second, hardest first.
 * A blow that lands is a jolt and should be; one at any other time is a pop.
 */
window.jolts = () => {
    const figures = [["dragon", board.dragon], ...board.dwarves.map((d, i) => [DWARVES[i].name, d])];
    const tracks = figures.flatMap(([figure, { figure: root, bones }]) =>
        Object.values(bones)
            .filter((bone) => !/IK|control|handslot/.test(bone.name))
            .map((bone) => ({ figure, root, bone, at: null, velocity: null })),
    );
    const worst = new Map();
    for (const frames = Math.round(running.scene.length * 60); running.t * 60 < frames; ) {
        advance(false);
        for (const { figure } of [board.dragon, ...board.dwarves]) figure.updateMatrixWorld(true);
        for (const track of tracks) {
            if (!track.root.visible) continue;
            const at = new THREE.Vector3().setFromMatrixPosition(track.bone.matrixWorld);
            const velocity = track.at && at.clone().sub(track.at).multiplyScalar(60);
            if (velocity && track.velocity) {
                const jolt = velocity.distanceTo(track.velocity);
                const key = track.figure + Math.floor(running.t * 5);
                if (!worst.has(key) || worst.get(key).jolt < jolt) worst.set(key, { figure: track.figure, bone: track.bone.name, t: running.t, jolt });
            }
            Object.assign(track, { at, velocity });
        }
    }
    return [...worst.values()].sort((a, b) => b.jolt - a.jolt);
};

/** How long a captioned film takes to fade in from black and out again, in seconds. */
const FADE = 0.3;
const captioned = document.createElement("canvas");

/** The board's picture with `caption` at the bottom left, faded to black at the scene's ends. */
function withCaption(caption) {
    const { width, height } = board.canvas;
    if (captioned.width !== width || captioned.height !== height) Object.assign(captioned, { width, height });
    const g = captioned.getContext("2d");
    g.drawImage(board.canvas, 0, 0);

    const size = height * 0.065;
    const [x, y] = [height * 0.06, height * 0.93];
    const shade = g.createLinearGradient(0, height * 0.78, 0, height);
    shade.addColorStop(0, "rgba(12, 9, 6, 0)");
    shade.addColorStop(1, "rgba(12, 9, 6, 0.7)");
    g.fillStyle = shade;
    g.fillRect(0, height * 0.78, width, height * 0.22);
    g.font = `700 ${size}px Almendra, Georgia, serif`;
    g.fillStyle = "#f3e3bd";
    g.fillText(caption, x, y);

    const { t, scene } = running;
    const dark = 1 - Math.min(1, t / FADE, Math.max(0, scene.length - t) / FADE);
    g.fillStyle = `rgba(0, 0, 0, ${dark})`;
    g.fillRect(0, 0, width, height);
    return captioned;
}

/** Records `count` frames, one every 1/fps seconds, as JPEG data URLs, with the scene's title on them if `caption`. The board itself always steps at 60 a second. */
window.record = (count, fps, caption = false) => {
    const frames = [];
    const steps = Math.round(60 / fps);
    for (let f = 0; f < count; f++) {
        for (let k = 0; k < steps; k++) advance(k === steps - 1);
        const picture = caption ? withCaption(running.scene.title) : board.canvas;
        frames.push(picture.toDataURL("image/jpeg", 0.92));
    }
    return frames;
};

await document.fonts.load("700 40px Almendra");
window.board = board;
window.listScenes = () => Object.fromEntries(Object.entries(SCENES).map(([name, s]) => [name, { views: Object.keys(s.views), title: s.title, length: s.length, reel: s.reel === false ? null : s.reel || Object.keys(s.views)[0] }]));
window.filmReady = true;

/** In a browser on Windows, runs the calls that film.mjs hands out (see windows-browser.mjs) until there are no more. */
async function runCalls() {
    for (;;) {
        const call = await (await fetch("/next")).json();
        if (!call) return window.close();
        const result = await Promise.resolve()
            .then(() => window[call.name](...call.args))
            .then((value) => ({ value }), (error) => ({ error: error.stack || String(error) }));
        await fetch("/result", { method: "POST", body: JSON.stringify(result) });
    }
}
if (new URLSearchParams(location.search).has("calls")) runCalls();

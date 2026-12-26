// The animation harness page: builds the dragon exactly as the game does, bakes its clips,
// and exposes window.harness for run.mjs, which drives it in headless Chromium.
//
// Opened with ?view, it is a viewer instead: the clips play live, the camera orbits with the
// mouse, and the buttons send the dragon's state machine the same events the board sends
// (dragon-states.js), so clips change and crossfade as they do in the game.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Bases } from "../board/bases.js";
import { DWARF_IDLE, loadModels, buildDragon, buildDwarfFigure } from "../board/models.js";
import { bakeClip } from "./bake.js";
import { Blender, LateBones } from "./blend.js";
import { checkClip } from "./check.js";
import { NECK_LATE } from "../board/dragon.js";
import { BITE_CONTACT, BREATHE_FROM_INHALE, CLIP_START_AFTER, DRAGON_CLIPS } from "./dragon-clips.js";
import { clipOf, dragonStates } from "./dragon-states.js";
import { DRAGON_BLOWS, DRAGON_BODY, DRAGON_NECK, Reaction } from "./reaction.js";
import { DragonRig } from "./rig.js";
import { GRIP_CLIPS, recordGrip, withGrip } from "./grip.js";
import { DWARF_SLACK, SLACK, readClip, recordClip } from "./recording.js";
import { makeFall } from "./falls.js";
import { reloadClip } from "./reload.js";
import { boltStops, strikeReaches } from "./landings.js";
import { GUARD_COVERED } from "./strikes.js";

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#2a2622");
scene.add(new THREE.HemisphereLight("#fff3e0", "#3a3020", 1.4));
const sun = new THREE.DirectionalLight("#ffffff", 2.2);
sun.position.set(3, 6, 4);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshStandardMaterial({ color: "#4f6b35" }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
// the dragon's hex and its miniature base, for scale
const hexRing = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 6), new THREE.MeshBasicMaterial({ color: "#d9c59b" }));
hexRing.rotation.x = -Math.PI / 2;
hexRing.position.y = 0.005;
scene.add(hexRing);
// a dwarf-sized post on the next hex, where a bite lands
const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 1, 16), new THREE.MeshStandardMaterial({ color: "#3e6e8c", transparent: true, opacity: 0.6 }));
post.position.set(0, 0.5, Math.sqrt(3));
scene.add(post);

const bases = new Bases();
scene.add(bases);

const models = await loadModels();
const dragon = buildDragon(models);
scene.add(dragon.model);
const clips = Object.fromEntries(DRAGON_CLIPS.map((def) => [def.name, bakeClip(dragon, def)]));
const loops = new Set(DRAGON_CLIPS.filter((def) => def.loop).map((def) => def.name));
const mixer = new THREE.AnimationMixer(dragon.root);

/** Shows clip `name` at time `t` (no clip: the rest pose). */
function pose(name, t = 0) {
    mixer.stopAllAction();
    if (name) {
        const action = mixer.clipAction(clips[name]);
        // a one-shot clip holds its last frame at its end, instead of wrapping round to its start
        if (!loops.has(name)) {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
        }
        action.play();
        mixer.setTime(t);
    }
    dragon.model.updateMatrixWorld(true);
}

/** Every bone: its parent and position in model space, in the current pose. */
function rig() {
    dragon.model.updateWorldMatrix(true, true);
    return Object.entries(dragon.bones).map(([name, bone]) => ({
        name,
        parent: bone.parent && bone.parent.isBone ? bone.parent.name : null,
        pos: bone.getWorldPosition(new THREE.Vector3()).toArray().map((x) => +x.toFixed(3)),
    }));
}

// camera views of the dragon: side (from its left), right (from its right), three-quarter
// front, head-on, back, top, and the game's view (from above and in front, to its left)
const VIEWS = {
    side: { eye: [4.4, 1.4, 0.2], at: [0, 0.75, 0.2] },
    right: { eye: [-4.4, 1.4, 0.2], at: [0, 0.75, 0.2] },
    front: { eye: [1.6, 1.6, 4.0], at: [0, 0.75, 0.3] },
    head: { eye: [0, 1.2, 4.4], at: [0, 0.75, 0.4] },
    back: { eye: [0.6, 1.4, -3.8], at: [0, 0.65, -0.3] },
    top: { eye: [0.01, 5.0, 0.2], at: [0, 0, 0.2] },
    game: { eye: [2.2, 3.4, 3.0], at: [0, 0.45, 0] },
    // from the left, framing the dragon and the dwarf it bites
    reach: { eye: [3.6, 1.3, 0.9], at: [0, 0.65, 0.8] },
    // close up on the head, from in front and to its left
    face: { eye: [1.3, 1.4, 2.0], at: [0, 1.15, 0.6] },
    // close up on the left hind leg, from its left
    haunch: { eye: [2.4, 0.7, -0.3], at: [0, 0.35, -0.3] },
};

/** Renders the scene from `view`: a name in VIEWS, or a camera spot `{ eye, at }`. */
function render(view, width, height) {
    renderer.setSize(width, height);
    // the post stands between the camera and the dragon in the head-on view, and only the dragon needs it
    post.visible = view !== "head" && dragon.model.visible;
    const v = typeof view === "string" ? VIEWS[view] : view;
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 50);
    camera.position.fromArray(v.eye);
    camera.lookAt(new THREE.Vector3().fromArray(v.at));
    renderer.render(scene, camera);
    return renderer.domElement;
}

/**
 * A contact sheet of clip `name`: one row per view, one column per sampled time, each cell
 * labelled with its time. A single moment (`at`, or the rest pose) puts its views side by
 * side instead. Returns a PNG data URL.
 */
function sheet(name, { views = ["side", "front", "top"], frames = 8, size = 260, at = null } = {}) {
    const clip = name ? clips[name] : null;
    const duration = clip ? clip.duration : 0;
    const count = clip && at === null ? frames : 1;
    const across = count === 1;
    const out = document.createElement("canvas");
    out.width = size * (across ? views.length : count);
    out.height = size * (across ? 1 : views.length);
    const g = out.getContext("2d");
    g.font = "bold 15px sans-serif";
    for (let col = 0; col < count; col++) {
        // a loop's end is its start again, so its columns stop short of it
        const t = !clip ? 0 : at !== null ? at : (duration * col) / (loops.has(name) ? count : Math.max(1, count - 1));
        pose(name, t);
        views.forEach((view, row) => {
            const [x, y] = across ? [row * size, 0] : [col * size, row * size];
            g.drawImage(render(view, size, size), x, y);
            g.fillStyle = "#fff";
            g.fillText((name || "rest") + " " + view + " t=" + t.toFixed(2), x + 6, y + 18);
        });
    }
    return out.toDataURL("image/png");
}

/** Dwarf i as the board shows him, built the first time he is asked for. */
const dwarves = [];
function dwarf(i) {
    if (!dwarves[i]) {
        const built = buildDwarfFigure(models, i, "#b08a3f", bases);
        const rest = Object.values(built.bones).map((bone) => ({ bone, q: bone.quaternion.clone(), p: bone.position.clone() }));
        dwarves[i] = { ...built, rest, mixer: new THREE.AnimationMixer(built.root) };
        scene.add(built.figure);
    }
    return dwarves[i];
}

/** A contact sheet of dwarf i's clips: one row per clip in `names`, each cell labelled with its time. Returns a PNG data URL. */
function dwarfSheet(names, i, { frames = 8, size = 220, eye = [1.7, 0.95, 1.7], at = [0, 0.5, 0] } = {}) {
    const d = dwarf(i);
    dragon.model.visible = false;
    dwarves.forEach((other) => (other.figure.visible = other === d));
    const out = document.createElement("canvas");
    out.width = size * frames;
    out.height = size * names.length;
    const g = out.getContext("2d");
    g.font = "bold 13px sans-serif";
    names.forEach((name, row) => {
        const find = (n) => models.clips.find((c) => c.name === n);
        const clip = name === "Reload" ? reloadClip(d, find(DWARF_IDLE[i])) : find(name);
        if (!clip) throw new Error("no dwarf clip " + name);
        d.mixer.stopAllAction();
        const action = d.mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.reset().play();
        for (let col = 0; col < frames; col++) {
            const t = (clip.duration * col) / Math.max(1, frames - 1);
            action.time = 0;
            action.paused = false;
            d.mixer.setTime(0);
            action.time = t;
            d.mixer.update(0);
            g.drawImage(render({ eye, at }, size, size), col * size, row * size);
            g.fillStyle = "#fff";
            g.fillText(name + " " + t.toFixed(2), col * size + 5, row * size + 15);
        }
    });
    dragon.model.visible = true;
    return out.toDataURL("image/png");
}

/**
 * Makes dwarf i's death (see falls.js). Returns its recording for dwarf-falls.json, and a
 * contact sheet of it from the side, the front and above; `lowest` is how far below the ground
 * any vertex sank, and `reach` how far from the middle of his hex he and his things came to lie.
 */
function fallSheet(i, { frames = 12, size = 240 } = {}) {
    const d = dwarf(i);
    dragon.model.visible = false;
    dwarves.forEach((other) => (other.figure.visible = other === d));
    d.mixer.stopAllAction();
    const { times, lands, frames: bones } = makeFall(d, models.clips, i);

    const show = (k) => {
        for (const [name, { q, p, s }] of Object.entries(bones)) {
            const part = d.root.getObjectByName(name);
            part.quaternion.fromArray(q[k]);
            if (p) part.position.fromArray(p[k]);
            if (s) part.scale.fromArray(s[k]);
        }
        d.root.updateMatrixWorld(true);
    };
    const lowestAndReach = () => {
        let lowest = Infinity;
        let reach = 0;
        const point = new THREE.Vector3();
        d.root.traverse((mesh) => {
            if (!mesh.isMesh) return;
            for (let v = 0; v < mesh.geometry.attributes.position.count; v++) {
                if (mesh.isSkinnedMesh) mesh.getVertexPosition(v, point);
                else point.fromBufferAttribute(mesh.geometry.attributes.position, v);
                point.applyMatrix4(mesh.matrixWorld);
                lowest = Math.min(lowest, point.y);
                reach = Math.max(reach, Math.hypot(point.x, point.z));
            }
        });
        return { lowest, reach };
    };

    const views = [{ eye: [2.9, 0.9, -0.5], at: [0, 0.4, -0.5] }, { eye: [0.9, 1.3, 2.4], at: [0, 0.3, -0.5] }, { eye: [0.01, 3.4, -0.5], at: [0, 0, -0.5] }];
    const out = document.createElement("canvas");
    out.width = size * frames;
    out.height = size * views.length;
    const g = out.getContext("2d");
    g.font = "bold 13px sans-serif";
    d.base.visible = false;
    for (let col = 0; col < frames; col++) {
        const k = Math.round(((times.length - 1) * col) / (frames - 1));
        show(k);
        views.forEach((view, row) => {
            g.drawImage(render(view, size, size), col * size, row * size);
            g.fillStyle = "#fff";
            g.fillText("t=" + times[k].toFixed(2), col * size + 5, row * size + 15);
        });
    }
    const sunk = times.map((t, k) => (show(k), { t, lowest: lowestAndReach().lowest }));
    const { reach } = lowestAndReach();
    dragon.model.visible = true;

    const tracks = Object.entries(bones).flatMap(([name, { q, p, s }]) => [
        new THREE.QuaternionKeyframeTrack(name + ".quaternion", times, q.flat()),
        ...(p ? [new THREE.VectorKeyframeTrack(name + ".position", times, p.flat())] : []),
        ...(s ? [new THREE.VectorKeyframeTrack(name + ".scale", times, s.flat())] : []),
    ]);
    const recording = { lands: +lands.toFixed(2), ...recordClip(new THREE.AnimationClip("Fall", times[times.length - 1], tracks), DWARF_SLACK) };
    return { sheet: out.toDataURL("image/png"), recording, sunk: sunk.filter((s) => s.lowest < -0.005), reach };
}

/**
 * The clips a blow can land in, with when it does and the heaviest blows that do (see DRAGON_BLOWS).
 * `within` is how far to the side they come from at most, in degrees: the dragon turns to a blow
 * that it guards against and to the dwarf it bites, and wounds come from anywhere. They also hit
 * it while it looks to its right or left (`glances`, seconds into the idle), and its neck goes over to
 * the clip late (see dragonWounded in board/dragon.js).
 */
const STRUCK_CLIPS = {
    hurt: { at: 0, within: 180, glances: [2.3, 5.2], blows: { weapon: DRAGON_BLOWS.weapon(2), bolt: DRAGON_BLOWS.bolt(3) } },
    guard: { at: GUARD_COVERED, within: 90, blows: { guarded: DRAGON_BLOWS.guarded } },
    biteBlocked: { at: BITE_CONTACT, within: 45, blows: { parried: DRAGON_BLOWS.parried } },
    biteParried: { at: BITE_CONTACT, within: 45, blows: { parried: DRAGON_BLOWS.parried } },
    fall: { at: 0, within: 180, glances: [2.3, 5.2], blows: { weapon: DRAGON_BLOWS.weapon(2) } },
};
const reaction = new Reaction(dragon.model, dragon.bones, DRAGON_BODY);
const neck = new LateBones(DRAGON_NECK.map((name) => dragon.bones[name]));

/**
 * What a blow of `kind` from `degrees` (0 in front, 90 from the dragon's left) does to clip
 * `name`, or, without a `kind`, the clip by itself: how far the reaction turns a bone at most (degrees)
 * and moves a standing foot, and what checkClip finds while the body springs back, as { fault: value }.
 * `glance` is one of the clip's glances, if it has any.
 * "wingR arm through wingR fore" is no fault of a blow: it is a fold of skin, two triangles, at the
 * right elbow, which touches itself in the idle and the walk as well.
 */
function blowFaults(name, kind, degrees, glance) {
    const { at, blows } = STRUCK_CLIPS[name];
    const blow = blows[kind] || { size: 0, height: 0 };
    const angle = (degrees * Math.PI) / 180;
    reaction.clear();
    neck.clear();
    if (glance !== undefined) {
        pose("idle", glance);
        neck.keep(at, NECK_LATE);
    }
    reaction.hit(at + (blow.late || 0), new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)), blow);
    const bones = Object.entries(dragon.bones);
    const most = { turn: 0, bone: "", drift: 0, foot: "" };
    const layer = (t) => {
        neck.pose(t);
        const before = bones.map(([, bone]) => bone.getWorldQuaternion(new THREE.Quaternion()));
        reaction.pose(t);
        bones.forEach(([boneName, bone], i) => {
            const turned = THREE.MathUtils.radToDeg(before[i].angleTo(bone.getWorldQuaternion(new THREE.Quaternion())));
            if (turned > most.turn) Object.assign(most, { turn: turned, bone: boneName });
        });
        for (const { end, at: spot, holds } of reaction.isActive(t) ? reaction.limbs : []) {
            const drift = holds < 1 ? 0 : end.getWorldPosition(new THREE.Vector3()).distanceTo(spot);
            if (drift > most.drift) Object.assign(most, { drift, foot: end.name });
        }
        return () => {
            reaction.release();
            neck.release();
        };
    };
    const faults = checkClip(dragon, mixer, clips[name], { from: at, to: at + 0.6, layer });
    return { most, faults: Object.fromEntries(faults.map(({ fault, value }) => [fault.replace(/ at .*/, ""), value])) };
}

/** Records the dragon's clips, the Archer's grip and reload and where the dwarves' blows land for clips.json (see recording.js). */
function record() {
    const archer = dwarf(0);
    archer.mixer.stopAllAction();
    const find = (name) => models.clips.find((c) => c.name === name);
    // his grip first: the reload starts from it, and he strikes with it
    const grip = Object.fromEntries(GRIP_CLIPS.map((name) => [name, recordGrip(archer, find(name))]));
    for (const name of GRIP_CLIPS) withGrip(find(name), grip[name]);
    archer.mixer.uncacheRoot(archer.root);
    const idle = find(DWARF_IDLE[0]);
    // the dragon's own unit is a fortieth of the board's
    const slack = { ...SLACK, value: SLACK.value / dragon.root.scale.x };
    const dragonClips = Object.fromEntries(Object.entries(clips).map(([name, clip]) => [name, recordClip(clip, slack)]));
    // a recording strays a little from its clip, which at the end of the neck adds up to centimetres: the blows are tried on what the game plays
    for (const [name, recording] of Object.entries(dragonClips)) clips[name] = readClip(name, recording);
    const struck = { dragon, pose, dwarves: [0, 1, 2].map(dwarf), clipNamed: find };
    return { dragon: dragonClips, reload: recordClip(reloadClip(archer, idle)), grip, strikes: strikeReaches(struck), bolts: boltStops(struck) };
}

/** The live viewer (see the top of this file). */
function startViewer() {
    document.body.style.cssText = "margin:0;overflow:hidden;background:#100f0f;font:15px system-ui,sans-serif;color:#cecdc3";
    const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 50);
    camera.position.set(3.2, 1.8, 3.6);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.6, 0.4);
    controls.update();
    const resize = () => {
        renderer.setSize(innerWidth, innerHeight);
        camera.aspect = innerWidth / innerHeight;
        camera.updateProjectionMatrix();
    };
    addEventListener("resize", resize);
    resize();

    const actions = {};
    for (const def of DRAGON_CLIPS) {
        const action = mixer.clipAction(clips[def.name]);
        if (!def.loop) {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
        }
        actions[def.name] = action;
    }
    let current = actions.idle;
    current.play();
    const blender = new Blender(current);
    const states = dragonStates((to, from, at) => {
        const next = actions[clipOf(to)];
        next.reset();
        // a bite from the rear skips its wind-up, and a breath from the inhale its draw, as on the board
        next.time = at;
        next.play();
        blender.fadeTo(next, 0.2);
        current = next;
        label.textContent = to;
    }, CLIP_START_AFTER);
    mixer.addEventListener("finished", (e) => {
        if (e.action === current) states.send("finished");
    });

    const bar = document.createElement("div");
    bar.style.cssText = "position:fixed;left:12px;top:12px;display:flex;gap:6px;flex-wrap:wrap;align-items:center";
    const button = (text, onClick) => {
        const b = document.createElement("button");
        b.textContent = text;
        b.style.cssText = "padding:7px 12px;border-radius:6px;border:1px solid #403e3c;background:#1c1b1a;color:#cecdc3;font:inherit;cursor:pointer";
        b.addEventListener("click", onClick);
        bar.appendChild(b);
        return b;
    };
    const EVENTS = [
        ["take off", "takeoff"],
        ["land", "land"],
        ["rear", "rear"],
        ["bite", "bite"],
        ["blocked bite", "biteBlocked"],
        ["inhale", "inhale"],
        ["breathe", "breathe"],
        ["roar", "roar"],
        ["hurt", "hurt"],
        ["guard", "guard"],
        ["fall", "fall"],
        ["reset", "reset"],
    ];
    for (const [text, event] of EVENTS)
        button(text, () => {
            if (event !== "inhale") return states.send(event);
            // as on the board (see dragonInhale), the dragon braces with the breath's opening, then holds the inhale
            states.send("inhale");
            setTimeout(() => states.send("braced"), (BREATHE_FROM_INHALE * 1000) / speed);
        });
    let speed = 1;
    const speedButton = button("speed 1x", () => {
        speed = speed === 1 ? 0.5 : speed === 0.5 ? 0.25 : 1;
        speedButton.textContent = "speed " + speed + "x";
    });
    const label = document.createElement("span");
    label.style.cssText = "margin-left:8px;color:#3aa99f";
    label.textContent = "idle";
    bar.appendChild(label);
    document.body.appendChild(bar);

    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
        const dt = clock.getDelta() * speed;
        blender.update(dt);
        mixer.update(dt);
        renderer.render(scene, camera);
    });
}

window.harness = { THREE, scene, dragon, models, clips, mixer, pose, rig, sheet, dwarfSheet, fallSheet, record, render, DragonRig, check: (name, options) => checkClip(dragon, mixer, clips[name], options), struck: Object.entries(STRUCK_CLIPS).map(([name, { blows, within, glances = [undefined] }]) => ({ name, within, glances, kinds: Object.keys(blows) })), blowFaults };
if (new URLSearchParams(location.search).has("view")) startViewer();
window.harnessReady = true;

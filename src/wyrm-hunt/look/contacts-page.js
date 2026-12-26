// The page look.mjs opens to measure the fights: the film page's board plays every blow, bite, guard,
// dive and high five of the game, and the Archer's reload, and at the moment the board lets one land, or he takes
// hold of something, this says how far the two are from each other, and draws the moment from two sides.
import * as THREE from "three";
import { SCENES } from "../anim/film-scenes.js";
import { depthIn, gapBetween, isHeld, measure, meshesIn, surface } from "../anim/contact.js";
import { advance } from "../anim/film-page.js";
import { GRIP_APART, RELOAD_HOLDS, STIRRUP, quiverBolt } from "../anim/reload.js";
import { BOLT_LENGTH, BOWSTRING, DWARF_SHIELD, LOADED_BOLT, STRING_DRAW, STRING_MIDDLE } from "../board/models.js";

const { board } = window;
const NAMES = ["Archer", "Warden", "Netter"];

/** The triangles of `meshes` as the board poses them now (see anim/contact.js). */
function posed(meshes, ofBone) {
    // nothing has been drawn, which is when the bones' places are worked out
    for (const { figure } of [board.dragon, ...board.dwarves]) figure.updateMatrixWorld(true);
    return surface(meshes, ofBone);
}

/** What dwarf `i` holds, and his body without it and without the net on his back. */
const weapons = (i, name = /./) => posed(meshesIn(board.dwarves[i].root, (o) => isHeld(o) && name.test(o.name)));
const body = (i, ofBone) => posed(meshesIn(board.dwarves[i].root, (o) => o.isSkinnedMesh), ofBone);
const hide = (ofBone) => posed(meshesIn(board.dragon.model), ofBone);
const JAWS = /^(Head|Jaw|Cheek|SkullControl)/;

/* ---- the situations ----------------------------------------------------------------------------- */

/** The hexes round the dragon in the middle, by how far to its left they lie, in degrees. */
const ROUND = { 0: [0, 1], 60: [1, 0], 120: [1, -1], 180: [0, -1], "-120": [-1, 0], "-60": [-1, 1] };
const FAR = [[2, -2], [-2, 0]];

/** Dwarf `i` on the hex `side` of the dragon, another who holds its eye in front, and the rest away. */
function standing(i, side) {
    const dwarves = NAMES.map(() => null);
    dwarves[i] = { pos: ROUND[side] };
    const others = NAMES.map((_, n) => n).filter((n) => n !== i);
    if (side !== 0) dwarves[others.shift()] = { pos: ROUND[0], watched: true };
    others.forEach((n, k) => (dwarves[n] = { pos: FAR[k] }));
    return { dragon: { pos: [0, 0] }, dwarves };
}

const attack = (k, by, targets) => ({ t: "attack", k, by, targets });
const FIRE = { t: "fire", dir: 5 };

/** Runs `fn(...arguments)` right after each call of the board's method `name`. */
function after(name, fn) {
    const method = Object.getPrototypeOf(board)[name];
    board[name] = function (...args) {
        const result = method.apply(this, args);
        fn(...args);
        return result;
    };
}

/** What `board[name]` was called with in this step, by the methods that mark a contact. */
let landed = {};
for (const name of ["dragonReels", "shakeDwarf", "shoveDwarf"]) after(name, (...args) => (landed[name] = args));
/** Where the sparks of a guard against fire, or of the dwarves' hands, flew in this step. */
let sparkAt = {};
after("impact", (name, at) => (sparkAt[name] = at.clone()));

const awayFromDragon = (i) => board.awayFromDragon(board.dwarves[i]);

/** Every contact of the game: who meets whom, what is played, when it lands, and what is measured then. */
function situations({ sides, waits }) {
    const list = [];
    for (const i of [0, 1, 2]) {
        for (const side of sides)
            for (const wait of waits) {
                const game = standing(i, side);
                const lands = () => landed.dragonReels;
                const strike = (fx, after = wait) => [{ at: 0.4 + after, fx: [attack("strike", [i], [-1])] }, { at: 1.4 + after, fx }];
                const netted = { ...game, dragon: { ...game.dragon, netted: true } };
                // in the net it throws its head about, so more moments of that
                for (const later of [wait, wait + 0.81]) list.push({ kind: "netted", label: `${NAMES[i]} strikes it in the net, ${side}, after ${round(later)} s`, i, game: netted, moves: strike([{ t: "wound", area: 0 }], later), lands, measure: () => measure(weapons(i), hide(), awayFromDragon(i)) });
                list.push({ kind: "strike", label: `${NAMES[i]} strikes, ${side}, after ${wait} s`, i, game, moves: strike([{ t: "wound", area: 0 }]), lands, measure: () => measure(weapons(i), hide(), awayFromDragon(i)) });
                // it turns to him before he lands
                if (wait === waits[0]) list.push({ kind: "guard", label: `${NAMES[i]} on its guard, from ${side}`, i, game, moves: strike([{ t: "block", target: -1 }]), lands, measure: () => measure(weapons(i), hide(), awayFromDragon(i)) });
            }
        // two strike together, and its guard turns between them
        const other = (i + 1) % 3;
        for (const side of [60, 120, 180]) {
            const pair = standing(i, 0);
            pair.dwarves[other] = { pos: ROUND[side] };
            list.push({
                kind: "rally",
                label: `${NAMES[i]} and ${NAMES[other]} on its guard, ${side} apart`,
                i,
                game: pair,
                moves: [{ at: 0.4, fx: [attack("rally", [i, other], [-1])] }, { at: 1.4, fx: [{ t: "block", target: -1 }] }],
                lands: () => landed.dragonReels,
                measure: () => {
                    const [a, b] = [i, other].map((n) => measure(weapons(n), hide(), awayFromDragon(n)));
                    return a.gap + a.back > b.gap + b.back ? a : b;
                },
            });
        }
        const near = standing(i, 0);
        const bite = (fx) => [{ at: 0.4, fx: [attack("bite", [], [i])] }, { at: 2, fx }];
        const toDragon = () => awayFromDragon(i).negate();
        list.push({ kind: "bite", label: `bite on the ${NAMES[i]}`, i, game: near, moves: bite([{ t: "hit", target: i, dmg: 1 }]), lands: () => landed.shakeDwarf, measure: () => measure(hide(JAWS), body(i), toDragon()) });
        const guard = DWARF_SHIELD[i] ? /Shield/ : /./;
        list.push({ kind: "parry", label: `bite on the ${NAMES[i]}'s guard`, i, game: near, moves: bite([{ t: "block", target: i }]), lands: () => landed.shoveDwarf, measure: () => measure(hide(JAWS), weapons(i, guard), toDragon()) });
        // the dragon's fire: where the sparks fly off his guard, and where it strikes him who has none
        const fire = (fx) => [{ at: 0.4, fx: [FIRE, attack("fire", [], [i])] }, { at: 2.4, fx }];
        const sparks = () => sparkAt.fire;
        const spot = (what) => () => ({ gap: what().boundsTree.closestPointToPoint(sparkAt.fire ?? board.fireStrikePoint(i, false), {}).distance, deep: 0, back: 0 });
        list.push({ kind: "fire", label: `fire on the ${NAMES[i]}'s guard`, i, game: near, moves: fire([{ t: "block", target: i }]), lands: sparks, measure: spot(() => weapons(i, guard)) });
        list.push({ kind: "fire", label: `fire on the ${NAMES[i]}`, i, game: near, moves: fire([{ t: "hit", target: i, dmg: 1 }]), lands: () => board.dwarves[i].states.current === "thrown", measure: spot(() => body(i)) });
    }
    for (const [side, netted, far] of [0, 60, -60, 120, -120, 180].flatMap((side) => [false, true].flatMap((netted) => [1, 2, 3].map((far) => [side, netted, far])))) {
        const game = { dragon: { pos: [0, 0], netted }, dwarves: [{ pos: ROUND[side].map((x) => x * far) }, { pos: side ? ROUND[0] : [2, -1] }, { pos: [-1, -1] }] };
        for (const fx of [{ t: "wound", area: 0 }, ...(side || netted ? [] : [{ t: "block", target: -1 }])])
            list.push({
                kind: "bolt",
                label: `bolt ${netted ? "into the net " : ""}${fx.t === "block" ? "on its guard" : "from " + side}, ${far} hexes away`,
                i: 0,
                game,
                moves: [{ at: 0.4, fx: [attack("crossbow", [0], [-1])] }, { at: 1.4, fx: [fx] }],
                lands: () => landed.dragonReels,
                at: () => boltTip.clone(),
                measure: () => ({ gap: hide().boundsTree.closestPointToPoint(boltTip, {}).distance, deep: 0, back: 0 }),
            });
    }
    // the Archer's reload: what takes hold of what, as he comes to it (RELOAD_HOLDS)
    const archer = board.dwarves[0];
    const crossbow = archer.root.getObjectByName(BOWSTRING).parent;
    const string = archer.root.getObjectByName(BOWSTRING);
    const inBow = (x, y, z) => crossbow.localToWorld(new THREE.Vector3(x, y, z));
    const onString = (side) => inBow(side * GRIP_APART, STRING_MIDDLE.y, STRING_MIDDLE.z - STRING_DRAW * string.morphTargetInfluences[0]);
    // as they are before the clip moves them: the bolt, and the slots in his fists, of which the right one keeps the crossbow in its place
    const loaded = archer.root.getObjectByName(LOADED_BOLT);
    const onDeck = loaded.position.clone();
    const palms = { l: archer.bones.handslotl.position.clone(), r: archer.bones.handslotr.position.clone() };
    const fist = (side) => archer.bones["hand" + side].localToWorld(palms[side].clone());
    const fromFist = (side, to) => fist(side).distanceTo(to);
    const onBolt = (at, up) => {
        // the nearest place on its shaft or its feathers
        const along = THREE.MathUtils.clamp(fist("l").sub(at).dot(up), -BOLT_LENGTH, 0);
        return fromFist("l", at.clone().addScaledVector(up, along));
    };
    const holds = {
        "right foot in the stirrup": ["stirrup", () => body(0, /^(toes|foot)r$/).boundsTree.closestPointToPoint(inBow(...STIRRUP), {}).distance],
        "both hands on the string": ["string", () => Math.max(fromFist("l", onString(1)), fromFist("r", onString(-1)))],
        "both hands on the string at the catch": ["catch", () => Math.max(fromFist("l", onString(1)), fromFist("r", onString(-1)))],
        "left hand at the quiver": ["quiver", () => {
            const { at, up } = quiverBolt(archer.root);
            return onBolt(at, up);
        }],
        "left hand on the bolt": ["deck", () => onBolt(loaded.localToWorld(new THREE.Vector3(0, 0, -BOLT_LENGTH / 2)), new THREE.Vector3(0, 0, -1).transformDirection(loaded.matrixWorld))],
        "bolt in its place on the deck": ["deck", () => crossbow.localToWorld(onDeck.clone()).distanceTo(crossbow.localToWorld(loaded.position.clone()))],
    };
    for (const [label, [hold, distance]] of Object.entries(holds))
        list.push({
            kind: "reload",
            label: `reload: ${label}`,
            i: 0,
            game: SCENES.crossbow.game,
            moves: SCENES.crossbow.moves,
            lands: () => archer.clip === "Reload" && archer.actions.Reload.time >= RELOAD_HOLDS[hold],
            measure: () => (archer.figure.updateMatrixWorld(true), { gap: distance(), deep: 0, back: 0 }),
        });
    // where they stand when the dragon falls: next to each other, in a row away from it, and (two) with it between them
    const beside = [[-1, 1], [0, 1], [1, 0]];
    const row = [[0, 1], [0, 2], [0, 3]];
    const opposite = [[0, 1], [0, -1], [2, -1]];
    for (const [places, stand, dead] of [[beside, "side by side", null], [beside, "side by side", 0], [beside, "side by side", 1], [beside, "side by side", 2], [row, "in a row", null], [opposite, "with it between them", 2]]) {
        const alive = [0, 1, 2].filter((i) => i !== dead);
        const game = { dragon: { pos: [0, 0], left: 1 }, dwarves: places.map((pos) => ({ pos })) };
        if (dead !== null) Object.assign(game.dwarves[dead], { alive: false, hp: 0 });
        const hands = () => alive.map((i) => body(i, /^(hand|wrist)r$/));
        list.push({
            kind: "high five",
            label: `high five of ${alive.map((i) => NAMES[i]).join(", ")}, ${stand}`,
            i: alive[0],
            game,
            moves: [{ at: 0.4, fx: [attack("strike", [alive[0]], [-1])] }, { at: 1.4, fx: [{ t: "wound", area: 0 }], winner: 1, reason: "wounds", change: (g) => (g.dragon.left = 0) }],
            lands: () => sparkAt.clap,
            at: () => sparkAt.clap,
            measure: () => {
                const all = hands();
                const pairs = all.flatMap((a, k) => all.slice(k + 1).map((b) => measure(a, b, new THREE.Vector3(0, 1, 0))));
                return { gap: Math.max(...pairs.map((m) => m.gap)), deep: Math.max(...pairs.map((m) => m.deep)), back: 0 };
            },
        });
    }
    return list;
}

/** Where the tip of the bolt in the air was last. */
let boltTip = new THREE.Vector3();
function followBolt() {
    const bolt = board.bolts[0];
    if (!bolt?.holder.visible) return;
    bolt.holder.updateWorldMatrix(true, true);
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(bolt.holder.quaternion);
    let most = -Infinity;
    const p = new THREE.Vector3();
    for (const mesh of meshesIn(bolt.holder))
        for (let v = 0; v < mesh.geometry.attributes.position.count; v++) {
            mesh.getVertexPosition(v, p).applyMatrix4(mesh.matrixWorld);
            if (p.dot(ahead) > most) {
                most = p.dot(ahead);
                boltTip = p.clone();
            }
        }
}

/* ---- pictures ------------------------------------------------------------------------------------ */

const SIZE = [460, 380];

/** The board as it stands, from the dragon's left and from obliquely above, side by side. */
function pictures(at, across) {
    const canvas = Object.assign(document.createElement("canvas"), { width: SIZE[0] * 2, height: SIZE[1] });
    const g = canvas.getContext("2d");
    [new THREE.Vector3(0, 0.12, 0).addScaledVector(across, 1), new THREE.Vector3(0, 1.3, 0).addScaledVector(across, -0.75)].forEach((way, k) => {
        board.camera.fov = 24;
        board.camera.updateProjectionMatrix();
        board.camera.position.copy(at).addScaledVector(way.normalize(), 4.2);
        board.camera.lookAt(at);
        board.composer.render();
        g.drawImage(board.canvas, k * SIZE[0], 0, ...SIZE);
    });
    return canvas;
}

/* ---- the commands -------------------------------------------------------------------------------- */

/** Stands `scene` up, plays it until its blow lands (at most 12 seconds) and returns whether it did. */
function play({ game, moves, lands }) {
    SCENES.contact = { game, moves, length: 12, views: { side: { eye: [4, 2, 4], at: [0, 0.6, 0.8] } } };
    window.openScene("contact", ...SIZE);
    const watched = game.dwarves.findIndex((d) => d.watched);
    // the dragon watches the nearest dwarf: this one is, by a hair
    if (watched >= 0) board.dwarves[watched].figure.position.multiplyScalar(0.999);
    for (let step = 0; step < 12 * 60; step++) {
        landed = {};
        sparkAt = {};
        advance(false);
        followBolt();
        if (lands()) return true;
    }
    return false;
}

const round = (x) => +x.toFixed(3);

/** Plays every contact of the given kinds (none: all) and measures it; `sides` and `waits` say from where dwarves strike and how long into the dragon's idle. */
window.contacts = (kinds, options) =>
    situations(options)
        .filter(({ kind }) => !kinds.length || kinds.includes(kind))
        .map((situation) => {
            const { label, kind, i } = situation;
            if (!play(situation)) return { label, kind, missed: true };
            const { gap, deep, back } = situation.measure();
            const dwarf = board.dwarves[i].figure.position.clone();
            const at = situation.at?.() ?? dwarf.clone().multiplyScalar(0.62).setY(0.6);
            const away = dwarf.clone().setY(0).normalize();
            const picture = options.pictures ? pictures(at, new THREE.Vector3(away.z, 0, -away.x)).toDataURL("image/jpeg", 0.9) : null;
            return { label, kind, gap: round(gap), deep: round(deep), back: round(back), picture };
        });

/** How high the lowest corner of dwarf `i` is above the top of his base while he dives and stands up again: the least and the most. */
window.dive = (i, wantsPictures) => {
    // he dives when another stands behind him in the line
    const other = (i + 1) % 3;
    const dwarves = [];
    dwarves[i] = { pos: [0, 0] };
    dwarves[other] = { pos: [0, 1] };
    dwarves[3 - i - other] = { pos: [2, -2] };
    const fx = [{ t: "block", target: i }, { t: "hit", target: other, dmg: 1 }];
    SCENES.contact = { game: { dragon: { pos: [0, -2] }, dwarves }, moves: [{ at: 0.4, fx: [FIRE, attack("fire", [], [i, other])] }, { at: 2.4, fx }], length: 8, views: { side: { eye: [4, 2, 4], at: [0, 0.6, 0.8] } } };
    window.openScene("contact", ...SIZE);
    const heights = [];
    const shots = [];
    const d = board.dwarves[i];
    for (let step = 0; step < 8 * 60; step++) {
        advance(false);
        const { current, doing } = d.states;
        if (current !== "duck") {
            if (heights.length) break;
            continue;
        }
        if (step % 3) continue;
        const geometry = body(i);
        geometry.computeBoundingBox();
        heights.push({ t: doing.t, height: geometry.boundingBox.min.y - 0.09 });
        if (wantsPictures && heights.length % 5 === 0) shots.push(pictures(d.figure.position.clone().setY(0.4), new THREE.Vector3(1, 0, 0)).toDataURL("image/jpeg", 0.9));
    }
    const by = heights.toSorted((a, b) => a.height - b.height);
    return { low: round(by[0].height), lowAt: round(by[0].t), high: round(by.at(-1).height), highAt: round(by.at(-1).t), pictures: shots };
};

/** Two crossings with less than this between them are one, in seconds: a thin haft slips in and out. */
const SAME_CROSSING = 0.04;

/**
 * Dwarf `i` dies next to the dragon of a bite, or of its fire. For everything he holds: when it is in the
 * dragon, from the moment the jaws close on him or the fire kills him until he lies still, as { from, to, deep }
 * in seconds after the killing blow (so less than 0 while the jaws hold him).
 */
window.death = (i, how, wantsPictures) => {
    const fx = [{ t: "hit", target: i, dmg: 3 }, { t: "dead", target: i }];
    const attacks = how === "fire" ? [FIRE, attack("fire", [], [i])] : [attack("bite", [], [i])];
    SCENES.contact = { game: standing(i, 0), moves: [{ at: 0.4, fx: attacks }, { at: how === "fire" ? 2.4 : 2, fx }], length: 8, views: { side: { eye: [4, 2, 4], at: [0, 0.6, 0.8] } } };
    window.openScene("contact", ...SIZE);
    const d = board.dwarves[i];
    const things = [d.bones.handslotr, d.bones.handslotl].flatMap((slot) => slot.children.filter((o) => o.isMesh)).map((mesh) => ({ mesh, name: mesh.name, crossings: [] }));
    const shots = [];
    for (let step = 0; step < 8 * 60; step++) {
        advance(false);
        const { current, doing } = d.states;
        const isDead = current === "fall";
        if (!isDead && current !== "bitten") continue;
        const dragon = hide();
        const t = round(isDead ? doing.t : doing.t - doing.length);
        for (const { mesh, crossings } of things) {
            const thing = posed(meshesIn(mesh));
            if (gapBetween(thing, dragon)) continue;
            let crossing = crossings.at(-1);
            if (!crossing || t - crossing.to > SAME_CROSSING) crossings.push((crossing = { from: t, deep: 0 }));
            crossing.to = t;
            crossing.deep = Math.max(crossing.deep, round(depthIn(thing, dragon)), round(depthIn(dragon, thing)));
        }
        if (wantsPictures && step % 5 === 0 && t < 0.8) shots.push(pictures(d.figure.position.clone().multiplyScalar(0.8).setY(0.6), new THREE.Vector3(1, 0, 0)).toDataURL("image/jpeg", 0.9));
        if (isDead && doing.t >= doing.length) break;
    }
    if (d.states.current !== "fall") throw new Error(`the ${NAMES[i]} does not die of the ${how}`);
    return { things: things.map(({ mesh, ...thing }) => thing), pictures: shots };
};

/** How fast each dwarf's feet pass over the ground in the clip `name` at its own pace, in units a second: the soles and toes that are on it, which are the lowest they get. */
window.pace = (name) =>
    board.dwarves.map((d) => {
        const clip = d.actions[name].getClip();
        d.mixer.stopAllAction();
        const mixer = new THREE.AnimationMixer(d.root);
        mixer.clipAction(clip).play();
        d.root.rotation.set(0, 0, 0);
        const FRAMES = 240;
        const speeds = ["footl", "footr", "toesl", "toesr"].flatMap((bone) => {
            const track = Array.from({ length: FRAMES + 1 }, (_, k) => {
                mixer.setTime(((k % FRAMES) / FRAMES) * clip.duration);
                d.root.updateWorldMatrix(true, true);
                return d.bones[bone].getWorldPosition(new THREE.Vector3());
            });
            const ground = Math.min(...track.map((p) => p.y)) + 0.02;
            return track.slice(1).flatMap((p, k) => (p.y < ground && track[k].y < ground ? [((track[k].z - p.z) * FRAMES) / clip.duration] : []));
        });
        mixer.stopAllAction();
        return round(speeds.toSorted((a, b) => a - b)[speeds.length >> 1]);
    });

window.contactsReady = true;

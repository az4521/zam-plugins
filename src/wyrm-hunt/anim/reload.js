// The Archer's reload, posed frame by frame like the dragon's clips (see bake.js) on top of his
// idle stance. The game plays the recording of it (see recording.js).
//
// He stands the crossbow on its nose with his foot in its stirrup and the stock up in front of
// him, takes the string in both hands and hauls it up to the catch with his legs and back, draws
// a new bolt from the quiver, lays it on the deck and takes the crossbow up again.
//
// Positions are in metres in the dwarf's own frame, unless they say otherwise: he stands at the
// origin on y 0 (the top of his base) and faces +Z, his left on +X. Offsets are keyed with
// `keys`, which eases in and out of every key.
import * as THREE from "three";
import { BOLT_LENGTH, BOWSTRING, LOADED_BOLT, STRING_DRAW, STRING_MIDDLE } from "../board/models.js";
import { FPS, keys } from "./bake.js";
import { X, Y, Z, limb, setWorldQuaternion, solveLimb, turn } from "./rig.js";

const RELOAD_TIME = 3.1;
/** When the string starts to move, and when it snaps onto the catch. */
const PULL = 0.95;
const CATCH = 1.75;
/** When he has a new bolt in his hand, and when it lies on the deck. */
const DRAWN = CATCH + 0.34;
const LAID = 2.52;
/** The moments at which a hand or a foot must be where it takes hold, for look.mjs contacts. */
export const RELOAD_HOLDS = { stirrup: PULL, string: PULL, catch: CATCH, quiver: DRAWN, deck: LAID };

/** The planted crossbow: where its nose stands, ahead of his right foot, and which way its stock leans from there: away from him while he bends over it, and upright again as he hauls the string up. */
const NOSE = new THREE.Vector3(-0.105, 0.013, 0.255);
const LEANS_AWAY = new THREE.Vector3(0.04, 1, 0.24);
const STANDS_UP = new THREE.Vector3(0.08, 1, 0.02);
/** How far ahead of its middle the crossbow's nose is, in its own units. */
const BOW_NOSE = 1;
/** The front of its stirrup, which his toes go through, in the crossbow's own units. */
export const STIRRUP = new THREE.Vector3(0, 0.19, 0.978);
/** How far to each side of the deck his hands take the string, in the crossbow's own units. */
export const GRIP_APART = 0.24;
/** The feathered end of a bolt in the quiver at his left hip, and which way it points, in the space he is modelled in (addQuiver in models/dwarf-archer.mjs). */
const QUIVER = new THREE.Vector3(0.35, 0.74, 0.07);
const BOLT_UP = new THREE.Vector3(-0.143, 0.885, 0.442).normalize();
/** How far from its feathered end he holds a bolt. */
const BOLT_HOLD = 0.05;

/** The transform of a crossbow standing on its nose at NOSE, its stock towards `lean`: its deck faces away from him. */
function plantedBow(unit, lean) {
    const z = lean.clone().normalize().negate();
    const y = new THREE.Vector3(0, 0, 1);
    y.addScaledVector(z, -y.dot(z)).normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    const turned = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    const at = NOSE.clone().addScaledVector(z, -BOW_NOSE * unit);
    return { at, turned };
}

/** Where the bone `name` is in the space he is modelled in, with his arms stretched out. */
function modelledFrom(root, name) {
    const { skeleton } = root.getObjectByProperty("isSkinnedMesh", true);
    return skeleton.boneInverses[skeleton.bones.findIndex((bone) => bone.name === name)].clone().invert();
}

/** The bolt he draws, as it stands in his quiver and moves with his hips: { at (its feathered end), up (which way that points) }, in the world. */
export function quiverBolt(root) {
    const { skeleton, bindMatrix } = root.getObjectByProperty("isSkinnedMesh", true);
    const k = skeleton.bones.findIndex((bone) => bone.name === "hips");
    const moved = skeleton.bones[k].matrixWorld.clone().multiply(skeleton.boneInverses[k]).multiply(bindMatrix);
    return { at: QUIVER.clone().applyMatrix4(moved), up: BOLT_UP.clone().transformDirection(moved) };
}

/** How far the string is drawn, `t` seconds into the reload (0 at rest, 1 on the catch): a first tug that gives a little, then the heave. */
const drawAt = (t) =>
    keys(t, [
        [PULL, 0],
        [PULL + 0.14, 0.24],
        [PULL + 0.24, 0.19],
        [CATCH - 0.05, 1.06],
        [CATCH + 0.06, 1],
    ]);

/**
 * The reload as a clip for the Archer ({ root, bones }, with the crossbow in his right hand).
 * `idle` is the clip he stands in: he starts and ends in its first pose. Leaves his bones as
 * they were.
 */
export function reloadClip({ root, bones }, idle) {
    const all = Object.values(bones);
    const before = all.map((bone) => [bone, bone.position.clone(), bone.quaternion.clone()]);
    const parent = root.parent;
    const stood = root.position.clone();
    parent?.remove(root);
    root.position.set(0, 0, 0);

    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(idle).play();
    mixer.setTime(0);
    root.updateMatrixWorld(true);
    const rest = all.map((bone) => [bone, bone.position.clone(), bone.quaternion.clone()]);

    const limbs = {
        l: limb(bones.upperarml, bones.lowerarml, bones.wristl),
        r: limb(bones.upperarmr, bones.lowerarmr, bones.wristr),
        legl: limb(bones.upperlegl, bones.lowerlegl, bones.footl),
        legr: limb(bones.upperlegr, bones.lowerlegr, bones.footr),
    };
    const at = (bone) => bone.getWorldPosition(new THREE.Vector3());
    const feet = ["l", "r"].map((side) => ({ side, foot: bones["foot" + side], at: at(bones["foot" + side]), q: bones["foot" + side].getWorldQuaternion(new THREE.Quaternion()) }));
    const slot = bones.handslotr;
    const palmRest = { l: bones.handslotl.position.clone(), r: slot.position.clone() };
    // which way each fist closes, in the hand's own frame
    const fistRest = { l: Y.clone().applyQuaternion(bones.handslotl.quaternion), r: Y.clone().applyQuaternion(slot.quaternion) };
    // and how the hands lie when they go straight on from the arms, as he was modelled
    const straightHand = Object.fromEntries(["l", "r"].map((side) => [side, new THREE.Quaternion().setFromRotationMatrix(modelledFrom(root, "wrist" + side).invert().multiply(modelledFrom(root, "hand" + side)))]));
    const crossbow = slot.children.find((o) => o.getObjectByName(BOWSTRING));
    const held = { at: at(crossbow), turned: crossbow.getWorldQuaternion(new THREE.Quaternion()) };
    const unit = crossbow.getWorldScale(new THREE.Vector3()).x;
    const bolt = crossbow.getObjectByName(LOADED_BOLT);
    const boltRest = { at: bolt.position.clone(), turned: bolt.quaternion.clone(), size: bolt.scale.x };
    crossbow.updateMatrix();
    const slotInBow = crossbow.matrix.clone().invert();
    // where his left hand holds the stock as he stands (see grip.js), in the crossbow's own units
    const leftOnStock = crossbow.worldToLocal(at(bones.handslotl));
    const leftAlongStock = Y.clone().transformDirection(bones.handslotl.matrixWorld).transformDirection(crossbow.matrixWorld.clone().invert());

    const moved = ["hips", "spine", "chest", "head", "upperarml", "lowerarml", "handl", "upperarmr", "lowerarmr", "handr", "handslotr", "upperlegl", "lowerlegl", "footl", "upperlegr", "lowerlegr", "footr"].map((name) => bones[name]);
    const values = moved.map(() => []);
    const hipsAt = [];
    const slotAt = [];
    const boltAt = [];
    const boltTurned = [];
    const times = [];

    /**
     * Bends an arm so its palm reaches `target`, as far as `weight` says; the elbow points out and
     * down. The arm swings over from the way it hangs as `weight` grows. The fist closes round each of `round`, lines [direction to his thumb, weight] in the world.
     * `loose` says how far the hand has given up the turn it has as he stands and goes straight on from the arm.
     */
    const reach = (side, target, weight, round, loose = 0) => {
        if (weight <= 0) return;
        const wrist = bones["wrist" + side];
        const hand = bones["hand" + side];
        const palm = () => hand.localToWorld(palmRest[side].clone());
        const goal = palm().lerp(target, weight);
        const elbow = new THREE.Vector3(side === "l" ? 0.8 : -0.8, -0.35, -0.65);
        const straight = hand.quaternion.clone().slerp(straightHand[side], loose);
        const arm = [limbs[side].upper, limbs[side].lower];
        const hung = arm.map((bone) => bone.quaternion.clone());
        // the palm lies beyond the wrist and turns with the hand, so both are found in small steps
        const wristTo = at(wrist);
        for (let pass = 0; pass < 40; pass++) {
            solveLimb(limbs[side], wristTo.addScaledVector(goal.clone().sub(palm()), 0.5), elbow);
            hand.quaternion.copy(straight);
            hand.updateMatrixWorld(true);
            for (const [line, closed] of round) {
                const fist = fistRest[side].clone().transformDirection(hand.matrixWorld);
                const turned = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(fist, line), closed * weight);
                setWorldQuaternion(hand, turned.multiply(hand.getWorldQuaternion(new THREE.Quaternion())));
            }
        }
        if (weight === 1) return;
        const turned = hand.getWorldQuaternion(new THREE.Quaternion());
        arm.forEach((bone, k) => bone.quaternion.slerpQuaternions(hung[k], bone.quaternion.clone(), weight));
        arm[0].updateMatrixWorld(true);
        setWorldQuaternion(hand, turned);
    };

    const frames = Math.round(RELOAD_TIME * FPS);
    for (let f = 0; f <= frames; f++) {
        const t = f / FPS;
        for (const [bone, p, q] of rest) {
            bone.position.copy(p);
            bone.quaternion.copy(q);
        }
        root.updateMatrixWorld(true);

        // the crossbow swings down onto its nose, and up again at the end
        const down = keys(t, [[0.05, 0], [0.55, 1], [LAID + 0.12, 1], [RELOAD_TIME - 0.08, 0]]);
        // he sinks down to the string, and stands up with it
        const crouch = keys(t, [[0.1, 0], [0.8, 1], [PULL, 1], [PULL + 0.14, 0.86], [PULL + 0.24, 0.94], [CATCH - 0.05, 0.25], [CATCH + 0.3, 0.25], [LAID, 0.4], [RELOAD_TIME - 0.2, 0]]);
        const lean = keys(t, [[0.1, 0], [0.8, 0.84], [PULL, 0.86], [PULL + 0.14, 0.76], [PULL + 0.24, 0.82], [CATCH - 0.05, 0.42], [CATCH + 0.3, 0.15], [LAID, 0.35], [RELOAD_TIME - 0.15, 0]]);
        const yaw = keys(t, [[0.1, 0], [0.6, -0.2], [LAID, -0.2], [RELOAD_TIME - 0.1, 0]]);
        const strain = keys(t, [[PULL + 0.2, 0], [PULL + 0.35, 1], [CATCH - 0.1, 1], [CATCH, 0]]) * Math.sin(t * 60) * 0.014;

        const drop = root.worldToLocal(new THREE.Vector3(0, -0.095 * crouch, -0.03 * Math.max(0, lean)));
        bones.hips.position.add(drop.applyQuaternion(bones.hips.parent.quaternion.clone().invert()));
        root.updateMatrixWorld(true);
        turn(bones.hips, Y, 0.4 * yaw);
        turn(bones.spine, Y, 0.6 * yaw);
        // more from the hips than from the chest, or the belt of his quiver comes out through his beard
        turn(bones.hips, X, 0.42 * lean);
        turn(bones.spine, X, 0.42 * lean + strain);
        turn(bones.chest, X, 0.16 * lean);
        // he looks down at his hands, and up again as he heaves
        turn(bones.head, X, -0.55 * lean);

        // his right foot steps into the stirrup
        const inStirrup = keys(t, [[0.4, 0], [0.7, 1], [LAID + 0.05, 1], [LAID + 0.4, 0]]);
        for (const { side, foot, at: spot, q } of feet) {
            const goal = spot.clone();
            if (side === "r") goal.add(new THREE.Vector3(0.03 * inStirrup, 0.06 * inStirrup + 0.1 * inStirrup * (1 - inStirrup), 0.175 * inStirrup));
            solveLimb(limbs["leg" + side], goal, new THREE.Vector3(side === "l" ? 0.25 : -0.25, 0, 1));
            setWorldQuaternion(foot, q);
            // toes first, under the end of the stock
            if (side === "r") {
                turn(foot, Y, 0.35 * inStirrup);
                turn(foot, X, 0.3 * inStirrup);
            }
        }

        // where the crossbow is, and the points on it that his hands go to
        const draw = drawAt(t);
        const hauled = keys(t, [[PULL + 0.24, 0], [CATCH - 0.05, 1]]);
        const planted = plantedBow(unit, LEANS_AWAY.clone().lerp(STANDS_UP, hauled));
        const bow = new THREE.Matrix4().compose(held.at.clone().lerp(planted.at, down), held.turned.clone().slerp(planted.turned, down), new THREE.Vector3().setScalar(unit));
        const string = (side) => new THREE.Vector3(side * GRIP_APART, STRING_MIDDLE.y, STRING_MIDDLE.z - STRING_DRAW * draw).applyMatrix4(bow);
        const slotWorld = bow.clone().multiply(slotInBow);
        const stock = new THREE.Vector3().setFromMatrixPosition(slotWorld);
        const [toTheLeft, toTheRight, alongStock] = [X, X.clone().negate(), leftAlongStock].map((line) => line.clone().transformDirection(bow));

        // the bolt: in his quiver, and on its way to the deck in his hand
        const lifted = keys(t, [[DRAWN, 0], [DRAWN + 0.26, 1]]);
        const toDeck = keys(t, [[DRAWN + 0.11, 0], [LAID, 1]]);
        const spare = quiverBolt(root);
        const inQuiver = { at: spare.at.clone().addScaledVector(spare.up, 0.17 * lifted - BOLT_LENGTH / 2), turned: new THREE.Quaternion().setFromUnitVectors(Z, spare.up.clone().negate()) };
        const onDeck = { at: boltRest.at.clone().applyMatrix4(bow), turned: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(bow)).multiply(boltRest.turned) };
        const boltNow = { at: inQuiver.at.clone().lerp(onDeck.at, toDeck), turned: inQuiver.turned.clone().slerp(onDeck.turned, toDeck) };
        // clear of his skirt, and round the front of the stock
        boltNow.at.add(new THREE.Vector3(0.05, 0, 0.09).multiplyScalar(4 * toDeck * (1 - toDeck)));
        const boltLine = new THREE.Vector3(0, 0, -1).applyQuaternion(boltNow.turned);
        // on the deck only his fingers are round it
        const holdsBolt = boltNow.at.clone().addScaledVector(boltLine, BOLT_LENGTH / 2 - BOLT_HOLD).addScaledVector(Y.clone().transformDirection(bow), 0.028 * toDeck);

        // the right hand lets the stock down, takes the string and goes back to the stock
        const rightOnString = keys(t, [[0.55, 0], [0.88, 1], [CATCH + 0.05, 1], [CATCH + 0.35, 0]]);
        reach("r", stock.lerp(string(-1), rightOnString), keys(t, [[0, 0], [0.2, 1], [RELOAD_TIME - 0.25, 1], [RELOAD_TIME, 0]]), [[toTheLeft, rightOnString]]);
        // the left lets the stock go, takes the string, then the bolt, and comes back to the stock
        const leftOnString = keys(t, [[0.45, 0], [0.85, 1]]);
        const toBolt = keys(t, [[CATCH + 0.04, 0], [DRAWN - 0.02, 1]]);
        const toStock = keys(t, [[LAID + 0.05, 0], [LAID + 0.35, 1]]);
        const under = leftOnStock.clone().applyMatrix4(bow);
        reach("l", under.clone().lerp(string(1), leftOnString).lerp(holdsBolt, toBolt).lerp(under, toStock), keys(t, [[0, 0], [0.2, 1], [RELOAD_TIME - 0.2, 1], [RELOAD_TIME, 0]]), [
            [alongStock, 1 - leftOnString + toStock],
            [toTheRight, leftOnString * (1 - toBolt)],
            [boltLine, toBolt * (1 - toStock)],
        ], leftOnString * (1 - toStock));

        // the crossbow stays where it stands while the hand that holds it moves
        const inHand = bones.handr.matrixWorld.clone().invert().multiply(slotWorld);
        inHand.decompose(slot.position, slot.quaternion, new THREE.Vector3());

        times.push(t);
        moved.forEach((bone, i) => values[i].push(...bone.quaternion.toArray()));
        hipsAt.push(...bones.hips.position.toArray());
        slotAt.push(...slot.position.toArray());
        // until he draws it, it is unseen and has its place on the deck, where a move that cuts the reload short leaves it
        const isDrawn = t >= DRAWN - 1 / FPS;
        boltAt.push(...(isDrawn ? boltNow.at.applyMatrix4(bow.clone().invert()) : boltRest.at).toArray());
        boltTurned.push(...(isDrawn ? new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(bow)).invert().multiply(boltNow.turned) : boltRest.turned).toArray());
    }

    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    for (const [bone, p, q] of before) {
        bone.position.copy(p);
        bone.quaternion.copy(q);
    }
    root.position.copy(stood);
    parent?.add(root);
    root.updateMatrixWorld(true);

    const tracks = moved.map((bone, i) => new THREE.QuaternionKeyframeTrack(bone.name + ".quaternion", times, values[i]));
    tracks.push(new THREE.VectorKeyframeTrack("hips.position", times, hipsAt), new THREE.VectorKeyframeTrack("handslotr.position", times, slotAt));
    tracks.push(new THREE.NumberKeyframeTrack(BOWSTRING + ".morphTargetInfluences", times, times.map(drawAt)));
    tracks.push(new THREE.VectorKeyframeTrack(LOADED_BOLT + ".position", times, boltAt), new THREE.QuaternionKeyframeTrack(LOADED_BOLT + ".quaternion", times, boltTurned));
    tracks.push(new THREE.VectorKeyframeTrack(LOADED_BOLT + ".scale", times, times.flatMap((t) => Array(3).fill(t < DRAWN ? 0 : boltRest.size))));
    // the bones he does not move keep the idle's pose
    for (const track of idle.tracks) {
        if (tracks.some((mine) => mine.name === track.name)) continue;
        const still = track.clone();
        still.times = still.times.slice(0, 1);
        still.values = still.values.slice(0, track.getValueSize());
        tracks.push(still);
    }
    return new THREE.AnimationClip("Reload", RELOAD_TIME, tracks);
}

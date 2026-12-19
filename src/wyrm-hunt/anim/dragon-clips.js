// The dragon's animation clips, as pose functions over time (see rig.js for the moves and
// bake.js for how they become AnimationClips).
//
// On the ground the dragon stands like a wyvern: its folded wings are its front legs, the
// wrist claws planted ahead of the shoulders, and the hands fold back along the flanks so
// the membranes lie against the body. It spreads them only to fly or to shield itself.
//
// Every ground clip is the stance (`stand`) with offsets that change over time. Offsets are
// keyed with `keys`, which eases in and out of every key, so a move starts and stops softly.
import * as THREE from "three";
import { keys } from "./bake.js";
import { mouthTip } from "../board/models.js";
import { X } from "./rig.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** How far ahead a dwarf on the next hex stands, and where on him a bite lands: his shoulder, below the big head of the miniature. */
const NEXT_HEX = Math.sqrt(3);
const BITE_AT = V(0, 0.55, NEXT_HEX - 0.4);

/** How far the body rears up in the stance (chest proud, hips low, sitting back on its haunches), and how high it holds itself. */
const STANCE_PITCH = 0.42;
const STANCE_LIFT = -0.07;
/** How far forward of the model's own pose the hind feet stand: a little ahead of the hips, the legs folded with the hocks pointing back. */
const HIND_FORWARD = V(0, 0, 0.12);
/** Where a wrist claw stands in the stance, on side `s` (1 left, -1 right): ahead of the chest, so the forearm slants up and back like a front leg. */
const STANCE_WRIST = (s) => V(s * 0.28, 0.185, 0.55);
/** Where the head's pivot is held in the stance, from the base of the neck: high on a tall neck, curved like a goose's. */
const STANCE_SKULL = V(0, 0.64, 0.1);
/** The head looks straight ahead, only a little down. */
const STANCE_HEAD_PITCH = -0.1;
/**
 * The path the tail lies along in the stance (model frame): down from the hips to the
 * ground behind the right hind foot, around the back corner of the hex and a little way
 * forward along the right side, where the tip curls up.
 */
const TAIL_PATH = [
    [-0.02, 0.36, -0.74],
    [-0.2, 0.14, -0.8],
    [-0.48, 0.13, -0.7],
    [-0.66, 0.13, -0.42],
    [-0.66, 0.16, -0.12],
    [-0.5, 0.3, -0.02],
];
const SIDES = [
    ["L", 1],
    ["R", -1],
];

/**
 * The ground stance, with offsets for the moves built on it:
 *   forward, lift, pitch  shift the body over its feet, and rear it up (pitch > 0)
 *   roll, yaw  lean the body to its left and turn it left over its feet
 *   breath, sway  the idle's breathing (0..1) and weight shift (-1..1)
 *   neck [x, y, z]  moves the head from its stance spot; `rise` arches the neck higher
 *   head {pitch, yaw, roll}  turns the head from its stance direction (pitch > 0 looks up)
 *   jaw  0 snarling (lips back from the teeth) .. 1 wide open; -0.14 clamps the jaws shut
 *   step  0..1 moves both wrist claws forward a stride, lifting them on the way
 *   wrists  1 planted as front legs .. 0 lifted into the open-wing pose
 *   wings {raise, sweep, twist, fold, spread}  poses the wings before the wrists are planted
 *   tail  the path the tail lies along instead of the stance's (`tailWeight` blends to it)
 */
function stand(rig, o = {}) {
    const { forward = 0, lift = 0, pitch = 0, roll = 0, yaw = 0, breath = 0, sway = 0 } = o;
    const { neck = [0, 0, 0], rise = 0, head = {}, jaw = 0, step = 0, wrists = 1, wings = null, tail = null, tailWeight = 1 } = o;
    rig.body({ forward, pitch: STANCE_PITCH + pitch + breath * 0.025, lift: STANCE_LIFT + lift + breath * 0.012, side: sway * 0.025, roll: roll - sway * 0.03, yaw: yaw + sway * 0.02 });
    // breathing in lifts the chest
    rig.back({ pitch: breath * 0.04 });
    rig.step("L", HIND_FORWARD);
    rig.step("R", HIND_FORWARD);
    // the tail lies on the ground in a loose curve around the right side; the idle's sway shifts its middle
    rig.tailAlong(TAIL_PATH.map(([x, y, z], i) => V(x + (i > 1 && i < 5 ? sway * 0.03 : 0), y, z)));
    if (tail) rig.tailAlong(tail, tailWeight);
    rig.neckTo(STANCE_SKULL.clone().add(V(...neck)), { rise: 0.45 + rise, arrive: 0.2 });
    rig.head({ pitch: STANCE_HEAD_PITCH + (head.pitch || 0), yaw: head.yaw || 0, roll: head.roll || 0 });
    // at 0 the lips still pull back from the teeth; -0.14 clamps the jaws shut
    rig.jaw(0.19 - 0.8 * jaw);
    for (const [side, s] of SIDES) {
        if (wings) rig.wing(side, wings);
        const at = STANCE_WRIST(s).add(V(0, 0.35 * step * (1 - step) + 0.02 * step, 0.18 * step));
        rig.wingFoot(side, at, wrists);
    }
}

/**
 * Standing watch, chest out and head held high and still. It takes two slow, deep breaths a
 * loop, the chest swelling as it draws in (1.65 s) and settling as it breathes out (1.35 s),
 * and glances deliberately to its right and then its left, holding each look: the head turns
 * first and the neck and shoulders follow it round, the weight shifting onto that side, so the
 * head stays locked on what it looks at while the body comes round under it. The tail barely
 * stirs. Loops every 6 s.
 */
export const idle = {
    name: "idle",
    duration: 6,
    loop: true,
    pose(t, rig) {
        // deeper than the stance's breathing (breath 1): the chest swells and lifts with each one
        const breath = 1.6 * keys(t % 3, [[0, 0], [1.65, 1], [3, 0]]);
        // the look, to its right and then its left; the neck lags the head, and the shoulders the neck
        const look = (lag) => keys(t - lag, [[0.9, 0], [1.6, -1], [2.9, -1], [3.8, 0.85], [4.9, 0.85], [5.6, 0]]);
        stand(rig, {
            breath,
            pitch: 0.02,
            yaw: 0.06 * look(0.2),
            sway: 0.3 * look(0.25),
            neck: [0.06 * look(0.1), 0.04 + 0.008 * breath, -0.015 * Math.abs(look(0.1))],
            rise: 0.03,
            head: { yaw: 0.3 * look(0), pitch: 0.06 },
            jaw: 0.025 * (1.6 - breath),
        });
        rig.tail({ wave: (t / 6) * Math.PI * 2, waveSize: 0.035 });
    },
};

/** A bite that follows the rear skips the clip's own charge (its first BITE_FROM_REAR seconds), which ends in the rear's coil. */
export const BITE_FROM_REAR = 0.34;
/** When the strike leaves the coil, after a last, deeper draw back. */
const BITE_STRIKE = 0.46;
/** When a bite's jaws reach the dwarf (or his shield), in seconds into the clip; the board makes him react then. */
export const BITE_CONTACT = 0.6;
/** When the jaws let go of a bitten dwarf after the thrash, throwing him; the board knocks him back then. */
export const BITE_RELEASE = 1.3;
/** The thrash starts just after the jaws close; each swing to the dragon's left and back takes BITE_THRASH_PERIOD seconds. */
const BITE_THRASH_START = BITE_CONTACT + 0.06;
const BITE_THRASH_PERIOD = 0.36;
/** How long the bite that lands and the blocked bite take. */
const BITE_LENGTH = 2.0;
const BITE_BLOCKED_LENGTH = 2.12;
/**
 * What a blocked bite strikes, as measured on the board at contact. `at` is where the point
 * between the tips of the jaws (see mouthTip) stops: on the face of the Warden's shield, held
 * square in front of his chest, or on the weapons a dwarf shoves out before his face (the
 * Netter's crossed axes, the upper jaw in the V above the cross; the Archer's crossbow held
 * across his face; see BITE_PARRY_CROSS in board/dwarves.js), higher and a little further
 * back. The rest shape the strike, on top of BITE_LUNGE: `forward` and
 * `lift` move the body, `neck` the head's pivot and `pitch` the head, which comes up as the
 * jaws close to `jaw` (see stand), so the upper and lower teeth meet the guard nearly together.
 * The wrists stamp `stride` of their stride, and the blow rocks the body back by `rock`. The
 * shield is close and low: the body stays back over its haunches and the neck reaches out
 * level, as the neck would hook over the head if it came from further forward.
 */
const BITE_GUARD_SHIELD = { at: V(0, 0.47, 1.27), forward: -0.4, lift: -0.04, neck: [0, -0.45, 0], pitch: 0.45, jaw: 0.5, stride: 0.4, rock: 0.18 };
const BITE_GUARD_WEAPON = { at: V(0, 0.72, 1.37), forward: -0.1, lift: 0, neck: [0, -0.15, -0.05], pitch: 0.75, jaw: 0.35, stride: 0.7, rock: 0.15 };
/** How long a blocked bite's teeth stay on the guard, stopped dead, before the blow throws the head off it. */
const BITE_GUARD_STOP = 0.05;

/**
 * The rear's coil, as offsets from the stance (see stand): sunk low and back over the
 * haunches, the chest up, the neck drawn back into a tight S over the shoulders, the head
 * lowered and aimed at the dwarf's shoulder, the jaws open. `head` is the head's pitch.
 */
const BITE_COIL = { forward: -0.16, lift: -0.07, pitch: 0.05, neck: [0, -0.4, 0.1], rise: 0.25, head: -0.45, jaw: 0.95 };
/** The last draw back before the strike, added to the coil: the body pulled further back over the haunches, the head bowed a little lower, the jaws wider. */
const BITE_LOAD = { forward: -0.05, lift: -0.01, pitch: 0.02, neck: [0, 0, 0], rise: 0, head: -0.03, jaw: 0.1 };
/** The strike, as offsets from the stance: the body driven forward and low over the hind legs, the neck shot out straight at the dwarf. */
const BITE_LUNGE = { forward: 0.28, lift: -0.07, pitch: -0.1, neck: [0, -0.5, 0.5], rise: -0.35, head: -0.25, jaw: 1.1 };
/** The tail's path while the dragon crouches to bite: as in the stance, but held tense a little off the ground where it bends down from the hips. */
const BITE_TAIL = TAIL_PATH.map(([x, y, z], i) => V(x, y + (i > 0 && i < 4 ? 0.035 : 0), z));

/**
 * A move from 0 at t0 to 1 at t1 that leaves at `v0` and arrives at `v1` times its average
 * speed (0: from or to rest, at most 3): a blow still speeding up when it lands arrives fast,
 * a head knocked back leaves fast. 0 before t0, 1 after t1.
 */
function biteCurve(t, t0, t1, v0, v1) {
    const u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    return u * u * (3 - 2 * u) + v0 * u * (1 - u) * (1 - u) - v1 * u * u * (1 - u);
}

/**
 * The thrash of a bite that holds, at time t of the bite clip: how far the dragon has swung
 * the dwarf in its jaws to its own left (+1) or right (-1). Heavy swings, the first the
 * hardest, dying away before the release. The board rocks the bitten dwarf with it (see
 * resolveBite).
 */
export function biteThrash(t) {
    if (t <= BITE_THRASH_START || t >= BITE_RELEASE) return 0;
    const size = keys(t, [[BITE_THRASH_START, 0], [BITE_THRASH_START + 0.09, 1], [BITE_RELEASE - 0.3, 0.6], [BITE_RELEASE - 0.06, 0]]);
    return size * Math.sin(((t - BITE_THRASH_START) / BITE_THRASH_PERIOD) * Math.PI * 2);
}

/** The `jaw` at which stand leaves the jaws as modelled: biteStance opens them itself (see biteJaw). */
const BITE_JAW_AS_MODELLED = 0.19 / 0.8;

/**
 * Opens the jaws as stand's `jaw` does (0 snarling .. 1 wide open, -0.14 shut), but about
 * the head's own crosswise axis: rig.jaw finds its axis from the lower jaw's direction, which
 * turns the wrong way once a head bowed to glare at a dwarf points the jaw past straight down.
 */
function biteJaw(rig, jaw) {
    const look = rig.B.SkullControl.getWorldQuaternion(new THREE.Quaternion()).multiply(rig.headLevel.clone().invert());
    rig.bend(["Jaw001"], V(-1, 0, 0).applyQuaternion(look), 0.19 - 0.8 * jaw);
}

/**
 * The stance `coil` of the way into the rear's coil, `load` of the way into the last draw
 * back on top of it and `lunge` of the way into the strike, with the offsets in `more` added
 * (see stand; `more.head.pitch` adds to theirs too). `more.jaw` sets the jaws instead of theirs,
 * and `more.tailWeight` lays the tail that much along BITE_TAIL.
 */
function biteStance(rig, coil, load, lunge, more = {}) {
    const mix = (k, i) => {
        const at = (pose) => (i === undefined ? pose[k] : pose[k][i]);
        return coil * at(BITE_COIL) + load * at(BITE_LOAD) + lunge * at(BITE_LUNGE);
    };
    const neck = more.neck || [0, 0, 0];
    const head = more.head || {};
    stand(rig, {
        ...more,
        forward: mix("forward") + (more.forward || 0),
        lift: mix("lift") + (more.lift || 0),
        pitch: mix("pitch") + (more.pitch || 0),
        rise: mix("rise") + (more.rise || 0),
        neck: neck.map((x, i) => mix("neck", i) + x),
        head: { ...head, pitch: mix("head") + (head.pitch || 0) },
        jaw: BITE_JAW_AS_MODELLED,
        tail: BITE_TAIL,
    });
    biteJaw(rig, more.jaw === undefined ? mix("jaw") : more.jaw);
}

/**
 * Reaches the tips of the jaws to `target` (rig.reach reaches the lower jaw's bone, which ends
 * well behind the teeth). The head keeps its direction while the neck reaches, so the tips keep
 * their place relative to the bone.
 */
function biteReachTips(rig, target, weight) {
    rig.reach(target.clone().sub(mouthTip(rig.B).sub(rig.mouth())), weight);
}

/**
 * Puts the wrist claw on `side` (s: 1 left, -1 right) `step` (0..1) of a long, wide stride
 * ahead of its stance spot, lifted `lift` off the ground. `back` (model units) moves the folded
 * skin's inner edge back along the flank with a body that has drawn back that far.
 */
function biteWrist(rig, side, s, step, lift, back = 0) {
    const at = STANCE_WRIST(s).add(V(s * 0.1 * step, lift + 0.02 * step, 0.3 * step));
    rig.placeWing(side, at, { fingers: (i) => rig.foldedFinger(side, i), edge: rig.foldedEdge(side).add(V(0, 0, -back)) });
}

/**
 * The bites' wrist claws at time t: planted in the stance until the strike leaves the coil,
 * then lifted and stamped down `stride` of a stride ahead just before the jaws land. From
 * `home` (seconds) they step back one at a time, the left first, each lifting clear and
 * coming straight down onto its stance spot.
 */
function biteWrists(rig, t, home, stride = 1, back = 0) {
    const stamp = biteCurve(t, BITE_STRIKE - 0.03, BITE_CONTACT - 0.03, 0, 2);
    for (const [side, s] of SIDES) {
        const u = Math.min(1, Math.max(0, (t - home - (s < 0 ? 0.1 : 0)) / 0.3));
        if (u <= 0) biteWrist(rig, side, s, stride * stamp, 0.4 * stamp * (1 - stamp), back);
        else biteWrist(rig, side, s, stride * (1 - keys(u, [[0, 0], [0.8, 1]])), 0.1 * Math.sqrt(stride) * Math.sin(Math.PI * u), back);
    }
}

/**
 * Coiled to bite, until the defender answers: sunk low and back over its haunches, the neck
 * drawn back into a tight S, the head held still and aimed at the dwarf's shoulder with the
 * jaws open. Nothing sways: it takes one slow breath a loop, and a fine tremor of held
 * tension runs through the body and jaws. Loops; bite and biteBlocked strike from it.
 */
export const rear = {
    name: "rear",
    duration: 3,
    loop: true,
    pose(t, rig) {
        const turn = (t / 3) * Math.PI * 2;
        // whole numbers of cycles a loop, so the loop has no seam
        const breath = 0.5 - 0.5 * Math.cos(turn);
        const tremor = 0.6 * Math.sin(turn * 23) + 0.4 * Math.sin(turn * 31 + 1);
        biteStance(rig, 1, 0, 0, {
            breath: 0.3 + 0.4 * breath,
            lift: 0.002 * tremor,
            head: { pitch: 0.004 * tremor },
            jaw: BITE_COIL.jaw + 0.04 * breath + 0.015 * tremor,
            tailWeight: 1,
        });
        rig.tail({ sway: 0.04 });
    },
};

/**
 * All bites share their charge. Without a rear the dragon first sinks into the coil (to
 * BITE_FROM_REAR); then it draws back a little deeper (to BITE_STRIKE) and strikes: the hind
 * legs drive the body forward and low, both wrists stamp down ahead, and the neck shoots
 * out, still speeding up when the teeth arrive at BITE_CONTACT.
 *
 * The bite that lands: the jaws gape as the neck shoots straight at the dwarf's shoulder and
 * slam shut on it. The impact dips the body and jolts on through the shoulders, neck and
 * head into the tail. It thrashes the dwarf from side to side with its whole body (see
 * biteThrash), the shoulders swinging and the head twisting with the pull, three heavy swings
 * that die away. Then it hauls him back and tosses its head up and forward, opening its jaws
 * (BITE_RELEASE), steps back off its wrists one at a time and sinks heavily into the stance.
 *
 * The bite that is blocked (`guard`, see BITE_GUARD_SHIELD): over the last stretch of the
 * strike the snout drives straight and level at the guard, the jaws closing but still open,
 * so the teeth hit it at BITE_CONTACT. It stops dead on it for BITE_GUARD_STOP, pressing on as
 * the dwarf is shoved back. Then the blow knocks the head back, up and away; the recoil runs
 * down the neck and rocks the body back onto its haunches while the wrists step back. It
 * stands dazed for a moment, head lolling and jaws slack, then shakes it off like a dog
 * shaking off water: the head and neck whip from side to side with the shoulders swinging
 * after them, dying away. It settles and glares at the dwarf again, head low and teeth bared.
 */
function bitePose(t, rig, guard = null) {
    const blocked = !!guard;
    const C = BITE_CONTACT;
    const R = BITE_RELEASE;
    const strike = biteCurve(t, BITE_STRIKE, C, 0, 2.2);
    // the coil fades as the strike leaves it
    const coil = keys(t, [[0, 0], [BITE_FROM_REAR, 1]]) * (1 - strike);
    const load = keys(t, [[BITE_FROM_REAR, 0], [BITE_STRIKE, 1]]) * (1 - strike);
    // the jolt of the impact, reaching the shoulders, neck and tail one after another
    const jolt = (delay) => keys(t - delay, [[C, 0], [C + 0.05, 1], [C + 0.28, 0]]);
    // the tail is held tense off the ground from the charge until the dragon has settled
    const end = blocked ? BITE_BLOCKED_LENGTH : BITE_LENGTH;
    const tense = keys(t, [[0, 0], [BITE_FROM_REAR, 1], [end - 0.45, 1], [end - 0.1, 0]]);
    if (!blocked) {
        // the jaws gape wider as the neck shoots out, and slam shut on contact
        const gape = t < C - 0.03;
        const swing = biteThrash(t);
        // the body and shoulders swing a moment ahead of the head, which drags the dwarf
        const body = biteThrash(t + 0.04);
        // hauling the dwarf back before the toss, then the toss: a shove forward and up
        const haul = keys(t, [[R - 0.18, 0], [R - 0.05, 1], [R + 0.02, 0]]);
        const toss = keys(t, [[R - 0.05, 0], [R + 0.07, 1], [R + 0.38, 0]]);
        const back = keys(t, [[R + 0.04, 0], [R + 0.58, 1]]);
        const sink = keys(t, [[R + 0.36, 0], [R + 0.52, 1], [R + 0.7, 0]]);
        biteStance(rig, coil, load, strike * (1 - back), {
            forward: 0.03 * jolt(0) - 0.05 * haul + 0.04 * toss,
            lift: -0.05 * jolt(0) - 0.02 * Math.abs(body) + 0.02 * haul - 0.035 * sink,
            pitch: -0.05 * jolt(0) - 0.03 * sink,
            yaw: 0.1 * body,
            roll: 0.05 * body,
            // the shoulders drop after the body
            breath: 0.5 * coil - 1.2 * jolt(0.03),
            neck: [0, -0.03 * jolt(0.06) + 0.2 * toss, 0.1 * toss],
            head: { pitch: -0.08 * jolt(0.06) + 0.4 * toss, yaw: 0.15 * swing },
            jaw: gape ? undefined : keys(t, [[C - 0.03, 1.1], [C, -0.14], [R - 0.02, -0.14], [R + 0.07, 0.85], [R + 0.5, 0]]),
            tailWeight: tense,
        });
        // the chest twists with the pull
        rig.back({ yaw: 0.07 * body });
        biteWrists(rig, t, R + 0.12);
        // the mouth holds the dwarf's shoulder, swinging with him, until the toss
        rig.reach(BITE_AT.clone().setX(rig.mid + 0.12 * swing), strike * keys(t, [[R - 0.05, 1], [R + 0.1, 0]]));
        rig.twistHead(0.35 * swing);
        rig.tail({ sway: 0.04 * (coil + load) + 0.06 * jolt(0.1) - 0.1 * biteThrash(t - 0.1) });
        return;
    }
    // knocked back off the guard: the head leaves fast, up and away, then sags into a daze
    const S = C + BITE_GUARD_STOP;
    const knock = biteCurve(t, S, S + 0.12, 2.6, 0) * keys(t, [[S + 0.12, 1], [S + 0.42, 0]]);
    const daze = keys(t, [[C + 0.15, 0], [C + 0.38, 1], [C + 0.6, 1], [C + 0.85, 0]]);
    // the body rocks back onto its haunches a moment after the head
    const rock = keys(t, [[C + 0.03, 0], [C + 0.3, 1], [C + 0.6, 0.7], [C + 1.05, 0]]);
    const unlunge = keys(t, [[S, 0], [S + 0.3, 1]]);
    // the shake-off: the head whips first, the shoulders and tail swing after it
    const T0 = C + 0.6;
    const shake = (delay) => keys(t - delay, [[T0, 0], [T0 + 0.06, 1], [T0 + 0.3, 0.75], [T0 + 0.62, 0]]) * Math.sin(((t - delay - T0) / 0.26) * Math.PI * 2);
    const glare = keys(t, [[C + 1.1, 0], [C + 1.4, 1]]);
    // the strike as aimed at this guard
    const aim = strike * (1 - unlunge);
    biteStance(rig, coil, load, aim, {
        forward: guard.forward * aim + 0.03 * jolt(0) - guard.rock * rock,
        lift: guard.lift * aim - 0.04 * jolt(0) - 0.04 * rock - 0.02 * daze - 0.02 * glare,
        pitch: 0.11 * rock,
        yaw: 0.07 * shake(0.04),
        roll: -0.05 * shake(0.05),
        breath: 0.5 * coil - 1.2 * jolt(0.03) - 0.6 * daze,
        neck: [
            0.07 * knock - 0.03 * daze + 0.16 * shake(0.01),
            guard.neck[1] * aim + 0.22 * knock - 0.08 * daze - 0.05 * glare,
            guard.neck[2] * aim - 0.2 * knock - 0.04 * daze + 0.05 * glare,
        ],
        head: {
            pitch: guard.pitch * aim + 0.3 * knock - 0.1 * daze - 0.2 * glare,
            yaw: 0.3 * knock + 0.08 * daze + 0.6 * shake(0),
            roll: -0.25 * knock - 0.3 * daze - 0.5 * shake(0.02),
        },
        // closing through the strike, still open when the teeth hit the guard; the blow jars them
        // open again, then they hang slack in the daze
        jaw:
            t < C
                ? coil * BITE_COIL.jaw + load * BITE_LOAD.jaw + strike * guard.jaw
                : keys(t, [[S, guard.jaw], [S + 0.08, 0.75], [C + 0.3, 0.4], [C + 0.6, 0.3], [C + 1.1, 0.25], [C + 1.4, 0.12]]) + 0.1 * Math.abs(shake(0.03)),
        tailWeight: tense,
    });
    // the shoulders swing into the shake
    rig.back({ yaw: 0.1 * shake(0.03), roll: -0.06 * shake(0.04) });
    // the folded skin follows the body drawn back from the strike
    biteWrists(rig, t, C + 0.12, guard.stride, -guard.forward * aim);
    // the reach takes the teeth over from the strike and drives them straight in at the guard,
    // level, still speeding up when they hit it; they stop dead on it and press on as the dwarf
    // is shoved back; then the blow throws the head straight off it, back, up and to its left,
    // and the neck takes it back into the pose
    const approach = -0.45 * (1 - strike);
    const press = 0.04 * keys(t, [[C, 0], [S, 1]]);
    const off = biteCurve(t, S, S + 0.12, 2.6, 0);
    const held = keys(t, [[BITE_STRIKE + 0.03, 0], [C - 0.05, 1], [S + 0.04, 1], [S + 0.2, 0]]);
    biteReachTips(rig, guard.at.clone().setX(rig.mid).add(V(0.08 * off, 0.28 * off, approach + press - 0.2 * off)), held);
    rig.tail({ sway: 0.04 * (coil + load) + 0.06 * jolt(0.1) - 0.06 * rock + 0.12 * shake(0.1) });
}

export const bite = { name: "bite", duration: BITE_LENGTH, loop: false, pose: (t, rig) => bitePose(t, rig) };
/** The bite blocked by the Warden's shield. The board plays biteParried for this state instead when a dwarf blocks with a weapon. */
export const biteBlocked = { name: "biteBlocked", duration: BITE_BLOCKED_LENGTH, loop: false, pose: (t, rig) => bitePose(t, rig, BITE_GUARD_SHIELD) };
export const biteParried = { name: "biteParried", duration: BITE_BLOCKED_LENGTH, loop: false, pose: (t, rig) => bitePose(t, rig, BITE_GUARD_WEAPON) };

/** Where a wrist claw digs in when the dragon locks itself down to roar or breathe fire, on side `s` (1 left, -1 right): wider and further forward than in the stance. */
const BRACE_WRIST = (s) => V(s * 0.37, 0.18, 0.66);
/** Which way the elbows point in the brace: up and back over the shoulders and a little out, bunched high above the planted wrists, so the forearms slant back and the folded skin lies along the flanks. */
const BRACE_ELBOW = (s) => V(s * 0.3, 0.75, -0.65);
/** How the brace moves the body from the stance: forward over the wrists, down onto the folded hind legs, and the chest pitched down low between the arms. */
const BRACE_BODY = { forward: 0.05, lift: -0.07, pitch: -0.16 };
/** The path the tail lies along in the brace: the stance's, a little higher, as the body sinks and the tail tenses along the ground. */
const BRACE_TAIL = TAIL_PATH.map(([x, y, z]) => V(x, y + 0.03, z));

/**
 * Locked down on the floor, for the roar and the fire: both wrist claws dig in wider and
 * further forward than in the stance, the shoulders and chest drop low between them with the
 * elbows high and bunched, and the hind legs fold low. `lock` (0 the stance .. 1 braced)
 * sinks the body into the brace; `plant` carries the wrists from their stance spots (0) to
 * their brace spots (1) and `raise` lifts them off the ground on the way; `steps` gives one
 * side its own [plant, raise], to step back one wrist at a time. `chest` arches or twists the
 * back over the planted arms ({ pitch, roll }, see rig.back) and `throat` bends the neck, while
 * the head keeps its aim. The other offsets are the stance's (see stand), added to the brace's
 * own.
 */
function lockDown(rig, { lock = 1, plant = lock, raise = 0, steps = {}, chest = null, throat = 0, forward = 0, lift = 0, pitch = 0, head = {}, ...more }) {
    stand(rig, { forward: forward + BRACE_BODY.forward * lock, lift: lift + BRACE_BODY.lift * lock, pitch: pitch + BRACE_BODY.pitch * lock, head, tail: BRACE_TAIL, tailWeight: lock, ...more });
    if (chest || throat) {
        if (chest) rig.back(chest);
        rig.bend(["Spine006", "Spine007", "Spine008"], X, throat);
        rig.head({ pitch: STANCE_HEAD_PITCH + (head.pitch || 0), yaw: head.yaw || 0, roll: head.roll || 0 });
    }
    for (const [side, s] of SIDES) {
        const [p, r] = steps[side] || [plant, raise];
        const at = STANCE_WRIST(s).lerp(BRACE_WRIST(s), p);
        at.y += r;
        // the membrane's inner edge sinks with the body, so the skin stays flat along the flank
        const edge = rig.foldedEdge(side).add(V(0, BRACE_BODY.lift * lock, 0));
        rig.placeWing(side, at, { fingers: (i) => rig.foldedFinger(side, i), edge, elbow: rig.foldedElbow(side).lerp(BRACE_ELBOW(s), lock) });
    }
}

/** A heavy drop from 0 to 1 between times `from` and `to`: it speeds up all the way, like a falling weight, and stops dead at `to`. */
function braceSlam(t, from, to) {
    const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
    return x * x;
}

/**
 * The jolt of a heavy impact at time `at`, reaching a part of the body `delay` seconds later:
 * a quick dip (1 at its deepest, 0.07 s on), a small rebound past rest, and still by about
 * 0.45 s. `length` scales its timing, shorter for a lighter impact.
 */
function braceJolt(t, at, delay = 0, length = 1) {
    const x = (t - at - delay) / length;
    return x > 0 ? 2.14 * Math.sin((x / 0.22) * Math.PI) * Math.exp(-x / 0.12) : 0;
}

/**
 * The wrists stomping into the brace one after the other, at their times in `stomps`
 * ({ L, R }: when each claw hits). Each lifts `height` from `lead` seconds before, carrying
 * forward and out, hangs at the top, and drops faster and faster onto its brace spot (the
 * last `fall` seconds); the weight leans off it onto the other arm while it is up. Each stomp
 * sinks the body a step deeper into the brace and lands with its own jolt (`length` scales
 * it, see braceJolt), harder for the second, which leans the body onto the stomping arm.
 * Returns lockDown's `steps` and `lock`, the `roll` of the leaning weight, and `dip`: the
 * jolts as they reach the shoulders, the neck and the head.
 */
function braceStomps(t, stomps, { lead, fall, height, length = 1 }) {
    const first = stomps.L < stomps.R ? "L" : "R";
    const out = { steps: {}, lock: 0, roll: 0, dip: [0, 0, 0] };
    for (const [side, s] of SIDES) {
        const at = stomps[side];
        const up = keys(t, [[at - lead, 0], [at - fall, 1]]);
        const drop = braceSlam(t, at - fall, at);
        out.steps[side] = [0.8 * up + 0.2 * drop, height * up * (1 - drop)];
        const size = side === first ? 0.8 : 1;
        out.lock += (side === first ? 0.45 : 0.55) * drop;
        out.roll += -s * 0.05 * up * (1 - drop) + s * 0.03 * size * braceJolt(t, at, 0, length);
        [0, 0.03, 0.05].forEach((delay, i) => (out.dip[i] += size * braceJolt(t, at, delay * length, length)));
    }
    return out;
}

/** Steps a braced wrist back to its stance spot, from time `from`: its [plant, raise] for lockDown's `steps`. */
function braceStepBack(t, from) {
    const k = keys(t, [[from, 0], [from + 0.26, 1]]);
    return [1 - k, 0.32 * k * (1 - k)];
}

/** How long the inhale's loop is: two slow breaths. */
const INHALE_TIME = 3.2;

/** A fine tremor of strain, about -1..1: fast and uneven. Whole cycles fit the inhale's loop, so it loops without a seam. */
function braceTremor(t) {
    return 0.6 * Math.sin(t * Math.PI * 2 * (23 / INHALE_TIME)) + 0.4 * Math.sin(t * Math.PI * 2 * (37 / INHALE_TIME) + 1.3);
}

/**
 * The fire's pose, locked down (see lockDown), from weights. `draw` (0..1) is the charge:
 * drawn back over the haunches, chest swelling with `breath` (0..1), head high and aimed down
 * the line of fire, jaws parted. `deep` draws it back further for the strike; `thrust` drives
 * the neck straight out along the line with the jaws wide; `recoil` is the blast shoving the
 * shoulders back into the brace; `shiver` is the tremor of strain, [pitch, roll] (see
 * braceTremor); `dip` is the jolt of the stomps as it reaches the shoulders, the neck and the
 * head, one after another, and `roll` the weight leaning between the arms (see braceStomps).
 */
function firePose(rig, { lock = 1, plant = lock, raise = 0, steps, roll = 0, draw = 0, deep = 0, thrust = 0, low = 0, recoil = 0, breath = 0, shiver = [0, 0], jaw = 0, dip = [0, 0, 0] }) {
    lockDown(rig, {
        lock,
        plant,
        raise,
        steps,
        roll,
        forward: -0.05 * draw - 0.025 * draw * breath - 0.06 * deep + 0.14 * thrust - 0.18 * low - 0.035 * recoil,
        lift: 0.02 * draw * breath + 0.02 * deep - 0.02 * recoil - 0.03 * dip[0],
        pitch: 0.04 * draw + 0.05 * deep - 0.06 * thrust + 0.03 * low + 0.02 * recoil - 0.03 * dip[0],
        breath: draw * (0.4 + 0.6 * breath) + 0.6 * deep,
        neck: [0, 0.09 * draw + 0.05 * deep - 0.3 * thrust - 0.45 * low - 0.04 * dip[1], -0.16 * draw - 0.1 * deep + 0.42 * thrust],
        rise: 0.06 * draw - 0.22 * thrust + 0.2 * low,
        head: { pitch: 0.1 * deep + 0.31 * thrust + 0.05 * low - 0.08 * dip[2], yaw: 0.026 * lock },
        jaw,
        chest: { pitch: 0.08 * draw * breath + 0.06 * deep + 0.005 * shiver[0], roll: 0.006 * shiver[1] },
    });
    // the tail lifts with the jolt of the stomps
    rig.tail({ lift: 0.07 * dip[0] });
}

/**
 * The fire's charge, until the dwarves answer: locked down on its wrists, drawn back over its
 * haunches with its head high and aimed down the line of fire, jaws parted on the embers. It
 * draws two slow, heavy breaths a loop (a long swell of the chest, a shorter let-out), its
 * shoulders shivering with strain, and the head stays still on its target. Loops. The board
 * stomps the wrists down into the brace with the opening of breathe first and goes on with
 * this from its pose at BREATHE_FROM_INHALE (half a breath in); breathe takes over again.
 */
export const inhale = {
    name: "inhale",
    duration: INHALE_TIME,
    loop: true,
    pose(t, rig) {
        // it starts half a breath in, as the opening of breathe leaves it
        const breath = keys((t + 0.525) % (INHALE_TIME / 2), [[0, 0], [1.05, 1], [INHALE_TIME / 2, 0]]);
        firePose(rig, { draw: 1, breath, shiver: [braceTremor(t), braceTremor(t + 0.53)], jaw: 0.36 + 0.04 * breath });
        rig.tail({ wave: (t / INHALE_TIME) * Math.PI * 2, waveSize: 0.05 });
    },
};

/** When a breath of fire without an inhale first stomps each wrist into the brace, in seconds into the clip: the left, then the right. The board raises dust under each then. */
export const BREATHE_STOMPS = { L: 0.18, R: 0.42 };
/** A breath of fire after an inhale skips the clip's own brace and quick charge (its first BREATHE_FROM_INHALE seconds); the inhale goes on from there. */
export const BREATHE_FROM_INHALE = 0.6;

/** Where each clip starts when it follows another, by "from>to": a bite after the rear, a breath after the inhale. */
export const CLIP_START_AFTER = { "rear>bite": BITE_FROM_REAR, "rear>biteBlocked": BITE_FROM_REAR, "inhale>breathe": BREATHE_FROM_INHALE };

/** When the flames leave the jaws, in seconds into the breathe clip: the jaws reach full gape as the neck reaches full stretch. The board starts the fire then. */
export const BREATHE_FIRE = BREATHE_FROM_INHALE + 0.3;
/** Until when the head holds still on the line of fire (the flames last 1.3 s). */
const BREATHE_HELD = BREATHE_FIRE + 1.16;

/** Where the mouth holds while the fire pours, per rig and breath ("far" or "close"): where the strike brings it at BREATHE_FIRE. */
const fireMouths = new WeakMap();

/**
 * One frame of a breath of fire at time t, the mouth held where it breathes from by `pin`
 * (0..1). The far breath (`close` false) drives the neck out along the line; the close one
 * drops the head low instead, the mouth well short of a dwarf on the next hex.
 */
function breathePose(t, rig, pin, close) {
    const B = BREATHE_FROM_INHALE;
    const F = BREATHE_FIRE;
    const H = BREATHE_HELD;
    // without an inhale first: the wrists stomp down into the brace one after the other, then
    // a quick charge; the brace has settled by BREATHE_FROM_INHALE, where a breath after an
    // inhale starts
    const brace = braceStomps(t, BREATHE_STOMPS, { lead: 0.18, fall: 0.08, height: 0.13, length: 0.6 });
    const release = keys(t, [[H + 0.15, 0], [H + 0.6, 1]]);
    const draw = keys(t, [[0, 0], [B, 1], [B + 0.16, 1], [B + 0.28, 0]]);
    // the wind-up: a deeper draw, then the strike drives the neck out along the line
    const deep = keys(t, [[B, 0], [B + 0.16, 1], [B + 0.28, 0]]);
    const strike = keys(t, [[B + 0.15, 0], [F, 1], [H, 1], [H + 0.5, 0]]);
    const thrust = close ? 0 : strike;
    // the blast shoves the shoulders back into the brace, and they shiver with the strain while it pours
    const recoil = keys(t, [[F, 0], [F + 0.1, 1], [F + 0.28, 0.8], [H, 0.6], [H + 0.3, 0]]);
    const strain = keys(t, [[F + 0.08, 0], [F + 0.23, 1], [H - 0.15, 1], [H, 0]]);
    firePose(rig, {
        lock: brace.lock * (1 - release),
        steps: t < H + 0.15 ? brace.steps : { L: braceStepBack(t, H + 0.15), R: braceStepBack(t, H + 0.27) },
        roll: brace.roll,
        draw,
        deep,
        thrust,
        low: close ? strike : 0,
        recoil,
        breath: keys(t, [[BREATHE_STOMPS.R, 0], [B, 0.5]]),
        shiver: [strain * braceTremor(t), strain * braceTremor(t + 0.53)],
        dip: brace.dip,
        jaw: keys(t, [[0, 0], [B, 0.38], [B + 0.16, 0.3], [F, 1], [H - 0.05, 1], [H + 0.25, 0]]),
    });
    if (pin > 0) {
        if (!fireMouths.has(rig)) fireMouths.set(rig, {});
        const held = fireMouths.get(rig);
        const which = close ? "close" : "far";
        if (!held[which]) {
            rig.reset();
            breathePose(BREATHE_FIRE, rig, 0, close);
            held[which] = rig.mouth();
            rig.reset();
            return breathePose(t, rig, pin, close);
        }
        rig.reach(held[which], pin);
    }
    rig.tail({ sway: -0.05 * strike - 0.03 * recoil + 0.05 * (braceJolt(t, BREATHE_STOMPS.L, 0.06, 0.6) - braceJolt(t, BREATHE_STOMPS.R, 0.06, 0.6)) });
}

/**
 * Breathing fire, straight down the line. Without an inhale first, it stomps its left wrist
 * down into the brace, then its right (BREATHE_STOMPS, 0.18 and 0.42 s), each with its own
 * jolt, and draws a quick breath; after an inhale it starts at BREATHE_FROM_INHALE (0.6 s),
 * already braced and charged. It draws back deeper, chest swelling (to 0.76 s), then drives
 * its neck straight out at the target, the jaws reaching full gape at full stretch at
 * BREATHE_FIRE (0.9 s), when the flames start. The head holds dead still on the line while
 * the fire pours (to 2.06 s), the shoulders shoved back into the brace by the blast and
 * shivering under it. Then it closes its jaws, draws its neck in, and steps its wrists back
 * one at a time to stand (2.66 s).
 */
export const breathe = {
    name: "breathe",
    duration: BREATHE_HELD + 0.6,
    loop: false,
    pose(t, rig) {
        breathePose(t, rig, keys(t, [[BREATHE_FIRE - 0.06, 0], [BREATHE_FIRE, 1], [BREATHE_HELD, 1], [BREATHE_HELD + 0.2, 0]]), false);
    },
};

/**
 * Breathing fire at a dwarf on the next hex. The same stomps, charge and timings as breathe
 * (the board plays it for the breathe state, and an inhale hands over to it the same way), but
 * instead of driving the neck out it stays drawn back over its haunches and strikes down: the
 * neck curls low and the jaws come to rest about 0.83 m ahead and 0.82 m up, half a metre short
 * of the dwarf's guard, aimed about 25° down the line at its middle. It holds there while the
 * fire pours (BREATHE_FIRE to 2.06 s).
 */
export const breatheClose = {
    name: "breatheClose",
    duration: BREATHE_HELD + 0.6,
    loop: false,
    pose(t, rig) {
        breathePose(t, rig, keys(t, [[BREATHE_FIRE - 0.06, 0], [BREATHE_FIRE, 1], [BREATHE_HELD, 1], [BREATHE_HELD + 0.2, 0]]), true);
    },
};

/** When each of the roar's wrists stomps into the ground, in seconds into the clip: the left, then the right. The board raises dust under each then. */
export const ROAR_STOMPS = { L: 0.4, R: 0.7 };
/** When the roar dies away and the dragon begins to stand up again, in seconds into the clip. */
export const ROAR_END = 2.05;

/**
 * A roar. It leans its weight off its left wrist, lifts it high and stomps it down wide and
 * dug in (0.4 s); then the right, as the weight comes onto the left (0.7 s, ROAR_STOMPS). Each
 * stomp drops the chest a step lower between the arms, and its jolt runs on up the neck to the
 * head and out along the tail. Locked down, it drives its neck straight up and throws its head
 * back to the sky with the jaws wide (by 1.05 s), and holds the roar until ROAR_END: chest
 * pushing forward, only a tremor in its throat. Then it shuts its jaws, lowers its head, and
 * steps its wrists back one at a time to stand (2.65 s).
 */
export const roar = {
    name: "roar",
    duration: ROAR_END + 0.6,
    loop: false,
    pose(t, rig) {
        const E = ROAR_END;
        const brace = braceStomps(t, ROAR_STOMPS, { lead: 0.3, fall: 0.12, height: 0.17 });
        // it rises a little as the first wrist comes up, and sinks back with each stomp
        const windup = keys(t, [[0.05, 0], [0.28, 1]]) * (1 - brace.lock);
        const lock = brace.lock * (1 - keys(t, [[E + 0.15, 0], [E + 0.58, 1]]));
        // the head goes up once the second jolt has passed, overshooting a little, and comes down heavily
        const up = keys(t, [[0.74, 0], [1.02, 1.05], [1.15, 1], [E, 1], [E + 0.42, -0.04], [E + 0.6, 0]]);
        const push = keys(t, [[1.1, 0], [1.9, 1], [E, 1], [E + 0.3, 0]]);
        const tremble = keys(t, [[1.1, 0], [1.25, 1], [E - 0.1, 1], [E + 0.05, 0]]);
        const shiver = tremble * braceTremor(t * 1.7);
        lockDown(rig, {
            lock,
            steps: t < E + 0.15 ? brace.steps : { L: braceStepBack(t, E + 0.15), R: braceStepBack(t, E + 0.28) },
            roll: brace.roll,
            forward: -0.03 * windup + 0.04 * push,
            lift: 0.05 * windup - 0.05 * brace.dip[0],
            pitch: 0.1 * windup - 0.05 * brace.dip[0] + 0.05 * up,
            breath: 0.8 * windup + 0.8 * up,
            neck: [0, 0.12 * up - 0.06 * brace.dip[1], 0],
            rise: 0.15 * up,
            // the chin tucks in the wind-up and dips with each jolt, then the head is thrown back to the sky
            head: { pitch: -0.14 * windup - 0.12 * brace.dip[2] + 1.15 * up },
            jaw: keys(t, [[0, 0], [0.3, -0.1], [0.75, 0], [1.04, 1.15], [E, 1.1], [E + 0.3, 0]]),
            chest: { pitch: 0.06 * push + 0.006 * shiver, roll: 0.004 * tremble * braceTremor(t * 1.7 + 0.4) },
            throat: 0.012 * tremble * braceTremor(t * 2.3 + 0.9),
        });
        // the roar rattles in the jaws
        rig.jaw(0.03 * tremble * braceTremor(t * 2.9 + 0.2));
        // the tail lashes with each stomp, towards the stomping side
        rig.tail({ lift: 0.05 * windup, sway: 0.08 * (braceJolt(t, ROAR_STOMPS.L, 0.12) - braceJolt(t, ROAR_STOMPS.R, 0.12)) });
    },
};

/**
 * Recoiling from a wound: the blow rocks the whole body back and up on its haunches in a
 * snap (by 0.07 s), the head and stiff neck carried back with it, jaws open in a snarl of
 * pain; it hangs there a moment, then its weight swings it forward past where it stood
 * (0.42 s), back once more, smaller, and it settles (0.8 s). The head trails the body by a
 * beat and the tail by two, so the jolt runs through it from the shoulders out.
 */
export const hurt = {
    name: "hurt",
    duration: 0.8,
    loop: false,
    pose(t, rig) {
        const jolt = (lag) => keys(t - lag, [[0, 0], [0.07, 1], [0.18, 0.9], [0.42, -0.28], [0.62, 0.08], [0.8, 0]]);
        const hit = jolt(0);
        const head = jolt(0.04);
        stand(rig, {
            forward: -0.11 * hit,
            pitch: 0.1 * hit,
            // the legs give a little under the blow
            lift: -0.015 * Math.abs(hit),
            roll: 0.03 * hit,
            breath: 0.5 * Math.max(0, hit),
            neck: [0.02 * head, 0.03 * head, -0.07 * head],
            head: { pitch: 0.22 * head, yaw: 0.12 * head },
            jaw: keys(t, [[0, 0], [0.08, 0.75], [0.3, 0.55], [0.6, 0.05], [0.8, 0]]),
            // the tail comes up off the ground as the hips are thrown back over it
            tail: TAIL_PATH.map(([x, y, z], i) => V(x, y + 0.08 * Math.max(0, hit) * Math.min(1, i / 2), z)),
        });
        rig.tail({ sway: 0.08 * jolt(0.1) });
    },
};

/**
 * How long the dragon's death takes, in seconds; when its body hits the ground, toppled onto
 * its left side; and when its head, whipping down last, hits the ground after it (the board
 * raises dust at both).
 */
export const FALL_TIME = 3.2;
export const FALL_IMPACT = 1.75;
export const FALL_HEAD_DOWN = FALL_IMPACT + 0.14;

/** It topples over its left side about a line along the ground this far to its left, and slides this far back across it, so it comes to lie on its own hex (see rig.fallOver). */
const DEAD_PIVOT = 0.42;
const DEAD_SLIDE = -0.96;
/** How far over it lies once it has fallen (radians): just short of a quarter turn, so it rests a little back on its pinned wing. */
const DEAD_TIP = 1.53;

/**
 * Where a point of the dead dragon is in its upright frame, the pose it is built in before
 * it is tipped over, given where it lies on the board once it has fallen: `x` across the hex
 * (towards its belly is -x), `h` above the ground and `z` along its body (model frame). It is
 * exact for a quarter turn over, and near enough for DEAD_TIP.
 */
const deadAt = (x, h, z) => V(DEAD_PIVOT - h, x - DEAD_PIVOT - DEAD_SLIDE, z);

/*
 * The dead dragon's pose, as it lies on its left side: its back is to +x, its belly to -x.
 */
/** The body, level, from the stance. */
const DEAD_BODY = { pitch: -0.36, lift: -0.04 };
/** Where the hind feet lie, drawn up a little towards the belly; the right (upper) one rests across the left. */
const DEAD_FEET = { L: deadAt(-0.4, 0.16, -0.2), R: deadAt(-0.44, 0.34, -0.12) };
/** The tail, point for point with TAIL_PATH: back from the hips along the ground and drawn round towards the belly. */
const DEAD_TAIL = [deadAt(-0.08, 0.32, -0.76), deadAt(-0.24, 0.17, -0.8), deadAt(-0.48, 0.16, -0.74), deadAt(-0.64, 0.16, -0.54), deadAt(-0.7, 0.16, -0.3), deadAt(-0.62, 0.17, -0.1)];
/** The neck, bent towards the belly so the head lies on the ground by its chest, facing its hind legs. */
const DEAD_NECK = [deadAt(0.02, 0.36, 0.48), deadAt(-0.22, 0.22, 0.6), deadAt(-0.48, 0.18, 0.46), deadAt(-0.6, 0.18, 0.2), deadAt(-0.62, 0.18, -0.08)];
/** How high the head hangs over the ground as it falls, before it whips down onto it: the neck lies as it will, but this much higher. */
const DEAD_NECK_HANG = 0.4;
/** Which way the dead head looks, and its tilt, in its upright frame (see rig.head). */
const DEAD_HEAD = { yaw: -Math.PI, pitch: -0.6, roll: 0 };
/** The neck's joints, from the shoulders to the head. */
const DEAD_NECK_BONES = ["Spine005", "Spine006", "Spine007", "Spine008", "Spine009"];

/**
 * Pins the lower (left) wing folded flat under it, by `weight`: the elbow back by the hip, the
 * wrist forward under the chest and the fingers folded back along the forearm, all on the
 * ground.
 */
function deadPinnedWing(rig, weight) {
    rig.placeWing("L", deadAt(-0.12, 0.12, 0.62), { fingers: (i) => deadFold(rig, "L").setX(0).normalize().add(V(-0.06, -0.12 * (3 - i), 0)), edge: deadAt(-0.15, 0.16, -0.3), elbow: V(-0.15, 0.4, -1), weight });
}

/** Drapes the upper (right) wing loosely over its flank, by `weight`: the elbow on its back behind the shoulder, the forearm lying down over its back to the ground ahead of it, and the hand folded back along the forearm, spread down over its back. */
function deadDrapedWing(rig, weight) {
    rig.placeWing("R", deadAt(0.5, 0.13, 0.62), { fingers: (i) => deadFold(rig, "R").add(V(0.06 + 0.05 * (3 - i), 0.05 + 0.05 * (3 - i), 0)), edge: rig.foldedEdge("R"), elbow: V(0.28, 0.21, -0.4), weight });
}

/** Back along a wing's forearm, from the wrist towards the elbow: where its folded fingers point, before they fan out. */
function deadFold(rig, side) {
    return rig.B["Forearm" + side].getWorldPosition(new THREE.Vector3()).sub(rig.B["Claw" + side].getWorldPosition(new THREE.Vector3())).normalize();
}

/**
 * Jerks the wings half open in the death throes, by `open` (0 folded as in the stance .. 1):
 * the wrists come up off the ground a little and the folded hands fan open, never far.
 */
function deadJerkWings(rig, open) {
    if (open <= 0) return;
    for (const [side, s] of SIDES) {
        const at = STANCE_WRIST(s).add(V(s * 0.1 * open, 0.3 * open, -0.05 * open));
        rig.placeWing(side, at, { fingers: (i) => rig.foldedFinger(side, i, 1 + 0.6 * open), edge: rig.foldedEdge(side), elbow: rig.foldedElbow(side).lerp(V(s * 0.8, 0.6, -0.3), 0.6 * open) });
    }
}

/**
 * Lays the neck and head as they go limp: from the stance's neck (as `stand` laid it, from
 * offsets `neck`, `rise` and `head`), by `hang`, to the dead curl held DEAD_NECK_HANG above
 * the ground, the head trailing the falling body; then, by `drop`, down onto the ground. They
 * move between these as paths, point for point, so the neck sweeps round instead of folding
 * through itself.
 */
function deadNeck(rig, { hang = 0, drop = 0, neck = [0, 0, 0], rise = 0, head = {} }) {
    if (hang <= 0) return;
    const base = rig.B[DEAD_NECK_BONES[0]].getWorldPosition(new THREE.Vector3());
    // the stance's neck, as stand laid it (see rig.neckTo)
    const skull = STANCE_SKULL.clone().add(V(...neck));
    const end = base.clone().add(skull);
    const towards = V(skull.x, 0, 0.35).normalize();
    const up = 0.45 + rise;
    const c1 = base.clone().add(V(0, up, 0)).addScaledVector(towards, up * 0.1);
    const c2 = end.clone().addScaledVector(towards, -0.2);
    const stance = [];
    for (let k = 0; k <= 12; k++) {
        const s = k / 12;
        const u = 1 - s;
        stance.push(base.clone().multiplyScalar(u * u * u).addScaledVector(c1, 3 * u * u * s).addScaledVector(c2, 3 * u * s * s).addScaledVector(end, s * s * s));
    }
    // the dead curl, and the same held up off the ground (upright -x), more so towards the head;
    // on the way there it is still swung up towards the stance, so it never sweeps through the chest
    const dead = [base, ...DEAD_NECK];
    const swing = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -2.2 * (1 - hang));
    const hung = dead.map((p, k) => p.clone().add(V((-DEAD_NECK_HANG * k) / DEAD_NECK.length, 0, 0)).sub(base).applyQuaternion(swing).add(base));
    const [a, b, c] = [stance, hung, dead].map((path) => deadResample(path, 16));
    rig.layChain(DEAD_NECK_BONES, a.slice(1).map((p, k) => p.lerp(b[k + 1], hang).lerp(c[k + 1], drop)));
    const mix = (s, d) => s + (d - s) * hang;
    rig.head({ yaw: mix(head.yaw || 0, DEAD_HEAD.yaw), pitch: mix(STANCE_HEAD_PITCH + (head.pitch || 0), DEAD_HEAD.pitch), roll: mix(0, DEAD_HEAD.roll) });
}

/** `count` + 1 points spaced evenly along the path through `points`, from its first point to its last. */
function deadResample(points, count) {
    const lengths = points.slice(1).map((p, i) => p.distanceTo(points[i]));
    const total = lengths.reduce((s, l) => s + l, 0);
    const out = [];
    for (let k = 0; k <= count; k++) {
        let d = (total * k) / count;
        let i = 0;
        while (i < lengths.length - 1 && d > lengths[i]) d -= lengths[i++];
        out.push(points[i].clone().lerp(points[i + 1], Math.min(1, d / lengths[i])));
    }
    return out;
}

/**
 * The death. The killing blow rocks it back (to 0.1 s); it thrashes, its head and neck
 * whipping hard to the right and then up to the left, the body swinging heavily under them
 * and the wings jerking half open (to 0.9 s). It rears up one last time, jaws wide (to 1.3 s),
 * and topples over onto its left side, falling faster and faster: its body hits the ground hard
 * (FALL_IMPACT) and bounces once, and its head, trailing the fall, whips down last and hits the
 * ground after it (FALL_HEAD_DOWN). It lies on its side, curled: the left wing pinned flat
 * under it, the right one draped loosely over its flank, the legs and tail drawn in and the
 * neck bent towards its belly. A last breath goes out of it (to 2.85 s) and it is still.
 */
export const fall = {
    name: "fall",
    duration: FALL_TIME,
    loop: false,
    pose(t, rig) {
        const I = FALL_IMPACT;
        // the throes: the head and neck whip, trailed a beat by the body and the tail
        const swing = (lag) => keys(t - lag, [[0.1, 0], [0.22, -1], [0.34, -0.8], [0.48, 0.9], [0.6, 0.75], [0.72, -0.35], [0.9, 0]]);
        const toss = (lag) => keys(t - lag, [[0, 0], [0.1, 0.8], [0.22, 0.2], [0.48, 0.9], [0.6, 0.7], [0.72, -0.4], [0.9, 0]]);
        const recoil = keys(t, [[0, 0], [0.1, 1], [0.3, 0.35], [0.7, 0], [0.9, 0]]);
        // the topple: slow to start, then faster and faster until it hits; one bounce
        const g = Math.min(1, Math.max(0, (t - 1.3) / (I - 1.3)));
        const tip = g * g;
        const bounce = keys(t, [[I, 0], [I + 0.1, 1], [I + 0.24, 0]]);
        // the last rear-up, given up as it goes over
        const up = keys(t, [[0.8, 0], [1.15, 1], [1.3, 0.9], [I, 0]]);
        // the body takes its lying pose as it falls and the tail falls with it; the legs draw in after
        const lie = keys(t, [[1.3, 0], [I, 1]]);
        const draw = keys(t, [[1.5, 0], [I + 0.5, 1]]);
        const tailDraw = keys(t, [[1.3, 0], [I, 1]]);
        // the thrashing tail is held a little off the ground until it falls
        const lash = 0.07 * keys(t, [[0, 0.5], [0.1, 1], [1.3, 1], [I, 0]]);
        // the neck goes limp as it falls, the head trailing the body, then whips down onto the
        // ground after it, bounces a little and settles
        const hang = tip;
        const drop = t < FALL_HEAD_DOWN ? Math.max(0, (t - I) / (FALL_HEAD_DOWN - I)) : keys(t, [[FALL_HEAD_DOWN, 1], [FALL_HEAD_DOWN + 0.1, 0.9], [FALL_HEAD_DOWN + 0.3, 1]]);
        // the last breath
        const last = keys(t, [[2.45, 0], [2.6, 0.5], [2.85, 0]]);
        const neck = [0.2 * swing(0), 0.1 * toss(0) + 0.08 * up, -0.05 * recoil + 0.04 * Math.abs(swing(0))];
        const rise = 0.08 * toss(0) + 0.05 * up;
        const head = { yaw: 0.5 * swing(0.05), pitch: 0.4 * toss(0.05) + 0.5 * up };
        stand(rig, {
            forward: -0.1 * recoil + 0.03 * swing(0.04) - 0.05 * up,
            lift: 0.02 * recoil + 0.04 * up + DEAD_BODY.lift * lie,
            pitch: 0.12 * recoil + 0.04 * toss(0) + 0.16 * up + DEAD_BODY.pitch * lie,
            roll: -0.06 * swing(0.06),
            yaw: 0.08 * swing(0.02),
            breath: 0.5 * recoil + up + last,
            neck,
            rise,
            head,
            jaw: keys(t, [[0, 0.3], [0.1, 0.9], [0.3, 0.6], [0.48, 1], [0.7, 0.8], [0.9, 0.5], [1.15, 1], [I, 0.8], [FALL_HEAD_DOWN + 0.2, 0.15]]),
            tail: TAIL_PATH.map((p, i) => V(...p).lerp(DEAD_TAIL[i], tailDraw).add(V(0, lash * Math.min(1, i / 2), 0))),
        });
        for (const f of rig.feet) rig.step(f.side, HIND_FORWARD.clone().lerp(DEAD_FEET[f.side].clone().sub(f.at), draw));
        deadJerkWings(rig, keys(t, [[0.12, 0], [0.2, 1], [0.36, 0.3], [0.48, 0.9], [0.66, 0.2], [1.0, 0.4], [1.2, 0.45], [1.4, 0]]));
        deadPinnedWing(rig, lie);
        deadDrapedWing(rig, tip);
        deadNeck(rig, { hang, drop, neck, rise, head });
        rig.tail({ sway: -0.12 * swing(0.12) });
        rig.fallOver(DEAD_TIP * tip - 0.12 * bounce, DEAD_PIVOT, DEAD_SLIDE * tip);
    },
};

/** How long after the guard starts its wings are closed. */
export const GUARD_COVERED = 0.32;

/**
 * Guarding: the dragon lurches back hard, rearing and sinking onto its haunches (by 0.12 s),
 * then tucks its head down and folds its wings across its front like a cloak, the right wing
 * over the left, so the blow meets membrane instead of face (covered by GUARD_COVERED). The
 * blow drives it back a little further and it braces against it, then holds firm and still.
 * It opens up again from 0.92 s and settles back onto its wrists slowly, its weight rocking
 * it a little past the stance before it comes to rest (1.5 s). The wrists meet in front of
 * the chest, the right one just over the left, the elbows out to the sides, and the fingers
 * hang down and out, so the membranes overlap without passing through each other.
 */
export const guard = {
    name: "guard",
    duration: 1.5,
    loop: false,
    pose(t, rig) {
        const cover = keys(t, [[0.12, 0], [GUARD_COVERED, 1], [0.92, 1], [1.32, 0]]);
        // the fingers drop once the wrists are up, and fold back once the wrists have swung out again
        const drape = keys(t, [[0.2, 0], [0.36, 1], [0.94, 1], [1.12, 0]]);
        // first a startled lurch back, rearing and sinking, before the wings come up; it holds
        // there behind its wings, and settles slowly once they open, rocking a little past the stance
        const lurch = keys(t, [[0, 0], [0.12, 1], [0.22, 1.06], [0.4, 0.8], [0.92, 0.72], [1.15, 0.25], [1.36, -0.05], [1.5, 0]]);
        // the blow lands on the closed wings: it is driven back and braces against it
        const brace = keys(t, [[GUARD_COVERED - 0.02, 0], [GUARD_COVERED + 0.05, 1], [GUARD_COVERED + 0.25, 0.3], [GUARD_COVERED + 0.5, 0]]);
        // the head stays tucked until the wings have opened again
        const tuck = keys(t, [[0.1, 0], [0.27, 1], [1.07, 1], [1.32, 0]]);
        stand(rig, {
            forward: -0.25 * lurch - 0.05 * brace,
            pitch: 0.2 * lurch + 0.12 * cover + 0.03 * brace,
            lift: -0.03 * lurch - 0.015 * brace,
            breath: 0.6 * Math.max(0, lurch),
            // the tall neck folds down, so the head hides behind the closed wings
            neck: [0, 0.08 * lurch - 0.4 * tuck, -0.06 * lurch - 0.22 * tuck - 0.03 * brace],
            rise: -0.2 * tuck,
            head: { pitch: 0.3 * lurch * (1 - tuck) - 0.6 * tuck },
            jaw: 0.3 * Math.max(0, lurch),
            // the tail comes up off the ground as the hips are thrown back over it
            tail: TAIL_PATH.map(([x, y, z], i) => V(x, y + 0.08 * Math.max(0, lurch) * Math.min(1, i / 2), z)),
        });
        const m = rig.mid;
        // the wrists swing out and up around the head, meet in front of it (the right one over
        // the left, which lies closer to the chest), and swing out again on the way down
        const wrists = {
            L: [STANCE_WRIST(1).toArray(), [m + 0.55, 1.45, 0.8], [m + 0.04, 1.38, 0.66]],
            R: [STANCE_WRIST(-1).toArray(), [m - 0.55, 1.45, 0.95], [m + 0.1, 1.44, 0.98]],
        };
        for (const [side, s] of SIDES) {
            const [down, out, closed] = wrists[side];
            // the blow drives the closed wings back with the body
            const at = V(...keys(t, [[0.12, down], [0.22, out], [GUARD_COVERED, closed], [0.92, closed], [1.07, out], [1.14, out], [1.32, down]])).add(V(0, 0, -0.05 * brace));
            // the fingers swing from their folded stance to hanging down, and back
            const hang = (i) => V(s * (0.05 + i * 0.13), -0.6, 0.35 - i * 0.1).normalize();
            const fingers = (i) => rig.foldedFinger(side, i).lerp(hang(i), drape);
            const edge = rig.foldedEdge(side).lerp(V(m + s * 0.3, 0.7, 0.1), cover);
            // the elbows swing from above the shoulders out to the sides
            const elbow = rig.foldedElbow(side).lerp(V(s, 0.25, -0.1), cover);
            rig.placeWing(side, at, { fingers, edge, elbow });
        }
        rig.tail({ sway: 0.1 * cover });
    },
};

/** How long one wing beat takes in flight, in seconds: the fly clip is one beat. */
export const FLY_BEAT = 1;
/** Where in a beat (0..1, from the wings' top) the downstroke ends: they drive down hard in under half the beat and recover slowly. */
export const FLY_DOWN = 0.42;
/** How far each finger of a flying wing points back from the wing's span, finger 1 to 4: spread wide on the downstroke, and swept back together on the upstroke. */
const FLY_FAN_OPEN = [0.2, 0.62, 0.96, 1.3];
const FLY_FAN_SHUT = [0.95, 1.1, 1.25, 1.4];
/** The wings' span angle (see flightWing) at the top and the bottom of a beat. */
const FLY_TOP = 1.2;
const FLY_BOTTOM = -0.65;
/** The body in flight: level (pitch), the neck stretched out ahead to hold the head's pivot here (from the neck's base), the head looking ahead and a little down. */
const FLY_PITCH = -0.05;
const FLY_SKULL = V(0, 0.28, 0.58);
const FLY_RISE = 0.15;
const FLY_HEAD_PITCH = -0.15;

/**
 * Places a flying wing on side `side` (s: 1 left, -1 right) by where it is in its stroke:
 *   stroke  the angle of the wing's span above level: FLY_TOP high over the back, FLY_BOTTOM down below the belly
 *   reach   how far the arm stretches out: 1 straight, less bends the elbow and draws the wrist in
 *   sweep   swings the span forward
 *   fan     spreads the fingers: 1 wide .. 0 swept back together
 *   twist   tips the trailing edge down, feathering the wing; negative cups it to brake
 * The elbow points back and the skin's inner edge runs back along the flank. `weight` blends
 * from the current pose (the stance's folded wing), `fingerWeight` the fingers alone.
 */
function flightWing(rig, side, s, { stroke, reach = 1, sweep = 0, fan = 1, twist = 0 }, weight = 1, fingerWeight = weight) {
    const shoulder = rig.B["Arm" + side].getWorldPosition(new THREE.Vector3());
    const up = V(-s * Math.sin(stroke), Math.cos(stroke), 0);
    const out = V(s * Math.cos(stroke), Math.sin(stroke), 0).applyAxisAngle(up, -s * sweep);
    const back = V(0, 0, -1).addScaledVector(out, out.z).normalize();
    const chord = back.clone().multiplyScalar(Math.cos(twist)).addScaledVector(up, -Math.sin(twist));
    const fingers = (i) => {
        const a = FLY_FAN_SHUT[i] + (FLY_FAN_OPEN[i] - FLY_FAN_SHUT[i]) * fan;
        return out.clone().multiplyScalar(Math.cos(a)).addScaledVector(chord, Math.sin(a));
    };
    const elbow = out.clone().multiplyScalar(0.5).addScaledVector(back, 0.6).addScaledVector(up, 0.25);
    const edge = shoulder.clone().addScaledVector(out, 0.3).addScaledVector(back, 0.75);
    rig.placeWing(side, shoulder.addScaledVector(out, 1.42 * reach), { fingers, edge, elbow, weight, fingerWeight });
}

/**
 * The wings at phase p of a beat (0..1, from their top): a hard downstroke, spread wide and
 * swinging forward, then a slow upstroke, half folded and feathered. The downstroke
 * gathers speed and stops short at the bottom; the upstroke flicks up from there and
 * slows into the top.
 */
function flyStroke(p) {
    const down = p < FLY_DOWN;
    const u = down ? p / FLY_DOWN : (p - FLY_DOWN) / (1 - FLY_DOWN);
    return {
        stroke: down ? keys(u ** 1.5, [[0, FLY_TOP], [1, FLY_BOTTOM]]) : keys(1 - (1 - u) ** 1.5, [[0, FLY_BOTTOM], [1, FLY_TOP]]),
        reach: keys(p, [[FLY_DOWN, 1], [0.66, 0.7], [0.94, 1]]),
        sweep: keys(p, [[0, 0], [0.3, 0.25], [FLY_DOWN, 0.2], [0.66, -0.2], [1, 0]]),
        fan: keys(p, [[FLY_DOWN, 1], [0.62, 0.35], [0.92, 1]]),
        twist: keys(p, [[0, 0], [0.22, -0.15], [FLY_DOWN, 0], [0.62, 0.4], [0.92, 0.05], [1, 0]]),
    };
}

/** How the body heaves at phase p of a beat, -1 .. 1: it rises as the wings drive down and sinks as they recover. `lag` (part of a beat) delays it, for the parts that follow the body. */
function flyHeave(p, lag = 0) {
    return keys((p - lag + 1) % 1, [[0, -1], [0.47, 1], [1, -1]]);
}

/**
 * The stance's offsets (see stand) for flight at phase p of a beat: the body level and
 * heaving with the beat, the neck stretched out ahead and steadying the head against the
 * heave, the head looking ahead.
 */
function flyOffsets(p) {
    return {
        lift: 0.055 * flyHeave(p),
        pitch: FLY_PITCH - STANCE_PITCH + 0.03 * flyHeave(p, -0.08),
        neck: [0, FLY_SKULL.y - STANCE_SKULL.y - 0.035 * flyHeave(p, 0.08), FLY_SKULL.z - STANCE_SKULL.z],
        rise: FLY_RISE - 0.45,
        head: { pitch: FLY_HEAD_PITCH - STANCE_HEAD_PITCH },
    };
}

/** Draws the hind legs up under the body for flight, by `k` (0 hanging .. 1 tucked): the knees come forward and the feet fold back up beneath the thighs, claws ready. */
function tuckLegs(rig, k) {
    if (!k) return;
    for (const side of ["L", "R"]) {
        rig.bend(["Thigh" + side], X, -1.5 * k);
        rig.bend(["Shin" + side], X, 2.9 * k);
        rig.bend(["Foot" + side], X, 1.3 * k);
    }
}

/**
 * Turns the hind feet towards lying flat, as a planted foot does (`weight` 0 .. 1), so a
 * foot about to be planted, or just off the ground, eases into it or out of it instead of
 * snapping flat or out of flat in one frame.
 */
function flatFeet(rig, weight) {
    if (weight <= 0) return;
    for (const f of rig.feet) {
        const now = f.foot.getWorldQuaternion(new THREE.Quaternion());
        const spin = now.clone().slerp(f.q, weight).multiply(now.invert());
        if (spin.w < 0) spin.set(-spin.x, -spin.y, -spin.z, -spin.w);
        const half = Math.sqrt(Math.max(0, 1 - spin.w * spin.w));
        if (half < 1e-6) continue;
        rig.bend(["Foot" + f.side], V(spin.x / half, spin.y / half, spin.z / half), 2 * Math.acos(Math.min(1, spin.w)));
    }
}

/**
 * Crouching for a take-off or after a landing, by the stance's `lift` and `forward`: the
 * tail still lies along the stance's path on the ground, its first point following the
 * hips down, and the folded wings' skin still runs along the flanks.
 */
function flightCrouch(rig, lift, forward) {
    rig.tailAlong(TAIL_PATH.map(([x, y, z], i) => (i ? V(x, y, z) : V(x, y + lift, z + forward))));
    for (const [side, s] of SIDES) rig.placeWing(side, STANCE_WRIST(s), { fingers: (i) => rig.foldedFinger(side, i), edge: rig.foldedEdge(side).add(V(0, lift, 0)) });
}

/** In the air the tail streams out behind the hips, sagging a little (`weight` blends from the current pose). */
function stretchTail(rig, weight = 1) {
    const hips = rig.B.Spine001.getWorldPosition(new THREE.Vector3());
    rig.tailAlong([hips.clone().add(V(0, -0.03, -0.75)), hips.add(V(0, -0.1, -1.85))], weight);
}

/**
 * Flying, one beat per loop: the wings drive down from high over the back to well below
 * the belly, spread wide and swinging forward, then come up slowly, half folded and
 * feathered. The body heaves up on each downstroke and sinks on the upstroke; the neck
 * gives a little, so the head stays steady and keeps looking ahead, and the tail swings
 * against the body a moment behind it. The hind legs are tucked up.
 */
function flyPose(t, rig) {
    const p = t / FLY_BEAT;
    stand(rig, flyOffsets(p));
    for (const [side, s] of SIDES) flightWing(rig, side, s, flyStroke(p));
    rig.plant = 0;
    tuckLegs(rig, 1);
    stretchTail(rig);
    rig.tail({ lift: -0.08 * flyHeave(p, 0.14) });
}

export const fly = { name: "fly", duration: FLY_BEAT, loop: true, airborne: true, pose: flyPose };

/** How long the take-off takes, in seconds; it ends on the wings' top, where the fly clip's beat starts. */
export const TAKEOFF_TIME = 1.3;
/** When the take-off's hind legs have straightened and its feet leave the ground: the board starts lifting the dragon then. */
export const TAKEOFF_LAUNCH = 0.82;
/**
 * How deep the take-off crouches (the body's lift), how high the body is once the hind legs
 * have straightened (their feet only just on the ground), and how long the push from the one
 * to the other takes.
 */
const TAKEOFF_CROUCH = -0.17;
const TAKEOFF_REACH = -0.02;
const TAKEOFF_PUSH = 0.18;
/** How fast the body is rising as the feet leave the ground (units per second): the push speeds up evenly out of the crouch. The board's flight path rises from there at this speed. */
export const TAKEOFF_RISE = (2 * (TAKEOFF_REACH - TAKEOFF_CROUCH)) / TAKEOFF_PUSH;

/**
 * Taking off: it sinks deep onto its haunches, eyes on the way ahead, while its wrists come
 * off the ground and the wings unfurl and rise high over its back (by 0.5 s). It holds
 * there a moment, coiled, then drives the wings down in one huge stroke; on the
 * downstroke its hind legs straighten and push it off the ground, and the hind feet are
 * the last to leave (TAKEOFF_LAUNCH). The wings come up again half folded, the legs tuck
 * up and the tail streams out, into the flight's beat.
 */
export const takeoff = {
    name: "takeoff",
    duration: TAKEOFF_TIME,
    loop: false,
    airborne: true,
    pose(t, rig) {
        const cruise = flyOffsets(0);
        // into the crouch, then the push: evenly faster up out of it until the legs are
        // straight and the feet leave; in the air the body eases to the flight's heave
        const pushFrom = TAKEOFF_LAUNCH - TAKEOFF_PUSH;
        let lift;
        if (t < pushFrom) lift = TAKEOFF_CROUCH * keys(t, [[0.04, 0], [0.5, 0.93], [pushFrom, 1]]);
        else if (t < TAKEOFF_LAUNCH) lift = TAKEOFF_CROUCH + (TAKEOFF_REACH - TAKEOFF_CROUCH) * ((t - pushFrom) / TAKEOFF_PUSH) ** 2;
        else lift = TAKEOFF_REACH + (cruise.lift - TAKEOFF_REACH) * keys(t, [[TAKEOFF_LAUNCH, 0], [TAKEOFF_TIME, 1]]);
        const crouch = Math.max(0, lift / TAKEOFF_CROUCH);
        // from the launch, the body takes the flight's attitude
        const air = keys(t, [[TAKEOFF_LAUNCH - 0.08, 0], [TAKEOFF_TIME, 1]]);
        // it sits back onto its haunches, then lunges forward into the push
        const forward = keys(t, [[0, 0], [0.5, -0.06], [TAKEOFF_LAUNCH, 0.08], [TAKEOFF_TIME, 0]]);
        stand(rig, {
            lift,
            // the chest dips into the crouch, then rears as the wings go up and lunges forward with the downstroke
            pitch: keys(t, [[0, 0], [0.35, -0.15], [0.6, -0.12], [0.76, 0.04]]) * (1 - air) + cruise.pitch * air,
            forward,
            breath: keys(t, [[0.2, 0], [0.6, 1], [0.9, 0]]),
            // the neck draws down into the crouch, then reaches out ahead into the flight's
            neck: [0, -0.1 * crouch * (1 - air) + cruise.neck[1] * air, 0.04 * crouch * (1 - air) + cruise.neck[2] * air],
            rise: cruise.rise * air,
            head: { pitch: cruise.head.pitch * air },
            jaw: keys(t, [[0.55, 0], [0.75, 0.3], [1.1, 0]]),
        });
        // the wrists come off the ground and the wings unfurl high over the back, hold, then
        // drive down hard and come up again half folded to the top of the flight's beat
        const wings = {
            stroke: keys(t, [[0.12, 0.5], [0.32, 0.8], [0.52, 1.22], [0.64, 1.28], [0.93, -0.25], [TAKEOFF_TIME, FLY_TOP]]),
            reach: keys(t, [[0.12, 0.62], [0.3, 0.66], [0.52, 1], [0.93, 1], [1.12, 0.65], [TAKEOFF_TIME, 1]]),
            sweep: keys(t, [[0.64, 0], [0.85, 0.3], [0.93, 0.25], [1.12, -0.2], [TAKEOFF_TIME, 0]]),
            fan: keys(t, [[0.12, 0], [0.3, 0.1], [0.52, 1], [0.93, 1], [1.1, 0.35], [1.28, 1]]),
            twist: keys(t, [[0.12, 0.9], [0.32, 0.8], [0.52, 0], [0.64, 0], [0.8, -0.15], [0.93, 0], [1.1, 0.4], [1.28, 0.05], [TAKEOFF_TIME, 0]]),
        };
        const open = keys(t, [[0.1, 0], [0.32, 1]]);
        flightCrouch(rig, Math.min(0, lift), forward);
        for (const [side, s] of SIDES) flightWing(rig, side, s, wings, open);
        // the hind feet stay planted through the push and leave last, then tuck up
        rig.plant = keys(t, [[TAKEOFF_LAUNCH, 1], [1.0, 0]]);
        tuckLegs(rig, keys(t, [[1.0, 0], [TAKEOFF_TIME, 1]]));
        flatFeet(rig, keys(t, [[1.0, 1], [1.2, 0]]));
        stretchTail(rig, keys(t, [[0.65, 0], [TAKEOFF_TIME, 1]]));
        // the tail comes up off the ground, tense, as it crouches, and streams out once it is up
        rig.tail({ lift: 0.1 * crouch * (1 - air) - 0.08 * flyHeave(0, 0.14) * air });
    },
};

/** When the landing's hind feet touch the ground, in seconds into the clip: the board sets the dragon down then. */
export const LAND_TOUCHDOWN = 0.6;
/** How high the body is as the hind feet touch down, the legs straight and reaching for the ground (the body's lift), and how deep the crouch after it goes. */
const LAND_REACH = -0.03;
const LAND_CROUCH = -0.18;
/** How fast the body is still sinking as the feet touch down (units per second): the crouch takes it up, slowing evenly to a stop at its deepest. The board's flight path comes down at this speed. */
export const LAND_SINK = 1.5;
/** When the wrists slam down into the stance. */
const LAND_SLAM = 0.74;
/** How long the landing takes, and when it has settled enough for the next clip to take over (its last moments pass in the crossfade): the board holds back the dragon's next move until then. */
const LAND_TIME = 1.4;
export const LAND_SETTLED = 1.2;

/**
 * Landing: from the top of a wing beat it flares, rearing up with the wings swung forward
 * and cupped, and backs them down hard to brake while the hind legs reach down. The feet
 * hit the ground at LAND_TOUCHDOWN and the body sinks on into a deep crouch under its
 * weight; the chest pitches forward and the wrists slam down into the stance (LAND_SLAM).
 * The jolt runs on from the shoulders to the neck, the head and last the tail, and it
 * rises out of the crouch, overshooting a little, and settles.
 */
export const land = {
    name: "land",
    duration: LAND_TIME,
    loop: false,
    airborne: true,
    pose(t, rig) {
        const cruise = flyOffsets(0);
        // the legs reach down for the ground; the feet touch down with the body still sinking
        // at LAND_SINK, and the crouch slows it evenly to a stop at its deepest
        const depth = LAND_REACH - LAND_CROUCH;
        const absorb = (2 * depth) / LAND_SINK;
        const since = t - LAND_TOUCHDOWN;
        let lift;
        if (since < 0) lift = keys(t, [[0, cruise.lift], [0.45, LAND_REACH]]);
        else if (since < absorb) lift = LAND_REACH - LAND_SINK * since + ((LAND_SINK * LAND_SINK) / (4 * depth)) * since * since;
        else lift = keys(t, [[LAND_TOUCHDOWN + absorb, LAND_CROUCH], [1.15, 0]]);
        // the jolt of the wrists slamming down, felt a moment later further along the body
        const jolt = (lag) => keys(t, [[LAND_SLAM + lag - 0.04, 0], [LAND_SLAM + lag + 0.04, 1], [LAND_SLAM + lag + 0.3, 0]]);
        // the shoulders take it first (bent before the stance places the wrists, so they stay planted)
        rig.back({ pitch: -0.06 * jolt(0.02) });
        // from the body's flight attitude into the stance
        const ground = keys(t, [[0.1, 0], [0.55, 1]]);
        // the feet reach forward ahead of the body, and the body carries on over them as they land
        const forward = keys(t, [[0.1, 0], [0.45, -0.07], [LAND_TOUCHDOWN, -0.05], [0.84, 0.05], [LAND_TIME, 0]]);
        stand(rig, {
            lift,
            // it rears up into the flare, and pitches forward as the wrists come down
            pitch: cruise.pitch * (1 - ground) + keys(t, [[0.1, 0], [0.35, 0.14], [LAND_TOUCHDOWN, 0.08], [LAND_SLAM + 0.04, -0.12], [1.08, 0.015], [LAND_TIME, 0]]),
            forward,
            breath: keys(t, [[0.1, 0], [0.4, 1], [LAND_SLAM, 0.3], [LAND_TIME, 0]]),
            neck: [0, cruise.neck[1] * (1 - ground) - 0.07 * jolt(0.06), cruise.neck[2] * (1 - ground) - 0.03 * jolt(0.06)],
            rise: cruise.rise * (1 - ground),
            // the head keeps its eyes on the ground ahead, then nods with the jolt
            head: { pitch: cruise.head.pitch * (1 - ground) - 0.1 * jolt(0.1) },
            jaw: 0.25 * jolt(0.05),
        });
        // the wings flare forward and cupped, back down hard to brake, then fold as the wrists slam down
        const wings = {
            stroke: keys(t, [[0, FLY_TOP], [0.22, 0.8], [0.48, 0.05], [LAND_TOUCHDOWN, 0.3]]),
            sweep: keys(t, [[0, 0], [0.22, 0.55], [0.48, 0.65], [LAND_TOUCHDOWN, 0.4]]),
            twist: keys(t, [[0, 0], [0.22, -0.7], [0.48, -0.9], [LAND_TOUCHDOWN, -0.4]]),
            reach: keys(t, [[0.48, 1], [LAND_TOUCHDOWN, 0.9]]),
        };
        // the wrists come down faster and faster, onto the ground at LAND_SLAM
        const fall = Math.min(1, Math.max(0, (t - LAND_TOUCHDOWN) / (LAND_SLAM - LAND_TOUCHDOWN)));
        flightCrouch(rig, Math.min(0, lift), forward);
        for (const [side, s] of SIDES) flightWing(rig, side, s, wings, 1 - fall * fall, keys(t, [[LAND_TOUCHDOWN - 0.04, 1], [LAND_SLAM - 0.02, 0]]));
        // the hind legs come down out of the tuck and reach for the ground
        rig.plant = keys(t, [[0.42, 0], [0.55, 1]]);
        tuckLegs(rig, 1 - keys(t, [[0.05, 0], [0.42, 1]]));
        flatFeet(rig, keys(t, [[0.05, 0], [0.25, 1]]));
        stretchTail(rig, 1 - keys(t, [[0.45, 0], [1.0, 1]]));
        // the tail swings up against the flare and holds there, then slams down last of all, after the wrists
        // (kept off the ground while the hips are low in the crouch)
        rig.tail({ lift: -0.08 * flyHeave(0, 0.14) * (1 - ground) + 0.14 * keys(t, [[0.1, 0], [0.4, 1], [LAND_SLAM + 0.08, 1], [LAND_SLAM + 0.2, 0]]) + 0.1 * Math.max(0, lift / LAND_CROUCH) * ground });
    },
};

export const DRAGON_CLIPS = [idle, rear, bite, biteBlocked, biteParried, inhale, breathe, breatheClose, roar, hurt, fall, guard, takeoff, fly, land];

// Board methods for the dwarf miniatures: building, poses, animation, bolts and the
// victory celebration (mixed into Board.prototype by board3d.js).

import * as THREE from "three";
import { DWARF_IDLE, BOLT_LENGTH, DWARF_SHIELD, LOADED_BOLT, WORN_NET, boltMesh, buildDwarfFigure } from "./models.js";
import { AXIS_Y, SQRT3, angleBetween, yawTowards, smooth, steer, strideAt, strongestBone, hexCentre, aimBone, rotateWorld, turnAbout } from "./geometry.js";
import { lessMotion } from "../motion.js";
import { GROUND } from "./effects.js";
import { Crew, CrewShape, undraw } from "./crew.js";
import { targetRing } from "./hexes.js";
import { figureStep, makePlaceable, makeRestable } from "./pacing.js";
import { Sway } from "./sway.js";
import { hurtOf } from "./wounds.js";
import { Blender } from "../anim/blend.js";
import { BITE_LIFT } from "../anim/dragon-clips.js";
import recorded from "../anim/clips.json";
import { fallClip, fallLands, fallSink, shootClip } from "../anim/dwarf-clips.js";
import { dwarfStates } from "../anim/dwarf-states.js";
import { DWARF_BLOWS, DWARF_BODY, Reaction } from "../anim/reaction.js";
import { readClip } from "../anim/recording.js";
import { AT_EASE, DRAWS_BACK, Stance, guardStance, runStance, shovedStance, strikeStance } from "../anim/stance.js";
import { DWARF_STRIKES, boltStop, stepDown } from "../anim/strikes.js";

// how high his base stands: his feet rest on it; and how far from its middle its edge is
const BASE_TOP = 0.09;
const BASE_EDGE = 0.42;
// a dwarf runs from hex to hex in RUN_TIME seconds, gathering speed and slowing down over RUN_EASE
// of the way's time at either end; RUN_PACE is how fast his feet pass over the ground at the clip's own speed
const RUN_TIME = 0.8;
const RUN_EASE = 0.2;
const RUN_PACE = 2.35;
// and he comes to a stand over the last RUN_STOPS seconds
const RUN_STOPS = 0.12;
// how much quicker than the clip's own pace he steps round, or back to his place
const STEP_PACE = 1.7;
// he breathes more slowly than the idle clips do, and each dwarf a little differently
const IDLE_PACE = [0.62, 0.7, 0.66];
// he turns to face something in about TURN_TIME seconds; past TURN_STEPS radians he steps round
const TURN_TIME = 0.17;
const TURN_STEPS = 0.6;
// what he does with his back to the dragon, or without a mind for where it is
const OWN_WAY = new Set(["run", "meet", "fall"]);
// how far his head follows the dragon's (radians), and when it does not
const GAZE_YAW = 0.8;
const GAZE_UP = 0.6;
const GAZE_DOWN = -0.25;
const LOOKS_AWAY = new Set([...OWN_WAY, "duck", "bitten", "thrown"]);
// scratch points for that, which happens in every frame, and where the dragon's head is in this one
const GAZE = new THREE.Vector3();
const HEAD = new THREE.Vector3();
const DRAGON_HEAD = new THREE.Vector3();
// striking, he leaps in LEAP_HEIGHT high, starting LEAP_START seconds in and landing LEAP_EARLY before the
// blow does; he hops back in HOP_TIME seconds, sooner off the dragon's guard than after a wound
const LEAP_START = 0.14;
const LEAP_EARLY = 0.04;
const LEAP_HEIGHT = 0.2;
const HOP_TIME = 0.4;
const HOP_HEIGHT = 0.1;
// the pace his strike goes on at once it has landed: the weapon hardly moves until he hops back
const LANDED_PACE = 0.05;
// thrown back by a wound: THROWN_AIR seconds off his feet, landing in a crouch he holds for
// THROWN_CROUCH seconds before he steps back to his place in THROWN_BACK
const THROWN = 0.32;
const THROWN_AIR = 0.32;
const THROWN_CROUCH = 0.38;
const THROWN_BACK = 0.45;
export const THROWN_TIME = THROWN_AIR + THROWN_CROUCH + THROWN_BACK;
// shoved back behind his guard: he skids SHOVED on his heels, leaning into it, and steps up again
const SHOVED = 0.2;
const SHOVED_HOLD = 0.45;
const SHOVED_BACK = 0.4;
export const SHOVED_TIME = SHOVED_HOLD + SHOVED_BACK;
/** How solid the copy of a dwarf is that shows where a move would take him. */
const PLANNED = 0.55;
// what takes his body off its place on the board
const AWAY = new Set(["run", "strike", "shoved", "duck", "bitten", "thrown"]);
// crossed weapons are up and down again within PARRY_TIME, besides the time they are held against
// fire; the shield is down again SHIELD_DOWN seconds after the fire
export const PARRY_TIME = 1;
const SHIELD_DOWN = 0.4;
// and what pushed at his guard has let go of him this long after it has passed (see guardStance)
const GUARD_EASES = 0.2;
// held in the dragon's jaws he swings this far to either side
const BITTEN_SWING = 0.12;
// celebrating, the dwarves stand this far from the point where they meet, which is at least
// CLEAR_OF_DRAGON from the middle of the fallen dragon and CLEAR_OF_DEAD from a dead dwarf's hex, so
// that nobody stands on them
const MEETING_RADIUS = 0.485;
const CLEAR_OF_DRAGON = 2.25;
const CLEAR_OF_DEAD = 1.3;
// their hands meet MEETING_HEIGHT up, each PALM short of the point itself; for that they lean in, by
// MEETING_LEAN[0] on their feet and MEETING_LEAN[1] in the back (radians), and stretch the arm
const MEETING_HEIGHT = 0.98;
const PALM = 0.045;
const MEETING_LEAN = [0.12, 0.3];
// a dwarf diving under fire is flat after DIVE_DOWN seconds, and takes DIVE_UP to stand again
export const DIVE_DOWN = 0.28;
export const DIVE_UP = 0.85;
// lying flat: a little short of a right angle, so the head stays off the ground, and his feet so far
// behind the middle of his base that he lies on it
const DIVE_ANGLE = 1.5;
const DIVE_BACK = 0.5;
/** How high each dwarf is lying flat, his helmet and the net on his back included (metres, measured). */
export const FLAT_TOP = [0.58, 0.65, 0.74];
// against a bite the Warden's Block starts this far into its clip, past the slow start of its
// swing, so the shield is up and still within the 0.2 s crossfade; he turns his shield shoulder
// in by BITE_GUARD_TURN (radians, to his right), so the shield sits square in front of the jaws,
// and turns back once the Block lowers, BITE_GUARD_LEN seconds after it starts
const BITE_GUARD_FROM = 0.2;
const BITE_GUARD_TURN = -0.3;
const BITE_GUARD_LEN = 0.75;
// against a bite, a dwarf without a shield thrusts his weapons out in front of his face: the
// upper arms reach forward and out, the forearms rise, and each hand turns its weapon so the
// weapon's `axis` (in its own frame, from the grip to its head) runs through BITE_PARRY_CROSS.
// An axe turns its blade outwards, away from the cross; the crossbow turns its broad side (`flat`) to
// the dragon. For side s (1 left, -1 right) and the cross point, the dwarf faces +Z with his
// left on +X, in metres above his base. The Netter's axes cross there in an X, heads up and
// out; the Archer's crossbow runs across his face through it. It is where biteParried's jaws
// stop (dragon-clips.js). The guard comes up with the cross BITE_PARRY_SHOVE nearer his face,
// then he shoves it out to meet the jaws, which swings the weapon heads forward, arriving
// BITE_PARRY_MEET seconds into the parry, just before the jaws (blockDwarf starts it at
// BITE_FROM_REAR, they hit at BITE_CONTACT)
const BITE_PARRY_UPPER = (s) => new THREE.Vector3(s * 0.5, -0.1, 0.86);
const BITE_PARRY_FORE = (s) => new THREE.Vector3(-s * 0.05, 0.6, 0.8);
const BITE_PARRY_CROSS = new THREE.Vector3(0, 0.62, 0.28);
const BITE_PARRY_SHOVE = 0.035;
const BITE_PARRY_MEET = 0.25;
const BITE_PARRY_WEAPONS = {
    "1H_Axe": { axis: new THREE.Vector3(0, 1, 0), blade: true },
    "1H_Axe_Offhand": { axis: new THREE.Vector3(0, 1, 0), blade: true },
    "2H_Crossbow": { axis: new THREE.Vector3(0, 0, 1), flat: new THREE.Vector3(0, 1, 0) },
};
// against fire the Warden swings his whole shield arm up about the shoulder by FIRE_SHIELD_LIFT
// (radians) from his Block, the hand turned back by as much so the shield stays upright, and
// holds it before his face and chest, square to the flame (turned in as against a bite)
const FIRE_SHIELD_LIFT = 0.9;
// where the flame strikes each dwarf when he is breathed at from close: his guard (the crossbow, the
// shield's face, the crossed axes), or his chest when he takes it full on. Metres in front of his
// centre and above the ground, on the line from the jaws
const FIRE_GUARD = [[0.39, 0.71], [0.55, 0.86], [0.27, 0.69]];
const FIRE_BODY = [[0.16, 0.65], [0.2, 0.66], [0.19, 0.66]];

/** Where `weapon` (one of BITE_PARRY_WEAPONS) strikes: an axe with its blade, which lies towards -X at the end of the haft, the crossbow with its bow. */
function weaponHead(weapon) {
    if (!weapon.geometry.boundingBox) weapon.geometry.computeBoundingBox();
    const { min, max } = weapon.geometry.boundingBox;
    const head = BITE_PARRY_WEAPONS[weapon.name].blade ? new THREE.Vector3(min.x, 0.85 * max.y, 0) : new THREE.Vector3(0, (min.y + max.y) / 2, max.z);
    return weapon.localToWorld(head);
}

/** The rotation that turns direction `a` to `b` and, about it, direction `c` (across `a`) as near to `d` as it goes. */
function alignTurn(a, c, b, d) {
    const frame = (x, y) => {
        const z = new THREE.Vector3().crossVectors(x, y).normalize();
        return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
    };
    return frame(b, d).multiply(frame(a, c).invert());
}

/**
 * Where the dwarves at `spots` meet: the point nearest to the one who has the longest way that is clear
 * of all that lies on the ground (`fallen`, [{ at, clear }]).
 */
function meetingPlace(spots, fallen) {
    const middle = new THREE.Vector3();
    for (const spot of spots) middle.addScaledVector(spot, 1 / spots.length);
    let best = null;
    for (let out = 0; out < 4; out += 0.25)
        for (let side = 0; side < 2 * Math.PI; side += Math.PI / 12) {
            const at = new THREE.Vector3(middle.x + out * Math.sin(side), 0, middle.z + out * Math.cos(side));
            if (fallen.some(({ at: other, clear }) => Math.hypot(at.x - other.x, at.z - other.z) < clear)) continue;
            const way = Math.max(...spots.map((spot) => at.distanceTo(spot)));
            if (!best || way < best.way - 1e-6) best = { way, at };
        }
    return best.at;
}

/** How long a bolt flies, in seconds, and how far its head goes into what it hits. */
export const BOLT_FLIGHT = 0.3;
const BOLT_SINKS = 0.02;

/** The directions in which a part of a body can be the lowest: along the axes and between them. */
const WAYS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => new THREE.Vector3(x, y, z)))).filter((way) => way.lengthSq() > 0);

/**
 * The points of a dwarf's body that can touch the ground, whatever he does: for each bone, the
 * outermost ones of what it moves, in its own frame ([{ bone, points }]). His weapons and his net do not
 * count.
 */
function outermostPoints(root) {
    const found = new Map();
    const p = new THREE.Vector3();
    for (const mesh of root.getObjectsByProperty("isSkinnedMesh", true)) {
        const { position } = mesh.geometry.attributes;
        const inverses = new Map(mesh.skeleton.bones.map((bone, b) => [bone, mesh.skeleton.boneInverses[b]]));
        for (let v = 0; v < position.count; v++) {
            const bone = strongestBone(mesh, v);
            if (!found.has(bone)) found.set(bone, WAYS.map(() => ({ far: -Infinity, point: new THREE.Vector3() })));
            p.fromBufferAttribute(position, v).applyMatrix4(mesh.bindMatrix).applyMatrix4(inverses.get(bone));
            found.get(bone).forEach((most, w) => {
                const far = p.dot(WAYS[w]);
                if (far > most.far) {
                    most.far = far;
                    most.point.copy(p);
                }
            });
        }
    }
    return [...found].map(([bone, points]) => ({ bone, points: points.map(({ point }) => point) }));
}

/** How high the lowest of a body's `outermost` points is, with its bones in place. */
function lowestOf(outermost) {
    let lowest = Infinity;
    for (const { bone, points } of outermost) {
        const m = bone.matrixWorld.elements;
        for (const { x, y, z } of points) lowest = Math.min(lowest, m[1] * x + m[5] * y + m[9] * z + m[13]);
    }
    return lowest;
}

/** Rises from 0 to 1 over `length` seconds, starting at `from`. */
const part = (t, from, length) => THREE.MathUtils.clamp((t - from) / length, 0, 1);
/** Up and down again as `u` goes from 0 to 1. */
const arc = (u) => 4 * u * (1 - u);

/** How far a dwarf who is shoved back is from his place, `t` seconds after the blow: a share of SHOVED. */
const shovedOut = (t) => (1 - Math.exp(-t / 0.07)) * (1 - smooth(part(t, SHOVED_HOLD, SHOVED_BACK)));

/** Whether a dwarf, by his states, has his guard up, or is raising or lowering it. */
const isGuarding = ({ current, doing }) => (current === "guard" || current === "shoved") && doing.t < doing.lowers;

/** Puts a bone that the board has turned back as the clip left it (see layer). */
function restoreLayer(layer, bone) {
    if (layer.turned) bone.quaternion.copy(layer.was);
    layer.turned = false;
}

export const dwarfMethods = {
    addDwarves(m) {
        const clips = {};
        for (const clip of m.clips) clips[clip.name] = clip;
        const build = (i, info) => {
            const { figure, root, bones, base, hurt } = buildDwarfFigure(m, i, info.colour, this.bases);
            figure.visible = false;
            makeRestable(figure);
            makePlaceable(root);
            this.scene.add(figure);
            const mixer = new THREE.AnimationMixer(root);
            const actions = {};
            for (const [name, clip] of Object.entries(clips))
                actions[name] = mixer.clipAction(clip);
            actions.Fall = mixer.clipAction(fallClip(i));
            if (i === 0) {
                actions.Reload = mixer.clipAction(readClip("Reload", recorded.reload));
                actions["2H_Ranged_Shoot"] = mixer.clipAction(shootClip(clips["2H_Ranged_Shoot"]));
            }
            const idle = actions[DWARF_IDLE[i]];
            idle.play();
            idle.timeScale = IDLE_PACE[i];
            idle.time = Math.random() * idle.getClip().duration;
            return { figure, root, base, bones, hurt, opacity: 1, mixer, actions, blender: new Blender(idle) };
        };
        // the bolts that fly are made as they are shot; this one never shows, but has their shader made at the start
        const bolt = boltMesh();
        bolt.visible = bolt.matrixAutoUpdate = false;
        this.scene.add(bolt);
        this.dwarves = this.options.dwarves.map((info, i) => {
            const d = build(i, info);
            const ring = targetRing(0.5, 0.62);
            d.figure.add(ring);
            // an expanding blue circle, for "pick one of these dwarves" (see pulseDwarves)
            const pulse = new THREE.Mesh(
                new THREE.RingGeometry(0.42, 0.5, 48),
                new THREE.MeshBasicMaterial({
                    color: "#7fe0ff",
                    transparent: true,
                    opacity: 0,
                    depthWrite: false,
                    side: THREE.DoubleSide,
                    forceSinglePass: true,
                }),
            );
            pulse.rotation.x = -Math.PI / 2;
            pulse.position.y = 0.04;
            pulse.visible = false;
            d.figure.add(pulse);
            d.figure.add(this.pickProxy(0.45, 1.3));
            // a see-through copy that shows where a move would take this dwarf; fainter than
            // the placing ghost, so it reads as a plan and not as a second dwarf
            const preview = build(i, info);
            this.setGhost(preview, true, PLANNED);
            const wornNet = d.root.getObjectByName(WORN_NET);
            return Object.assign(d, {
                ring,
                pulse,
                pulseT: -1,
                // the net on the Netter's back
                wornNet,
                // what he does (see dwarf-states.js), and the clip he plays with it; whoever has him start an act picks its clip (see dwarfActs)
                states: dwarfStates((to) => {
                    if (to === "idle") this.idleDwarf(i);
                    else if (to === "turn") this.playDwarf(i, "Walking_A", { loop: true, speed: STEP_PACE });
                }),
                clip: DWARF_IDLE[i],
                // board time until which a crossfade between two clips runs
                fadeUntil: 0,
                preview,
                // each bone the board turns on top of his clip: how the clip left it, and whether it is `turned` now (see layer)
                layers: new Map(),
                // how his body gives way to blows, and how he carries his weight (see stanceOf)
                reaction: new Reaction(d.root, d.bones, DWARF_BODY),
                stance: new Stance(),
                // his beard, his coat and the net, which swing as he moves
                sway: new Sway(d.bones, wornNet),
                // what of him can touch the ground (see duckPose)
                outermost: outermostPoints(d.root),
                pos: null,
                yaw: 0,
                turnSpeed: 0,
                // how far his head has turned to the dragon's, and how much his chest turns along
                gaze: { yaw: 0, up: 0, chest: 1 },
                label: this.makeLabel("dwarf", info),
            });
        });
        const shape = new CrewShape(this.dwarves.map(({ root }) => root));
        for (const { root, preview } of this.dwarves) [root, preview.root].forEach(undraw);
        this.crew = new Crew(shape, (i) => {
            const d = this.dwarves[i];
            return d.figure.visible && !d.ghost ? d : null;
        });
        // a dwarf who is still being placed has no preview
        this.ghosts = new Crew(
            shape,
            (i) => {
                const d = this.dwarves[i];
                if (d.ghost && d.figure.visible && !d.leaves) return d;
                return d.preview.figure.visible ? d.preview : null;
            },
            true,
        );
        // drawn after the hexes' glow, which would otherwise wash them out
        this.ghosts.renderOrder = 3;
        this.scene.add(this.crew, this.ghosts);
    },

    /**
     * Dwarf i starts act `type` (see dwarf-states.js), with the clip `name`, or without one just standing there. `act`
     * is what the act consists of; it is as long as the clip if it has no `length`. `how` is how the clip is
     * played (see playDwarf). Returns whether he does it.
     */
    dwarfActs(i, type, name, act = {}, how) {
        const doesIt = this.dwarves[i].states.send(type, { length: name && this.dwarfClipLength(i, name), ...act });
        if (doesIt && name) this.playDwarf(i, name, how);
        else if (doesIt) this.idleDwarf(i);
        return doesIt;
    },

    /** How long dwarf i's clip `name` is, in seconds. */
    dwarfClipLength(i, name) {
        return this.dwarves[i].actions[name].getClip().duration;
    },

    /**
     * Crossfades dwarf i to clip `name` over `fade` seconds, from `at` seconds into it, at `speed`
     * times its pace. A clip played once stays on its last frame until the next one takes over.
     */
    playDwarf(i, name, { loop = false, at = 0, speed = 1, fade = 0.2 } = {}) {
        const d = this.dwarves[i];
        const next = d.actions[name];
        // a loop still fading out goes on from where it is
        if (!loop || !d.blender.weightOf(next)) next.reset();
        next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        next.clampWhenFinished = true;
        next.timeScale = speed;
        if (at) next.time = at;
        next.play();
        d.blender.fadeTo(next, fade);
        d.fadeUntil = this.time + fade;
        d.clip = name;
    },

    /** Dwarf i goes over to the clip in which he stands and breathes, unless he plays it already. */
    idleDwarf(i) {
        if (this.dwarves[i].clip !== DWARF_IDLE[i]) this.playDwarf(i, DWARF_IDLE[i], { loop: true, speed: IDLE_PACE[i], fade: 0.25 });
    },

    /** Whether dwarf i is on his way to where he belongs: running, striking, reeling or down in the mud. */
    isDwarfAway(i) {
        const { current, doing } = this.dwarves[i].states;
        // back on his place he holds his guard a little longer
        return AWAY.has(current) && (current !== "shoved" || doing.t < doing.met + SHOVED_TIME);
    },

    /** Whether any dwarf does more than stand and breathe. */
    areDwarvesAnimating() {
        return this.dwarves.some((d) => this.isDwarfAnimating(d));
    },

    isDwarfAnimating(d) {
        if (!d.figure.visible) return false;
        const { current, doing } = d.states;
        if (doing.t < doing.length || d.pulseT >= 0 || this.time < d.fadeUntil) return true;
        // one who waits with his weapon drawn back stands still
        if (d.reaction.isActive(this.time) || (current !== "ready" && d.stance.isActive(this.time)) || d.sway.isSwinging) return true;
        return Math.abs(angleBetween(d.root.rotation.y, d.yaw)) > 0.01;
    },

    /** Stands every dwarf up, idle on his base with nothing playing, before another game is shown. */
    resetDwarves() {
        this.dwarves.forEach((d, i) => {
            d.states.send("reset");
            d.turnSpeed = 0;
            d.pulseT = -1;
            d.pulse.visible = false;
            d.fadeUntil = 0;
            this.standUp(d);
            d.reaction.clear();
            d.stance.clear();
            d.layers.clear();
            const idle = d.actions[DWARF_IDLE[i]];
            // keeps the dwarf's own phase of breathing
            const at = idle.time;
            d.mixer.stopAllAction();
            idle.reset().setLoop(THREE.LoopRepeat, Infinity).play();
            idle.timeScale = IDLE_PACE[i];
            idle.time = at;
            d.blender.start(idle);
            d.clip = DWARF_IDLE[i];
        });
    },

    /** Shows dwarf i as he is in a cast (see ui/scenes.js), at once. */
    standDwarf(i, { pos, hp, alive }) {
        const d = this.dwarves[i];
        d.figure.visible = !!pos;
        d.pos = pos && hexCentre(...pos);
        if (!pos) return;
        d.figure.position.copy(d.pos);
        d.root.isPlaced = false;
        this.showHurt(i, hp);
        if (!alive) this.fellDwarf(i, true);
    },

    /** Shows on dwarf i that he has `hp` health left. */
    showHurt(i, hp) {
        const d = this.dwarves[i];
        d.hurt.value = d.preview.hurt.value = hurtOf(hp);
    },

    faceDragon(i, now) {
        const d = this.dwarves[i];
        if (!this.dragon.pos) return;
        d.yaw = yawTowards(d.figure.position, this.dragon.figure.position);
        // the body turns towards d.yaw every frame (turnDwarf); its parent must stay unrotated
        if (now) d.root.rotation.y = d.yaw;
    },

    /**
     * Dwarf i blocks a bite, or with `hold` fire that washes past for so many seconds. It arrives in `meets`
     * seconds. Against a bite the guard is up 0.25 s after this call, before the jaws arrive: the Warden turns
     * his shield shoulder in to meet them square, the others cross their weapons before their
     * face and shove them out to meet the jaws (see parryPose). Against fire the Warden holds his shield up
     * before his face and chest, turned square to the flame, and the others cross their weapons as
     * against a bite.
     */
    blockDwarf(i, meets, hold = 0) {
        // `lowers` is when he is out of his guard again; `raised` and `meets` are in the board's time
        const guard = { raised: this.time, meets: this.time + meets, holds: hold };
        if (!DWARF_SHIELD[i]) {
            const lowers = PARRY_TIME + hold;
            this.dwarfActs(i, "guard", null, { ...guard, lowers, length: lowers });
        } else if (!hold) {
            this.dwarfActs(i, "guard", "Block", { ...guard, lowers: BITE_GUARD_LEN, length: this.dwarfClipLength(i, "Block") - BITE_GUARD_FROM }, { at: BITE_GUARD_FROM });
        } else {
            // the shield comes up quickly, high before his face and square to the flame, and stays
            // up until the fire has passed
            const lowers = hold + SHIELD_DOWN;
            const length = Math.max(lowers, meets + hold + GUARD_EASES);
            this.dwarfActs(i, "guard", "Block", { ...guard, lowers, length, events: [{ at: lowers, run: () => this.idleDwarf(i) }] }, { speed: 1.6 });
        }
    },

    /**
     * Where fire breathed at dwarf i from close range strikes him (world space): the face of
     * his guard if he turns it aside (`guarded`, see blockDwarf), else his chest.
     */
    fireStrikePoint(i, guarded) {
        const d = this.dwarves[i];
        const [reach, height] = (guarded ? FIRE_GUARD : FIRE_BODY)[i];
        const toward = this.dragon.figure.position.clone().sub(d.figure.position).setY(0).normalize();
        return d.figure.position.clone().addScaledVector(toward, reach).setY(d.figure.position.y + height);
    },

    /**
     * Dwarf i throws himself flat on his stomach, towards the dragon, while fire passes over
     * him; after `hold` seconds he pushes himself back up.
     */
    duckDwarf(i, hold) {
        const { figure } = this.dwarves[i];
        const drops = { at: DIVE_DOWN, run: () => this.impact("drops", figure.position.clone().setY(GROUND)) };
        this.dwarfActs(i, "duck", null, { length: DIVE_DOWN + hold + DIVE_UP, events: [drops] });
    },

    /**
     * One frame of a dive (see duckDwarf): he kicks his feet out behind him and lies face down
     * with his arms stretched out past his head. To get up he draws his knees in under him,
     * pushes himself up with his hands and stands. The pose goes on top of the current clip, and
     * whatever part of him is lowest rests on the ground.
     */
    duckPose(d, { t, length }) {
        const { root, bones } = d;
        const down = smooth(t / DIVE_DOWN);
        const rise = Math.max(0, (t - (length - DIVE_UP)) / DIVE_UP);
        // first the knees come in and the back comes up, then he stands
        const kneel = smooth(rise / 0.5);
        const stand = smooth((rise - 0.42) / 0.58);
        // he crouches a little before he springs
        const spring = Math.sin(Math.PI * Math.min(1, t / DIVE_DOWN)) * (rise > 0 ? 0 : 1);
        root.rotation.x = DIVE_ANGLE * down * (1 - 0.4 * kneel) * (1 - stand);
        const back = DIVE_BACK * Math.sin(root.rotation.x);
        root.position.set(-Math.sin(root.rotation.y) * back, BASE_TOP, -Math.cos(root.rotation.y) * back);

        const body = root.getWorldQuaternion(new THREE.Quaternion());
        const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize().applyQuaternion(body);
        // the character faces +Z with its left side on +X; its head is +Y
        const weight = Math.min(1, down) * (1 - stand);
        const tuck = Math.max(0.6 * spring, kneel * (1 - stand));
        for (const [side, s] of [
            ["l", 1],
            ["r", -1],
        ]) {
            this.layer(d, "upperarm" + side, "lowerarm" + side, "upperleg" + side, "lowerleg" + side, "foot" + side);
            // the arms reach past the head, then come down under the shoulders to push
            const reach = new THREE.Vector3(s * 0.35, 1, 0.15).normalize().lerp(new THREE.Vector3(s * 0.45, 0.15, 0.9), kneel);
            aimBone(bones["upperarm" + side], bones["lowerarm" + side], dir(reach.x, reach.y, reach.z), weight);
            aimBone(bones["lowerarm" + side], bones["wrist" + side], dir(reach.x * 0.5, reach.y, reach.z), weight);
            // the thigh comes forward and the shin folds back under it
            const thigh = 1.7 * tuck;
            const shin = thigh - 2.1 * tuck;
            aimBone(bones["upperleg" + side], bones["lowerleg" + side], dir(s * 0.12, -Math.cos(thigh), Math.sin(thigh)), Math.max(weight, spring));
            aimBone(bones["lowerleg" + side], bones["foot" + side], dir(s * 0.05, -Math.cos(shin), Math.sin(shin)), Math.max(weight, spring));
            // his toes point back, or they would hold him up off the ground
            aimBone(bones["foot" + side], bones["toes" + side], dir(0, -1, 0.2), weight * (1 - kneel));
        }

        root.updateWorldMatrix(true, true);
        const lowest = lowestOf(d.outermost);
        // ease onto the measured height, so the first and last frames stand as the clip does
        const resting = Math.max(weight, spring);
        root.position.y += (BASE_TOP - lowest) * resting + 0.1 * spring;
    },

    /** Two blue circles spread out under each of the given dwarves, one after the other; for less motion one circle fades. */
    pulseDwarves(list) {
        for (const i of list) this.dwarves[i].pulseT = 0;
    },

    /** One frame of a dwarf's pulse: each wave grows from the base outward and fades. */
    animatePulse(d, dt) {
        if (d.pulseT < 0) return;
        d.pulseT += dt;
        const WAVE = 0.55;
        const isCalm = lessMotion();
        const waves = isCalm ? 1 : 2;
        const t = d.pulseT;
        if (t >= WAVE * waves + 0.2) {
            d.pulseT = -1;
            d.pulse.visible = false;
            return;
        }
        // each eases out as it spreads
        const k = Math.min(1, (t % WAVE) / WAVE);
        const ease = isCalm ? 0.5 : 1 - (1 - k) ** 3;
        d.pulse.visible = t < WAVE * waves;
        d.pulse.scale.setScalar(0.9 + 1.4 * ease);
        d.pulse.material.opacity = 0.95 * (1 - k);
    },

    /** Shows dwarf i's see-through copy on hex `at` (a planned move), or hides it when `at` is null. */
    showPreview(i, at) {
        const p = this.dwarves[i].preview;
        p.figure.visible = !!at;
        if (!at) return;
        p.figure.position.copy(hexCentre(at[0], at[1]));
        if (this.dragon.pos) p.root.rotation.y = yawTowards(p.figure.position, this.dragon.figure.position);
    },

    /** Shows dwarf `d` as good as gone to the hex picked for him: there his copy stands, nearly solid, and here only the faint base. */
    setLeaving(d, on) {
        if (!!d.leaves === on) return;
        d.leaves = on;
        this.setGhost(d.preview, true, on ? 0.8 : PLANNED);
        if (on) this.setGhost(d, true, 0.4);
    },

    /**
     * Shows a dwarf see-through at `opacity`, e.g. on the hovered hex while placing it.
     */
    setGhost(d, on, opacity = 0.8) {
        d.ghost = on;
        d.opacity = d.base.fade = on ? opacity : 1;
    },

    /**
     * Dwarf i is thrown back off his feet, away from the dragon, lands in a crouch and steps back
     * to his place.
     */
    throwDwarf(i, wounds = 1) {
        const d = this.dwarves[i];
        const away = this.awayFromDragon(d);
        const lands = () => {
            this.dwarfReels(i, DWARF_BLOWS.lands, d.figure.position.clone().add(away));
            this.impact("lands", d.figure.position.clone().addScaledVector(away, THROWN).setY(GROUND));
        };
        const events = [
            { at: THROWN_AIR - 0.1, run: () => this.playDwarf(i, "Jump_Land", { fade: 0.1 }) },
            { at: THROWN_AIR, run: lands },
            { at: THROWN_AIR + THROWN_CROUCH, run: () => this.playDwarf(i, "Walking_A", { loop: true, speed: STEP_PACE, fade: 0.12 }) },
        ];
        // out of the dragon's jaws he comes down from where he hung
        const from = d.root.position.y - BASE_TOP;
        if (!d.states.send("thrown", { length: THROWN_TIME, away, from, events })) return;
        this.dwarfReels(i, DWARF_BLOWS.thrown(wounds));
        // and is bent back already
        if (d.clip === "Hit_B") d.actions.Hit_B.timeScale = 1;
        else this.playDwarf(i, "Hit_B", { at: 0.08, fade: 0.1 });
    },

    /** A bite on his guard shoves dwarf i back on his heels; he holds, and steps up again. */
    shoveDwarf(i) {
        const d = this.dwarves[i];
        const away = this.awayFromDragon(d);
        // so far into his guard
        const { t: met, lowers } = d.states.doing;
        const struck = DWARF_SHIELD[i] ? this.dwarfClipLength(i, "Block_Hit") : 0;
        if (!d.states.send("shove", { met, away, length: Math.max(lowers, met + SHOVED_TIME, met + struck) })) return;
        if (struck) this.playDwarf(i, "Block_Hit", { fade: 0.08 });
        this.dwarfReels(i, DWARF_BLOWS.guarded);
        this.impact("skids", this.besideBase(d, away), away);
    },

    /** The place on the ground at the edge of the base of dwarf `d`, on its side `way`. */
    besideBase(d, way) {
        return d.figure.position.clone().addScaledVector(way, BASE_EDGE).setY(GROUND);
    },

    /** Sparks and splinters fly off dwarf i's guard towards the dragon, from the point `at` of it, or where he holds it. */
    guardSparks(i, at) {
        const toDragon = this.awayFromDragon(this.dwarves[i]).negate();
        this.impact(DWARF_SHIELD[i] ? "shield" : "weapon", at || this.fireStrikePoint(i, true), toDragon);
    },

    /** Dwarf i's weapons land on the dragon in this frame: IMPACTS[name] where the head of each of them is. */
    weaponLands(i, name) {
        const { bones } = this.dwarves[i];
        const held = [bones.handslotr, bones.handslotl].flatMap((slot) => slot.children.filter((o) => BITE_PARRY_WEAPONS[o.name]));
        this.whenPosed(() => {
            const back = this.awayFromDragon(this.dwarves[i]);
            for (const weapon of held) this.impact(name, weaponHead(weapon), back, 1 / held.length);
        });
    },

    /** A blow from the dragon lands on dwarf i, or he jars himself, and his body gives way to it and springs back (see DWARF_BLOWS). `from` is where it comes from. */
    dwarfReels(i, blow, from = this.dragon.figure.position) {
        this.dwarves[i].reaction.hit(this.time, from, blow);
    },

    /** The direction along the ground from the dragon to the hex of dwarf `d`, who may still be running there. */
    awayFromDragon(d) {
        return d.pos.clone().sub(this.dragon.figure.position).setY(0).normalize();
    },

    /**
     * Dwarf i is held in the dragon's jaws for `length` seconds, until they let go of him (throwDwarf or fellDwarf),
     * lifted off his feet, and swung from side to side with its thrash: `swing(s)` is how far the jaws have swung him `s`
     * seconds into the hold, towards the dragon's left (+1) or right (-1) (see biteThrash). The bite deals him `wounds`.
     */
    shakeDwarf(i, length, swing, wounds = 1) {
        this.dwarfReels(i, DWARF_BLOWS.bitten(wounds));
        this.dwarfActs(i, "bitten", "Hit_B", { length, swing }, { at: 0.05, speed: 0.3, fade: 0.1 });
    },

    /** Dwarf i draws back his weapon and holds it there until he strikes (see swingDwarf). */
    readyDwarf(i) {
        const { clip, raise, twist } = DWARF_STRIKES[i];
        this.dwarfActs(i, "ready", clip, { length: Math.max(DRAWS_BACK, raise), twist, drawn: this.time, lands: Infinity, pace: 1 });
    },

    /**
     * Dwarf i leaps in at the dragon, `reach` far and turning by `turn` (see strikeReach), and brings his
     * weapon down so that it lands `hit` seconds from now, as he does; then he hops back to the middle of his
     * hex, at once if the dragon guards (`blocked`). Returns the seconds until he stands there.
     */
    swingDwarf(i, { reach, turn }, hit, blocked) {
        const d = this.dwarves[i];
        const { clip, raise, lands, twist } = DWARF_STRIKES[i];
        const { current, doing } = d.states;
        const toward = this.awayFromDragon(d).negate();
        const leaves = hit + (blocked ? 0.12 : 0.3);
        const length = leaves + HOP_TIME;
        const hops = () => {
            this.dwarfReels(i, DWARF_BLOWS.hops, d.figure.position.clone().sub(toward));
            this.impact("hops", d.figure.position.clone().setY(GROUND));
        };
        const events = [
            { at: hit - LEAP_EARLY, run: () => this.impact("hops", d.figure.position.clone().addScaledVector(toward, reach).setY(GROUND), null, 0.4) },
            { at: leaves, run: () => this.playDwarf(i, "Dodge_Backward", { fade: 0.18 }) },
            { at: length, run: hops },
        ];
        // `lands` and `drawn` are in the board's time. One who holds his weapon drawn back already strikes from there
        const wasReady = current === "ready";
        const drawn = wasReady ? doing.drawn : this.time;
        // the swing itself runs at the clip's own pace
        const pace = Math.min(2.2, Math.max(1, raise / Math.max(0.1, hit - (lands - raise))));
        if (d.states.send("strike", { length, events, reach, turn, toward, hit, leaves, twist, drawn, lands: this.time + hit, blocked, pace }) && !wasReady) this.playDwarf(i, clip);
        return length;
    },

    /** Paces the clip of a blow (see swingDwarf): up to the drawn-back weapon, a hold there, and the blow, which stops where it lands. */
    paceSwing(d, i, doing, dt) {
        const { clip, raise, lands } = DWARF_STRIKES[i];
        const { pace } = doing;
        const action = d.actions[clip];
        const swung = this.time - (doing.lands - (lands - raise));
        if (swung < 0 && action.time < raise) {
            // not past it, or he would jerk back to it in the next frame
            action.timeScale = Math.min(pace, (raise - action.time) / dt);
            return;
        }
        // set to the moment, not stepped: in a sixtieth of a second a blow goes a hand's breadth too far
        const past = swung - (lands - raise);
        action.time = swung < 0 ? raise : past < 0 ? raise + swung : lands + LANDED_PACE * past;
        action.timeScale = 0;
    },

    /** The Archer (dwarf i) takes aim, and waits. */
    aimDwarf(i) {
        this.dwarfActs(i, "aim", "2H_Ranged_Aiming");
    },

    /** The Archer, who has taken aim, looses his bolt and reloads (see shootBolt for the bolt). */
    looseDwarf(i) {
        const from = 0.25;
        const shot = this.dwarfClipLength(i, "2H_Ranged_Shoot") - from;
        const reloads = { at: shot, run: () => this.playDwarf(i, "Reload") };
        const act = { length: shot + this.dwarfClipLength(i, "Reload"), events: [reloads] };
        if (this.dwarfActs(i, "shoot", "2H_Ranged_Shoot", act, { at: from, fade: 0.06 })) this.dwarfReels(i, DWARF_BLOWS.loosed);
    },

    animateDwarves(dt, idleDue) {
        let hasLooked = false;
        this.dwarves.forEach((d, i) => {
            if (!d.figure.visible) return;
            const step = figureStep(d, this.isDwarfAnimating(d), idleDue, dt);
            if (!step) return;
            // where they all look (see followDragon)
            if (!hasLooked) this.dragon.bones.SkullControl.getWorldPosition(DRAGON_HEAD);
            hasLooked = true;
            this.animateDwarf(d, i, step);
        });
    },

    animateDwarf(d, i, dt) {
        // what is due happens first: he may be doing something else then
        d.states.tick(dt);
        const { current, doing } = d.states;
        if (current === "run") this.runDwarf(d, i, doing);
        // celebrating: walk in towards the other survivors
        else if (current === "meet") d.figure.position.lerpVectors(doing.from, doing.to, smooth(doing.t / doing.walk));
        this.turnDwarf(d, i, dt);
        if (current === "fall") this.animateLying(d, doing);
        else this.placeBody(d, current, doing);

        // the clip first, on bones as it left them, and then what the board adds to it
        d.reaction.release();
        d.layers.forEach(restoreLayer);
        if (current === "ready" || (current === "strike" && doing.t < doing.leaves)) this.paceSwing(d, i, doing, dt);
        d.blender.update(dt);
        d.mixer.update(dt);
        if (current === "bitten") this.dangleLegs(d, doing);
        else if (current === "duck") this.duckPose(d, doing);
        else if (current === "meet") this.highFivePose(d, doing);
        else if (isGuarding(d.states)) this.parryPose(d, i, doing);
        this.followDragon(d, dt);
        d.reaction.pose(this.time, d.stance.at(this.time, ...this.stanceOf(current, doing)));
        // where all of him is now, worked out once for what hangs on him and for the picture
        d.figure.updateWorldMatrix(true, false);
        d.root.isPlaced = false;
        d.root.updateMatrixWorld(true);
        // his death has everything lie as it fell
        d.sway.swing(dt, current === "fall" ? 1 - smooth(doing.t / 0.6) : 1);
        d.bones.beard.updateMatrixWorld(true);
        d.bones.skirt.updateMatrixWorld(true);
        d.root.isPlaced = true;
        if (d.preview.figure.visible) d.preview.mixer.update(dt);
        this.animatePulse(d, dt);
    },

    /** What of a dwarf's `doing` in the state `current` shows in how he carries his weight, if anything, and his stance for it (see Stance). */
    stanceOf(current, doing) {
        const now = this.time;
        if (current === "run") return [doing, runStance(doing.t, doing.length)];
        if (current === "ready" || current === "strike") return [doing, strikeStance({ twist: doing.twist, blocked: doing.blocked, drawn: now - doing.drawn, left: doing.lands - now })];
        if (current === "guard") return [doing, guardStance({ raised: now - doing.raised, left: doing.meets - now, holds: doing.holds })];
        if (current === "shoved") return [doing, shovedStance(shovedOut(doing.t - doing.met))];
        return [null, AT_EASE];
    },

    /**
     * Notes how the clip has posed these bones before the board turns them, so that the next
     * frame can start from there: the mixer writes a bone only when its clip moves it, and on a
     * clip that holds still the turns would add up.
     */
    layer(d, ...names) {
        for (const name of names) {
            const bone = d.bones[name];
            let layer = d.layers.get(bone);
            if (!layer) d.layers.set(bone, (layer = { was: new THREE.Quaternion(), turned: false }));
            if (layer.turned) continue;
            layer.was.copy(bone.quaternion);
            layer.turned = true;
        }
    },

    /** Sends dwarf i running to hex `hex` ([q, r]). Returns the seconds until he is there. */
    moveDwarf(i, hex) {
        const d = this.dwarves[i];
        const to = hexCentre(...hex);
        d.pos = to;
        const from = d.figure.position.clone();
        const distance = from.distanceTo(to);
        const length = RUN_TIME * Math.max(1, distance / SQRT3);
        const ahead = to.clone().sub(from).normalize();
        const arrives = () => {
            d.figure.position.copy(to);
            this.dwarfReels(i, DWARF_BLOWS.stops, from);
            this.impact("stops", this.besideBase(d, ahead), ahead);
        };
        if (this.dwarfActs(i, "run", "Running_A", { length, events: [{ at: length, run: arrives }], from, to, distance, back: ahead.clone().negate(), step: -1 }, { loop: true, fade: 0.15 })) d.yaw = yawTowards(from, to);
        return length;
    },

    /** One frame of a run: he gathers speed, runs and slows down, his feet keeping pace with the ground. */
    runDwarf(d, i, run) {
        const { from, to, distance, back, t, length } = run;
        const { travelled, speed } = strideAt(t / length, RUN_EASE);
        d.figure.position.lerpVectors(from, to, travelled);
        // two steps in each turn of the clip
        const step = Math.floor((2 * d.actions.Running_A.time) / d.actions.Running_A.getClip().duration);
        if (step !== run.step) this.impact("runs", this.besideBase(d, back), back);
        run.step = step;
        d.actions.Running_A.timeScale = Math.max(0.6, (speed * distance) / length / RUN_PACE);
        // he comes to a stand as he arrives, unless he goes on to step round to the dragon, which may be on its way too
        if (length - t < RUN_STOPS && !this.stepsRound(d, to)) this.idleDwarf(i);
    },

    /** Turns dwarf i towards where he runs, or to the dragon; far round, he steps. */
    turnDwarf(d, i, dt) {
        const { current, doing } = d.states;
        // the Warden turns quickly to hold his shield square to what comes: before the jaws arrive. A leap turns him into his blow
        const isSquare = DWARF_SHIELD[i] && isGuarding(d.states);
        const aside = isSquare ? BITE_GUARD_TURN : current === "strike" && doing.t < doing.leaves ? doing.turn : 0;
        if (!OWN_WAY.has(current) && this.dragon.pos) d.yaw = yawTowards(d.figure.position, this.dragon.figure.position) + aside;
        d.root.rotation.y = steer(d, d.root.rotation.y, d.yaw, isSquare ? 0.05 : TURN_TIME, dt);

        const off = Math.abs(angleBetween(d.root.rotation.y, d.yaw));
        if (current === "idle" && off > TURN_STEPS) d.states.send("turn");
        else if (current === "turn" && off < 0.12) d.states.send("finished");
    },

    /** Whether dwarf `d` is so far turned away that he has to step round to face the dragon from `at`. */
    stepsRound(d, at) {
        return this.dragon.pos && Math.abs(angleBetween(d.root.rotation.y, yawTowards(at, this.dragon.figure.position))) > TURN_STEPS;
    },

    /** Where his body is on his base in this frame: in the middle, or leaping, thrown, shoved or in the dragon's jaws. */
    placeBody(d, current, doing) {
        const at = d.root.position.set(0, BASE_TOP, 0);
        const turn = d.root.rotation;
        turn.x = turn.z = 0;
        const { t } = doing;

        if (current === "strike") {
            const leap = part(t, LEAP_START, doing.hit - LEAP_EARLY - LEAP_START);
            const hop = part(t, doing.leaves, HOP_TIME);
            const out = doing.reach * (leap - smooth(hop));
            at.addScaledVector(doing.toward, out);
            at.y += LEAP_HEIGHT * arc(leap) + HOP_HEIGHT * arc(hop) - stepDown(out);
        } else if (current === "thrown") {
            const air = part(t, 0, THROWN_AIR);
            const home = smooth(part(t, THROWN_AIR + THROWN_CROUCH, THROWN_BACK));
            at.addScaledVector(doing.away, THROWN * air * (1 - home));
            at.y += 0.17 * arc(air) + doing.from * (1 - smooth(air));
        } else if (current === "shoved") {
            const out = shovedOut(t - doing.met);
            at.addScaledVector(doing.away, SHOVED * out);
            // behind his guard he leans into the blow, his weight over his front foot
            turn.x = 0.16 * out;
        } else if (current === "bitten") {
            const swing = doing.swing(t);
            // he faces the dragon: its left is his right
            const across = new THREE.Vector3(-Math.cos(turn.y), 0, Math.sin(turn.y));
            at.addScaledVector(across, BITTEN_SWING * swing);
            at.y += BITE_LIFT * smooth(t / 0.1);
            turn.z = 0.3 * swing;
        }
    },

    /** Held in the dragon's jaws, his legs hang and trail behind each swing. His right arm is flung out, or its weapon would be in the snout. */
    dangleLegs(d, { t, length, swing }) {
        const late = swing(t - 0.07);
        const forward = new THREE.Vector3(Math.sin(d.root.rotation.y), 0, Math.cos(d.root.rotation.y));
        const across = new THREE.Vector3(forward.z, 0, -forward.x);
        this.layer(d, "upperlegl", "upperlegr", "lowerlegl", "lowerlegr", "upperarmr");
        rotateWorld(d.bones.upperarmr, AXIS_Y, -0.35 * smooth(t / 0.15) * (1 - smooth((t - length + 0.15) / 0.15)));
        for (const [side, s] of [
            ["l", 1],
            ["r", -1],
        ]) {
            const kick = 0.5 * Math.sin(t * 19 + s);
            rotateWorld(d.bones["upperleg" + side], forward, -0.7 * late + 0.15 * s);
            rotateWorld(d.bones["upperleg" + side], across, -0.25 - kick);
            rotateWorld(d.bones["lowerleg" + side], across, 0.45 + 0.6 * Math.max(0, kick));
        }
    },

    /** His head follows the dragon's, up to where it is held, as far as a neck goes; the chest turns along a little, but not while he strikes or guards, which it would turn aside. */
    followDragon(d, dt) {
        const gaze = d.gaze;
        const { current } = d.states;
        const free = this.dragon.pos && this.dragon.figure.visible && !LOOKS_AWAY.has(current);
        const { chest, head } = d.bones;
        head.updateWorldMatrix(true, false);
        let yaw = 0;
        let up = 0;
        if (free) {
            const to = GAZE.copy(DRAGON_HEAD).sub(HEAD.setFromMatrixPosition(head.matrixWorld));
            yaw = THREE.MathUtils.clamp(angleBetween(d.root.rotation.y, Math.atan2(to.x, to.z)), -GAZE_YAW, GAZE_YAW);
            up = THREE.MathUtils.clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)), GAZE_DOWN, GAZE_UP);
        }
        const share = 1 - Math.exp(-dt * 8);
        gaze.yaw += (yaw - gaze.yaw) * share;
        gaze.up += (up - gaze.up) * share;
        gaze.chest += ((current === "strike" || isGuarding(d.states) ? 0 : 1) - gaze.chest) * share;
        if (Math.abs(gaze.yaw) + Math.abs(gaze.up) < 0.005) return;

        this.layer(d, "chest", "head");
        const across = GAZE.set(Math.cos(d.root.rotation.y), 0, -Math.sin(d.root.rotation.y));
        const chestYaw = 0.25 * gaze.yaw * gaze.chest;
        const chestUp = -0.2 * gaze.up * gaze.chest;
        turnAbout(chest, AXIS_Y, chestYaw);
        turnAbout(chest, across, chestUp);
        // the matrices are still those from before the chest turned: seen from there, the axes are turned back by as much
        const upright = HEAD.copy(AXIS_Y).applyAxisAngle(across, -chestUp).applyAxisAngle(AXIS_Y, -chestYaw);
        across.applyAxisAngle(AXIS_Y, -chestYaw);
        turnAbout(head, upright, 0.6 * gaze.yaw);
        turnAbout(head, across, -0.6 * gaze.up);
    },

    /**
     * The killing blow lands on dwarf i: it throws him back, away from the dragon, limp (the
     * recorded ragdoll, see anim/falls.js), and his base sinks into the ground under him. He comes
     * to lie to the side of his hex, so a dwarf stepping onto it stands beside him. `now` lays
     * him there at once (a game opened with the dwarf already dead).
     */
    fellDwarf(i, now = false) {
        const d = this.dwarves[i];
        const slams = () => {
            this.cue("thud", 0.45);
            this.impact("drops", d.bones.chest.getWorldPosition(new THREE.Vector3()).setY(GROUND));
        };
        const at = now ? this.dwarfClipLength(i, "Fall") : 0;
        const act = { at, from: d.root.position.clone(), roll: d.root.rotation.z, events: [{ at: fallLands(i), run: slams }] };
        if (!this.dwarfActs(i, "fall", "Fall", act, { at, fade: now ? 0 : 0.12 })) return;
        if (this.dragon.pos) d.yaw = yawTowards(d.figure.position, this.dragon.figure.position);
        if (now) d.root.rotation.y = d.yaw;
    },

    /** One frame of a fallen dwarf (see fellDwarf): the clip carries his body; his base sinks away. */
    animateLying(d, { t, from, roll }) {
        // wherever he stood or hung when the blow landed, the fall takes over from there
        const settled = smooth(t / 0.2);
        d.root.position.set(from.x * (1 - settled), BASE_TOP + (from.y - BASE_TOP) * (1 - settled), from.z * (1 - settled));
        d.root.rotation.x = 0;
        d.root.rotation.z = roll * (1 - settled);
        const sink = fallSink(t);
        d.base.position.y = -0.12 * sink;
        d.base.visible = sink < 1;
    },

    /** Stands a dead dwarf back up on its base, for a new game. */
    standUp(d) {
        d.root.isPlaced = false;
        d.base.visible = true;
        d.base.position.y = 0;
        d.root.position.set(0, BASE_TOP, 0);
        d.root.rotation.x = d.root.rotation.z = 0;
        d.sway.clear();
    },

    /**
     * A dwarf without a shield blocks with his weapon: both hands thrust it out in front of his face, the
     * axes crossed in an X (see BITE_PARRY_WEAPONS), hold it there and let it down again. The pose goes on
     * top of the idle clip. The Warden guarding against fire lifts his shield before his face and chest
     * instead (see FIRE_SHIELD_LIFT), on top of his Block; against a bite the Block does.
     */
    parryPose(d, i, { t, lowers, holds }) {
        if (DWARF_SHIELD[i] && !holds) return;
        const weight = smooth(t / 0.12) * (1 - smooth((t - lowers + 0.3) / 0.3));
        this.layer(d, "upperarml", "lowerarml", "handl", "upperarmr", "lowerarmr", "handr");
        if (DWARF_SHIELD[i]) {
            const up = smooth((t - 0.05) / 0.2);
            // the whole arm swings up about the shoulder, lifting the shield's hand, and the hand
            // turns back by as much, so the shield rises upright
            const reach = d.bones.handslotl.getWorldPosition(new THREE.Vector3()).sub(d.bones.upperarml.getWorldPosition(new THREE.Vector3()));
            const axis = new THREE.Vector3().crossVectors(reach, new THREE.Vector3(0, 1, 0)).normalize();
            rotateWorld(d.bones.upperarml, axis, FIRE_SHIELD_LIFT * weight * up);
            rotateWorld(d.bones.handl, axis, -FIRE_SHIELD_LIFT * weight * up);
            return;
        }
        // the guard is up within 0.17 s, then shoved out to meet the jaws (BITE_PARRY_MEET)
        const up = smooth((t - 0.02) / 0.15);
        const facing = d.root.getWorldQuaternion(new THREE.Quaternion());
        for (const [side, s] of [
            ["l", 1],
            ["r", -1],
        ]) {
            // the character faces +Z with its left hand on +X; the arms sweep from low in front out to the X
            const upper = new THREE.Vector3(s * 0.3, -0.3, 0.85).normalize().lerp(BITE_PARRY_UPPER(s).normalize(), up);
            const fore = new THREE.Vector3(-s * 0.4, -0.2, 0.9).normalize().lerp(BITE_PARRY_FORE(s).normalize(), up);
            aimBone(d.bones["upperarm" + side], d.bones["lowerarm" + side], upper.normalize().applyQuaternion(facing), weight);
            aimBone(d.bones["lowerarm" + side], d.bones["wrist" + side], fore.normalize().applyQuaternion(facing), weight);
            const weapon = d.bones["handslot" + side].children.find((o) => BITE_PARRY_WEAPONS[o.name]);
            if (!weapon) continue;
            // the hand turns the weapon into the guard as it rises, from the grip through the cross
            // point; turning the hand moves the grip a little, so it aims twice
            const grip = BITE_PARRY_WEAPONS[weapon.name];
            const hand = d.bones["hand" + side];
            const slot = d.bones["handslot" + side];
            const before = hand.quaternion.clone();
            const shove = smooth((t - BITE_PARRY_MEET + 0.12) / 0.12);
            const cross = d.root.localToWorld(BITE_PARRY_CROSS.clone().setZ(BITE_PARRY_CROSS.z - BITE_PARRY_SHOVE * (1 - shove)).divideScalar(d.root.scale.x));
            for (let pass = 0; pass < 2; pass++) {
                const held = weapon.getWorldQuaternion(new THREE.Quaternion());
                const at = slot.getWorldPosition(new THREE.Vector3());
                const axis = grip.axis.clone().applyQuaternion(held);
                const toward = cross.clone().sub(at).normalize();
                // an axe's blade lies off its handle, towards the middle of the mesh
                const [across, goal] = grip.blade
                    ? [weapon.getWorldPosition(new THREE.Vector3()).sub(at), new THREE.Vector3(-s, 0.3, 0).applyQuaternion(facing)]
                    : [grip.flat.clone().applyQuaternion(held), new THREE.Vector3(0, 0, 1).applyQuaternion(facing)];
                const turn = alignTurn(axis, across.addScaledVector(axis, -across.dot(axis)).normalize(), toward, goal);
                const handWorld = hand.getWorldQuaternion(new THREE.Quaternion());
                hand.quaternion.copy(hand.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn).multiply(handWorld));
                hand.updateWorldMatrix(false, true);
            }
            hand.quaternion.copy(before.slerp(hand.quaternion, weight * up));
            hand.updateWorldMatrix(false, true);
        }
    },

    /** Raises the right arm towards the meeting `point` above the survivors, for the high five: it goes up as his `walk` there ends. */
    highFivePose(d, { t, walk, point }) {
        const weight = smooth((t - walk + 0.1) / 0.3) * (1 - smooth((t - walk - 0.7) / 0.4));
        if (weight <= 0) return;
        this.layer(d, "spine", "upperarmr", "lowerarmr");
        d.root.rotation.x = MEETING_LEAN[0] * weight;
        const across = new THREE.Vector3(Math.cos(d.root.rotation.y), 0, -Math.sin(d.root.rotation.y));
        rotateWorld(d.bones.spine, across, MEETING_LEAN[1] * weight);
        const shoulder = d.bones.upperarmr.getWorldPosition(new THREE.Vector3());
        const back = d.figure.position.clone().sub(point).setY(0).normalize();
        const reach = point.clone().addScaledVector(back, PALM).sub(shoulder).normalize();
        aimBone(d.bones.upperarmr, d.bones.lowerarmr, reach, weight);
        aimBone(d.bones.lowerarmr, d.bones.wristr, reach, weight);
    },

    /**
     * The surviving dwarves celebrate. Two or three walk in to meet each other and slap
     * their raised hands together above the middle, then cheer; a lone survivor jumps with
     * a fist in the air.
     */
    celebrate() {
        const isDead = (d) => d.states.current === "fall";
        const alive = this.dwarves.filter((d) => !isDead(d));
        const cheer = this.dwarfClipLength(0, "Cheer");
        /** Dwarf i cheers `times`, one after another, from `at` seconds on. */
        const cheers = (i, at, times) => Array.from({ length: times }, (_, k) => ({ at: at + k * cheer, run: () => this.playDwarf(i, "Cheer") }));
        if (alive.length === 1) {
            const i = this.dwarves.indexOf(alive[0]);
            const jump = this.dwarfClipLength(i, "Jump_Full_Short");
            this.dwarfActs(i, "cheer", "Jump_Full_Short", { length: jump + 2 * cheer, events: cheers(i, jump, 2) });
            return;
        }
        const fallen = this.dwarves.filter(isDead).map((d) => ({ at: d.pos, clear: CLEAR_OF_DEAD }));
        if (this.dragon.pos) fallen.push({ at: this.dragon.figure.position, clear: CLEAR_OF_DRAGON });
        const centre = meetingPlace(alive.map((d) => d.figure.position), fallen);
        const meetingPoint = centre.clone().setY(MEETING_HEIGHT);
        // whole figures walk in, base and all, and stand evenly round the point, each as near as that
        // allows to the side he comes from; the farthest walker sets when the hands go up
        const ring = alive.map((d) => ({ d, bearing: yawTowards(centre, d.figure.position) })).sort((a, b) => a.bearing - b.bearing);
        const apart = (2 * Math.PI) / ring.length;
        const first = ring.reduce((sum, { bearing }, k) => sum + bearing - k * apart, 0) / ring.length;
        const places = ring.map(({ d }, k) => {
            const side = first + k * apart;
            return { d, side, to: centre.clone().add(new THREE.Vector3(Math.sin(side), 0, Math.cos(side)).multiplyScalar(MEETING_RADIUS)) };
        });
        const walk = Math.max(0.6, ...places.map(({ d, to }) => to.distanceTo(d.figure.position) / 1.6));
        for (const { d, side, to } of places) {
            const i = this.dwarves.indexOf(d);
            const from = d.figure.position.clone();
            const facing = side + Math.PI;
            const stands = walk + 0.75;
            const length = stands + 3 * cheer;
            const events = [{ at: walk - 0.4, run: () => (d.yaw = facing) }, { at: walk, run: () => this.idleDwarf(i) }, ...cheers(i, stands, 3), { at: length, run: () => this.idleDwarf(i) }];
            const act = { length, events, walk, from, to, point: meetingPoint };
            const far = to.distanceTo(from);
            if (far > 0.05) {
                // one who stands too close already steps back
                const backwards = Math.abs(angleBetween(facing, yawTowards(from, to))) > Math.PI / 2;
                d.yaw = yawTowards(from, to) + (backwards ? Math.PI : 0);
                this.dwarfActs(i, "meet", "Running_A", act, { loop: true, speed: (backwards ? -1 : 1) * Math.max(0.6, far / walk / RUN_PACE) });
            } else {
                d.yaw = facing;
                this.dwarfActs(i, "meet", null, act);
            }
        }
        // the hands meet at the top of the swing
        this.later(walk + 0.22, () => this.impact("clap", meetingPoint));
    },

    /** The Archer's bolt flies at the dragon, loosed after `delay` seconds; it wounds it, or (`guarded`) glances off its guard. It ends where its head meets the hide, or the wings. */
    shootBolt(i, delay = 0.35, guarded = false) {
        const d = this.dwarves[i];
        const holder = new THREE.Group();
        holder.add(boltMesh());
        const { out, up } = boltStop(...this.dragonStruckAs(i, guarded, d.pos, delay + BOLT_FLIGHT));
        const to = this.dragon.figure.position.clone().addScaledVector(this.awayFromDragon(d), out).setY(up);
        holder.visible = false;
        this.scene.add(holder);
        this.bolts.push({ holder, loaded: d.root.getObjectByName(LOADED_BOLT), from: null, to, t: -delay / BOLT_FLIGHT, guarded });
    },

    animateBolts(dt) {
        this.bolts = this.bolts.filter((b) => {
            b.t += dt / BOLT_FLIGHT;
            if (b.t < 0) return true;
            if (!b.from) {
                // it leaves from where it lay on the crossbow, and flies straight
                b.from = b.loaded.getWorldPosition(new THREE.Vector3());
                // its middle stops that far short of what its head hits
                b.to.addScaledVector(b.from.clone().sub(b.to).normalize(), BOLT_LENGTH / 2 - BOLT_SINKS);
                b.holder.position.copy(b.from);
                b.holder.lookAt(b.to);
                b.holder.visible = true;
            }
            b.holder.position.lerpVectors(b.from, b.to, Math.min(1, b.t));
            if (b.t < 1) return true;
            this.scene.remove(b.holder);
            // where its head struck
            this.impact(b.guarded ? "wings" : "bolt", b.holder.localToWorld(new THREE.Vector3(0, 0, BOLT_LENGTH / 2)), b.from.clone().sub(b.to).setY(0).normalize(), b.guarded ? 0.5 : 1);
            return false;
        });
    },
};

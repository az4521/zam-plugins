// Board methods for the dwarf miniatures: building, poses, animation, bolts and the
// victory celebration (mixed into Board.prototype by board3d.js).

import * as THREE from "three";
import { DWARF_IDLE, DWARF_SHIELD, DWARF_HEIGHT, buildDwarfFigure } from "./models.js";
import { turnAngle, yawTowards, smooth, hexCentre, aimBone, rotateWorld } from "./geometry.js";

// A dead dwarf lies this far from its hex's centre (the hex's inner radius is about 0.87),
// its body about LIE_LENGTH long; it has settled LIE_END seconds after it starts to fall.
const LIE_EDGE = 0.5;
const LIE_LENGTH = 0.7;
const LIE_END = 1.6;
// the body has fallen far enough to roll from LIE_ROLL_START seconds; it turns about a line
// LIE_RADIUS above the ground (about half its thickness)
const LIE_ROLL_START = 0.45;
const LIE_RADIUS = 0.12;
// a dwarf diving under fire is flat after DIVE_DOWN seconds, and takes DIVE_UP to stand again
const DIVE_DOWN = 0.25;
const DIVE_UP = 0.55;
// lying flat: a little short of a right angle, so the head stays off the ground
const DIVE_ANGLE = 1.45;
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
// holds it before his face and chest, square to the flame (turned in as against a bite). Breathed at from close,
// the flame strikes the shield's face FIRE_SHIELD_FACE (metres: in front of his centre, above
// the ground); it strikes the others' crossed weapons at BITE_PARRY_CROSS, and a dwarf who takes
// it full on at FIRE_BODY, his chest
const FIRE_SHIELD_LIFT = 0.9;
const FIRE_SHIELD_FACE = new THREE.Vector2(0.4, 0.62);
const FIRE_BODY = new THREE.Vector2(0.25, 0.6);

/** The rotation that turns direction `a` to `b` and, about it, direction `c` (across `a`) as near to `d` as it goes. */
function alignTurn(a, c, b, d) {
    const frame = (x, y) => {
        const z = new THREE.Vector3().crossVectors(x, y).normalize();
        return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
    };
    return frame(b, d).multiply(frame(a, c).invert());
}

export const dwarfMethods = {
    addDwarves(m) {
        const clips = {};
        for (const clip of m.barbarian.animations) clips[clip.name] = clip;
        const build = (i, info) => {
            const { figure, root, bones, base } = buildDwarfFigure(m, i, info.colour);
            figure.visible = false;
            this.scene.add(figure);
            const mixer = new THREE.AnimationMixer(root);
            const actions = {};
            for (const [name, clip] of Object.entries(clips))
                actions[name] = mixer.clipAction(clip);
            const idle = actions[DWARF_IDLE[i]];
            idle.play();
            idle.time = Math.random() * idle.getClip().duration;
            return { figure, root, base, bones, mixer, actions, current: idle };
        };
        this.dwarves = this.options.dwarves.map((info, i) => {
            const d = build(i, info);
            const ring = new THREE.Mesh(
                new THREE.RingGeometry(0.5, 0.62, 48),
                new THREE.MeshBasicMaterial({
                    color: "#ffd36e",
                    transparent: true,
                    opacity: 0.9,
                    depthWrite: false,
                    side: THREE.DoubleSide,
                }),
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.03;
            ring.visible = false;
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
            this.setGhost(preview, true, 0.55);
            return Object.assign(d, {
                ring,
                pulse,
                pulseT: -1,
                preview,
                pos: null,
                yaw: 0,
                alive: true,
                dead: false,
                move: null,
                label: this.makeLabel("dwarf", info),
            });
        });
    },

    playDwarf(i, name, { loop = false, then = null, hold = false } = {}) {
        const d = this.dwarves[i];
        const next = d.actions[name];
        if (!next || (d.dead && name !== "Death_A")) return;
        next.reset();
        next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        next.clampWhenFinished = hold;
        if (d.current !== next) next.crossFadeFrom(d.current, 0.2, false);
        next.play();
        d.current = next;
        d.then = then;
        d.mixer.removeEventListener("finished", d.onFinished);
        d.onFinished = (e) => {
            if (e.action !== next || !d.then) return;
            // a follow-up move plays once and then returns to idle; idle loops
            const idle = DWARF_IDLE[i];
            this.playDwarf(i, d.then, d.then === idle ? { loop: true } : { then: idle });
        };
        d.mixer.addEventListener("finished", d.onFinished);
    },

    holdDeath(i) {
        const d = this.dwarves[i];
        const pose = d.actions.Death_A_Pose || d.actions.Death_A;
        d.current.stop();
        pose.reset();
        pose.setLoop(THREE.LoopOnce, 1);
        pose.clampWhenFinished = true;
        pose.time = pose.getClip().duration;
        pose.play();
        d.current = pose;
    },

    faceDragon(i, now) {
        const d = this.dwarves[i];
        if (!this.dragon.pos) return;
        d.yaw = yawTowards(d.figure.position, this.dragon.figure.position);
        // the body turns towards d.yaw every frame (animateDwarves); its parent must stay unrotated
        if (now) d.root.rotation.y = d.yaw;
    },

    /**
     * Dwarf i blocks: the Warden raises his shield, the others sweep their weapon up in both
     * hands. With `hold` (seconds) he guards against fire, which washes past for that long:
     * the Warden holds his shield up before his face and chest, turned square to the flame,
     * and the others cross their weapons before their face, as against a bite. Against a
     * `bite` the guard is up 0.25 s after this call, before the jaws arrive: the Warden turns
     * his shield shoulder in to meet them square, the others cross their weapons before their
     * face and shove them out to meet the jaws (see parryPose).
     */
    blockDwarf(i, hold = 0, bite = false) {
        const d = this.dwarves[i];
        if (!DWARF_SHIELD[i]) {
            d.parry = { t: 0, len: 1 + hold, cross: bite || hold > 0 };
            return;
        }
        if (bite) {
            this.playDwarf(i, "Block", { then: DWARF_IDLE[i] });
            d.current.time = BITE_GUARD_FROM;
            d.guardTurn = { t: 0, angle: BITE_GUARD_TURN, len: BITE_GUARD_LEN };
            return;
        }
        if (!hold) {
            this.playDwarf(i, "Block", { then: DWARF_IDLE[i] });
            return;
        }
        // the shield comes up quickly, high before his face and square to the flame, and stays
        // up until the fire has passed
        this.playDwarf(i, "Block", { hold: true });
        d.current.timeScale = 1.6;
        d.parry = { t: 0, len: hold + 0.4, shield: true };
        d.guardTurn = { t: 0, angle: BITE_GUARD_TURN, len: hold + 0.4 };
        this.later(hold + 0.4, () => {
            d.current.timeScale = 1;
            if (!d.dead) this.playDwarf(i, DWARF_IDLE[i], { loop: true });
        });
    },

    /**
     * Where fire breathed at dwarf i from close range strikes him (world space): the face of
     * his guard if he turns it aside (`guarded`, see blockDwarf), else his chest.
     */
    fireStrikePoint(i, guarded) {
        const d = this.dwarves[i];
        const [reach, height] = !guarded ? [FIRE_BODY.x, FIRE_BODY.y] : DWARF_SHIELD[i] ? [FIRE_SHIELD_FACE.x, FIRE_SHIELD_FACE.y] : [BITE_PARRY_CROSS.z, BITE_PARRY_CROSS.y + d.root.position.y];
        const toward = this.dragon.figure.position.clone().sub(d.figure.position).setY(0).normalize();
        return d.figure.position.clone().addScaledVector(toward, reach).setY(d.figure.position.y + height);
    },

    /**
     * Dwarf i throws himself flat on his stomach, towards the dragon, while fire passes over
     * him; after `hold` seconds he pushes himself back up.
     */
    duckDwarf(i, hold) {
        this.dwarves[i].duck = { t: 0, len: DIVE_DOWN + hold + DIVE_UP };
    },

    /**
     * One frame of a dive (see duckDwarf): the body tips forward over the feet until it lies
     * face down with the arms stretched out past the head, then rises again. The pose goes
     * on top of the current clip.
     */
    duckPose(d, dt) {
        const p = d.duck;
        p.t += dt;
        const root = d.root;
        if (p.t >= p.len) {
            d.duck = null;
            root.rotation.x = 0;
            root.position.y = 0.09;
            return;
        }
        // down fast, as if thrown; up again more slowly, with a little overshoot past upright
        const down = smooth(p.t / DIVE_DOWN);
        const rise = (p.t - (p.len - DIVE_UP)) / DIVE_UP;
        const up = rise <= 0 ? 0 : smooth(rise) + 0.12 * Math.sin(Math.PI * Math.min(1, rise));
        const flat = down * (1 - up);
        // tip over the feet; lift the body by its thickness so the belly rests on the base
        root.rotation.x = DIVE_ANGLE * flat;
        root.position.y = 0.09 + 0.16 * Math.max(0, flat);
        const b = d.bones;
        const body = root.getWorldQuaternion(new THREE.Quaternion());
        const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize().applyQuaternion(body);
        const weight = Math.min(1, Math.max(0, flat));
        // the character faces +Z with its left side on +X; its head is +Y
        for (const [side, s] of [
            ["l", 1],
            ["r", -1],
        ]) {
            aimBone(b["upperarm" + side], b["lowerarm" + side], dir(s * 0.35, 1, 0.15), weight);
            aimBone(b["lowerarm" + side], b["wrist" + side], dir(s * 0.15, 1, 0.1), weight);
        }
    },

    /** Two blue circles spread out under each of the given dwarves, one after the other. */
    pulseDwarves(list) {
        for (const i of list) this.dwarves[i].pulseT = 0;
    },

    /** One frame of a dwarf's pulse: each wave grows from the base outward and fades. */
    animatePulse(d, dt) {
        if (d.pulseT < 0) return;
        d.pulseT += dt;
        const WAVE = 0.55;
        const waves = 2;
        const t = d.pulseT;
        if (t >= WAVE * waves + 0.2) {
            d.pulseT = -1;
            d.pulse.visible = false;
            return;
        }
        // two waves, one after the other, each easing out as it spreads
        const k = Math.min(1, (t % WAVE) / WAVE);
        const ease = 1 - (1 - k) ** 3;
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

    /**
     * Shows a dwarf see-through at `opacity`, e.g. on the hovered hex while placing it.
     * Each figure gets its own copies of its materials the first time, since the dwarves
     * are built from shared parts.
     */
    setGhost(d, on, opacity = 0.8) {
        if (!!d.ghost === on) return;
        d.ghost = on;
        if (!d.ownMaterials) {
            d.ownMaterials = [];
            d.figure.traverse((o) => {
                if (!o.isMesh || o === d.ring || o === d.pulse) return;
                o.material = o.material.clone();
                // keep each material's own transparency and opacity (the contact shadow is a soft texture)
                o.material.userData.base = { transparent: o.material.transparent, opacity: o.material.opacity };
                d.ownMaterials.push(o.material);
            });
        }
        for (const m of d.ownMaterials) {
            const base = m.userData.base;
            m.transparent = on || base.transparent;
            m.opacity = base.opacity * (on ? opacity : 1);
        }
        // drawn after the glowing hex fill, which would otherwise wash the preview out
        d.figure.traverse((o) => (o.renderOrder = on ? 3 : 0));
    },

    /** A bitten or burnt dwarf rocks back on its base and finds its footing again. */
    knockBack(i, strength = 1) {
        const d = this.dwarves[i];
        if (!d || !this.dragon.pos) return;
        const away = d.figure.position.clone().sub(this.dragon.figure.position).setY(0).normalize();
        d.knock = { t: 0, away, strength };
    },

    /**
     * Dwarf i is held in the dragon's jaws for `len` seconds and swung from side to side with
     * its thrash: `swing(s)` is how far the jaws have swung him `s` seconds into the hold,
     * towards the dragon's left (+1) or right (-1) (see biteThrash).
     */
    shakeDwarf(i, len, swing) {
        this.dwarves[i].shake = { t: 0, len, swing };
    },

    /**
     * Dwarf i steps in towards the dragon to strike, `reach` far by `hit` seconds (when the
     * blow lands), and steps back to the middle of his hex after it.
     */
    lungeDwarf(i, reach, hit) {
        const d = this.dwarves[i];
        if (!this.dragon.pos) return;
        const toward = this.dragon.figure.position.clone().sub(d.figure.position).setY(0).normalize();
        d.lunge = { t: 0, reach, hit, toward };
    },

    animateDwarves(dt) {
        for (let i = 0; i < this.dwarves.length; i++) {
            const d = this.dwarves[i];
            if (!d.figure.visible) continue;
            if (d.move) {
                const mv = d.move;
                mv.t +=
                    dt / (0.55 * Math.max(1, mv.from.distanceTo(mv.to) / 1.7));
                d.figure.position.lerpVectors(
                    mv.from,
                    mv.to,
                    Math.min(1, mv.t),
                );
                d.yaw = yawTowards(mv.from, mv.to);
                if (mv.t >= 1) {
                    d.figure.position.copy(mv.to);
                    d.move = null;
                    if (!d.dead) this.playDwarf(i, DWARF_IDLE[i], { loop: true });
                }
            } else if (!d.dead && this.dragon.pos && !d.meet)
                d.yaw = yawTowards(
                    d.figure.position,
                    this.dragon.figure.position,
                ) + (d.guardTurn ? d.guardTurn.angle : 0);
            const body = d.root;
            // turning into a guard against a bite is quick: it is square before the jaws arrive
            body.rotation.y = turnAngle(body.rotation.y, d.yaw, dt * (d.guardTurn ? 16 : 6));
            if (d.guardTurn && (d.guardTurn.t += dt) >= d.guardTurn.len) d.guardTurn = null;
            // celebrating: walk in towards the other survivors
            if (d.meet) {
                d.meet.t += dt;
                d.figure.position.lerpVectors(d.meet.from, d.meet.to, smooth(d.meet.t / d.meet.walk));
            }
            // stepping in to strike and back again
            if (d.lunge && !d.knock) {
                const l = d.lunge;
                l.t += dt;
                const k = l.t < l.hit ? smooth(l.t / l.hit) : 1 - smooth((l.t - l.hit - 0.15) / 0.45);
                body.position.x = l.toward.x * l.reach * k;
                body.position.z = l.toward.z * l.reach * k;
                if (l.t >= l.hit + 0.6) {
                    d.lunge = null;
                    body.position.x = body.position.z = 0;
                }
            }
            // knocked back: slide away from the dragon and tip over a little, then recover
            if (d.knock) {
                d.knock.t += dt;
                const s = d.knock.strength;
                const k = Math.sin(Math.PI * Math.min(1, d.knock.t / 0.9)) * (1 - Math.min(1, d.knock.t / 0.9) * 0.3);
                // a weaker push (a blocked bite) braces and trembles instead of tipping over
                const tremble = s < 1 ? Math.sin(d.knock.t * 70) * 0.025 * k : 0;
                body.position.x = d.knock.away.x * (0.22 * s * k + tremble);
                body.position.z = d.knock.away.z * (0.22 * s * k + tremble);
                body.rotation.x = -0.35 * s * k;
                if (d.knock.t >= 0.9) {
                    d.knock = null;
                    body.position.x = body.position.z = 0;
                    body.rotation.x = 0;
                }
            }
            if (d.shake) {
                const sh = d.shake;
                sh.t += dt;
                // he faces the dragon, so rolling to his own right tips him towards the dragon's left
                body.rotation.z = 0.2 * sh.swing(Math.min(sh.t, sh.len));
                if (sh.t >= sh.len) {
                    d.shake = null;
                    body.rotation.z = 0;
                }
            }
            if (d.lie) this.animateLying(d, dt);
            d.mixer.update(dt);
            if (d.parry) this.parryPose(d, dt);
            if (d.duck) this.duckPose(d, dt);
            if (d.highFive) this.highFivePose(d, dt);
            if (d.preview.figure.visible) d.preview.mixer.update(dt);
            this.animatePulse(d, dt);
        }
    },

    /**
     * Dwarf i has died: while it falls, its base sinks away and the body comes to rest at the
     * edge of its hex, away from the dragon, so a dwarf stepping onto the hex stands beside it.
     * `now` lays it there at once (a game opened with the dwarf already dead).
     */
    lieDown(i, now = false) {
        const d = this.dwarves[i];
        const from = this.dragon.pos ? this.dragon.figure.position : new THREE.Vector3();
        const away = d.figure.position.clone().sub(from).setY(0);
        if (away.lengthSq() < 1e-4) away.set(0, 0, 1);
        away.normalize();
        // the body lies along the hex's edge: it faces along the edge and falls backwards, so
        // its head ends up about LIE_LENGTH behind its feet
        const yaw = Math.atan2(away.z, -away.x);
        const facing = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const spot = away.multiplyScalar(LIE_EDGE).addScaledVector(facing, LIE_LENGTH / 2);
        d.lie = { t: now ? LIE_END : 0, yaw, spot, away: away.clone().normalize() };
        d.yaw = yaw;
        if (now) d.root.rotation.y = yaw;
    },

    /**
     * One frame of a dead dwarf settling at the edge of its hex (see lieDown). Once he is down
     * he rolls over once on his way to the edge, turning about the middle of his body, and
     * comes to rest on his back.
     */
    animateLying(d, dt) {
        const L = d.lie;
        L.t = Math.min(LIE_END, L.t + dt);
        d.yaw = L.yaw;
        const slide = smooth((L.t - LIE_ROLL_START) / (LIE_END - LIE_ROLL_START - 0.1));
        const sink = smooth((L.t - 0.3) / 0.6);
        const roll = 2 * Math.PI * slide;
        // the body's middle stays LIE_RADIUS above the ground while it turns: shift the root,
        // which sits on the ground, to keep it there. The roll turns towards `away`.
        const across = -LIE_RADIUS * Math.sin(roll);
        const up = LIE_RADIUS * (1 - Math.cos(roll));
        d.root.position.set(L.spot.x * slide + L.away.x * across, 0.09 * (1 - sink) + up, L.spot.z * slide + L.away.z * across);
        d.root.rotation.x = 0;
        d.root.rotation.z = roll;
        d.base.scale.set(1 - sink, 1 - sink, 1 - sink);
        d.base.visible = sink < 1;
    },

    /** Stands a dead dwarf back up on its base, for a new game. */
    standUp(d) {
        d.lie = null;
        d.base.visible = true;
        d.base.scale.setScalar(1);
        d.root.position.set(0, 0.09, 0);
        d.root.rotation.z = 0;
    },

    /**
     * A dwarf without a shield blocks with its weapon: both hands sweep it up from low in
     * front to above the face, hold it there against the jaws, then let it down again.
     * Against a bite or fire (`cross`) he thrusts it out in front of his face instead, the
     * axes crossed in an X (see BITE_PARRY_WEAPONS). The pose goes on top of the idle clip.
     * The Warden guarding against fire (`shield`) lifts his shield before his face and chest
     * instead (see FIRE_SHIELD_LIFT), on top of his Block.
     */
    parryPose(d, dt) {
        const p = d.parry;
        p.t += dt;
        if (p.t >= p.len) {
            d.parry = null;
            return;
        }
        const weight = smooth(p.t / 0.12) * (1 - smooth((p.t - p.len + 0.3) / 0.3));
        // against a bite the guard is up within 0.17 s, then shoved out to meet the jaws (BITE_PARRY_MEET)
        const up = p.cross ? smooth((p.t - 0.02) / 0.15) : smooth((p.t - 0.05) / 0.2);
        const facing = d.root.getWorldQuaternion(new THREE.Quaternion());
        if (p.shield) {
            // the whole arm swings up about the shoulder, lifting the shield's hand, and the hand
            // turns back by as much, so the shield rises upright
            const reach = d.bones.handslotl.getWorldPosition(new THREE.Vector3()).sub(d.bones.upperarml.getWorldPosition(new THREE.Vector3()));
            const axis = new THREE.Vector3().crossVectors(reach, new THREE.Vector3(0, 1, 0)).normalize();
            rotateWorld(d.bones.upperarml, axis, FIRE_SHIELD_LIFT * weight * up);
            rotateWorld(d.bones.handl, axis, -FIRE_SHIELD_LIFT * weight * up);
            return;
        }
        for (const [side, s] of [
            ["l", 1],
            ["r", -1],
        ]) {
            // the character faces +Z with its left hand on +X; the forearms meet in front
            const upper = new THREE.Vector3(s * 0.3, -0.3 + 0.8 * up, 0.85);
            const fore = new THREE.Vector3(-s * (0.4 + 0.15 * up), -0.2 + 1.05 * up, 0.9 - 0.65 * up);
            // against a bite or fire the arms sweep from low in front out to the X instead
            if (p.cross) {
                upper.set(s * 0.3, -0.3, 0.85).normalize().lerp(BITE_PARRY_UPPER(s).normalize(), up);
                fore.set(-s * 0.4, -0.2, 0.9).normalize().lerp(BITE_PARRY_FORE(s).normalize(), up);
            }
            aimBone(d.bones["upperarm" + side], d.bones["lowerarm" + side], upper.normalize().applyQuaternion(facing), weight);
            aimBone(d.bones["lowerarm" + side], d.bones["wrist" + side], fore.normalize().applyQuaternion(facing), weight);
            const weapon = p.cross && d.bones["handslot" + side].children.find((o) => BITE_PARRY_WEAPONS[o.name]);
            if (!weapon) continue;
            // the hand turns the weapon into the guard as it rises, from the grip through the cross
            // point; turning the hand moves the grip a little, so it aims twice
            const grip = BITE_PARRY_WEAPONS[weapon.name];
            const hand = d.bones["hand" + side];
            const slot = d.bones["handslot" + side];
            const before = hand.quaternion.clone();
            const shove = smooth((p.t - BITE_PARRY_MEET + 0.12) / 0.12);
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

    /** Raises the right arm towards the meeting point above the survivors, for the high five. */
    highFivePose(d, dt) {
        const h = d.highFive;
        h.t += dt;
        if (h.t >= 1.7) {
            d.highFive = null;
            return;
        }
        const weight = smooth((h.t - 0.5) / 0.3) * (1 - smooth((h.t - 1.3) / 0.4));
        if (weight <= 0) return;
        const shoulder = d.bones.upperarmr.getWorldPosition(new THREE.Vector3());
        const reach = h.point.clone().sub(shoulder).normalize();
        aimBone(d.bones.upperarmr, d.bones.lowerarmr, reach, weight);
        aimBone(d.bones.lowerarmr, d.bones.wristr, reach, weight);
    },

    /**
     * The surviving dwarves celebrate. Two or three walk in to meet each other and slap
     * their raised hands together above the middle, then cheer; a lone survivor jumps with
     * a fist in the air.
     */
    celebrate() {
        const alive = this.dwarves.filter((d) => !d.dead);
        if (alive.length === 1) {
            const d = alive[0];
            const i = this.dwarves.indexOf(d);
            this.playDwarf(i, "Jump_Full_Short", { then: "Cheer" });
            return;
        }
        const centre = new THREE.Vector3();
        for (const d of alive) centre.add(d.figure.position);
        centre.divideScalar(alive.length);
        // meet beside the fallen dragon, not on top of it
        if (this.dragon.pos) {
            const away = centre.clone().sub(this.dragon.figure.position).setY(0);
            if (away.length() < 1.3) {
                if (away.lengthSq() < 1e-4) away.set(0, 0, 1);
                centre.copy(this.dragon.figure.position).setY(0).addScaledVector(away.normalize(), 1.3);
            }
        }
        const meetingPoint = centre.clone().setY(DWARF_HEIGHT * 1.05);
        // whole figures walk in, base and all, until their bases nearly touch; the farthest
        // walker sets when the hands go up
        const reachOf = (d) => Math.max(0, centre.clone().sub(d.figure.position).setY(0).length() - 0.48);
        const walk = Math.max(0.6, ...alive.map((d) => reachOf(d) / 1.6));
        for (const d of alive) {
            const i = this.dwarves.indexOf(d);
            const toward = centre.clone().sub(d.figure.position).setY(0).normalize();
            const from = d.figure.position.clone();
            d.meet = { t: 0, walk, from, to: from.clone().addScaledVector(toward, reachOf(d)) };
            d.yaw = yawTowards(d.figure.position, centre);
            // the arm goes up as the walk ends (see highFivePose)
            d.highFive = { t: 0.6 - walk, point: meetingPoint };
            if (reachOf(d) > 0.05) this.playDwarf(i, "Walking_A", { loop: true });
            this.later(walk, () => this.playDwarf(i, DWARF_IDLE[i], { loop: true }));
            this.later(walk + 0.75, () => this.playDwarf(i, "Cheer", { then: "Cheer" }));
        }
        // the hands meet at the top of the swing
        this.later(walk + 0.22, () => this.sparkBurst(meetingPoint, null, { color: "#fff2c0", count: 18, speed: 1.6, life: 0.4 }));
    },

    /** A crossbow bolt from dwarf i to the dragon, loosed after `delay` seconds. */
    /** The Archer's bolt flies at the dragon; it wounds it, or (`guarded`) glances off its guard. */
    shootBolt(i, delay = 0.35, guarded = false) {
        const d = this.dwarves[i];
        const holder = new THREE.Group();
        holder.add(boltMesh());
        const from = d.figure.position.clone();
        from.y = 0.65;
        const to = this.dragon.figure.position.clone();
        to.y = 0.9;
        holder.position.copy(from);
        holder.lookAt(to);
        holder.visible = false;
        this.scene.add(holder);
        this.bolts.push({ holder, from, to, t: -delay / 0.3, guarded });
    },

    animateBolts(dt) {
        this.bolts = this.bolts.filter((b) => {
            b.t += dt / 0.3;
            if (b.t < 0) return true;
            b.holder.visible = true;
            b.holder.position.lerpVectors(b.from, b.to, Math.min(1, b.t));
            b.holder.position.y += Math.sin(Math.PI * Math.min(1, b.t)) * 0.3;
            if (b.t < 1) return true;
            this.scene.remove(b.holder);
            if (b.guarded) this.sparkBurst(b.to, b.from.clone().sub(b.to).setY(0).normalize(), { count: 14 });
            else this.dragonFlinch(0.6);
            return false;
        });
    },
};

/** A crossbow bolt, lying along its holder's forward axis. */
export function boltMesh() {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 6), new THREE.MeshStandardMaterial({ color: "#d8cdb8" }));
    bolt.rotation.x = Math.PI / 2;
    return bolt;
}

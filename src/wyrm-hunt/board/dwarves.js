// Board methods for the dwarf miniatures: building, poses, animation, bolts and the
// victory celebration (mixed into Board.prototype by board3d.js).

import * as THREE from "three";
import { DWARF_IDLE, miniBase, DWARF_SHIELD, DWARF_PARTS, addHorns, addNetRoll, tuckBeard, assembleDwarf, DWARF_HEIGHT } from "./models.js";
import { turnAngle, yawTowards, smooth, hexCentre, aimBone } from "./geometry.js";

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

export const dwarfMethods = {
    addDwarves(m) {
        const clips = {};
        for (const clip of m.barbarian.animations) clips[clip.name] = clip;
        const build = (i, info) => {
            const { root, bones } = assembleDwarf(m, DWARF_PARTS[i]);
            if (i === 1) {
                addHorns(bones);
                tuckBeard(root.getObjectByName("Barbarian_Head"));
            }
            if (i === 2) addNetRoll(bones);
            const box = new THREE.Box3().setFromObject(root, true);
            const k = DWARF_HEIGHT / (box.max.y - box.min.y);
            root.scale.setScalar(k);
            // a tip forward or back (rotation.x) is about the dwarf's own sideways axis
            root.rotation.order = "YXZ";
            root.position.y = 0.09;
            const figure = new THREE.Group();
            const base = miniBase(0.4, info.colour);
            figure.add(base);
            figure.add(root);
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
     * hands. With `hold` (seconds) the guard stays up that long, e.g. while fire washes past.
     */
    blockDwarf(i, hold = 0) {
        const d = this.dwarves[i];
        if (!DWARF_SHIELD[i]) {
            d.parry = { t: 0, len: 1 + hold };
            return;
        }
        if (!hold) {
            this.playDwarf(i, "Block", { then: DWARF_IDLE[i] });
            return;
        }
        // the shield comes up quickly and stays up until the fire has passed
        this.playDwarf(i, "Block", { hold: true });
        d.current.timeScale = 1.6;
        this.later(hold + 0.4, () => {
            d.current.timeScale = 1;
            if (!d.dead) this.playDwarf(i, DWARF_IDLE[i], { loop: true });
        });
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
     * Dwarf i is held in the dragon's jaws for `len` seconds and shaken from side to side in
     * time with its thrash (the bite clip rolls its head every 0.24 s, starting just after
     * the jaws close).
     */
    shakeDwarf(i, len) {
        this.dwarves[i].shake = { t: 0, len };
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
                );
            const body = d.root;
            body.rotation.y = turnAngle(body.rotation.y, d.yaw, dt * 6);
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
                const held = Math.sin(Math.PI * Math.min(1, sh.t / sh.len));
                body.rotation.z = 0.2 * held * Math.sin(((sh.t - 0.05) / 0.24) * Math.PI * 2);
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
     * The pose goes on top of the idle clip.
     */
    parryPose(d, dt) {
        const p = d.parry;
        p.t += dt;
        if (p.t >= p.len) {
            d.parry = null;
            return;
        }
        const weight = smooth(p.t / 0.12) * (1 - smooth((p.t - p.len + 0.3) / 0.3));
        const up = smooth((p.t - 0.05) / 0.2);
        const facing = d.root.getWorldQuaternion(new THREE.Quaternion());
        for (const [side, s] of [
            ["l", 1],
            ["r", -1],
        ]) {
            // the character faces +Z with its left hand on +X; the forearms meet in front
            const upper = new THREE.Vector3(s * 0.3, -0.3 + 0.8 * up, 0.85).normalize().applyQuaternion(facing);
            const fore = new THREE.Vector3(-s * (0.4 + 0.15 * up), -0.2 + 1.05 * up, 0.9 - 0.65 * up).normalize().applyQuaternion(facing);
            aimBone(d.bones["upperarm" + side], d.bones["lowerarm" + side], upper, weight);
            aimBone(d.bones["lowerarm" + side], d.bones["wrist" + side], fore, weight);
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
        const bolt = new THREE.Mesh(
            new THREE.CylinderGeometry(0.025, 0.025, 0.4, 6),
            new THREE.MeshStandardMaterial({ color: "#d8cdb8" }),
        );
        bolt.rotation.x = Math.PI / 2;
        const holder = new THREE.Group();
        holder.add(bolt);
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

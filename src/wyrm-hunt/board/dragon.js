// Board methods for the dragon: building it, animating it and its bites, fire and fall
// (mixed into Board.prototype by board3d.js).

import * as THREE from "three";
import { turnAngle, yawTowards, smooth, hexCentre } from "./geometry.js";
import { fireReactions } from "./fire.js";
import { DWARF_IDLE, buildDragon, miniBase, DWARF_HEIGHT } from "./models.js";
import { bakeClip } from "../anim/bake.js";
import { BITE_CONTACT, BITE_FROM_REAR, BITE_RELEASE, CLIP_START_AFTER, DRAGON_CLIPS, FALL_IMPACT, FALL_TIME } from "../anim/dragon-clips.js";
import { dragonStates } from "../anim/dragon-states.js";

/** How long a flight from hex to hex takes, in seconds. */
export const FLIGHT_TIME = 1.3;

/** How long the dragon takes to glide `distance` on its base, like a miniature pushed across the board: as long as a dwarf. */
export function glideTime(distance) {
    return 0.55 * Math.max(1, distance / 1.7);
}

export const dragonMethods = {
    addDragon(m) {
        const { model, root, bones } = buildDragon(m);
        // the clips are baked on the model itself, while it still stands at the origin
        const mixer = new THREE.AnimationMixer(root);
        const actions = {};
        for (const def of DRAGON_CLIPS) {
            const action = mixer.clipAction(bakeClip({ model, root, bones }, def));
            if (!def.loop) {
                action.setLoop(THREE.LoopOnce, 1);
                action.clampWhenFinished = true;
            }
            actions[def.name] = action;
        }
        actions.idle.play();
        // a one-shot clip that has played out hands over to the next state (see dragon-states.js)
        mixer.addEventListener("finished", (e) => {
            const D = this.dragon;
            if (e.action === D.actions[D.states.current]) D.states.send("finished");
        });

        const figure = new THREE.Group();
        // the base can sink into the ground and fade while the dragon flies
        const base = miniBase(0.8, "#7a1d14");
        const baseMaterials = [];
        base.traverse((o) => {
            if (!o.isMesh) return;
            o.material.transparent = true;
            baseMaterials.push(o.material);
        });
        figure.add(base);
        figure.add(model);
        figure.add(this.makeNet());
        figure.add(this.pickProxy(0.85, 2.2));
        this.scene.add(figure);

        this.dragon = {
            base,
            baseMaterials,
            mixer,
            actions,
            states: dragonStates((to, from) => this.playDragon(to, CLIP_START_AFTER[from + ">" + to] || 0)),
            clip: "idle",
            figure,
            model,
            bones,
            materials: [],
            pos: null,
            yaw: 0,
            targetYaw: 0,
            move: null,
            act: null,
            hurt: 0,
            hurtRed: false,
            netAt: 0, // board time from which a net may show on the dragon
            fall: 0,
            label: this.makeLabel("dragon"),
        };
        root.traverse((o) =>
            o.isMesh ? this.dragon.materials.push(o.material) : null,
        );
        figure.visible = false;
    },

    /** A rope net draped over a figure: an uneven dome with sagging, jittered knots. */
    makeNet() {
        const geo = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        const pos = geo.attributes.position;
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i);
            // sag between the high points, and shift every knot a little
            const sag = 0.82 + 0.18 * Math.sin(Math.atan2(v.z, v.x) * 3 + 0.7);
            const jitter = () => (Math.random() - 0.5) * 0.09;
            pos.setXYZ(i, v.x * (1 + jitter()) + jitter(), v.y * sag + jitter(), v.z * (1 + jitter()) + jitter());
        }
        const net = new THREE.LineSegments(
            new THREE.WireframeGeometry(geo),
            new THREE.LineBasicMaterial({ color: "#cdb27a" }),
        );
        // longer from head to tail, and further back, so it covers the folded wings
        net.geometry.translate(0, 0, -0.5);
        net.scale.set(1.25, 1.15, 1.6);
        net.rotation.z = 0.08;
        net.position.y = 0.06;
        net.visible = false;
        net.name = "net";
        return net;
    },

    /**
     * Crossfades the dragon to clip `name`, starting it at `at` seconds. A one-shot clip
     * (bite, guard) holds its last frame until the next clip takes over.
     */
    playDragon(name, at = 0) {
        const D = this.dragon;
        if (D.clip === name) return;
        const from = D.actions[D.clip];
        const to = D.actions[name];
        to.reset();
        to.time = at;
        to.play();
        from.crossFadeTo(to, 0.2, false);
        D.clip = name;
    },

    animateDragon(dt) {
        const D = this.dragon;
        if (!D.figure.visible) return;
        const B = D.bones;
        const t = this.time;
        // the net shows once the dragon has landed and the Netter's throw has reached it (see play)
        const netted = !!(this.view && this.view.dragon && this.view.dragon.netted) && !D.move && this.time >= D.netAt;
        D.figure.getObjectByName("net").visible = netted;
        // the Netter's net is on the dragon now, no longer on his back
        const roll = this.dwarves[2].root.getObjectByName("net-roll");
        if (roll) roll.visible = !netted;
        // a fallen dragon lies still
        if (D.fall > 0 && D.states.send("fall") && D.fall >= FALL_TIME) D.actions.fall.time = D.actions.fall.getClip().duration;
        D.mixer.update(dt);

        // gliding on its base or flying between hexes
        let sink = 0;
        if (D.move) {
            const mv = D.move;
            D.targetYaw = yawTowards(mv.from, mv.to);
            // a glide starts once the dragon has turned the way it is going
            const facing = Math.abs(Math.atan2(Math.sin(D.targetYaw - D.yaw), Math.cos(D.targetYaw - D.yaw))) < 0.35;
            if (mv.fly) mv.t += dt / FLIGHT_TIME;
            else if (facing) mv.t += dt / glideTime(mv.from.distanceTo(mv.to));
            D.figure.position.lerpVectors(mv.from, mv.to, smooth(Math.min(1, mv.t)));
            if (mv.fly) {
                D.figure.position.y = Math.sin(Math.PI * Math.min(1, mv.t)) * 1.6;
                // the base sinks into the ground on take-off and rises again on landing
                sink = smooth(Math.min(1, Math.min(mv.t, 1 - mv.t) * 5));
                // the landing clip starts so that its feet touch down as the flight ends
                if ((1 - mv.t) * FLIGHT_TIME <= D.actions.land.getClip().duration) D.states.send("land");
            }
            if (mv.t >= 1) {
                D.figure.position.copy(mv.to);
                D.move = null;
                this.faceAct();
                sink = 0;
            }
        } else if (D.exit) {
            // leaving the valley: climb and speed up along the way out
            const ex = D.exit;
            ex.t += dt;
            const k = Math.max(0, ex.t - 0.3);
            D.figure.position.copy(ex.from).addScaledVector(ex.away, k * k * 2.2);
            D.figure.position.y = Math.min(1, ex.t * 1.5) * 0.6 + k * k * 1.2;
            sink = Math.min(1, ex.t * 3);
        } else if (!D.act && this.view) {
            // otherwise watch the nearest dwarf
            let best = null;
            for (const d of this.dwarves) {
                if (!d.figure.visible || d.dead) continue;
                const dist = d.figure.position.distanceTo(D.figure.position);
                if (!best || dist < best.dist) best = { dist, d };
            }
            if (best)
                D.targetYaw = yawTowards(
                    D.figure.position,
                    best.d.figure.position,
                );
        }
        D.yaw = turnAngle(D.yaw, D.targetYaw, dt * 4);
        D.model.rotation.y = D.yaw;
        D.figure.getObjectByName("net").rotation.y = D.yaw;
        D.base.position.y = -D.figure.position.y - sink * 0.12;
        for (const mat of D.baseMaterials) mat.opacity = 1 - sink;

        // acts; their events (a bite's contact) run on the same clock as their clips
        if (D.act) {
            const a = D.act;
            a.t += dt;
            for (const e of a.events || [])
                if (!e.done && a.t >= e.at) {
                    e.done = true;
                    e.run();
                }
            // each act lasts as long as its clip; a rearing or inhaling dragon holds its pose
            // until the defender answers (or gives up after 30 s)
            const clip = { fire: "breathe", roar: "roar", guard: "guard", bite: a.blocked ? "biteBlocked" : "bite" }[a.kind];
            const len = clip ? D.actions[clip].getClip().duration : 30;
            if (a.kind === "inhale") this.inhaleEmbers(a, B);
            if (a.t >= len) {
                D.act = null;
                // a rear that was never answered settles back into the stance
                if (D.states.current === "rear" || D.states.current === "inhale") D.states.send("finished");
                D.model.position.set(0, 0, 0);
            }
        }

        // a shake, with a red flash when wounded
        if (D.hurt > 0) {
            D.hurt = Math.max(0, D.hurt - dt);
            // a deep red glow, not so bright that the whole dragon turns orange
            const glow = D.hurtRed ? D.hurt * 0.7 : 0;
            for (const mat of D.materials)
                if (mat.name !== "Yellow")
                    mat.emissive.setRGB(glow, glow * 0.05, 0);
            D.model.position.x = Math.sin(t * 60) * 0.04 * D.hurt;
        }

        if (D.fall > 0) this.dragonFall(dt);
        else if (D.dimmed) {
            // a new game after a fallen dragon: light its eyes again
            D.dimmed = false;
            for (const mat of D.materials) if (mat.name === "Yellow") mat.emissiveIntensity = 1.4;
        }
    },

    /**
     * Turns the dragon to the target of the attack it is making (and, for a bite, measures
     * the lunge again). An attack can start while the dragon is still gliding or flying,
     * which turns it along its way; it faces the target once it has landed.
     */
    faceAct() {
        const D = this.dragon;
        const a = D.act;
        if (!a) return;
        if (a.target !== undefined) this.faceDwarf(a.target);
        else if (a.dir !== undefined) D.targetYaw = yawTowards(D.figure.position, this.fireTarget(a.dir));
        else if (a.from) D.targetYaw = yawTowards(D.figure.position, a.from);
    },

    /** Drawing breath before fire: neck pulled back and swaying, chest swelling, embers rising from parted jaws. */
    inhaleEmbers(a, B) {
        if (a.t < a.embers) return;
        a.embers = a.t + 0.18;
        const mouth = (B.Jaw001 || B.Head001).getWorldPosition(new THREE.Vector3());
        this.sparkBurst(mouth, null, { color: "#ff9a40", count: 3, speed: 0.6, size: 0.14, life: 0.6 });
    },

    /**
     * Guards against a blow from `from`: the dragon turns to face it, lurches back and wraps
     * its wings forward around its face and chest (the guard clip).
     */
    dragonGuard(from) {
        const D = this.dragon;
        D.targetYaw = yawTowards(D.figure.position, from);
        D.act = { kind: "guard", t: 0, from: from.clone() };
        D.states.send("guard");
    },

    /**
     * The dragon's death, on its own clock D.fall (seconds): the fall clip roars one last
     * time and topples it onto its side; here dust flies where it hits the ground
     * (FALL_IMPACT) and the glow fades from its eyes.
     */
    dragonFall(dt) {
        const D = this.dragon;
        const before = D.fall;
        D.fall = Math.min(FALL_TIME, D.fall + dt);
        const s = D.fall;
        D.dimmed = true;
        for (const mat of D.materials)
            if (mat.name === "Yellow") mat.emissiveIntensity = 1.4 * (1 - smooth((s - FALL_IMPACT) / 1.1)) + 0.05;

        if (before < FALL_IMPACT && s >= FALL_IMPACT) {
            // dust where the body hits the ground, on its left, the side it falls to
            const side = new THREE.Vector3(Math.cos(D.yaw), 0, -Math.sin(D.yaw));
            const at = D.figure.position.clone().addScaledVector(side, 0.2).setY(0.15);
            this.sparkBurst(at, null, { color: "#9a8466", count: 40, speed: 2.2, size: 0.55, life: 1.6, dust: true });
        }
    },

    /** Turns the dragon to dwarf `target`; the bite clips reach a dwarf on the next hex. */
    faceDwarf(target) {
        const D = this.dragon;
        const d = this.dwarves[target];
        if (d) D.targetYaw = yawTowards(D.figure.position, d.figure.position);
    },

    /** Draws back with jaws open, holding until the bite is resolved. */
    dragonRear(target) {
        // it turns to the dwarf it means to bite while the dwarves decide whether to block
        this.faceDwarf(target);
        this.dragon.act = { kind: "rear", t: 0, target };
        this.dragon.states.send("rear");
    },

    /**
     * Lunges at dwarf `target`. A blocked bite meets the dwarf's shield or weapon: the dwarf
     * raises it as the jaws arrive and the dragon recoils. Otherwise the jaws close on the
     * dwarf, the dragon shakes him in its thrash and throws him back as it lets go. Both
     * happen on the bite's own clock (see animateDragon), so the dwarf reacts only when the
     * teeth arrive. Returns the seconds until they do.
     */
    resolveBite(target, blocked, dmg) {
        const D = this.dragon;
        // an already rearing dragon goes straight into the lunge
        const t = D.act && D.act.kind === "rear" ? BITE_FROM_REAR : 0;
        const events = [];
        if (blocked) {
            // the shield comes up while the jaws are on their way
            events.push({ at: BITE_CONTACT - 0.25, run: () => this.blockDwarf(target) });
            events.push({
                at: BITE_CONTACT,
                run: () => {
                    const d = this.dwarves[target];
                    this.dragonFlinch(0.4, false);
                    // the dwarf is shoved back behind the shield but holds; sparks fly off it
                    this.knockBack(target, 0.55);
                    const toDragon = this.dragon.figure.position.clone().sub(d.figure.position).setY(0).normalize();
                    this.sparkBurst(d.figure.position.clone().addScaledVector(toDragon, 0.35).setY(0.6), toDragon);
                    this.popText(d.figure, DWARF_HEIGHT + 0.3, "Blocked", "blocked");
                },
            });
        } else {
            events.push({
                at: BITE_CONTACT,
                run: () => {
                    this.playDwarf(target, "Hit_A", { then: DWARF_IDLE[target] });
                    this.shakeDwarf(target, BITE_RELEASE - BITE_CONTACT);
                    this.popText(this.dwarves[target].figure, DWARF_HEIGHT + 0.3, "-" + dmg, "hurt");
                },
            });
            events.push({ at: BITE_RELEASE, run: () => this.knockBack(target) });
        }
        this.faceDwarf(target);
        D.act = { kind: "bite", t, blocked, events, target };
        D.states.send(blocked ? "biteBlocked" : "bite");
        return BITE_CONTACT - t;
    },

    /** The far end of a fire burst in direction `dir` (an index into the six hex directions), on the ground. */
    fireTarget(dir) {
        const DIRS = [
            [1, 0],
            [1, -1],
            [0, -1],
            [-1, 0],
            [-1, 1],
            [0, 1],
        ];
        const D = this.dragon;
        const [dq, dr] = DIRS[dir] || DIRS[0];
        return hexCentre(D.hex[0] + dq * 3, D.hex[1] + dr * 3);
    },

    /**
     * Turns towards the line of fire and draws a breath, with embers at the jaws, holding
     * until the dwarves have decided whether to block (see resolveFire).
     */
    dragonInhale(dir) {
        const D = this.dragon;
        D.targetYaw = yawTowards(D.figure.position, this.fireTarget(dir));
        D.act = { kind: "inhale", t: 0, embers: 0, dir };
        D.states.send("inhale");
    },

    /**
     * Breathes fire in direction `dir`. `outcomes` are the hit and block effects for the
     * dwarves in the line: each reacts when the flames reach him (see fireReactions). A dwarf
     * with others behind him dives flat under the fire; the last one in the line raises his guard
     * and the fire parts around him. Returns the seconds until the fire has reached the last
     * of them.
     */
    resolveFire(dir, outcomes) {
        const D = this.dragon;
        const far = this.fireTarget(dir);
        D.targetYaw = yawTowards(D.figure.position, far);
        // a dragon that has drawn its breath already breathes out sooner
        const start = D.act && D.act.kind === "inhale" ? 0.15 : 0.35;
        D.act = { kind: "fire", t: 0, dir };
        D.states.send("breathe");
        // where along the burst each dwarf stands, 0 at the dragon and 1 at the burst's end
        const reach = far.clone().sub(D.figure.position).setY(0);
        const length = reach.length();
        reach.normalize();
        const line = outcomes
            .map((f) => ({ f, d: this.dwarves[f.target], along: this.dwarves[f.target].figure.position.clone().sub(D.figure.position).setY(0).dot(reach) / length }))
            .sort((a, b) => a.along - b.along);
        const reactions = fireReactions(line.map((x) => x.f.t === "block"));
        const blockers = [];
        line.forEach((x, k) => {
            if (reactions[k] !== "hit") blockers.push({ pos: x.d.figure.position, duck: reactions[k] === "duck" });
        });
        this.later(start, () => {
            const mouth = D.bones.Jaw001 || D.bones.Head001;
            const from = mouth.getWorldPosition(new THREE.Vector3());
            const to = far.clone();
            to.y = 0.4;
            this.fire.start(from, to, blockers);
        });
        // the flame front travels the burst's length in about 0.6 s (see FireBurst.tick)
        let last = start;
        line.forEach(({ f, d, along }, k) => {
            const at = start + Math.max(0, along) / 1.68;
            last = Math.max(last, at);
            if (reactions[k] === "duck") {
                this.later(Math.max(0, at - 0.35), () => this.duckDwarf(f.target, 0.9));
                this.later(at, () => this.popText(d.figure, DWARF_HEIGHT + 0.3, "Dodged", "blocked"));
            } else if (reactions[k] === "deflect") {
                this.later(Math.max(0, at - 0.3), () => this.blockDwarf(f.target, 0.9));
                this.later(at, () => {
                    const toDragon = D.figure.position.clone().sub(d.figure.position).setY(0).normalize();
                    this.sparkBurst(d.figure.position.clone().addScaledVector(toDragon, 0.35).setY(0.6), toDragon, { color: "#ffb060" });
                    this.popText(d.figure, DWARF_HEIGHT + 0.3, "Blocked", "blocked");
                });
            } else
                this.later(at, () => {
                    this.knockBack(f.target);
                    this.playDwarf(f.target, "Hit_A", { then: DWARF_IDLE[f.target] });
                    this.popText(d.figure, DWARF_HEIGHT + 0.3, "-" + f.dmg, "hurt");
                });
        });
        return last;
    },

    /** The dragon shakes; `wounded` adds a red flash, kept for blows that wound it. */
    dragonFlinch(strength, wounded = true) {
        this.dragon.hurt = 0.6 * strength;
        this.dragon.hurtRed = wounded;
        if (wounded) this.dragon.states.send("hurt");
    },

    dragonRoar() {
        this.dragon.act = { kind: "roar", t: 0 };
        this.dragon.states.send("roar");
    },

    /** The dragon turns from the dwarves, beats its wings and flies up and out of the valley. */
    dragonLeave() {
        const D = this.dragon;
        const from = D.figure.position.clone();
        const away = from.lengthSq() > 0.01 ? from.clone().setY(0).normalize() : new THREE.Vector3(0, 0, -1);
        D.exit = { t: 0, from, away };
        D.states.send("leave");
        D.targetYaw = Math.atan2(away.x, away.z);
    },
};

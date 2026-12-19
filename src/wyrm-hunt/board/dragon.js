// Board methods for the dragon: building it, animating it and its bites, fire and fall
// (mixed into Board.prototype by board3d.js).

import * as THREE from "three";
import { turnAngle, yawTowards, smooth, hexCentre } from "./geometry.js";
import { fireReactions } from "./fire.js";
import { DWARF_IDLE, DWARF_SHIELD, buildDragon, buildNet, miniBase, mouthTip, DWARF_HEIGHT } from "./models.js";
import { bakeClip } from "../anim/bake.js";
import {
    BITE_CONTACT, BITE_FROM_REAR, BITE_RELEASE, BREATHE_FIRE, BREATHE_FROM_INHALE, BREATHE_STOMPS, CLIP_START_AFTER, DRAGON_CLIPS, FALL_HEAD_DOWN, FALL_IMPACT, FALL_TIME, FLY_BEAT,
    FLY_DOWN, LAND_SETTLED, LAND_SINK, LAND_TOUCHDOWN, ROAR_END, ROAR_STOMPS, TAKEOFF_LAUNCH, TAKEOFF_RISE, TAKEOFF_TIME, biteThrash,
} from "../anim/dragon-clips.js";
import { dragonStates } from "../anim/dragon-states.js";

/**
 * How long a flight from hex to hex takes, in seconds: the take-off, one wing beat, and the
 * landing up to its touchdown, where the flight ends (the landing settles after it).
 */
export const FLIGHT_TIME = TAKEOFF_TIME + FLY_BEAT + LAND_TOUCHDOWN;
/** How high the take-off has carried the dragon when the flight's first beat starts, and how much higher each beat carries it. */
const TAKEOFF_HEIGHT = 0.9;
const BEAT_CLIMB = 0.35;
/** How fast the dragon is still rising at the top of an upstroke, and as its wings finish a downstroke (units per second). */
const BEAT_FLOAT = 0.1;
const BEAT_SURGE = 1.3;
/** At most how far from the dragon a dwarf on the next hex stands (its centre is √3 away, the hex after that twice as far). */
const NEAR_HEX = 2.5;
/** About how far ahead of the dragon's centre breatheClose holds its jaws (measured on the clip). */
const CLOSE_MOUTH_AHEAD = 0.83;

/** The cubic curve through keys [[time, value, slope], ...] (slope per unit of time) at time `s`; outside the keys it holds the end values. */
function curve(s, list) {
    if (s <= list[0][0]) return list[0][1];
    for (let i = 1; i < list.length; i++) {
        const [t1, v1, m1] = list[i];
        if (s > t1) continue;
        const [t0, v0, m0] = list[i - 1];
        const h = t1 - t0;
        const u = (s - t0) / h;
        return v0 + (v1 - v0) * u * u * (3 - 2 * u) + h * u * (1 - u) * (m0 * (1 - u) - m1 * u);
    }
    return list[list.length - 1][1];
}

/**
 * How high the dragon is `s` seconds after it starts to take off, while it climbs: on the
 * ground through the take-off's crouch, off it at TAKEOFF_LAUNCH as fast as its legs threw
 * it, and higher with every wing beat after that, surging up on each downstroke and
 * hanging on the upstroke.
 */
function flightClimb(s) {
    if (s <= TAKEOFF_TIME) return curve(s, [[TAKEOFF_LAUNCH, 0, TAKEOFF_RISE], [TAKEOFF_TIME, TAKEOFF_HEIGHT, BEAT_FLOAT]]);
    const beats = (s - TAKEOFF_TIME) / FLY_BEAT;
    const n = Math.floor(beats);
    const beat = [[0, 0, BEAT_FLOAT * FLY_BEAT], [FLY_DOWN, 0.8 * BEAT_CLIMB, BEAT_SURGE * FLY_BEAT], [1, BEAT_CLIMB, BEAT_FLOAT * FLY_BEAT]];
    return TAKEOFF_HEIGHT + BEAT_CLIMB * n + curve(beats - n, beat);
}

/** How high the dragon is `s` seconds into a flight from hex to hex: it climbs for a beat, then drops into the landing, braking as it flares, and comes down onto its feet at LAND_SINK as the flight ends. */
function flightHeight(s) {
    const descent = FLIGHT_TIME - LAND_TOUCHDOWN;
    if (s <= descent) return flightClimb(s);
    return curve(s, [[descent, flightClimb(descent), BEAT_FLOAT], [FLIGHT_TIME, 0, -LAND_SINK]]);
}

/** How far along its way (0..1) the dragon is `s` seconds into a flight: still on its hex until it launches, a surge with each downstroke, and braking in the landing's flare to stop as its feet touch down. */
function flightTravel(s) {
    const beat = TAKEOFF_TIME + FLY_BEAT;
    return curve(s, [[TAKEOFF_LAUNCH, 0, 0], [TAKEOFF_TIME, 0.12, 0.45], [TAKEOFF_TIME + FLY_DOWN * FLY_BEAT, 0.4, 0.85], [beat, 0.8, 0.5], [FLIGHT_TIME, 1, 0]]);
}

/** How far the base has sunk into the ground and faded (0..1) `s` seconds after the take-off started, for a flight that touches down at `end`: it goes once the feet have left it and is back before they land. */
function baseSink(s, end = Infinity) {
    return Math.min(smooth((s - TAKEOFF_LAUNCH) / 0.3), smooth((end - 0.1 - s) / 0.35));
}

/** How long an attack that waited for the dragon to land shows before its answer, when the answer came while the dragon was still in the air. */
const ANSWER_HOLD = 0.6;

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
            // what waits for the dragon to come down from a flight (see dragonAfterLanding), and the board time until which it waits (see dragonHeld)
            queue: [],
            holdUntil: 0,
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

    /** The Netter's rope net, draped over the dragon; hidden until it is thrown. */
    makeNet() {
        const net = buildNet();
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
        // a dragon in the air dies only once it has landed, with the blow that felled it, which comes after whatever else waited for the landing (see dragonAfterLanding)
        const held = this.dragonWaiting();
        // a fallen dragon lies still
        if (D.fall > 0 && !held && D.states.send("fall") && D.fall >= FALL_TIME) D.actions.fall.time = D.actions.fall.getClip().duration;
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
            if (mv.fly) {
                // the flight keeps time with the clips: on the ground through the take-off's
                // crouch, up with its downstroke, a surge with every beat, and down onto the
                // feet as the landing touches down
                const s = Math.min(1, mv.t) * FLIGHT_TIME;
                D.figure.position.lerpVectors(mv.from, mv.to, flightTravel(s));
                D.figure.position.y = flightHeight(s);
                // the base sinks into the ground once the feet have left it, and is back before they land
                sink = baseSink(s, FLIGHT_TIME);
                // the landing clip starts so that its feet touch down as the flight ends
                const left = FLIGHT_TIME - s;
                if (left <= LAND_TOUCHDOWN && D.states.send("land")) D.actions.land.time = LAND_TOUCHDOWN - left;
            } else D.figure.position.lerpVectors(mv.from, mv.to, smooth(Math.min(1, mv.t)));
            if (mv.t >= 1) {
                D.figure.position.copy(mv.to);
                D.move = null;
                if (mv.fly) this.dragonTouchdown();
                this.faceAct();
                sink = 0;
            }
        } else if (D.exit) {
            // leaving the valley: it takes off where it stands, then climbs away beat by beat,
            // faster and faster
            const ex = D.exit;
            ex.t += dt;
            const k = Math.max(0, ex.t - TAKEOFF_LAUNCH);
            D.figure.position.copy(ex.from).addScaledVector(ex.away, k * k * 1.2);
            D.figure.position.y = flightClimb(ex.t) + k * k * 0.3;
            sink = baseSink(ex.t);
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
        // what waited for the dragon to land plays out once the landing has settled
        if (D.queue.length) this.dragonSettle();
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

        // a heavy knock, with a red flash when wounded
        if (D.hurt > 0) {
            D.hurt = Math.max(0, D.hurt - dt);
            // a deep red glow, not so bright that the whole dragon turns orange
            const glow = D.hurtRed ? D.hurt * 0.7 : 0;
            for (const mat of D.materials)
                if (mat.name !== "Yellow")
                    mat.emissive.setRGB(glow, glow * 0.05, 0);
            // the blow knocks the whole body back, it rebounds once and settles as D.hurt dies away
            const knock = 0.1 * D.hurt * Math.sin(((t - D.hurtAt) * Math.PI * 2) / 0.5);
            D.model.position.x = -Math.sin(D.yaw) * knock;
            D.model.position.z = -Math.cos(D.yaw) * knock;
        }

        if (D.fall > 0) {
            if (!held) this.dragonFall(dt);
        } else if (D.dimmed) {
            // a new game after a fallen dragon: light its eyes again
            D.dimmed = false;
            for (const mat of D.materials) if (mat.name === "Yellow") mat.emissiveIntensity = 1.4;
        }
    },

    /**
     * Turns the dragon to the target of the attack it is making (and, for a bite, measures
     * the lunge again). An attack can start while the dragon is still gliding, which turns
     * it along its way; it faces the target once it has arrived. (One made in flight waits for the landing.)
     */
    faceAct() {
        const D = this.dragon;
        const a = D.act;
        if (!a) return;
        if (a.target !== undefined) this.faceDwarf(a.target);
        else if (a.dir !== undefined) D.targetYaw = yawTowards(D.figure.position, this.fireTarget(a.dir));
        else if (a.from) D.targetYaw = yawTowards(D.figure.position, a.from);
    },

    /** Charging the fire: embers spill from the parted jaws, more and faster as the charge builds over the first seconds, drifting out towards the line of fire. */
    inhaleEmbers(a, B) {
        if (a.t < a.embers) return;
        const build = Math.min(1, a.t / 2.4);
        a.embers = a.t + 0.2 - 0.09 * build;
        const yaw = this.dragon.yaw;
        const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(0.15 + 0.15 * build);
        this.sparkBurst(mouthTip(B), ahead, { color: "#ff9a40", count: 2 + Math.round(3 * build), speed: 0.5 + 0.3 * build, size: 0.12 + 0.05 * build, life: 0.6 });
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
     * The dragon's death, on its own clock D.fall (seconds): the fall clip thrashes, rears and
     * topples it onto its left side; here dust bursts up along its body where its left side
     * slams into the ground (FALL_IMPACT), and again where its head comes down after it, and
     * the glow fades from its eyes, going out with its last breath.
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
            // dust under its chest and its hips, the length of the flank that hits the ground
            D.model.updateWorldMatrix(true, false);
            for (const z of [0.25, -0.4]) {
                const at = D.model.localToWorld(new THREE.Vector3(0, 0, z)).setY(0.15);
                this.sparkBurst(at, null, { color: "#9a8466", count: 28, speed: 2.4, size: 0.6, life: 1.7, dust: true });
            }
        }
        if (before < FALL_HEAD_DOWN && s >= FALL_HEAD_DOWN) {
            // a smaller puff where the head hits the ground, a beat after the body
            const at = mouthTip(D.bones).setY(0.12);
            this.sparkBurst(at, null, { color: "#9a8466", count: 18, speed: 1.4, size: 0.4, life: 1.2, dust: true });
        }
    },

    /** Turns the dragon to dwarf `target`; the bite clips reach a dwarf on the next hex. */
    faceDwarf(target) {
        const D = this.dragon;
        const d = this.dwarves[target];
        if (d) D.targetYaw = yawTowards(D.figure.position, d.figure.position);
    },

    /** Coils to bite: sinks back and low with the neck drawn back and the jaws open, holding until the bite is resolved. */
    dragonRear(target) {
        // it turns to the dwarf it means to bite while the dwarves decide whether to block
        this.faceDwarf(target);
        this.dragon.act = { kind: "rear", t: 0, target };
        this.dragon.states.send("rear");
    },

    /**
     * Strikes at dwarf `target`. A blocked bite meets the dwarf's shield or weapon: the dwarf
     * raises it as the dragon draws back to strike, the open jaws hit it and he is shoved back,
     * and the dragon recoils. The blocked bite's clip is the one aimed at this dwarf's guard:
     * biteBlocked at the Warden's shield, biteParried at a weapon held up in both hands.
     * Otherwise the jaws close on the dwarf, the dragon swings him in its thrash and throws him
     * back as it lets go. Both happen on the bite's own clock (see animateDragon), so the dwarf
     * reacts only when the teeth arrive. Returns the seconds until the bite is done with the
     * dwarf: until the jaws meet his guard, or let go of a bitten dwarf.
     */
    resolveBite(target, blocked, dmg) {
        const D = this.dragon;
        // a dragon already coiled in its rear strikes at once, skipping the bite's own charge
        const t = D.act && D.act.kind === "rear" ? BITE_FROM_REAR : 0;
        const events = [
            {
                // the wrists stamp down a stride ahead as the jaws land: dust puffs up under each claw
                at: BITE_CONTACT,
                run: () => {
                    for (const claw of [D.bones.ClawL, D.bones.ClawR]) {
                        const at = claw.getWorldPosition(new THREE.Vector3()).setY(D.figure.position.y + 0.05);
                        this.sparkBurst(at, null, { color: "#9a8466", count: 10, speed: 1.1, size: 0.3, life: 0.9, dust: true });
                    }
                },
            },
        ];
        if (blocked) {
            // the state's clip is the bite aimed at this dwarf's guard (see the doc above); a
            // blocked bite still playing keeps its own, as the state does not start again
            D.blockedBites ??= { shield: D.actions.biteBlocked, weapon: D.actions.biteParried };
            if (D.states.current !== "biteBlocked") D.actions.biteBlocked = D.blockedBites[DWARF_SHIELD[target] ? "shield" : "weapon"];
            // the guard goes up as the dragon draws back to strike, straight away after a rear,
            // and is up by the time the jaws arrive (see blockDwarf)
            events.push({ at: BITE_FROM_REAR, run: () => this.blockDwarf(target, 0, true) });
            events.push({
                at: BITE_CONTACT,
                run: () => {
                    const d = this.dwarves[target];
                    this.dragonFlinch(0.4, false);
                    // the dwarf is shoved back hard behind his guard but holds
                    this.knockBack(target, 0.85);
                    // sparks fly where the teeth hit it: at the tips of the jaws, posed for this frame
                    D.bones.Head001.updateWorldMatrix(true, false);
                    D.bones.Jaw002.updateWorldMatrix(true, false);
                    const toDragon = D.figure.position.clone().sub(d.figure.position).setY(0).normalize();
                    this.sparkBurst(mouthTip(D.bones), toDragon);
                    this.popText(d.figure, DWARF_HEIGHT + 0.3, "Blocked", "blocked");
                },
            });
        } else {
            events.push({
                at: BITE_CONTACT,
                run: () => {
                    this.playDwarf(target, "Hit_A", { then: DWARF_IDLE[target] });
                    // held in the jaws, he swings with the thrash until they let go
                    this.shakeDwarf(target, BITE_RELEASE - BITE_CONTACT, (s) => biteThrash(BITE_CONTACT + s));
                    this.popText(this.dwarves[target].figure, DWARF_HEIGHT + 0.3, "-" + dmg, "hurt");
                },
            });
            events.push({ at: BITE_RELEASE, run: () => this.knockBack(target) });
        }
        this.faceDwarf(target);
        D.act = { kind: "bite", t, blocked, events, target };
        D.states.send(blocked ? "biteBlocked" : "bite");
        return (blocked ? BITE_CONTACT : BITE_RELEASE) - t;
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
     * Turns towards the line of fire, stomps its wrists down into the ground one after the
     * other (dust flies as each digs in) and charges the fire, with embers at the jaws, holding
     * until the dwarves have decided whether to block (see resolveFire). The stomps are the
     * breathe clip's own opening; the inhale clip goes on from its pose at BREATHE_FROM_INHALE.
     */
    dragonInhale(dir) {
        const D = this.dragon;
        D.targetYaw = yawTowards(D.figure.position, this.fireTarget(dir));
        const events = [...this.stompDust(BREATHE_STOMPS), { at: BREATHE_FROM_INHALE, run: () => D.states.send("inhale") }];
        D.act = { kind: "inhale", t: 0, embers: BREATHE_FROM_INHALE, dir, events };
        D.states.send("breathe");
    },

    /** A dust puff where the dragon's wrist claw on `side` ("L" or "R") stomps into the ground as it braces: around the claw, blown out away from the body. */
    braceDust(side) {
        const D = this.dragon;
        const at = D.bones["Claw" + side].getWorldPosition(new THREE.Vector3());
        at.y -= 0.05;
        const out = at.clone().sub(D.figure.position).setY(0).normalize().multiplyScalar(0.35);
        this.sparkBurst(at, out, { color: "#9a8466", count: 22, speed: 1.8, size: 0.45, life: 1.1, dust: true });
    },

    /** Act events for the dust of the wrists' stomps (`stomps`: { L, R }, seconds into the clip), leaving out those at or before `from`, which have happened already. */
    stompDust(stomps, from = 0) {
        return Object.entries(stomps)
            .filter(([, at]) => at > from)
            .map(([side, at]) => ({ at, run: () => this.braceDust(side) }));
    },

    /**
     * Makes the breathe state play the breath `name`: "far" (breathe) or "close" (breatheClose).
     * A breath already playing (an inhale's opening) goes on in the other one from the same
     * moment, which looks the same until the strike, as both open alike.
     */
    useBreath(name) {
        const D = this.dragon;
        D.breaths ??= { far: D.actions.breathe, close: D.actions.breatheClose };
        const next = D.breaths[name];
        const playing = D.actions.breathe;
        if (next === playing) return;
        D.actions.breathe = next;
        if (D.clip !== "breathe") return;
        next.reset();
        next.time = playing.time;
        next.play();
        playing.crossFadeTo(next, 0.1, false);
    },

    /**
     * Breathes fire in direction `dir`. `outcomes` are the hit and block effects for the
     * dwarves in the line: each reacts when the flames reach him (see fireReactions). A dwarf
     * with others behind him dives flat under the fire; the last one in the line raises his guard
     * and the fire parts around him. A dwarf on the next hex who turns the fire aside or takes it
     * is breathed on from close: the dragon keeps its head low and back (breatheClose) and the
     * flame strikes him there, on his guard's face or his chest, before it flows on past him
     * (see fireStrikePoint). Returns the seconds until the fire has reached the last of them.
     */
    resolveFire(dir, outcomes) {
        const D = this.dragon;
        const far = this.fireTarget(dir);
        D.targetYaw = yawTowards(D.figure.position, far);
        // the flames leave the jaws BREATHE_FIRE into the clip, at full gape on the full stretch
        // of the neck. A dragon that has charged the fire is braced already and breathes out
        // sooner: the clip starts at BREATHE_FROM_INHALE (see CLIP_START_AFTER), or goes on
        // from its opening if the dwarves answered before the charge began (see dragonInhale).
        // Otherwise it stomps its wrists down first. The act runs on the clip's clock.
        const skip = D.act && D.act.kind === "inhale" ? Math.min(D.act.t, BREATHE_FROM_INHALE) : 0;
        const start = BREATHE_FIRE - skip;
        D.act = { kind: "fire", t: skip, dir, events: this.stompDust(BREATHE_STOMPS, skip) };
        // where along the burst each dwarf stands, 0 at the dragon and 1 at the burst's end
        const reach = far.clone().sub(D.figure.position).setY(0);
        const length = reach.length();
        reach.normalize();
        const line = outcomes
            .map((f) => ({ f, d: this.dwarves[f.target], along: this.dwarves[f.target].figure.position.clone().sub(D.figure.position).setY(0).dot(reach) / length }))
            .sort((a, b) => a.along - b.along);
        const reactions = fireReactions(line.map((x) => x.f.t === "block"));
        // the first dwarf in the line, if he stands on the next hex and does not dive flat (one
        // who does lies under the jaws, and the far breath passes over him)
        const near = line.length && reactions[0] !== "duck" && line[0].d.figure.position.distanceTo(D.figure.position) < NEAR_HEX ? line[0] : null;
        const via = near && this.fireStrikePoint(near.f.target, reactions[0] === "deflect");
        // breathed from close, the flame reaches him as soon as it has crossed the gap from the jaws
        if (near) near.along = (via.clone().sub(D.figure.position).setY(0).length() - CLOSE_MOUTH_AHEAD) / length;
        this.useBreath(near ? "close" : "far");
        D.states.send("breathe");
        const blockers = [];
        line.forEach((x, k) => {
            if (reactions[k] === "hit") return;
            // how far in front of him his guard's face is (see FireBurst)
            const guard = reactions[k] === "deflect" ? this.fireStrikePoint(x.f.target, true).sub(x.d.figure.position).setY(0).length() : 0;
            blockers.push({ pos: x.d.figure.position, duck: reactions[k] === "duck", reach: guard });
        });
        this.later(start, () => {
            const to = far.clone();
            to.y = 0.4;
            // the flames keep leaving the mouth as the head moves while it breathes out
            this.fire.start(() => mouthTip(D.bones), to, blockers, via);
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
                // breathed at from close, his guard is up well before the flame crosses the gap, and
                // stays up while it pours (1.3 s, see FireBurst)
                const close = near && k === 0;
                this.later(Math.max(0, at - (close ? 0.45 : 0.3)), () => this.blockDwarf(f.target, close ? 1.3 : 0.9));
                this.later(at, () => {
                    const toDragon = D.figure.position.clone().sub(d.figure.position).setY(0).normalize();
                    // sparks fly off his guard where the flame strikes it
                    const spot = close ? via : d.figure.position.clone().addScaledVector(toDragon, 0.35).setY(0.6);
                    this.sparkBurst(spot, toDragon, { color: "#ffb060" });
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

    /** The dragon is knocked back by a blow and rebounds (see animateDragon); `wounded` adds a red flash and the hurt clip, kept for blows that wound it. */
    dragonFlinch(strength, wounded = true) {
        this.dragon.hurt = 0.6 * strength;
        this.dragon.hurtAt = this.time;
        this.dragon.hurtRed = wounded;
        if (wounded) this.dragon.states.send("hurt");
    },

    /**
     * Roars: the roar clip stomps one wrist down, then the other (dust flies under each at
     * ROAR_STOMPS), throws the head to the sky and holds the roar. Returns the seconds until
     * the roar dies away and the dragon begins to stand up again (ROAR_END).
     */
    dragonRoar() {
        this.dragon.act = { kind: "roar", t: 0, events: this.stompDust(ROAR_STOMPS) };
        this.dragon.states.send("roar");
        return ROAR_END;
    },

    /** Moves the dragon to `to`, flying or gliding. A move made while it is in the air waits until it has landed. */
    moveDragon(to, fly) {
        const D = this.dragon;
        const start = () => {
            D.move = { from: D.figure.position.clone(), to, t: 0, fly };
            if (fly) D.states.send("takeoff");
        };
        if (!this.dragonAfterLanding(start)) start();
    },

    /**
     * Whether what the board shows next waits for the dragon: while it is in the air, until
     * its landing has settled (LAND_SETTLED), and while an attack that waited for the
     * landing holds before its answer (see dragonSettle).
     */
    dragonHeld() {
        const D = this.dragon;
        return !!(D.move && D.move.fly) || this.time < D.holdUntil;
    },

    /** Whether anything still waits for the dragon to land (see dragonAfterLanding): the closing scene of a game starts only after it. */
    dragonWaiting() {
        return this.dragonHeld() || this.dragon.queue.length > 0;
    },

    /**
     * Runs `fn` once the dragon is down from its flight and the landing has settled, so a
     * bite, a guard or the next move does not start in the air. Returns false when the
     * dragon is on the ground already: then `fn` is the caller's to run at once. Whatever
     * waits runs in the order it came, once the landing settles (see dragonSettle).
     */
    dragonAfterLanding(fn) {
        const D = this.dragon;
        if (!this.dragonHeld() && !D.queue.length) return false;
        D.queue.push(fn);
        return true;
    },

    /**
     * Runs what waited for the dragon to land, in order, until one of them takes it up into
     * the air again. An attack that waits for its answer (the dragon rearing or drawing
     * breath, the dwarves taking aim) holds ANSWER_HOLD seconds before an answer that came
     * while the dragon was still flying, so it is seen before the answer plays out.
     */
    dragonSettle() {
        const D = this.dragon;
        while (D.queue.length && !this.dragonHeld()) {
            D.queue.shift()();
            if (D.queue.length && this.pendingAttack) D.holdUntil = this.time + ANSWER_HOLD;
        }
    },

    /** The feet hit the ground at the end of a flight: dust flies up around them, and the landing settles LAND_SETTLED - LAND_TOUCHDOWN seconds later. */
    dragonTouchdown() {
        const D = this.dragon;
        D.holdUntil = this.time + LAND_SETTLED - LAND_TOUCHDOWN;
        this.sparkBurst(D.figure.position.clone().setY(0.12), null, { color: "#9a8466", count: 32, speed: 1.9, size: 0.5, life: 1.3, dust: true });
    },

    /** Forgets a flight and whatever waited for it to land, when the board jumps to another position. */
    dragonGrounded() {
        const D = this.dragon;
        D.move = null;
        D.queue.length = 0;
        D.holdUntil = 0;
    },

    /** The dragon turns from the dwarves, crouches and takes off, and climbs up and out of the valley beat by beat (see animateDragon). */
    dragonLeave() {
        const D = this.dragon;
        const from = D.figure.position.clone();
        const away = from.lengthSq() > 0.01 ? from.clone().setY(0).normalize() : new THREE.Vector3(0, 0, -1);
        D.exit = { t: 0, from, away };
        D.states.send("leave");
        D.targetYaw = Math.atan2(away.x, away.z);
    },
};

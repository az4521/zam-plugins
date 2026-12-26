// Board methods for the dragon: building it, animating it and its bites, fire and fall
// (mixed into Board.prototype by board3d.js).

import * as THREE from "three";
import { lessMotion } from "../motion.js";
import { SQRT3, angleBetween, yawTowards, smooth, steer, strideAt, hexCentre } from "./geometry.js";
import { makeRestable } from "./pacing.js";
import { FIRE_FRONT, FLAT_REACH, MOUTH_AHEAD, fireReactions, jetSpeed, passing } from "./fire.js";
import { hideBones } from "./crew.js";
import { DWARF_SHIELD, EYE_GLOW, buildDragon, buildNet, mouthTip, snoutTip, DWARF_HEIGHT } from "./models.js";
import recorded from "../anim/clips.json";
import { readClip } from "../anim/recording.js";
import { Blender, LateBones } from "../anim/blend.js";
import {
    BITE_CONTACT, BITE_FROM_REAR, BITE_RELEASE, BREATHE_FIRE, BREATHE_FROM_INHALE, BREATHE_STOMPS, CLIP_START_AFTER, FALL_HEAD_DOWN, FALL_IMPACT, FALL_TIME, FLY_BEAT,
    FLY_DOWN, LAND_SETTLED, LAND_SINK, LAND_TOUCHDOWN, ROAR_END, ROAR_START, ROAR_STOMPS, TAKEOFF_LAUNCH, TAKEOFF_RISE, TAKEOFF_TIME, WALK_SPEED, biteThrash, nettedHeave,
} from "../anim/dragon-clips.js";
import { RESTING, clipOf, dragonStates } from "../anim/dragon-states.js";
import { DRAGON_BLOWS, DRAGON_BODY, DRAGON_NECK, DWARF_BLOWS, Reaction } from "../anim/reaction.js";
import { DRAGON } from "../ui/scenes.js";
import { DIVE_DOWN, DIVE_UP, FLAT_TOP, PARRY_TIME, SHOVED_TIME, THROWN_TIME } from "./dwarves.js";
import { GROUND } from "./effects.js";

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
/** How long the dragon takes to walk `distance`, in seconds: slowly for a hex, faster on a longer way. It gathers speed and slows down over WALK_EASE of that time at either end. */
export const walkTime = (distance) => 0.75 + (0.95 * distance) / SQRT3;
const WALK_EASE = 0.22;
/** About how long the dragon takes to turn to something, in seconds; to whom it bites and to a blow it means to guard against it turns faster, so that it faces them squarely as the blow lands. It steps round when it has TURN_STEPS radians or more to go. */
const TURN_TIME = 0.42;
const GUARD_TURN_TIME = 0.15;
const BITE_TURN_TIME = 0.22;
const TURN_STEPS = 0.3;
/** How long the dragon's clips crossfade, in seconds, by the clip that takes over: a blow shows at once, and it settles into its watch slowly. */
const FADES = { idle: 0.5, netted: 0.4, walk: 0.3, turn: 0.3, rear: 0.25, breathe: 0.25, hurt: 0.12, guard: 0.14, fall: 0.3, takeoff: 0.3 };
const FADE = 0.2;
/** The last moments of an attack pass in the crossfade to whatever comes next, in seconds. */
export const CROSSFADE = 0.25;
/** A rearing or inhaling dragon holds its pose until the defender answers, or gives up after so many seconds. */
const HELD_FOR = 30;
/** The thrown net opens as it flies for NET_FLIGHT seconds and drops over the dragon in NET_DROP; a dragon breaking free bursts it NET_BURST seconds into its roar, and it is gone NET_GONE seconds later. */
const NET_FLIGHT = 0.45;
const NET_DROP = 0.28;
export const NET_LANDS = NET_FLIGHT + NET_DROP;
/** How long a roar takes, in seconds, until the dragon is down on its wrists again. */
export const ROAR_OVER = ROAR_STOMPS.R + 0.1;
const NET_BURST = 0.5;
const NET_GONE = 0.7;
/** At most how far from the dragon a dwarf on the next hex stands (its centre is √3 away, the hex after that twice as far). */
const NEAR_HEX = 2.5;
/** A dwarf lies flat this long before the first flame gets to him, and after the last has passed (seconds). */
const FLAT_BEFORE = 0.04;
const FLAT_AFTER = 0.04;
/** How long the red flash of a wound lasts, in seconds, and how strong it is: a deep glow, not so bright that the whole dragon turns orange and hides how it reels. */
const FLASH_TIME = 0.4;
const FLASH = 0.14;
/** How long a wounded dragon's neck takes to join the hurt clip, in seconds: a blow knocks its head away from where it was looking, not from the middle. */
export const NECK_LATE = 0.35;
/** How wide the dragon's base is, and how far from its middle nothing on the ground is hidden by it. */
const BASE_RADIUS = 0.8;
const BASE_EDGE = 0.86;
/** Which foot comes down when, in parts of a cycle of the walk and of the turn on the spot (each half its time on the ground before its WALK_PHASE, see dragon-clips.js). */
const TREADS = [["FootR", 0.19], ["ClawR", 0.44], ["FootL", 0.69], ["ClawL", 0.94]];
/** How much dust a step of the turn raises, next to one of the walk. */
const TURN_TREADS = 0.5;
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

export const dragonMethods = {
    addDragon(m) {
        const { model, root, bones, wounds } = buildDragon(m);
        hideBones(root);
        const mixer = new THREE.AnimationMixer(root);
        const actions = {};
        for (const [name, recording] of Object.entries(recorded.dragon)) {
            const action = mixer.clipAction(readClip(name, recording));
            if (!recording.loop) {
                action.setLoop(THREE.LoopOnce, 1);
                action.clampWhenFinished = true;
            }
            actions[name] = action;
        }
        actions.idle.play();
        // a take-off or landing that has played out hands over to the next state; an act ends by its own clock (see dragon-states.js)
        mixer.addEventListener("finished", (e) => {
            const D = this.dragon;
            if (!D.states.act && e.action === D.actions[D.states.current]) D.states.send("finished");
        });

        const figure = new THREE.Group();
        // the base can sink into the ground and fade while the dragon flies
        const base = this.bases.stand(BASE_RADIUS, "#7a1d14");
        figure.add(base);
        figure.add(model);
        const net = this.makeNet();
        figure.add(net);
        figure.add(this.pickProxy(0.85, 2.2));
        makeRestable(figure);
        this.scene.add(figure);

        this.dragon = {
            base,
            mixer,
            actions,
            blender: new Blender(actions.idle),
            neck: new LateBones(DRAGON_NECK.map((name) => bones[name])),
            reaction: new Reaction(model, bones, DRAGON_BODY),
            states: dragonStates((to, from, at) => this.playDragon(clipOf(to), at), CLIP_START_AFTER),
            // the second action of a clip, by the first, and the other way round (see freshAction)
            twins: new Map(),
            clip: "idle",
            // board time until which a crossfade between two clips runs
            fadeUntil: 0,
            figure,
            net,
            model,
            bones,
            // how far through its walk or its turn it was in the last frame, null while it does neither, and what it did (see treadDust)
            tread: null,
            treading: null,
            materials: [],
            pos: null,
            // where a blow comes from that it is about to guard against: it turns there already
            alert: null,
            yaw: 0,
            targetYaw: 0,
            turnSpeed: 0,
            move: null,
            flash: 0, // how much of a wound's red flash is left, in seconds
            wounds, // the wounds its body shows
            netted: false, // whether the net lies on it, or is on its way from the Netter's hand
            cast: null, // the net on its way (see animateNet)
            burst: null, // the net torn off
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
        return net;
    },

    /**
     * Crossfades the dragon to clip `name`, starting it at `at` seconds. A one-shot clip
     * (bite, guard) holds its last frame until the next clip takes over, which may be the same one.
     */
    playDragon(name, at = 0) {
        const D = this.dragon;
        const isLoop = RESTING.has(name);
        if (isLoop && D.clip === name) return;
        if (!isLoop) D.actions[name] = this.freshAction(D.actions[name]);
        const to = D.actions[name];
        // a loop still fading out goes on from where it is
        if (!isLoop || !D.blender.weightOf(to)) to.reset();
        if (at) to.time = at;
        to.play();
        const fade = FADES[name] ?? FADE;
        D.blender.fadeTo(to, fade);
        D.clip = name;
        D.fadeUntil = this.time + fade;
    },

    /** An action that plays the clip of `action` and does not show yet. A clip can only fade into itself as two of them: a second bite begins while the first ends, and a breath goes on from its brace. */
    freshAction(action) {
        const { blender, mixer, twins } = this.dragon;
        if (!blender.weightOf(action)) return action;
        if (!twins.has(action)) {
            const { name, duration, tracks, uuid } = action.getClip();
            const clip = new THREE.AnimationClip(name, duration, tracks);
            // the mixer tells clips apart by this; three.js makes it up from Math.random, which the films repeat
            clip.uuid = uuid + " again";
            const twin = mixer.clipAction(clip).setLoop(action.loop, action.repetitions);
            twin.clampWhenFinished = action.clampWhenFinished;
            twins.set(action, twin).set(twin, action);
        }
        return twins.get(action);
    },

    /** Whether the dragon does more than stand and breathe. */
    isDragonAnimating() {
        const D = this.dragon;
        const { act, current } = D.states;
        if (!D.figure.visible) return false;
        if (D.move || D.flash > 0 || D.reaction.isActive(this.time) || this.time < D.fadeUntil) return true;
        // it has left the valley well before 6 seconds; a fallen dragon lies still after FALL_TIME
        if (D.exit) return D.exit.t < 6;
        if (act) return current !== "fall" || act.t < FALL_TIME;
        if (D.cast || D.burst) return true;
        return (D.clip !== "idle" && D.clip !== "netted") || Math.abs(angleBetween(D.yaw, D.targetYaw)) > 0.01;
    },

    /** Whether the dragon has drawn back to bite, or breathed in, and holds that until the dwarves have answered. */
    isDragonWaiting() {
        const { current, act } = this.dragon.states;
        return !this.scenes.isBusy && (current === "inhale" || (current === "rear" && act.t > this.clipLength("rear")));
    },

    /** Stands the dragon on its base again with nothing playing, before another game is shown. */
    resetDragon() {
        const D = this.dragon;
        D.move = D.exit = D.alert = null;
        D.flash = 0;
        D.reaction.clear();
        D.neck.clear();
        D.cast = D.burst = null;
        D.netted = D.net.visible = false;
        D.turnSpeed = 0;
        D.fadeUntil = 0;
        for (const mat of D.materials) if (mat.name !== "Eyes") mat.emissive.setRGB(0, 0, 0);
        D.mixer.stopAllAction();
        D.blender.start(D.actions.idle.reset().play());
        D.clip = "idle";
        D.states.send("reset");
    },

    /** Shows the dragon as it is in a cast (see ui/scenes.js), at once. */
    standDragon({ dragon, dwarves }) {
        const D = this.dragon;
        D.figure.visible = !!dragon;
        if (!dragon) return;
        D.hex = dragon.pos;
        D.pos = hexCentre(...dragon.pos);
        D.figure.position.copy(D.pos);
        D.wounds.value.fromArray(dragon.wounds);
        D.netted = D.net.visible = dragon.netted;
        if (dragon.left > 0) return;
        // it lies there already, turned to the dwarf who stands nearest
        const [nearest] = dwarves.filter(({ alive }) => alive).map(({ pos }) => hexCentre(...pos)).sort((a, b) => a.distanceTo(D.pos) - b.distanceTo(D.pos));
        D.yaw = D.targetYaw = yawTowards(D.pos, nearest);
        this.fellDragon(FALL_TIME);
    },

    animateDragon(dt) {
        const D = this.dragon;
        if (!D.figure.visible) return;
        const B = D.bones;
        const t = this.time;
        this.animateNet(dt);
        D.reaction.release();
        D.neck.release();
        D.blender.update(dt);
        D.mixer.update(dt);
        D.neck.pose(t);
        D.reaction.pose(t);
        this.treadDust();

        // walking on its base or flying between hexes
        let sink = 0;
        if (D.move) {
            const mv = D.move;
            D.targetYaw = yawTowards(mv.from, mv.to);
            // a walk starts once the dragon has turned about the way it is going
            if (!mv.fly && Math.abs(angleBetween(D.yaw, D.targetYaw)) < 0.6) mv.facing = true;
            if (mv.fly) mv.t += dt / FLIGHT_TIME;
            else if (mv.facing) mv.t += dt / mv.length;
            if (mv.fly) {
                // the flight keeps time with the clips: on the ground through the take-off's
                // crouch, up with its downstroke, a surge with every beat, and down onto the
                // feet as the landing touches down
                const s = Math.min(1, mv.t) * FLIGHT_TIME;
                this.launchDust(s, dt);
                D.figure.position.lerpVectors(mv.from, mv.to, flightTravel(s));
                D.figure.position.y = flightHeight(s);
                // the base sinks into the ground once the feet have left it, and is back before they land
                sink = baseSink(s, FLIGHT_TIME);
                // the landing clip starts so that its feet touch down as the flight ends
                const left = FLIGHT_TIME - s;
                if (left <= LAND_TOUCHDOWN && D.states.send("land")) D.actions.land.time = LAND_TOUCHDOWN - left;
            } else {
                const { travelled, speed } = strideAt(Math.min(1, mv.t), WALK_EASE);
                D.figure.position.lerpVectors(mv.from, mv.to, travelled);
                // the feet keep pace with the ground
                D.actions.walk.timeScale = Math.max(0.7, (speed * mv.from.distanceTo(mv.to)) / mv.length / WALK_SPEED);
            }
            if (mv.t >= 1) {
                D.figure.position.copy(mv.to);
                D.move = null;
                if (mv.fly) this.dragonTouchdown();
                sink = 0;
            }
        } else if (D.exit) {
            // leaving the valley: it takes off where it stands, then climbs away beat by beat,
            // faster and faster
            const ex = D.exit;
            ex.t += dt;
            this.launchDust(ex.t, dt);
            const k = Math.max(0, ex.t - TAKEOFF_LAUNCH);
            D.figure.position.copy(ex.from).addScaledVector(ex.away, k * k * 1.2);
            D.figure.position.y = flightClimb(ex.t) + k * k * 0.3;
            sink = baseSink(ex.t);
        } else if (D.states.act) {
            // it keeps to what it does
        } else if (D.alert) {
            D.targetYaw = yawTowards(D.figure.position, D.alert);
        } else if (this.view) {
            // otherwise watch the nearest dwarf
            let best = null;
            for (const d of this.dwarves) {
                if (!d.figure.visible || d.states.current === "fall") continue;
                const dist = d.figure.position.distanceTo(D.figure.position);
                if (!best || dist < best.dist) best = { dist, d };
            }
            if (best)
                D.targetYaw = yawTowards(
                    D.figure.position,
                    best.d.figure.position,
                );
        }
        const { current } = D.states;
        const isBiting = current === "bite" || current === "biteBlocked";
        D.yaw = steer(D, D.yaw, D.targetYaw, D.alert || current === "guard" ? GUARD_TURN_TIME : isBiting ? BITE_TURN_TIME : TURN_TIME, dt);
        D.model.rotation.y = D.yaw;
        D.base.position.y = -D.figure.position.y - sink * 0.12;
        D.base.fade = 1 - sink;

        // what happens in an act (a bite's contact) runs on the same clock as its clip
        D.states.tick(dt);
        if (D.states.current === "inhale") this.inhaleEmbers(D.states.act, B);
        this.poseAtRest();

        // a wound flashes red; for less motion only the wound itself shows, and how he reels
        if (D.flash > 0) {
            D.flash = lessMotion() ? 0 : Math.max(0, D.flash - dt);
            const glow = (FLASH * D.flash) / FLASH_TIME;
            for (const mat of D.materials)
                if (mat.name !== "Eyes")
                    mat.emissive.setRGB(glow, glow * 0.05, 0);
        }

        // the glow fades from a dying dragon's eyes, and goes out with its last breath; a new game lights them again
        const isFallen = D.states.current === "fall";
        if (isFallen || D.dimmed) {
            D.dimmed = isFallen;
            const glow = isFallen ? 1 - smooth((D.states.act.t - FALL_IMPACT) / 1.1) : 1;
            for (const mat of D.materials) if (mat.name === "Eyes") mat.emissiveIntensity = EYE_GLOW * glow;
        }
    },

    /** Starts the act `type` (see dragon-states.js), as long as its clip, in which `events` happen ([{ at, run }], in seconds into the clip). Returns whether the dragon does it. */
    dragonActs(type, events) {
        return this.dragon.states.send(type, { length: this.clipLength(type), events });
    },

    /** How long the clip `name` is, in seconds. */
    clipLength(name) {
        return this.dragon.actions[name].getClip().duration;
    },

    /** Chooses what the dragon does with nothing else to do: walking, stepping round, struggling under a net or watching its prey. */
    poseAtRest() {
        const D = this.dragon;
        if (!RESTING.has(D.states.current)) return;
        const off = Math.abs(angleBetween(D.yaw, D.targetYaw));
        const turning = off > (D.states.current === "turn" ? 0.1 : TURN_STEPS);
        const rest = D.move && !D.move.fly && D.move.facing ? "walk" : D.netted ? "netted" : turning ? "turn" : "idle";
        if (rest !== D.states.current) D.states.send(rest);
    },

    /** The net leaves the Netter's hand, for the dragon. */
    throwNet() {
        const D = this.dragon;
        D.netted = D.net.visible = true;
        D.cast = { t: 0, from: this.dwarves[2].bones.handslotr.getWorldPosition(new THREE.Vector3()).sub(D.figure.position) };
    },

    /**
     * The Netter's net, from his hand to the dragon: it opens as it flies over, drops down over
     * the dragon and shakes as the dragon heaves against it. A dragon that breaks free throws its
     * wings open and tears it off.
     */
    animateNet(dt) {
        const D = this.dragon;
        const { net } = D;
        const netter = this.dwarves[2];
        const on = D.netted;
        // the net is on the dragon now, no longer on the Netter's back
        if (netter.wornNet) netter.wornNet.visible = !on;

        if (!on && net.visible && !D.burst) {
            D.cast = null;
            D.burst = { t: D.states.current === "roar" ? -NET_BURST : 0 };
        }
        if (on) D.burst = null;
        if (!net.visible) return;

        net.position.set(0, 0, 0);
        net.scale.setScalar(1);
        net.rotation.set(0, D.yaw, 0);
        let opacity = 1;
        if (D.cast) {
            const c = D.cast;
            c.t += dt;
            const flight = Math.min(1, c.t / NET_FLIGHT);
            const drop = smooth((c.t - NET_FLIGHT) / NET_DROP);
            // it comes over the dragon's back as a wide, flat disc and falls down around it
            const open = 0.12 + 0.98 * smooth(flight) - 0.1 * drop;
            net.position.copy(c.from).multiplyScalar(1 - flight);
            net.position.y += (1.35 * flight + 0.9 * Math.sin(Math.PI * flight)) * (1 - drop);
            net.scale.set(open, 0.14 + 0.1 * flight + 0.76 * drop, open);
            net.rotation.y += 4 * (1 - flight);
            if (drop >= 1) D.cast = null;
        } else if (D.burst) {
            const b = D.burst;
            b.t += dt;
            const gone = Math.min(1, Math.max(0, b.t / NET_GONE));
            // torn off by the opening wings: flung up and out behind the dragon
            net.position.set(-Math.sin(D.yaw), 0, -Math.cos(D.yaw)).multiplyScalar(1.6 * gone);
            net.position.y = 1.9 * gone - 0.7 * gone * gone;
            net.scale.set(1 + 0.35 * gone, 1 - 0.55 * gone, 1 + 0.35 * gone);
            net.rotation.x = -0.9 * gone * Math.cos(D.yaw);
            net.rotation.z = 0.9 * gone * Math.sin(D.yaw);
            opacity = 1 - smooth((gone - 0.35) / 0.65);
            if (gone >= 1) {
                D.burst = null;
                net.visible = false;
            }
        } else if (D.states.current === "netted") {
            const heave = nettedHeave(D.actions.netted.time);
            net.scale.set(1 + 0.02 * heave, 1 + 0.07 * heave, 1 + 0.02 * heave);
            net.position.y = 0.015 * heave;
        }
        net.traverse((o) => {
            if (!o.isMesh) return;
            o.material.transparent = opacity < 1;
            o.material.opacity = opacity;
        });
    },

    /** Charging the fire in `act`: embers spill from the parted jaws, more and faster as the charge builds over the first seconds, drifting out towards the line of fire. */
    inhaleEmbers(act, B) {
        if (act.t < (act.embers ?? 0)) return;
        // it has charged since the brace
        const build = Math.min(1, (BREATHE_FROM_INHALE + act.t) / 2.4);
        act.embers = act.t + 0.2 - 0.09 * build;
        const yaw = this.dragon.yaw;
        const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        this.impact("breath", mouthTip(B), ahead, 0.4 + 0.6 * build);
    },

    /** Dust under each foot that comes down in this frame as the dragon walks or steps round. */
    treadDust() {
        const D = this.dragon;
        const { current } = D.states;
        const steps = current === "walk" || current === "turn";
        // the other clip counts its steps from its own start
        const before = D.treading === current ? D.tread : null;
        D.treading = current;
        D.tread = steps ? D.actions[current].time / D.actions[current].getClip().duration : null;
        const now = D.tread;
        if (now === null || before === null) return;
        for (const [foot, at] of TREADS)
            // the cycle may have started again
            if (before <= now ? before < at && at <= now : at > before || at <= now)
                this.impact("treads", this.underFoot(foot), null, current === "walk" ? 1 : TURN_TREADS);
    },

    /** Dust around the dragon in the frame in which it leaves the ground, `s` seconds after it started to take off. */
    launchDust(s, dt) {
        if (s >= TAKEOFF_LAUNCH && s - dt < TAKEOFF_LAUNCH) this.impact("launch", this.dragon.figure.position.clone().setY(GROUND));
    },

    /** The place on the ground under the bone `foot`, or beside it at the edge of the dragon's base, which would hide what it raises. */
    underFoot(foot) {
        const { bones, figure } = this.dragon;
        const at = bones[foot].getWorldPosition(new THREE.Vector3()).sub(figure.position).setY(0);
        return at.setLength(Math.max(BASE_EDGE, at.length())).add(figure.position).setY(GROUND);
    },

    /**
     * Guards against a blow from `from`: the dragon turns to face it, lurches back and wraps
     * its wings forward around its face and chest (the guard clip).
     */
    dragonGuard(from) {
        const D = this.dragon;
        D.alert = null;
        D.targetYaw = yawTowards(D.figure.position, from);
        this.dragonActs("guard");
    },

    /**
     * The dragon dies, `at` seconds into its fall: the clip thrashes, rears and topples it onto
     * its left side; here dust bursts up along its body where that side slams into the ground
     * (FALL_IMPACT), and again where its head comes down after it. It lies there until a new game.
     */
    fellDragon(at = 0) {
        const D = this.dragon;
        const slam = () => {
            this.cue("thud");
            this.shakeCamera(0.09);
            // dust under its chest and its hips, the length of the flank that hits the ground
            D.model.updateWorldMatrix(true, false);
            for (const [z, share] of [[0.1, 0.6], [-0.4, 1]]) this.impact("slams", D.model.localToWorld(new THREE.Vector3(0, 0, z)).setY(GROUND), null, share);
        };
        const nod = () => {
            this.cue("thud", 0.5);
            // a smaller puff where the head hits the ground, a beat after the body
            this.impact("nods", mouthTip(D.bones).setY(GROUND));
        };
        D.states.send("fall", { at, events: [{ at: FALL_IMPACT, run: slam }, { at: FALL_HEAD_DOWN, run: nod }] });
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
        this.dragon.states.send("rear", { length: HELD_FOR });
    },

    /**
     * Strikes at dwarf `target`. A blocked bite meets the dwarf's shield or weapon: the dwarf
     * raises it as the dragon draws back to strike, the open jaws hit it and he is shoved back,
     * and the dragon recoils. The blocked bite's clip is the one aimed at this dwarf's guard:
     * biteBlocked at the Warden's shield, biteParried at a weapon held up in both hands.
     * Otherwise the jaws close on the dwarf, the dragon swings him in its thrash and throws him
     * back as it lets go. Both happen on the bite's own clock (see animateDragon), so the dwarf
     * reacts only when the teeth arrive. Returns the seconds until the bite is done with the
     * dwarf: until the jaws meet his guard, or let go of a bitten dwarf. One who dies of it falls as they let go.
     * `meet` is how he meets it (see resolveAttack in play.js).
     */
    resolveBite(meet, need) {
        const { target, isBlocked: blocked, dmg } = meet;
        const D = this.dragon;
        // a dragon already coiled in its rear strikes at once, skipping the bite's own charge
        const bite = blocked ? "biteBlocked" : "bite";
        const t = D.states.startOf(bite);
        const events = [
            {
                // the wrists stamp down a stride ahead as the jaws land: dust puffs up under each claw
                at: BITE_CONTACT,
                run: () => {
                    for (const claw of ["ClawL", "ClawR"]) this.impact("stomps", this.underFoot(claw), null, 0.4);
                },
            },
        ];
        if (blocked) {
            // the state's clip is the bite aimed at this dwarf's guard (see the doc above)
            D.blockedBites ??= { shield: D.actions.biteBlocked, weapon: D.actions.biteParried };
            D.actions.biteBlocked = D.blockedBites[DWARF_SHIELD[target] ? "shield" : "weapon"];
            // the guard goes up as the dragon draws back to strike, straight away after a rear,
            // and is up by the time the jaws arrive (see blockDwarf)
            events.push({ at: BITE_FROM_REAR, run: () => this.blockDwarf(target, BITE_CONTACT - BITE_FROM_REAR) });
            events.push({
                at: BITE_CONTACT,
                run: () => {
                    const d = this.dwarves[target];
                    this.dragonReels(d.figure.position, DRAGON_BLOWS.parried);
                    this.cue("clang");
                    this.shakeCamera(0.03);
                    // the dwarf is shoved back hard behind his guard but holds
                    this.shoveDwarf(target);
                    // sparks fly where the snout hits it, posed for this frame
                    D.bones.Head001.updateWorldMatrix(true, false);
                    this.guardSparks(target, snoutTip(D.bones));
                    this.popText(d.figure, DWARF_HEIGHT + 0.3, "Blocked", "blocked");
                },
            });
        } else {
            events.push({
                at: BITE_CONTACT,
                run: () => {
                    this.cue("strike");
                    this.shakeCamera(0.03);
                    // held in the jaws, he swings with the thrash until they let go
                    this.shakeDwarf(target, BITE_RELEASE - BITE_CONTACT, (s) => biteThrash(BITE_CONTACT + s), dmg);
                    this.whenPosed(() => this.impact("teeth", mouthTip(D.bones), this.awayFromDragon(this.dwarves[target])));
                    this.popText(this.dwarves[target].figure, DWARF_HEIGHT + 0.3, "-" + dmg, "hurt");
                },
            });
            events.push({
                at: BITE_RELEASE,
                run: () => {
                    this.impact("teeth", mouthTip(D.bones), this.awayFromDragon(this.dwarves[target]), 0.6);
                    this.strikeDwarf(meet);
                },
            });
        }
        this.faceDwarf(target);
        this.dragonActs(bite, events);
        need(DRAGON, this.clipLength(bite) - t - CROSSFADE);
        need(target, blocked ? Math.max(BITE_CONTACT - t + SHOVED_TIME, BITE_FROM_REAR - t + PARRY_TIME) : BITE_RELEASE - t + THROWN_TIME);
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
        const inhale = { at: BREATHE_FROM_INHALE, run: () => D.states.send("braced", { length: HELD_FOR }) };
        D.states.send("inhale", { events: [...this.stompDust(BREATHE_STOMPS), inhale] });
    },

    /** Dust and stones where the dragon's wrist claw on `side` ("L" or "R") stomps into the ground as it braces. */
    braceDust(side) {
        this.cue("thud", 0.6);
        this.shakeCamera(0.03);
        this.impact("stomps", this.underFoot("Claw" + side));
    },

    /** Act events for the dust of the wrists' stomps (`stomps`: { L, R }, seconds into the clip). */
    stompDust(stomps) {
        return Object.entries(stomps).map(([side, at]) => ({ at, run: () => this.braceDust(side) }));
    },

    /**
     * Breathes fire in direction `dir`. `answers` say how each of the dwarves in the line meets
     * it (see resolveAttack in play.js): he reacts when the flames reach him (see fireReactions). A dwarf
     * with others behind him lies flat before the first flame passes over him, and until the last
     * has; the last one in the line raises his guard and the fire splashes off it. A dwarf on the
     * next hex who turns the fire aside or takes it is breathed on from close: the dragon keeps
     * its head back, bowed at him (breatheClose). How the jet is aimed is in fire.js. One who dies falls as it reaches him. Returns the seconds until the fire has reached the last of them.
     */
    resolveFire(dir, answers, need) {
        const D = this.dragon;
        const far = this.fireTarget(dir);
        D.targetYaw = yawTowards(D.figure.position, far);
        // the flames leave the jaws BREATHE_FIRE into the clip, at full gape on the full stretch
        // of the neck. A dragon that has charged the fire is braced already and breathes out
        // sooner: the clip starts at BREATHE_FROM_INHALE (see startOf in dragon-states.js), or goes on
        // from its opening if the dwarves answered before the charge began (see dragonInhale).
        // Otherwise it stomps its wrists down first. The act runs on the clip's clock.
        const skip = D.states.startOf("breathe");
        const start = BREATHE_FIRE - skip;
        // how far along the line each dwarf stands
        const reach = far.clone().sub(D.figure.position).setY(0);
        const length = reach.length();
        reach.normalize();
        const line = answers
            .map((f) => ({ f, d: this.dwarves[f.target], along: this.dwarves[f.target].figure.position.clone().sub(D.figure.position).setY(0).dot(reach) }))
            .sort((a, b) => a.along - b.along);
        const reactions = fireReactions(line.map((x) => x.f.isBlocked));
        // the first dwarf in the line, if he stands on the next hex and does not dive flat (one
        // who does lies under the jaws, and the far breath passes over him)
        const near = line.length && reactions[0] !== "duck" && line[0].d.figure.position.distanceTo(D.figure.position) < NEAR_HEX ? line[0] : null;
        // the state plays one of two clips, which open alike: a breath goes on from its brace in either
        D.breaths ??= { far: D.actions.breathe, close: D.actions.breatheClose };
        D.actions.breathe = near ? D.breaths.close : D.breaths.far;
        this.dragonActs("breathe", this.stompDust(BREATHE_STOMPS));
        need(DRAGON, this.clipLength("breathe") - skip - CROSSFADE);
        // how each meets the flames, and where they strike him
        const meets = line.map(({ f, d }, k) => ({
            pos: d.figure.position.clone(),
            how: reactions[k],
            strike: this.fireStrikePoint(f.target, reactions[k] === "deflect"),
            top: FLAT_TOP[f.target],
        }));
        const fromDragon = (at) => at.clone().sub(D.figure.position).setY(0).length();
        const mouth = near ? MOUTH_AHEAD.close : MOUTH_AHEAD.far;
        // breathed from close, the flame reaches him as soon as it has crossed the gap from the jaws
        if (near) near.along = fromDragon(meets[0].strike) - mouth;
        // the jet is as fast as it takes to be at the last of them when he feels it
        const farthest = line.length ? { at: fromDragon(meets.at(-1).strike), feels: line.at(-1).along / FIRE_FRONT } : { at: length, feels: length / FIRE_FRONT };
        const speed = jetSpeed(farthest.at - mouth, farthest.feels);
        this.later(start, () => {
            // the flames keep leaving the mouth as the head moves while it breathes out
            this.fire.start({ mouth: (out) => mouthTip(D.bones, out), end: far, line: meets, speed });
            // the flames roar as long as they pour
            for (const at of [0, 0.3, 0.6, 0.9]) this.later(at, () => this.cue("fire"));
        });
        let last = start;
        line.forEach(({ f, d, along }, k) => {
            const at = start + Math.max(0, along) / FIRE_FRONT;
            last = Math.max(last, at);
            if (reactions[k] === "duck") {
                const [first, passed] = passing(along - FLAT_REACH - mouth, along + FLAT_REACH - mouth, speed);
                const dives = Math.max(0, start + first - DIVE_DOWN - FLAT_BEFORE);
                this.later(dives, () => this.duckDwarf(f.target, start + passed + FLAT_AFTER - dives - DIVE_DOWN));
                need(f.target, start + passed + FLAT_AFTER + DIVE_UP);
                this.later(at, () => this.popText(d.figure, DWARF_HEIGHT + 0.3, "Dodged", "blocked"));
            } else if (reactions[k] === "deflect") {
                // breathed at from close, his guard is up well before the flame crosses the gap, and
                // stays up while it pours
                const close = near && k === 0;
                const face = fromDragon(meets[k].strike) - mouth;
                const [first, passed] = passing(face, face, speed);
                // the jet is never slower than it can be, so it may be there before `at`
                const strikes = Math.min(at, start + first);
                const ready = Math.max(0, strikes - (close ? 0.45 : 0.3));
                const hold = start + passed - ready;
                this.later(ready, () => this.blockDwarf(f.target, strikes - ready, hold));
                need(f.target, ready + hold + PARRY_TIME);
                this.later(strikes, () => {
                    const toDragon = D.figure.position.clone().sub(d.figure.position).setY(0).normalize();
                    // sparks fly off his guard where the flame strikes it
                    this.cue("clang", 0.6);
                    this.dwarfReels(f.target, DWARF_BLOWS.guarded);
                    const spot = meets[k].strike;
                    this.impact("fire", spot, toDragon);
                    // and go on as long as it pours
                    for (const more of close ? [0.3, 0.6, 0.9] : [0.3, 0.6]) this.later(more, () => this.impact("fire", spot, toDragon, 0.4));
                    this.popText(d.figure, DWARF_HEIGHT + 0.3, "Blocked", "blocked");
                });
            } else {
                this.later(at, () => {
                    this.strikeDwarf(f);
                    this.popText(d.figure, DWARF_HEIGHT + 0.3, "-" + f.dmg, "hurt");
                });
                need(f.target, at + THROWN_TIME);
            }
        });
        return last;
    },

    /** A blow from `from` lands on the dragon and its body gives way to it, away from there, and springs back (see DRAGON_BLOWS). */
    dragonReels(from, blow) {
        this.dragon.reaction.hit(this.time + (blow.late || 0), from, blow);
    },

    /** A wound to `area` (an index into AREAS): it shows, and the dragon recoils in pain and flashes red. */
    dragonWounded(area) {
        const D = this.dragon;
        D.wounds.value.setComponent(area, D.wounds.value.getComponent(area) + 1);
        D.flash = FLASH_TIME;
        // whatever it did ends with the blow
        if (!this.dragonActs("hurt")) return;
        D.reaction.release();
        D.neck.keep(this.time, NECK_LATE);
    },

    /**
     * Roars: the dragon rears up with its wings spread and roars at the dwarves, then drops back
     * onto its wrists (dust flies under each at ROAR_STOMPS). Returns the seconds until the roar
     * `fades` and it begins to come down, and until it is `over` and all of it is on the ground.
     */
    dragonRoar() {
        const outcry = {
            at: ROAR_START,
            run: () => {
                this.cue("roar");
                this.shakeCamera(0.022, ROAR_END - ROAR_START - 0.2);
            },
        };
        this.dragonActs("roar", [outcry, ...this.stompDust(ROAR_STOMPS)]);
        return { fades: ROAR_END, over: ROAR_OVER };
    },

    /** Moves the dragon to hex `to` ([q, r]), flying or on foot. Returns how many seconds that takes at most, until a landing has settled. */
    moveDragon(to, fly) {
        const D = this.dragon;
        const from = D.figure.position.clone();
        D.hex = to;
        D.pos = hexCentre(...to);
        const length = walkTime(from.distanceTo(D.pos));
        // what is left of the scene before passes in the crossfade
        if (!RESTING.has(D.states.current)) D.states.send("finished");
        D.move = { from, to: D.pos, t: 0, fly, length, facing: false };
        if (!fly) return length + TURN_TIME;
        D.states.send("takeoff");
        return FLIGHT_TIME + LAND_SETTLED - LAND_TOUCHDOWN;
    },

    /** The feet hit the ground at the end of a flight: dust flies up around them, and the landing settles LAND_SETTLED - LAND_TOUCHDOWN seconds later. */
    dragonTouchdown() {
        const D = this.dragon;
        this.cue("thud", 0.8);
        this.shakeCamera(0.055);
        this.impact("touchdown", D.figure.position.clone().setY(GROUND));
    },

    /** The dragon turns from the dwarves, crouches and takes off, and climbs up and out of the valley beat by beat (see animateDragon). */
    dragonLeave() {
        const D = this.dragon;
        const from = D.figure.position.clone();
        const away = from.lengthSq() > 0.01 ? from.clone().setY(0).normalize() : new THREE.Vector3(0, 0, -1);
        D.exit = { t: D.states.startOf("takeoff"), from, away };
        D.states.send("leave");
        D.targetYaw = Math.atan2(away.x, away.z);
    },
};

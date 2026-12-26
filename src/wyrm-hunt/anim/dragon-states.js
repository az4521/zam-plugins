// What the dragon's body is doing, as a state machine (robot3): each state plays one clip (see
// clipOf), and the board's events move it between them. A move that does not fit the current
// state is ignored, e.g. a guard while flying.
//
//   idle         watching its prey (walk, turn, netted)
//   walk         stalking to another hex (idle)
//   turn         stepping round to face something (idle)
//   netted       struggling under the Netter's net (idle)
//   takeoff      crouch and first wing beats, for a flight or to leave the valley (finished: fly)
//   fly          flying to another hex or out of the valley (land: landing)
//   land         flaring the wings and touching down (finished: idle)
//
// The others are acts: what happens in one (the teeth meet, a wrist stomps down) belongs to its
// state. The machine keeps the act that runs, with its own clock (see `act` and tick), and drops it
// when the state changes, so there is never an act without its clip, or one clip with another's act.
//
//   rear         drawn back to bite, waiting for the dwarves' answer (bite, biteBlocked)
//   bite         the bite that lands (finished: idle)
//   biteBlocked  the bite that meets a shield (finished: idle)
//   brace        stomping its wrists down for fire, the opening of the breathe clip (braced: inhale; breathe)
//   inhale       drawing breath for fire, waiting for the dwarves' answer (breathe)
//   breathe      breathing fire (finished: idle)
//   guard        wrapped in its wings against a blow (finished: idle)
//   hurt         recoiling from a wound (finished: idle); another wound does not start it again
//   roar         rearing up and roaring (finished: idle)
//   fall         the death: it stays down until a reset
//
// "finished" is sent when a one-shot clip has played to its end, or when a held pose (rear,
// inhale) is given up; "reset" returns to idle from anywhere. An act that is asked for again
// while it still runs starts anew.
import { createMachine, interpret, reduce, state, transition } from "robot3";

const NO_ACT = { act: null };
/** A transition to a state that is no act. */
const go = (event, to) => transition(event, to, reduce(() => NO_ACT));
/** A transition to act `to`, which starts `at` seconds in: what is due before that has happened already. */
const start = (event, to = event) =>
    transition(
        event,
        to,
        reduce((ctx, { at, length = Infinity, events = [] }) => ({ act: { t: at, length, events: events.filter((e) => e.at >= at).sort((a, b) => a.at - b.at) } })),
    );

// a new game, or the board snapping to a position, stands the dragon up again
const reset = go("reset", "idle");
const back = go("finished", "idle");
// leaving the valley starts with a take-off; one already in the air flies on
const leave = go("leave", "takeoff");
const fall = start("fall");
const bites = [start("bite"), start("biteBlocked")];
const hurt = start("hurt");
/** Everything a dragon standing on the ground can start, besides its own way out. */
const grounded = [reset, leave, fall, hurt, go("takeoff", "takeoff"), start("rear"), ...bites, start("inhale", "brace"), start("breathe"), start("guard"), start("roar")];
/** What a dragon with nothing else to do does; the board says which (see poseAtRest in board/dragon.js). */
export const RESTING = new Set(["idle", "walk", "turn", "netted"]);
const resting = (own) => state(...grounded, ...[...RESTING].filter((rest) => rest !== own).map((rest) => go(rest, rest)));
/** A one-shot: the dragon can go on to anything before it has played to its end. */
const oneShot = () => state(back, ...grounded);

const machine = createMachine(
    "idle",
    {
        idle: resting("idle"),
        walk: resting("walk"),
        turn: resting("turn"),
        netted: resting("netted"),
        takeoff: state(reset, fall, go("finished", "fly"), go("land", "land")),
        fly: state(reset, fall, go("land", "land")),
        land: oneShot(),
        rear: state(reset, leave, fall, back, ...bites, hurt),
        bite: oneShot(),
        biteBlocked: oneShot(),
        brace: state(reset, leave, fall, back, start("braced", "inhale"), start("breathe"), hurt),
        inhale: state(reset, leave, fall, back, start("breathe"), hurt),
        breathe: oneShot(),
        guard: oneShot(),
        hurt: state(back, ...grounded.filter((t) => t !== hurt)),
        roar: oneShot(),
        fall: state(reset),
    },
    // the act that runs: { t: how far into it the dragon is, length, events: what is still due in it, soonest first }
    () => NO_ACT,
);

/**
 * A state machine for one dragon. `onChange(to, from, at)` is called with the new state and the one
 * it left, whenever a state begins: its clip (see clipOf) plays from `at` seconds on. `startAfter`
 * says where a clip starts that follows another (see CLIP_START_AFTER in dragon-clips.js).
 */
export function dragonStates(onChange, startAfter = {}) {
    let current = machine.current;
    let hasMoved = false;
    let startsAt = 0;
    const service = interpret(machine, (s) => {
        const from = current;
        current = s.machine.current;
        hasMoved = true;
        onChange(current, from, startsAt);
    });
    const states = {
        /**
         * Sends event `type` (see the top of this file). One that starts an act takes the act's
         * `length` in seconds, without which it goes on until something else begins, and its
         * `events` ([{ at, run }]). `at` is where it starts (see startOf). Returns whether the
         * dragon does it.
         */
        send(type, { at = states.startOf(type === "leave" ? "takeoff" : type), length, events } = {}) {
            hasMoved = false;
            startsAt = at;
            service.send({ type, at, length, events });
            return hasMoved;
        },
        get current() {
            return current;
        },
        /** The act that runs, or null. */
        get act() {
            return service.context.act;
        },
        /** How far into its clip state `to` would start now, in seconds: a bite out of the rear skips its own charge, and a breath goes on from its brace. */
        startOf(to) {
            if (current === "brace" && to === "breathe") return states.act.t;
            return startAfter[current + ">" + to] || 0;
        },
        /** Moves the act that runs on by `dt` seconds: what is due in it happens, and at its end the dragon goes back to its stance. */
        tick(dt) {
            const { act } = states;
            if (!act) return;
            act.t += dt;
            while (act.events.length && act.events[0].at <= act.t) {
                act.events.shift().run();
                if (states.act !== act) return;
            }
            if (act.t >= act.length) states.send("finished");
        },
    };
    return states;
}

/** The clip that state `name` plays. */
export const clipOf = (name) => (name === "brace" ? "breathe" : name);

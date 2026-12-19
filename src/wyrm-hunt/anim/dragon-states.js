// What the dragon's body is doing, as a state machine (robot3): each state is the clip it
// plays, and the board's events move it between them. A move that does not fit the current
// state is ignored, e.g. a guard while flying.
//
//   idle         standing on its folded wings; it also glides to another hex on its base this way
//   takeoff      crouch and first wing beats, for a flight or to leave the valley (finished: fly)
//   fly          flying to another hex or out of the valley (land: landing)
//   land         flaring the wings and touching down (finished: idle)
//   rear         drawn back to bite, waiting for the dwarves' answer (bite, biteBlocked)
//   bite         the bite that lands (finished: idle)
//   biteBlocked  the bite that meets a shield (finished: idle)
//   inhale       drawing breath for fire, waiting for the dwarves' answer (breathe)
//   breathe      breathing fire (finished: idle)
//   guard        wrapped in its wings against a blow (finished: idle)
//   hurt         recoiling from a wound (finished: idle)
//   roar         rearing up and roaring (finished: idle)
//   fall         the death: it stays down until a reset
//
// "finished" is sent when a one-shot clip has played to its end, or when a held pose (rear,
// inhale) is given up; "reset" returns to idle from anywhere.
import { createMachine, interpret, state, transition } from "robot3";

// a new game, or the board snapping to a position, stands the dragon up again
const reset = transition("reset", "idle");
const back = transition("finished", "idle");
// leaving the valley starts with a take-off; one already in the air flies on
const leave = transition("leave", "takeoff");
const fall = transition("fall", "fall");
const moves = [transition("takeoff", "takeoff")];
const attacks = [transition("rear", "rear"), transition("bite", "bite"), transition("biteBlocked", "biteBlocked"), transition("inhale", "inhale"), transition("breathe", "breathe")];
const reactions = [transition("guard", "guard"), transition("hurt", "hurt"), transition("roar", "roar")];
/** Everything a dragon standing on the ground can start, besides its own way out. */
const grounded = [reset, leave, fall, ...moves, ...attacks, ...reactions];

const machine = createMachine("idle", {
    idle: state(...grounded),
    takeoff: state(reset, fall, transition("finished", "fly"), transition("land", "land")),
    fly: state(reset, fall, transition("land", "land")),
    land: state(back, ...grounded),
    rear: state(reset, leave, fall, back, transition("bite", "bite"), transition("biteBlocked", "biteBlocked"), transition("hurt", "hurt")),
    bite: state(back, ...grounded),
    biteBlocked: state(back, ...grounded),
    inhale: state(reset, leave, fall, back, transition("breathe", "breathe"), transition("hurt", "hurt")),
    breathe: state(back, ...grounded),
    guard: state(back, ...grounded),
    hurt: state(back, ...grounded),
    roar: state(back, ...grounded),
    fall: state(reset),
});

/**
 * A state machine for one dragon. `onChange(to, from)` is called with the new state (the
 * clip to play) and the one it left, whenever the state changes.
 */
export function dragonStates(onChange) {
    let current = machine.current;
    const service = interpret(machine, (s) => {
        const from = current;
        current = s.machine.current;
        if (current !== from) onChange(current, from);
    });
    return {
        /** Sends event `type` (see the top of this file). Returns whether the state changed. */
        send(type) {
            const before = current;
            service.send(type);
            return current !== before;
        },
        get current() {
            return current;
        },
    };
}

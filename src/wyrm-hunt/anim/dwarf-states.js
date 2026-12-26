// What a dwarf's body is doing, as a state machine (robot3), like the dragon's (dragon-states.js). The
// board's events move it from state to state; one that does not fit what he does is ignored, e.g. a run while
// he lies flat.
//
//   idle     standing and breathing (turn)
//   turn     stepping round to face the dragon (finished: idle)
//
// The others are acts. These begin as long as he stands on his feet, whatever he does there (idle, turn, shoot,
// cast, guard or shoved):
//
//   run      running to another hex (finished: idle)
//   ready    his weapon drawn back, waiting for the dragon's answer (strike)
//   strike   leaping in at the dragon with his blow, and hopping back (finished: idle)
//   aim      the Archer takes aim, and waits (shoot)
//   shoot    he looses his bolt and loads the next (finished: idle)
//   cast     the Netter throws his net (finished: idle)
//   guard    behind his shield or his crossed weapons (shove: shoved; finished: idle)
//   shoved   pushed back on his heels by a bite, still behind the same guard (finished: idle)
//   duck     flat on the ground under the fire, and up again (finished: idle)
//   bitten   in the dragon's jaws, until they let him go (thrown)
//   thrown   off his feet, down in a crouch and back to his place (finished: idle)
//
// And these whatever a living dwarf does:
//
//   meet     walking in to the other survivors for a high five and cheering there, until a reset
//   cheer    cheering alone (finished: idle)
//   fall     his death: he lies there until a reset
//
// What he does is one value, `doing`: how far he is in it, how long it goes on, what is still due in it, and
// all that the board needs to pose him. Each state brings its own, so nothing is left over from the last one.
//
// "finished" comes by itself at the end of `doing` (see tick); those who wait or stay ignore it, and keep their
// last pose. "reset" returns to idle from anywhere.
import { createMachine, interpret, reduce, state, transition } from "robot3";

/** What he does with nothing to do. */
const atRest = () => ({ doing: { t: 0, length: 0, events: [] } });
const reset = transition("reset", "idle", reduce(atRest));
const back = transition("finished", "idle", reduce(atRest));
/** A transition to state `to`, which starts `at` seconds in: what is due before that has happened already. */
const start = (to) =>
    transition(
        to,
        to,
        reduce((ctx, { at, length, events, data }) => ({ doing: { ...data, t: at, length, events: events.filter((e) => e.at >= at).sort((a, b) => a.at - b.at) } })),
    );

const alive = [reset, start("meet"), start("cheer"), start("fall")];
const onHisFeet = [...alive, ...["run", "ready", "strike", "aim", "cast", "guard", "duck", "bitten", "thrown"].map(start)];

const machine = createMachine(
    "idle",
    {
        idle: state(start("turn"), ...onHisFeet),
        turn: state(back, ...onHisFeet),
        run: state(back, ...alive),
        ready: state(start("strike"), ...alive),
        strike: state(back, ...alive),
        aim: state(start("shoot"), ...alive),
        shoot: state(back, ...onHisFeet),
        cast: state(back, ...onHisFeet),
        guard: state(
            back,
            transition("shove", "shoved", reduce(({ doing }, { length, data }) => ({ doing: { ...doing, ...data, length } }))),
            ...onHisFeet,
        ),
        shoved: state(back, ...onHisFeet),
        duck: state(back, ...alive),
        bitten: state(start("thrown"), ...alive),
        thrown: state(back, ...alive),
        meet: state(reset),
        cheer: state(back, reset),
        fall: state(reset),
    },
    atRest,
);

/** A state machine for one dwarf. `onChange(to)` is called with the new state whenever one begins. */
export function dwarfStates(onChange) {
    let hasMoved = false;
    const service = interpret(machine, ({ machine: { current } }) => {
        hasMoved = true;
        onChange(current);
    });
    const states = {
        /**
         * Sends event `type` (see the top of this file). One that starts something takes how many seconds it
         * goes on (`length`), what happens in it (`events`: [{ at, run }]), where it starts (`at`), and
         * whatever else `doing` is to hold. Returns whether the dwarf does it.
         */
        send(type, { at = 0, length = Infinity, events = [], ...data } = {}) {
            hasMoved = false;
            service.send({ type, at, length, events, data });
            return hasMoved;
        },
        get current() {
            return service.machine.current;
        },
        /** What he does: { t: how far he is in it, length, events: what is still due in it, soonest first, ... }. */
        get doing() {
            return service.context.doing;
        },
        /** Moves what he does on by `dt` seconds: what is due in it happens, and at its end he is back at rest, unless he waits or stays. */
        tick(dt) {
            const { doing } = states;
            const goesOn = doing.t < doing.length;
            doing.t += dt;
            while (doing.events.length && doing.events[0].at <= doing.t) {
                doing.events.shift().run();
                if (states.doing !== doing) return;
            }
            if (goesOn && doing.t >= doing.length) states.send("finished");
        },
    };
    return states;
}

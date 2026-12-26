// How the figures of a board stand, how they should by the state of the rules, and what no frame of a game may show.
// For the tests (scene-random.test.js) and for look.mjs play, which plays whole games in the built widget.
import { LoopRepeat, Vector3 } from "three";
import { clipOf } from "../anim/dragon-states.js";
import { DWARF_STRIKES } from "../anim/strikes.js";
import { IDLES } from "../flat/camera.js";
import { figuresOf } from "../ui/scenes.js";
import { hexCentre } from "./geometry.js";
import { hurtOf } from "./wounds.js";

const lean = ({ hips, head }) => head.getWorldPosition(new Vector3()).sub(hips.getWorldPosition(new Vector3())).angleTo(new Vector3(0, 1, 0));
const at = (figure) => figure.root.getWorldPosition(new Vector3());

/** The clips a dwarf may show in each state (see anim/dwarf-states.js); "" stands for the one in which he stands and breathes. */
const CLIPS = {
    idle: [""],
    turn: ["Walking_A"],
    // he comes to a stand as he arrives
    run: ["Running_A", ""],
    ready: DWARF_STRIKES.map(({ clip }) => clip),
    strike: [...DWARF_STRIKES.map(({ clip }) => clip), "Dodge_Backward"],
    aim: ["2H_Ranged_Aiming"],
    shoot: ["2H_Ranged_Shoot", "Reload"],
    cast: ["Throw"],
    guard: ["", "Block"],
    shoved: ["", "Block_Hit"],
    duck: [""],
    bitten: ["Hit_B"],
    thrown: ["Hit_B", "Jump_Land", "Walking_A"],
    meet: ["Running_A", "", "Cheer"],
    cheer: ["Jump_Full_Short", "Cheer"],
    fall: ["Fall"],
};

/**
 * What a board shows of a game: `watch(board)` returns a function to call after each frame, `standing(board)` says how the figures stand
 * once nothing plays, and `expected(st)` how they should in the state `st` of the rules. The two compare with toEqual, but for the places.
 */
export const BOARDS = {
    "3d": {
        /** What a frame may not show. `passed` is how long it lasted on the board. */
        watch(board) {
            let before = null;
            const D = board.dragon;
            let dragonAt = null;
            let clip = null;
            // whatever the board asks of a dwarf fits what he does: a run that he ignored would leave him behind
            let ignored = null;
            board.dwarves.forEach(({ states }, i) => {
                const { send } = states;
                states.send = (type, act) => {
                    const from = states.current;
                    const isTaken = send(type, act);
                    if (!isTaken && type !== "finished") ignored = `dwarf ${i} ignores "${type}" in the state "${from}"`;
                    return isTaken;
                };
            });
            return (say, passed, hasJumped, isOver) => {
                if (ignored) say(ignored);
                board.dwarves.forEach((d, i) => {
                    const { current } = d.states;
                    if (!CLIPS[current].includes(d.clip === IDLES[i] ? "" : d.clip)) say(`dwarf ${i} plays "${d.clip}" in the state "${current}"`);
                });
                const went = dragonAt && !hasJumped ? D.figure.position.distanceTo(dragonAt) : 0;
                // a frame that hurries can have the end of a walk and the start of what waited for it
                if (went > 0.002 && D.clip === clip && !["walk", "turn", "takeoff", "fly", "land"].includes(D.clip)) say(`the dragon slides over the board in its clip "${D.clip}"`);
                dragonAt = D.figure.position.clone();
                clip = D.clip;
                // what it does and what it looks like are one: its clip is as far as its act
                const { act, current } = D.states;
                if (clip !== clipOf(current)) say(`the dragon plays "${clip}" in the state "${current}"`);
                if (act) {
                    const { time, loop } = D.actions[clip];
                    const { duration } = D.actions[clip].getClip();
                    const off = Math.abs(time - (loop === LoopRepeat ? act.t % duration : Math.min(act.t, duration)));
                    // a loop may be a rounding error short of its start
                    if (off > 1e-6 && (loop !== LoopRepeat || duration - off > 1e-6)) say(`the dragon's "${clip}" is at ${time} and its act at ${act.t}`);
                }

                const now = board.dwarves.map((d) => ({ base: d.figure.position.clone(), body: at(d) }));
                board.dwarves.forEach((d, i) => {
                    if (!before || hasJumped || isOver || d.states.current === "fall") return;
                    const slid = now[i].base.distanceTo(before[i].base);
                    if (slid > 0.002 && lean(d.bones) > 0.6) say(`dwarf ${i} slides over the board, leaning ${lean(d.bones).toFixed(2)}`);
                    const far = now[i].body.distanceTo(before[i].body);
                    // 9 units a second: the fastest is the last bit of a leap
                    if (far > 0.03 + 9 * passed) say(`dwarf ${i} jumps ${far.toFixed(2)}`);
                });
                before = now;
            };
        },
        /** How the board stands once nothing plays. */
        standing({ dragon: D, dwarves }) {
            return {
                dragon: { at: D.figure.position.toArray(), wounds: D.wounds.value.toArray(), netted: D.net.visible, act: D.states.act && D.clip !== "fall" ? D.states.current : null, isDead: D.clip === "fall" },
                dwarves: dwarves.map((d) => ({ at: d.figure.position.toArray(), hurt: d.hurt.value, lies: lean(d.bones) > 0.7, isDead: d.states.current === "fall" })),
            };
        },
        /** How it should stand in state `st`. */
        expected: ({ dragon, dwarves, winner, pending, reason }) => ({
            dragon: { at: hexCentre(...dragon.pos).toArray(), wounds: dragon.w, netted: dragon.netted, act: winner === -1 ? ({ bite: "rear", fire: "inhale" }[pending?.k] ?? null) : null, isDead: winner === 1 && reason === null },
            dwarves: dwarves.map(({ pos, hp, alive }) => ({ at: hexCentre(...pos).toArray(), hurt: hurtOf(hp), lies: !alive, isDead: !alive })),
        }),
    },
    flat: {
        /** What a frame may not show, as on the 3D board. */
        watch(board) {
            let before = null;
            return (say, passed, hasJumped) => {
                const figures = [board.dragon, ...board.dwarves];
                figures.forEach(({ at, move, act }, i) => {
                    const who = i ? `dwarf ${i - 1}` : "the dragon";
                    if (move && act) say(`${who} slides over the board in its pose "${act.poses[0][0]}"`);
                    const was = before?.[i];
                    if (!was || !at || hasJumped || move || was.isMoving) return;
                    const far = Math.hypot(at.x - was.x, at.z - was.z);
                    // a frame that hurries can have a whole way in it
                    if (far > 0.03 + 12 * passed) say(`${who} jumps ${far.toFixed(2)}`);
                });
                before = figures.map(({ at, move }) => at && { ...at, isMoving: !!move });
            };
        },
        standing: ({ dragon: D, dwarves, netted }) => ({
            dragon: { at: [D.at.x, D.at.y, D.at.z], netted, pose: D.act?.poses[0][0] ?? null, isDead: D.down },
            dwarves: dwarves.map((d) => ({ at: [d.at.x, d.at.y, d.at.z], isDead: d.down })),
        }),
        expected: (st) => {
            const { dragon, dwarves, winner, pending, reason } = st;
            return {
                dragon: { at: hexCentre(...dragon.pos).toArray(), netted: figuresOf(st).dragon.netted, pose: winner === -1 ? ({ bite: "rear", fire: "inhale" }[pending?.k] ?? null) : null, isDead: winner === 1 && reason === null },
                dwarves: dwarves.map(({ pos, alive }) => ({ at: hexCentre(...pos).toArray(), isDead: !alive })),
            };
        },
    },
};

// What a press on a card means, as a state machine (robot3). A finger, a pen or the mouse can tap a
// card, turn the wheel, drag the card to its target, or be held still to read it: one of these per
// press. The machine follows every pointer that is down, wherever it went down, and knows no page:
// view/handPress.js brings it the pointers and does what it says.
//
//   idle      no pointer is down
//   pressed   one pointer is down on a card, and what it means is open. If it lifts now, it was a tap
//   turning   it went sideways: the wheel turns with it
//   dragging  it took the card along, and picks its target where it lifts
//   held      it stayed where it was: the card's details are open
//   spent     something is down that means nothing to the hand (any more): a press beside the cards, or
//             one that a second pointer, a menu or the game has ended
//
// A press leads from idle through one meaning at most, and back to idle once every pointer is up:
//
//   down       a pointer goes down, on a card (`press`) or beside them. A second one ends what the first did
//   move       a pointer moves
//   up         a pointer lifts
//   gone       a pointer is no more: the system took it for a gesture of its own, or it lifted unseen
//   hold       the time is over after which a finger that has not moved holds the card
//   menu       the player asks for a context menu
//   interrupt  the press must end, whatever it does: the card is gone or put back, or the window lost its focus
//   refuse     the card can't be dragged now
import { createMachine, guard, interpret, reduce, state, transition } from "robot3";
import { picks } from "./turn.js";

const TURN_AFTER = 8; // px a finger goes sideways before the wheel turns with it
const DRAG_AFTER = 12; // px before a press takes the card along: a click may slip a little
const HELD_WITHIN = 10; // px a finger may drift and still hold the card
const HOLD_MS = 450;

/**
 * What a pointer that went (dx, dy) from its press means: "turn" the wheel, "drag" the card, or
 * null while that is open. With `onlyUp` (a finger, or a hand that is a wheel) a drag must go
 * up; else it may go anywhere. `canTurn` and `canDrag` say what there is to do at all.
 */
export function meaningOf(dx, dy, { onlyUp, canTurn, canDrag }) {
    const isSideways = onlyUp && -dy <= Math.abs(dx);
    if (isSideways) return canTurn && Math.abs(dx) >= TURN_AFTER ? "turn" : null;
    return canDrag && (onlyUp ? -dy : Math.hypot(dx, dy)) >= DRAG_AFTER ? "drag" : null;
}

const NO_PRESS = {
    fingers: [], // the pointers that are down, { id, type }. Only "spent" can have more than one
    type: "", // of the pointer that went down last: "mouse", "touch" or "pen"
    press: null, // the press that began last: { card, onlyUp, canTurn, canDrag }
    from: [0, 0], // where it began
    at: [0, 0], // where its pointer is
    drift: 0, // the furthest it has been from there, in px
    isTap: true, // whether a click that comes now is a tap: not when it ends a press that meant something else
};

const isDown = (ctx, { id }) => ctx.fingers.some((finger) => finger.id === id);
const isLast = (ctx, ev) => ctx.fingers.length === 1 && isDown(ctx, ev);
const means = (meaning) => (ctx, { x, y }) => meaningOf(x - ctx.from[0], y - ctx.from[1], ctx.press) === meaning;

const land = (ctx, { id, pointer }) => ({ ...ctx, fingers: [...ctx.fingers, { id, type: pointer }], type: pointer });
const lift = reduce((ctx, { id }) => ({ ...ctx, fingers: ctx.fingers.filter((finger) => finger.id !== id) }));
const begin = reduce((ctx, ev) => ({ ...land(ctx, ev), press: ev.press, from: [ev.x, ev.y], at: [ev.x, ev.y], drift: 0, isTap: true }));
const follow = reduce((ctx, { x, y }) => ({ ...ctx, at: [x, y], drift: Math.max(ctx.drift, Math.hypot(x - ctx.from[0], y - ctx.from[1])) }));
// a finger that stays raises a menu by itself, sooner or later than the hold: the hold is what counts
const notByFinger = guard(({ type }) => type !== "touch");
const noTap = reduce((ctx) => ({ ...ctx, isTap: false }));

const ends = (...types) => types.map((type) => transition(type, "spent", noTap));
const menu = transition("menu", "spent", notByFinger, noTap);
const second = transition("down", "spent", reduce(land), noTap);
const gone = transition("gone", "idle", guard(isLast), lift, noTap);
const up = transition("up", "idle", guard(isLast), lift);

const machine = createMachine(
    "idle",
    {
        idle: state(transition("down", "pressed", guard((_, { press }) => !!press), begin), transition("down", "spent", reduce(land), reduce((ctx) => ({ ...ctx, isTap: true })))),
        pressed: state(
            up,
            gone,
            second,
            transition("move", "turning", guard(isDown), guard(means("turn")), follow, noTap),
            transition("move", "dragging", guard(isDown), guard(means("drag")), follow, noTap),
            transition("move", "pressed", guard(isDown), follow),
            transition("hold", "held", guard(({ drift }) => drift < HELD_WITHIN), noTap),
            menu,
            ...ends("interrupt"),
        ),
        turning: state(up, gone, second, transition("move", "turning", guard(isDown), follow), menu, ...ends("interrupt")),
        dragging: state(up, gone, second, transition("move", "dragging", guard(isDown), follow), menu, ...ends("interrupt", "refuse")),
        held: state(up, gone, second),
        spent: state(
            transition("down", "spent", reduce(land)),
            transition("up", "idle", guard(isLast), lift),
            transition("up", "spent", guard(isDown), lift),
            transition("gone", "idle", guard(isLast), lift),
            transition("gone", "spent", guard(isDown), lift),
        ),
    },
    () => NO_PRESS,
);

let service = interpret(machine, () => {});

/** The machine's state name, e.g. "idle". */
export function pressState() {
    return service.machine.current;
}
/** Whether the press can't become a tap any more: it means something else, or has gone too far for one. */
export const isPastTap = () => pressState() !== "pressed" || service.context.drift >= HELD_WITHIN;
/** The picked card while it is dragged to its target, or -1. A drag ends with its pick. */
export function draggedCard() {
    if (pressState() !== "dragging") return -1;
    const { card } = service.context.press;
    return picks().card === card ? card : -1;
}

/**
 * Starts to follow the pointers for a hand that has just come up. What a press means is told to `on`:
 *   turnStart()                the wheel turns from now on
 *   turnTo(dx)                 the finger is dx px from where it went down
 *   turnEnd(isThrown)          the wheel is let go; not thrown when something ended the press
 *   dragStart(card, pointer)   the card goes along with this pointer; returns whether it can be dragged at all
 *   dragTo(x, y)               the pointer is there now
 *   drop(x, y)                 the card was let go there
 *   dragCancel(card)           the drag ended without a drop
 *   hold(card)                 the card's details open
 * Returns the functions that take pointer events, and `stop`, which forgets everything without a word to `on`.
 */
export function followPresses(on) {
    let holding = 0;
    service = interpret(machine, () => {});

    function send(event) {
        const from = pressState();
        service.send(event);
        const to = pressState();
        const { press, type, fingers, from: start, at } = service.context;
        if (to !== from) {
            if (from === "pressed") clearTimeout(holding);
            if (from === "turning") on.turnEnd(event.type === "up");
            if (from === "dragging" && event.type === "up") on.drop(event.x, event.y);
            else if (from === "dragging" && event.type !== "refuse") on.dragCancel(press.card);

            if (to === "pressed" && type === "touch") holding = setTimeout(send, HOLD_MS, { type: "hold" });
            if (to === "held") on.hold(press.card);
            if (to === "turning") on.turnStart();
            if (to === "dragging" && !on.dragStart(press.card, fingers[0].id)) send({ type: "refuse" });
        }
        if (event.type !== "move") return;
        if (pressState() === "turning") on.turnTo(at[0] - start[0]);
        if (pressState() === "dragging") on.dragTo(...at);
    }
    const isKnown = (e) => isDown(service.context, { id: e.pointerId });
    const at = (type, e) => ({ type, id: e.pointerId, x: e.clientX, y: e.clientY });

    return {
        /**
         * A pointer went down anywhere; `press` is { card, onlyUp, canTurn, canDrag } when that was on a card.
         * Returns whether it only ended a drag, and must do nothing else.
         */
        down(e, press) {
            // the first pointer of its kind: any other one has lifted where the page could not see it
            if (e.isPrimary) for (const { id, type } of service.context.fingers) if (type === e.pointerType) send({ type: "gone", id });
            const endsDrag = pressState() === "dragging";
            send({ ...at("down", e), pointer: e.pointerType, press: e.isPrimary && e.button === 0 ? press : null });
            return endsDrag;
        },
        move(e) {
            if (!isKnown(e)) return;
            // it was let go where the page could not see it
            send(at(e.buttons ? "move" : "gone", e));
        },
        up: (e) => send(at("up", e)),
        gone: (e) => send(at("gone", e)),
        interrupt: () => send({ type: "interrupt" }),
        /**
         * The player asks for a menu. Returns "none" while a card or the wheel moves, where no menu may open, "details"
         * when it asks for the details of the card it is on, else "".
         */
        menu(e) {
            const before = pressState();
            send({ type: "menu" });
            if (before === "turning" || before === "dragging") return "none";
            // some browsers don't say where a menu comes from: then it is from the last pointer
            const isFinger = (e.pointerType || service.context.type) === "touch";
            return isFinger || before === "held" ? "" : "details";
        },
        /** Whether a click on a card is a tap, and not the end of a press that meant something else. A key press is one always. */
        isTap: (e) => e.detail === 0 || service.context.isTap,
        /** The card the pointer is on while its meaning is open, or -1. */
        pressedCard: () => (pressState() === "pressed" ? service.context.press.card : -1),
        stop() {
            clearTimeout(holding);
            service = interpret(machine, () => {});
        },
    };
}

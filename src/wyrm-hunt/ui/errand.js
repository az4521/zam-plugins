// One message to the room, as a state machine (robot3): a move, joining, dealing the cards, resigning or a
// new game. A try to send it can fail, so it is tried again a few times with the same content; the other
// devices ignore a second copy. It always comes to an end. The machine knows no room: what sends the
// message, and what follows, is given to it (see room-errand.js).
//
//   idle      nothing is on its way: it was not sent yet, or it is not needed any more
//   sending   a try is under way
//   waiting   a try has failed, and the next one comes in some seconds
//   done      the room has the message
//   failed    every try has failed. It can be sent anew
//
//   go        the message is to be sent; nothing happens while it is on its way or done
//   taken     the room has taken the try that is under way
//   refused   the try has failed
//   again     the time to wait is over
//   slow      the message has been on its way for a while
//   arrived   the message has come back from the room, whatever its tries say
//   drop      nobody needs the message any more
import { createMachine, guard, interpret, reduce, state, transition } from "robot3";

/** Seconds to wait before each new try. */
export const RETRY_AFTER = [1, 3, 8, 20, 30];
/** Seconds until a message that is still on its way counts as slow. */
const SLOW_AFTER = 2;

const hasTriesLeft = (ctx) => ctx.fails < ctx.retryAfter.length;
const begin = reduce((ctx, { content }) => ({ ...ctx, content, fails: 0, isSlow: false, eventId: null }));
const countFail = reduce((ctx) => ({ ...ctx, fails: ctx.fails + 1 }));

const go = transition("go", "sending", begin);
const arrived = transition("arrived", "done");
const drop = transition("drop", "idle");
const slow = (name) => transition("slow", name, reduce((ctx) => ({ ...ctx, isSlow: true })));

const machine = createMachine(
    "idle",
    {
        idle: state(go),
        sending: state(
            transition("taken", "done", reduce((ctx, { eventId }) => ({ ...ctx, eventId }))),
            transition("refused", "waiting", guard(hasTriesLeft), countFail),
            transition("refused", "failed", countFail),
            slow("sending"),
            arrived,
            drop,
        ),
        waiting: state(transition("again", "sending"), slow("waiting"), arrived, drop),
        done: state(),
        failed: state(go, arrived),
    },
    (ctx) => ctx,
);

/**
 * An errand with one message. Nothing is sent before go().
 *
 * @param {object} options
 * @param {(...args) => object} options.prepare makes the content, once per go(), from what go() was given
 * @param {(content: object) => Promise<string>} options.send one try; resolves with the event's id
 * @param {(eventId: string, content: object) => void} [options.onTaken] the room has taken the message
 * @param {() => void} [options.onFailed] every try has failed
 * @param {() => void} [options.onChange] anything about it has changed
 * @param {number[]} [options.retryAfter] seconds to wait before each new try
 */
export function createErrand({ prepare, send, onTaken = () => {}, onFailed = () => {}, onChange = () => {}, retryAfter = RETRY_AFTER }) {
    const service = interpret(machine, () => {}, { retryAfter, content: null, fails: 0, isSlow: false, eventId: null });
    const current = () => service.machine.current;
    const isRunning = () => current() === "sending" || current() === "waiting";
    let retryTimer = 0;
    let slowTimer = 0;
    let attempt = null; // the try under way; the answer to any other one comes too late
    let ending = null; // the promise of the state in which the running errand ends
    let resolveEnding;

    function post(event) {
        const { machine: before, context } = service;
        service.send(event);
        const from = before.current;
        const to = current();
        if (to === from && service.context === context) return;

        if (to !== from) {
            attempt = null;
            clearTimeout(retryTimer);
            if (event.type === "go") slowTimer = setTimeout(post, SLOW_AFTER * 1000, { type: "slow" });
            if (to === "sending") tryOnce();
            else if (to === "waiting") retryTimer = setTimeout(post, retryAfter[service.context.fails - 1] * 1000, { type: "again" });
            else end(event.type);
        }
        onChange();
    }
    async function tryOnce() {
        const mine = (attempt = {});
        let answer;
        try {
            answer = { type: "taken", eventId: await send(service.context.content) };
        } catch (_) {
            answer = { type: "refused" };
        }
        if (attempt === mine) post(answer);
    }
    function end(by) {
        clearTimeout(slowTimer);
        if (by === "taken") onTaken(service.context.eventId, service.context.content);
        if (by === "refused") onFailed();
        resolveEnding(current());
    }

    return {
        /** The machine's state name, e.g. "idle". */
        get state() {
            return current();
        },
        /** Whether the message is on its way, between its tries too. */
        get isRunning() {
            return isRunning();
        },
        /** What the player should know while it is on its way: "retrying" after a failed try, "slow" when it takes long, else null. */
        get trouble() {
            if (!isRunning()) return null;
            const { fails, isSlow } = service.context;
            return fails ? "retrying" : isSlow ? "slow" : null;
        },
        /** The id of the event the room took, or null. */
        get eventId() {
            return service.context.eventId;
        },
        /** Sends the message, unless it is on its way already. Resolves with the state in which that ends: "done", "failed", or "idle" when it was dropped. */
        go(...args) {
            if (current() === "idle" || current() === "failed") {
                ending = new Promise((resolve) => (resolveEnding = resolve));
                post({ type: "go", content: prepare(...args) });
            }
            return ending;
        },
        /** The room has the message: its event has come back. */
        arrived: () => post({ type: "arrived" }),
        /** Nobody needs the message any more. A try under way may still reach the room. */
        drop: () => post({ type: "drop" }),
    };
}

// Which game is open, as a state machine (robot3), and the record of everything that belongs to it.
//
//   lobby    no game is open, and the player waits for none
//   opening  the player waits for a game that is not here yet: the one from a message they tapped, or
//            one that is still being made. The screen stays as it is meanwhile, lobby or game
//   game     a game is open, and the player waits for no other
//
// The game the player waits for is a "wish" ({ gid }; the id is null until the room has given one). A
// game that arrives opens only for the wish it answers, so it never pulls the player out of what they
// have turned to since:
//
//   wait   the player asks for a game (wish); it replaces an older wish. The open game needs no waiting
//   open   a game opens (record). With a `wish`, only if the player still has that one
//   stop   the player gives up `wish`, or it can't come true
//   close  the player leaves the open game, and waits for nothing any more
//   gone   game `gid` was deleted: it closes if it is open, and nobody waits for it any more
//
// The open game's record is made when it opens and dropped when it closes. Whatever is still under way
// for a closed game (a timer, a fading notice) holds the old record, so it can't show in the next game.
import { createSignal } from "solid-js";
import { createMachine, guard, interpret, reduce, state, transition } from "robot3";

const isWish = (ctx, { wish }) => ctx.wish === wish;
const isWishGone = (ctx, { gid }) => ctx.wish.gid === gid;
const isOpenOne = (ctx, { gid }) => !!ctx.open && ctx.open.gid === gid;
const isGameOpen = (ctx) => !!ctx.open;
const nothing = reduce(() => ({ open: null, wish: null }));
const noWish = reduce((ctx) => ({ ...ctx, wish: null }));

const wait = transition("wait", "opening", reduce((ctx, { wish }) => ({ ...ctx, wish })));
const waitForOpen = transition("wait", "game", guard((ctx, { wish }) => isOpenOne(ctx, wish)), noWish);
const open = transition(
    "open",
    "game",
    guard((ctx, { wish }) => !wish || wish === ctx.wish),
    // a game that is open already goes on as it is
    reduce((ctx, { record }) => ({ open: isOpenOne(ctx, record) ? ctx.open : record, wish: null })),
);

const machine = createMachine(
    "lobby",
    {
        lobby: state(wait, open),
        opening: state(
            waitForOpen,
            wait,
            open,
            transition("stop", "game", guard(isWish), guard(isGameOpen), noWish),
            transition("stop", "lobby", guard(isWish), noWish),
            transition("close", "lobby", nothing),
            transition("gone", "game", guard(isWishGone), guard(isGameOpen), noWish),
            transition("gone", "lobby", guard(isWishGone), noWish),
            transition("gone", "opening", guard(isOpenOne), reduce((ctx) => ({ ...ctx, open: null }))),
        ),
        game: state(waitForOpen, wait, open, transition("close", "lobby", nothing), transition("gone", "lobby", guard(isOpenOne), nothing)),
    },
    () => ({ open: null, wish: null }),
);

const service = interpret(machine, () => {});

/** The machine's state name, e.g. "lobby". */
export function openState() {
    return service.machine.current;
}
/** The record of the open game (see gameRecord), or null when none is open. */
export function opened() {
    return service.context.open;
}
/** Whether game `gid` is the open one. */
export function isOpen(gid) {
    return !!opened() && opened().gid === gid;
}
/** The wish for a game that is not here yet, or null when the player waits for none. */
export function awaited() {
    return service.context.wish;
}
/** Sends an event to the machine. Returns whether it changed anything. */
export function openSend(event) {
    const before = service.context;
    service.send(event);
    return service.context !== before;
}

/** The player waits for game `gid` from now on, or for one that has no id yet. Returns the wish, to open the game with. */
export function waitFor(gid = null) {
    const wish = { gid };
    openSend({ type: "wait", wish });
    return wish;
}
/** The player no longer waits for the game of `wish`; nothing happens when they had turned to something else already. */
export function stopWaiting(wish) {
    openSend({ type: "stop", wish });
}

/** A value that redraws only what reads it: the pointer changes some of these too often to redraw everything. */
function live(value) {
    const [get, set] = createSignal(value);
    return { get, set };
}

/**
 * How far the lessons are in this game (see lessons.js): the ones that have begun, each with the number of the move
 * it began at (`n`) and the seconds it still has to stand there to be read (`unread`); the moments that had one; the one that shows; when
 * that was last looked at (`at`), and whether news of a slow message has stood in its place since (`isCovered`).
 */
export const lessonRecord = () => ({ begun: new Map(), told: new Set(), shown: null, at: 0, isCovered: false });

/** A sentence stands in the rail for so many seconds: on small screens the lesson can't be read then, so they don't count. */
export function coverLesson(seconds) {
    const { begun, shown } = opened().lessons;
    if (shown) begun.get(shown.lesson).unread += seconds;
}

/**
 * Everything that belongs to one open game and ends when it closes. What the player has picked lives in
 * the turn machine (turn.js).
 */
export function gameRecord(gid, seen = -1, since = null) {
    return {
        gid,
        seen, // the last move number stored as seen
        since, // the "Since you left" list shows moves after this number; null for none

        hover: -1, // key of the hex under the pointer or the keyboard's cursor, or -1
        handHover: -1, // the card the pointer is over in the hand, or -1

        armed: null, // the button that does its thing on a second tap: "resign", "delete" or null
        armTimer: 0,

        // how far the end of the game is (see ending.js): null while it goes on, "due" while the closing
        // scene plays, then "shown"
        result: null,

        lessons: lessonRecord(),
        sentence: live(null), // what the rail says for a few seconds (see say in view/store.js)
        band: live(null), // whose turn it now is, on a band across the board, { text, mine }
        detail: live(-1), // the card a long press opened in full, or -1
        cost: live(false), // whether the pointer is on something that costs an action (a playable card, the deck)
    };
}

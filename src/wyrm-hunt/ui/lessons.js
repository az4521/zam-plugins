// The first game teaches by playing: when a thing first matters, the rail says one extra sentence about it, a
// lesson. It asks for nothing and stops nothing.
//
// A lesson begins the first time its moment comes, and shows as long as the moment lasts: not while the player picks
// a target, for example, when the rail has other things to say. It is learned, and never comes again on this device,
// once it has stood there long enough to be read and the player has made a move, or once they have closed it. One
// moment has one lesson: when the player closes it, the next one waits for the next move, or for something else to do
// in this one, such as picking a target. A lesson that can wait comes with the second action of a turn (isMidTurn): at
// its start, the player looks at what the other side has done, and a phone's rail has one place for both.
//
// Where the rail has no room for both, a lesson takes the prompt's place. So it brings a `cue`: what to do now, which
// shows only there. The two have to fit beside the buttons of a small phone's rail (style/rail.css): about 100
// characters in the player's turn, 90 beside buttons, and 60 in an attack.
import { AREAS, DIRS, HAND_MAX, KIND_NAME, SIDE_DRAGON, SIDE_DWARVES, canFury, cardIds, defenceKind, hasDefence, rayDwarves } from "../rules.js";
import { tideOf } from "../board/tide.js";
import { attackName, sendingNote } from "../view/model.js";
import { refreshView } from "../view/store.js";
import { storeGet, storeSet } from "./dom.js";
import { lessonRecord, opened } from "./open-game.js";
import { readingTime } from "./reading.js";
import { games } from "./state.js";
import { picks, turnState } from "./turn.js";

const STORE_KEY = "wyrmhunt.lessons";

const DWARF_DECK_SIZE = cardIds(SIDE_DWARVES).length;

const isDragon = ({ slot }) => slot === SIDE_DRAGON;
/** The player's turn, with nothing picked. While the dragon is netted, its button to break free leaves room for the lesson about the net only. */
const isReady = (now) => now.state === "ready" && !(isDragon(now) && now.st.dragon.netted);
/** The first part of the dragon that is full of wounds and lost to it, by its number, or -1. The armour is none. */
const lostPart = ({ st }) => AREAS.findIndex(({ cap }, a) => a && st.dragon.w[a] >= cap);
const FIRE = 2;
const couldBurn = ({ st }) => st.dragon.w[FIRE] < AREAS[FIRE].cap && DIRS.some((_, dir) => rayDwarves(st, dir).length);
const isMidTurn = (now) => isReady(now) && now.st.actionsUsed === 1;
const holdsBlock = ({ st, slot }) => st.hands[slot].some((id) => hasDefence(id, slot));
/** Whether a draw makes the player discard. That shortens the dwarves' time, so it is no moment to say that a draw does not. */
const drawsTooMany = ({ st, slot }) => st.hands[slot].length + Math.min(2, st.decks[slot].length) > HAND_MAX;
const hasMouse = () => !window.matchMedia?.("(hover: none)").matches;

/**
 * The lessons, the most urgent first: `when` its moment is, from where the game stands ({ state, st, slot } and the
 * other picks of turn.js); what it says then (`cue` and `text`); and the `page` of the rules that says more.
 */
export const LESSONS = [
    {
        // while the hand is new, and before the first card of it is played
        id: "card-details",
        page: "Controls",
        when: (now) => now.state === "hands" || now.state === "placed" || isMidTurn(now),
        cue: ({ state }) => ({ hands: "Keep these cards, or swap them once.", placed: "Confirm, or tap a dwarf to lift him." })[state] ?? "",
        text: () => `${hasMouse() ? "Right-click" : "Hold a finger on"} a card to read it.`,
    },
    {
        id: "new-hand",
        page: "Your turn",
        when: ({ state, place, st, slot }) => state === "placing" && place.filter(Boolean).length === 1 && !st.redrawn[slot],
        cue: () => "Tap a glowing hex for the Warden.",
        text: () => "New hand swaps your cards once, for free.",
    },
    {
        id: "blocking",
        page: "Blocking",
        when: ({ state }) => state === "blocking",
        cue: ({ st }) => attackName(st),
        text: ({ slot }) => `Each Block spends a ${KIND_NAME[defenceKind(slot)]}, no action.`,
    },
    {
        id: "fire",
        page: "Dragon cards",
        when: ({ state, cands }) => state === "target" && cands[0].k === "fire",
        cue: () => "Tap a glowing line.",
        text: () => "Fire hits every dwarf in the line, near or far.",
    },
    {
        id: "line-of-fire",
        page: "Dragon cards",
        when: (now) => isMidTurn(now) && !isDragon(now) && couldBurn(now),
        text: () => "The dragon's fire goes along one straight line and hits every dwarf in it, near or far. Don't line up.",
    },
    {
        id: "goal",
        page: "Goal",
        // the dragon has one action only in its first turn
        when: (now) => (isDragon(now) ? isReady(now) : isMidTurn(now)),
        text: (now) => (isDragon(now) ? "Kill all three dwarves, or survive until their cards run out. The bar at the top shows how many are left." : "Kill the dragon before your cards run out. The bar at the top shows how many are left."),
    },
    {
        id: "armour",
        page: "Wounds",
        when: (now) => isMidTurn(now) && (isDragon(now) || now.st.dragon.w[0] > 0),
        text: (now) => (isDragon(now) ? "Wounds fill your armour first. Then the dwarves choose Flight, Fire or Move. You can't use a full part." : "Wounds fill the armour first. Then you choose Flight, Fire or Move. The dragon can't use a full part."),
    },
    {
        id: "net",
        page: "Dwarf cards",
        when: (now) => (isDragon(now) ? now.state === "ready" : isMidTurn(now)) && now.st.dragon.netted,
        cue: (now) => (isDragon(now) ? "Netted!" : ""),
        text: (now) => (isDragon(now) ? "No Move or Flight until you break free with both actions." : "A netted dragon can still attack. It needs a whole turn to break free."),
    },
    {
        id: "full-row",
        page: "Wounds",
        // the dwarves were told as they filled it
        when: (now) => isMidTurn(now) && isDragon(now) && lostPart(now) !== -1,
        text(now) {
            // a dragon that can't use Move may still fly
            const { name } = AREAS[lostPart(now)];
            return `${name} is full of wounds: you can't use ${name} for the rest of the game.`;
        },
    },
    {
        id: "hand-limit",
        page: "Your turn",
        // before that, the prompt says what a draw will cost
        when: ({ state }) => state === "discarding",
        cue: () => "Tap the cards to discard.",
        text: () => "You can hold no more than six.",
    },
    {
        id: "swipe",
        page: "Controls",
        // an upright phone shows a part of a full hand
        when: (now) => isMidTurn(now) && now.st.hands[now.slot].length > 4 && document.documentElement.dataset.shape === "tall",
        text: () => "Swipe your cards sideways to see them all.",
    },
    {
        id: "actions",
        page: "Your turn",
        // the dwarves have three with Fury
        when: (now) => isMidTurn(now) && now.st.actionsMax === 2,
        text: () => "The orbs at the bottom left are your two actions. Your turn ends by itself after the second.",
    },
    {
        id: "no-block",
        page: "Blocking",
        when: (now) => isMidTurn(now) && !holdsBlock(now) && now.st.decks[now.slot].length > 0,
        text: ({ slot }) => `You hold no ${KIND_NAME[defenceKind(slot)]}, so you can't block the next attack. A draw may bring you one.`,
    },
    {
        id: "timer",
        page: "Goal",
        when: (now) => isMidTurn(now) && now.st.decks[SIDE_DWARVES].length + now.st.hands[SIDE_DWARVES].length < DWARF_DECK_SIZE && !drawsTooMany(now),
        text: (now) => (isDragon(now) ? "The bar at the top is the dwarves' time. Cards they play, block with or discard shorten it." : "The bar at the top is your time. Cards you play, block with or discard shorten it. A draw does not."),
    },
    {
        id: "valley",
        page: "Goal",
        // by then it burns or clears for all to see
        when: (now) => isMidTurn(now) && Math.abs(tideOf(now.st).tide) > 0.4,
        text: () => "The valley shows who is ahead: it burns for the dragon, and the sun breaks through for the dwarves.",
    },
    {
        id: "fury",
        page: "Wounds",
        when: (now) => isMidTurn(now) && !isDragon(now) && canFury(now.st),
        text: () => "Fury, once in a game: the Warden takes a wound, and you get a third action in this turn.",
    },
];

const isKnown = (id) => LESSONS.some((lesson) => lesson.id === id);
/** The ids of the lessons this player has learned, on this device. */
const learned = new Set((storeGet(STORE_KEY) || "").split(",").filter(isKnown));
const store = () => storeSet(STORE_KEY, [...learned].join(","));

function learn(lesson, { begun }) {
    begun.delete(lesson);
    learned.add(lesson.id);
    store();
}

/** Brings the lessons of the open game up to date with it. Call it after every change to the game or to what is picked. */
export function syncLessons() {
    const record = opened()?.lessons;
    if (!record) return;
    const { begun, told, shown } = record;
    const now = { ...picks(), state: turnState() };
    const time = performance.now();
    if (shown && !record.isCovered) begun.get(shown.lesson).unread -= (time - record.at) / 1000;
    record.at = time;
    record.isCovered = !!sendingNote(games.get(opened().gid));
    for (const [lesson, progress] of begun) {
        if (progress.n === now.st?.n) continue;
        // a quick move came before the player could have read it
        if (progress.unread <= 0) learn(lesson, record);
        else progress.n = now.st?.n;
    }

    const isDue = (lesson) => !learned.has(lesson.id) && lesson.when(now);
    // each dwarf the player puts on the board makes a new one
    const moment = `${now.st?.n} ${now.state} ${now.place.filter(Boolean).length}`;
    let lesson = [...begun.keys()].find(isDue);
    if (!lesson && !told.has(moment)) lesson = LESSONS.find(isDue);
    if (!lesson) {
        record.shown = null;
        return;
    }
    const cue = lesson.cue?.(now) ?? "";
    const text = lesson.text(now);
    record.shown = { lesson, id: lesson.id, page: lesson.page, cue, text };
    told.add(moment);
    if (!begun.has(lesson)) begun.set(lesson, { n: now.st?.n, unread: readingTime(cue + text) });
}

/** The lesson that the rail shows now, { id, cue, text, page }, or null. */
export const shownLesson = () => opened()?.lessons.shown ?? null;

/** The player has closed the lesson that shows. */
export function closeLesson() {
    const { lessons } = opened();
    if (!lessons.shown) return;
    learn(lessons.shown.lesson, lessons);
    lessons.shown = null;
    syncLessons();
    refreshView();
}

/** The game has just told the player what the lesson `id` says. */
export function tookLesson(id) {
    learned.add(id);
    store();
    syncLessons();
}

/** Has every lesson come again at its moment. Returns whether one shows at once. */
export function repeatLessons() {
    learned.clear();
    store();
    opened().lessons = lessonRecord();
    syncLessons();
    refreshView();
    return !!shownLesson();
}

/** Has no lesson come any more but the one called `only`, if any. The scripts that look at one moment of a game call this. */
export function skipLessons(only) {
    for (const { id } of LESSONS) learned.add(id);
    learned.delete(only);
    opened().lessons = lessonRecord();
    syncLessons();
}

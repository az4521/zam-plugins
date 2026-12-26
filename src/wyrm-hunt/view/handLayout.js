// Where the cards of the hand sit. They lie on a shallow arc; on a tall screen, a
// hand that does not fit turns into a wheel that a sideways swipe turns. The layout runs once
// per change and only says where each card belongs; handMotion.js moves it there.
import { CARD_HEIGHT } from "../board/areas.js";
import { areasNow } from "../board/areas-page.js";
import { opened } from "../ui/open-game.js";
import { draggedCard } from "../ui/press.js";
import { RAISED_SIZE, WHEEL_STEP, arcPlaces, needsWheel, spacingOf } from "./handArc.js";
import { SETTLE_RATE, arriveFrom, followFinger, forget, holdStill, keepPace, layoutNextFrame, leaveHand, moveCard, placeOf, speedOf, takeOver } from "./handMotion.js";

// On a narrow screen a whole number of cards show in full (three on most phones), with a part
// of the next card fading out at each edge; `offset` is the index of the leftmost card in full
// view, `from` is where it was when a finger began to turn it (null while none does), and `home`
// is where it was before a dragged card turned to the middle. `asked` are the raised cards it has turned to.
export const wheel = { offset: 0, from: null, centred: -1, home: null, asked: "" };
const MARKED_LIFT = 0.03; // card widths a card rises that is marked: to be thrown away, to block, or as one with a use for the figure just tapped. More would cover a hex or the deck
const UNASKED_SINK = 0.13; // so the others sink below the ones with a use for that figure
const OPTIONS = 0.6; // how far the option squares reach above a picked card, in card widths

const isMarked = (card, ...names) => names.some((name) => card.classList.contains(name));
/** Whether the player has chosen a card: to play it, throw it away or block with it. */
const isTaken = (card) => isMarked(card, "sel", "discard", "spend");

const cardsOf = (hand) => Array.from(hand.querySelectorAll(":scope > .card"));

// The sizes the layout works from, read again only when the cards change or the window resizes (see
// measureHand). `deck` is the place of a card that lies on the deck, `middle` and `bottom` say where on
// the screen the hand stands when it is not lowered, and `reach` how far from its middle a card may lie (see reachOf).
const size = { card: 0, hand: 0, middle: 0, bottom: 0, screen: 0, reach: 0, isTall: false, deck: null };
let sunk = 0; // how far the hand is lowered, in px (see followSink)
let sunkFor = null; // the classes of the game and its rail that lowered it so

/** How far from the hand's middle its cards may reach: to the edges of a square screen. On the others there is room beside it. */
export const reachOf = (shape, screenWidth) => (shape === "square" ? screenWidth / 2 : Infinity);

/** Reads the sizes again. */
function measureHand() {
    size.screen = window.innerHeight;
    const { shape, cardWidth, areas } = areasNow(window.innerWidth, size.screen);
    size.card = cardWidth;
    size.hand = areas.hand.right - areas.hand.left;
    size.middle = (areas.hand.left + areas.hand.right) / 2;
    size.bottom = areas.hand.bottom;
    size.reach = reachOf(shape, window.innerWidth);
    size.isTall = shape === "tall";
    size.deck = deckPlace();
}

/** The place of a card that lies on the deck, as large as the deck is; without one, below the hand. Counted from where the hand stands when it is not lowered. */
function deckPlace() {
    const deck = document.querySelector(".deck");
    const height = size.card * CARD_HEIGHT;
    if (!deck || !deck.offsetWidth) return { x: 0, y: height * 1.2, turn: 0, size: 1, height: 0, flip: 1, show: 1 };
    const d = deck.getBoundingClientRect();
    const scale = d.width / size.card;
    // a card stands on the middle of its lower edge
    return { x: d.left + d.width / 2 - size.middle, y: d.top + d.height / 2 + (scale * height) / 2 - size.bottom, turn: 0.1, size: scale, height: 0, flip: 1, show: 1 };
}

/** The width of a card, in px. */
export const cardWidth = () => size.card;

/** Where the middle of a card's upper edge shows on the screen now, as [x, y]. */
export function cardTop(card) {
    const { x, y, turn, lean, size: scale } = placeOf(card);
    const height = size.card * CARD_HEIGHT * scale;
    // a card turns about the middle of its lower edge
    return [size.middle + x + Math.sin(turn + lean) * height, size.bottom + sunk + y - Math.cos(turn + lean) * height];
}

/**
 * While the player aims at the board, style/cards.css lowers the hand's box at once. The cards stay
 * where they are and then follow it on their springs, like any other move. Classes of the game and its
 * rail say when. Asking for the style makes the browser work it out at once, so that is done only
 * when they changed.
 */
function followSink(hand) {
    const game = hand.parentElement;
    const classes = `${game.className} ${game.querySelector(":scope > .rail")?.className}`;
    if (classes === sunkFor) return;
    sunkFor = classes;
    const now = parseFloat(getComputedStyle(hand).translate.split(" ")[1]) || 0;
    if (now === sunk) return;
    for (const card of held) holdStill(card, now - sunk);
    sunk = now;
}

/** Lays the hand out again after the window changed. */
export function resizeHand(hand) {
    sunkFor = null;
    followSink(hand);
    measureHand();
    layoutHand(hand, opened().handHover);
}

let held = []; // the cards of the hand at the last deal, as elements

/**
 * Brings the hand up to date after its cards may have changed. New ones come from the deck one
 * after another. The ones that are gone leave on the layer `leaving` (see leaveHand), each the
 * way `wayOut` names for its id.
 */
export function dealHand(hand, leaving, wayOut) {
    const cards = cardsOf(hand);
    const came = cards.filter((c) => !held.includes(c));
    const gone = held.filter((c) => !cards.includes(c));
    if (came.length || gone.length) held.forEach(keepPace);
    // cards that join a hand: drawn, or back from a move that did not count
    const isJoining = held.length > 0 && !gone.length;
    held = cards;
    // the layer of the leaving cards never sinks, so a card's place in the hand must count from where that is
    gone.forEach((card, i) => sendOff(card, leaving, wayOut(Number(card.dataset.id)), i));
    followSink(hand);
    if (came.length) {
        measureHand();
        came.forEach((card, i) => {
            // a move taken back: the card turns round on its way out
            const old = leaving.querySelector(`[data-gone="${card.dataset.id}"]`);
            if (old) {
                takeOver(card, old);
                holdStill(card, sunk);
            } else arriveFrom(card, { ...size.deck, y: size.deck.y - sunk }, i);
        });
        // the wheel turns to them, so the player sees what came
        if (isJoining && wheelMode(cards.length)) wheel.offset = Math.max(0, cards.indexOf(came.at(-1)) + 1 - wheelRange(size.hand, size.card, cards.length).visible);
    }
    // a card that left from under the pointer gets no pointerleave
    const { handHover } = opened();
    layoutHand(hand, gone.some((card) => Number(card.dataset.gone) === handHover) ? -1 : handHover);
}

/** Moves a card that left the hand to the layer `leaving` and sends it out. */
function sendOff(card, leaving, how, nth) {
    // nothing may find or press it as a card of the hand any more
    card.dataset.gone = card.dataset.id;
    delete card.dataset.id;
    card.querySelector(":scope > .choices")?.remove();
    card.classList.remove("raised", "dim", "unasked");
    card.classList.toggle("sel", how === "play");
    leaving.append(card);
    const w = size.card;
    const ways = {
        // towards the middle of the board, a little smaller as it goes away from the player
        play: { x: 0, y: -Math.min(size.screen * 0.42, w * CARD_HEIGHT * 1.7), turn: 0, size: 0.75, height: 1 },
        discard: { y: w * CARD_HEIGHT * 1.5 },
        deck: size.deck,
        fade: {},
    };
    holdStill(card, -sunk);
    leaveHand(card, how, ways[how], nth);
}

/** Forgets every card, on its way or not. */
export function clearHand(leaving) {
    for (const card of [...held, ...leaving.children]) forget(card);
    held = [];
    sunk = 0;
    sunkFor = null;
    followFinger(false);
    layoutNextFrame(null);
    Object.assign(wheel, { offset: 0, from: null, centred: -1, home: null, asked: "" });
}

/** Whether the hand should be a wheel: on a tall screen, when the cards do not fit side by side. */
function wheelMode(n) {
    return size.isTall && needsWheel(n, size.card, size.hand);
}

/** Whether a sideways swipe turns the hand. */
export const isWheel = (hand) => wheelMode(cardsOf(hand).length);

/**
 * How far a picked card rises, in card widths: by `lift` at its size `scale`, but with its options above it, it sinks
 * until they end where the hand does, off the board.
 */
const pickedLift = (card, lift, scale) => (card.querySelector(":scope > .choices") ? CARD_HEIGHT - (CARD_HEIGHT + OPTIONS) * scale : lift);

/** Lays the cards out on a shallow arc. The hovered card rises outward and nudges its neighbours aside. */
export function layoutHand(hand, hoverId) {
    opened().handHover = hoverId;
    const cards = cardsOf(hand);
    const n = cards.length;
    if (!n) return;
    const w = size.card;
    const spacing = spacingOf(n, w, size.hand, size.reach);
    // on small cards the texts then do without their seals (style/cards.css)
    hand.classList.toggle("crowded", !wheelMode(n) && spacing.step < w * 0.8);
    if (wheelMode(n)) return layoutWheel(cards, w, size.hand);
    wheel.offset = 0;
    const looks = cards.map((c) => {
        const isUp = Number(c.dataset.id) === hoverId || isMarked(c, "sel");
        return { isUp, isSpent: isMarked(c, "spend"), lift: w * (isMarked(c, "sel") ? pickedLift(c, 0.26, RAISED_SIZE) : isUp ? 0.22 : markedLift(c)) };
    });
    const places = arcPlaces(looks, w, spacing);
    cards.forEach((c, i) => {
        const { isUp, lift } = looks[i];
        c.classList.toggle("raised", isUp);
        moveCard(c, { ...places[i], height: heightOf(c, lift, w), flip: 0, show: 1 }, { order: i + 1, isRaised: isUp, isPicked: isMarked(c, "sel"), isTaken: isTaken(c) });
    });
}

/** How far a card rises for what it is marked with, or sinks, in card widths. */
const markedLift = (card) => (isMarked(card, "asked", "discard", "spend") ? MARKED_LIFT : isMarked(card, "unasked") ? -UNASKED_SINK : 0);

/** How high above the table a card with this lift is, from 0 to 1: one that sinks below its options is picked up all the same. */
const heightOf = (card, lift, w) => (lift < 0 && !isMarked(card, "sel") ? 0 : Math.min(1, Math.abs(lift) / (w * 0.2)));

/**
 * How many cards show in full (with room for the tilt of the outer ones), and the furthest
 * the wheel turns. A whole number, so the wheel always rests with a card in the middle.
 */
function wheelRange(handWidth, w, n) {
    const visible = Math.max(1, Math.floor((handWidth - w * 0.4) / (w * WHEEL_STEP)));
    return { visible, max: Math.max(0, n - visible) };
}

function layoutWheel(cards, w, handWidth) {
    const n = cards.length;
    const step = w * WHEEL_STEP;
    const { visible, max } = wheelRange(handWidth, w, n);
    centreSelected(cards, visible, max);
    showAsked(cards, visible, max);
    // the hand may have lost cards
    if (wheel.from === null && wheel.centred === -1) wheel.offset = Math.min(max, wheel.offset);
    // past either end the wheel gives a little, then springs back on release
    const offset = wheel.centred === -1 ? Math.min(max + 0.3, Math.max(-0.3, wheel.offset)) : wheel.offset;
    const centre = offset + (visible - 1) / 2;
    const radius = w * 5; // a tight arc: the cards turn away towards the edges, like on a wheel
    // a card fades as it turns past the edge of the hand: half out, it shows at about half
    // strength, so the player sees there are more cards; most of the way out, it is gone
    const showAt = (across) => {
        const x = radius * Math.asin(Math.min(1, Math.abs(across) / radius));
        const beyond = (x + w / 2 - handWidth / 2) / w;
        return Math.min(1, Math.max(0, 1.2 - beyond));
    };
    cards.forEach((c, i) => {
        const x = (i - centre) * step;
        const angle = x / radius;
        const lift = w * (isMarked(c, "sel") ? pickedLift(c, 0.2, 1) : markedLift(c));
        const isPicked = c.classList.contains("sel");
        c.classList.toggle("raised", isPicked);
        const across = radius * Math.sin(angle);
        const place = { x: across, y: radius * (1 - Math.cos(angle)) - lift, turn: angle, size: 1, height: heightOf(c, lift, w), flip: 0, show: showAt(across) };
        moveCard(c, place, { order: 20 - Math.round(Math.abs(x) / w), isRaised: isPicked, isPicked, isTaken: isTaken(c), showAt });
    });
}

/**
 * A newly picked card turns to the middle of the wheel, so its options stay on screen, and so
 * does the card a block would spend. When the card is put back, the wheel settles inside its
 * ends again, and after a drag that came to nothing it turns back to where it was.
 */
function centreSelected(cards, visible, max) {
    const index = cards.findIndex((c) => c.classList.contains("sel") || c.classList.contains("spend"));
    const id = index === -1 ? -1 : Number(cards[index].dataset.id);
    if (id === wheel.centred) return;
    const isPutBack = cards.some((c) => Number(c.dataset.id) === wheel.centred);
    wheel.centred = id;
    if (index !== -1) {
        wheel.home = id === draggedCard() ? wheel.offset : null;
        wheel.offset = index - (visible - 1) / 2;
        return;
    }
    const rest = isPutBack && wheel.home !== null ? wheel.home : wheel.offset;
    wheel.home = null;
    wheel.offset = Math.min(max, Math.max(0, Math.round(rest)));
}

/** The wheel turns once to the cards that have just been raised, as little as it takes to show the most of them. */
function showAsked(cards, visible, max) {
    const asked = cards.flatMap((c, i) => (c.classList.contains("asked") ? [i] : []));
    const key = asked.join();
    if (key === wheel.asked) return;
    wheel.asked = key;
    if (!asked.length) return;
    const shownAt = (offset) => asked.filter((i) => i >= offset && i < offset + visible).length;
    const now = Math.min(max, Math.max(0, Math.round(wheel.offset)));
    const stops = Array.from({ length: max + 1 }, (_, i) => i).sort((a, b) => shownAt(b) - shownAt(a) || Math.abs(a - now) - Math.abs(b - now));
    wheel.offset = stops[0];
}

/* ---- a finger that turns the wheel (see ui/press.js) ---- */

/** The wheel follows a finger from now on. */
export function takeWheel() {
    followFinger(true);
    wheel.from = wheel.offset;
    wheel.home = null;
}
/** The finger is `dx` px from where it began. The wheel is laid out once per frame, however many moves of the finger arrive in it. */
export function turnWheel(hand, dx) {
    wheel.offset = wheel.from - dx / (size.card * WHEEL_STEP);
    layoutNextFrame(() => layoutHand(hand, -1));
}
/** The finger is off the wheel: it settles on a whole card. When it `isThrown`, that is the one nearest to where its speed carries it. */
export function letGoOfWheel(hand, isThrown) {
    wheel.from = null;
    followFinger(false);
    const cards = cardsOf(hand);
    if (cards.length) {
        const { max } = wheelRange(size.hand, size.card, cards.length);
        const coast = isThrown ? speedOf(cards[Math.floor(cards.length / 2)]) / SETTLE_RATE / (size.card * WHEEL_STEP) : 0;
        wheel.offset = Math.min(max, Math.max(0, Math.round(wheel.offset - coast)));
    }
    layoutHand(hand, -1);
}

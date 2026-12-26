// How the cards move. Each card hangs on springs that pull it to the place the layout gives it
// (handLayout.js), so a new place takes over from wherever the card is, with the speed it has.
// One animation loop moves them all. It runs only while something moves, writes only transforms
// and opacities, and never reads the page: a moving hand costs no layout and no painting.

import { lessMotion } from "../motion.js";

/** The parts of a card's place: px from the middle of the hand's lower edge, radians, a scale, how high above the table (0 to 1), how far turned over (0: face up, 1: face down), and the opacity. */
const PARTS = ["x", "y", "turn", "size", "height", "flip", "show"];
/** How close to its goal a part counts as there, and how slow (per second) as still. */
const NEAR = { x: 0.1, y: 0.1, turn: 0.0005, size: 0.0005, height: 0.004, flip: 0.002, show: 0.004, lean: 0.0005 };
const SLOW = { x: 3, y: 3, turn: 0.01, size: 0.01, height: 0.05, flip: 0.05, show: 0.05, lean: 0.01 };

/** Springs: `rate` is how quickly they pull, `damping` below 1 lets them go past the goal once. */
const SETTLE = { rate: 17, damping: 0.72 };
const FLIGHT = { rate: 10.5, damping: 0.86 };
const FINGER = { rate: 80, damping: 1 };
const FADE = { rate: 26, damping: 1 };
const LEAN = { rate: 24, damping: 0.9 };

const MOST_LEAN = (6 * Math.PI) / 180;
const LEAN_SPEED = 1300; // px per second at which a card leans about three quarters of the most
const STAGGER = 0.084; // seconds between the cards of one draw or discard
const GRAVITY = 5200; // px per second²
const DISSOLVE_AFTER = 0.14; // seconds a played card rises before it fades
const LONGEST_FRAME = 0.04;

/** One card on its way: its place `now`, the speed of each part, the place it goes `to`. */
const poses = new Map(); // card element -> pose
let frame = 0;
let last = 0;
let step = 1 / 60;
let beforeFrame = null;
let isCalm = false; // for less motion: no lean, no overshoot, no stagger
let followsFinger = false;
let onStep = null;
let followed = null; // the card someone follows, and what to call as it moves (see followCard)

/** The rate a card settles with: thrown at speed v, it comes to rest about v / rate further on. */
export const SETTLE_RATE = SETTLE.rate;

/**
 * Calls `callback(step, speed)` whenever a card does something: "draw", "pick", "putBack",
 * "play" or "discard", as it sets off, with its speed on the way in px per second.
 */
export function onCardStep(callback) {
    onStep = callback;
}

/** Tells the step a card takes now. A card that stands still is as fast as its spring will make it. */
function tell(pose, step) {
    const { now, speed, to } = pose;
    const ahead = (Math.hypot(to.x - now.x, to.y - now.y) * (pose.isFlying ? FLIGHT : SETTLE).rate) / Math.E;
    onStep?.(step, Math.max(Math.hypot(speed.x, speed.y), ahead));
}

/** Moves the part `key` of a card along its spring for `dt` seconds. The exact solution, so it holds for frames of any length. */
export function pull(now, speed, key, goal, { rate, damping }, dt) {
    const away = now[key] - goal;
    const v = speed[key];
    if (damping >= 1) {
        const fade = Math.exp(-rate * dt);
        const push = v + rate * away;
        now[key] = goal + (away + push * dt) * fade;
        speed[key] = (v - rate * push * dt) * fade;
        return;
    }
    const swing = rate * Math.sqrt(1 - damping * damping);
    const fade = Math.exp(-damping * rate * dt);
    const cos = Math.cos(swing * dt);
    const sin = Math.sin(swing * dt);
    now[key] = goal + fade * (away * cos + ((v + damping * rate * away) / swing) * sin);
    speed[key] = fade * (v * cos - ((damping * rate * v + rate * rate * away) / swing) * sin);
}

/** Whether a part has arrived; if so it stands exactly on its goal. */
function rests(now, speed, key, goal) {
    if (Math.abs(now[key] - goal) > NEAR[key] || Math.abs(speed[key]) > SLOW[key]) return false;
    now[key] = goal;
    speed[key] = 0;
    return true;
}

function poseOf(card, place) {
    let pose = poses.get(card);
    if (!pose) {
        pose = {
            now: { ...place, lean: 0 },
            speed: { x: 0, y: 0, turn: 0, size: 0, height: 0, flip: 0, show: 0, lean: 0 },
            to: { ...place },
            wait: 0,
            next: null, // the step to tell once the wait is over
            isFlying: false, // on its way from the deck, or making room for one that is
            isPicked: false,
            isTaken: false, // picked, or chosen to be thrown away or to block
            order: 0,
            isRaised: false,
            showAt: null,
            leaving: null, // how it leaves the hand (see leaveHand)
            age: 0,
            near: card.querySelector(":scope > .near"),
            far: card.querySelector(":scope > .far"),
            written: { isCovered: false, card: {}, near: {}, far: {} },
        };
        poses.set(card, pose);
    }
    return pose;
}

/**
 * Sends a card to `place`, in the hand's stacking order `order`. A raised card (hovered or
 * picked) lies over the others, and one just picked gives a little under the finger. `isTaken`
 * says that the player has chosen it, for whatever purpose. With `showAt`, the card's opacity follows from where it is on its way: `showAt(x)`.
 */
export function moveCard(card, place, { order, isRaised, isPicked, isTaken, showAt = null }) {
    const pose = poseOf(card, place);
    let isNew = pose.order !== order || pose.isRaised !== isRaised;
    for (const key of PARTS) if (pose.to[key] !== place[key]) isNew = true;
    if (isPicked && !pose.isPicked) {
        if (!calm()) pose.speed.size -= 1.5;
        isNew = true;
    }
    Object.assign(pose.to, place);
    Object.assign(pose, { order, isRaised, isPicked, showAt });
    // the player has taken it up or chosen it: it comes at once
    if (isRaised || (isTaken && !pose.isTaken)) {
        begin(pose);
        pose.isFlying = false;
    }
    if (isTaken !== pose.isTaken) {
        pose.isTaken = isTaken;
        tell(pose, isTaken ? "pick" : "putBack");
    }
    if (isNew || !pose.written.card.transform) {
        write(card, pose);
        wake();
    }
}

/** Starts a new card at the deck, as the `nth` of its draw. */
export function arriveFrom(card, deck, nth) {
    const pose = poseOf(card, deck);
    pose.isFlying = true;
    pose.next = "draw";
    pose.wait = calm() ? 0 : nth * STAGGER;
    // it is thrown up a little, so it comes in on a shallow curve
    if (!isCalm) pose.speed.y = -900;
    // unseen until its turn
    pose.now.show = 0;
    write(card, pose);
    wake();
}

/** The hand's other cards move at the pace of the ones that come and go: a gap closes only as the card leaves it. */
export function keepPace(card) {
    const pose = poses.get(card);
    if (pose) pose.isFlying = true;
}

/** The wait is over: the card sets off. */
function begin(pose) {
    pose.wait = 0;
    if (!pose.next) return;
    if (pose.next === "draw") pose.now.show = 1;
    tell(pose, pose.next);
    pose.next = null;
}

/**
 * Takes a card out of the hand, as the `nth` that leaves now. `how` is "play" (up to the board,
 * where it dissolves), "discard" (it drops off the screen), "deck" or "fade"; `place` is where it goes.
 */
export function leaveHand(card, how, place, nth) {
    const pose = poses.get(card);
    if (!pose) return card.remove();
    pose.leaving = how;
    pose.wait = calm() ? 0 : nth * STAGGER;
    pose.next = { play: "play", discard: "discard", deck: "putBack" }[how] || null;
    pose.age = 0;
    pose.isFlying = true;
    Object.assign(pose.to, pose.now, place);
    if (how === "discard" && !isCalm) pose.speed.turn = nth % 2 ? 0.35 : -0.35;
    write(card, pose);
    wake();
}

/** A card that comes back into the hand while it is still leaving goes on from where it is. */
export function takeOver(card, leaving) {
    const old = poses.get(leaving);
    const pose = poseOf(card, old.now);
    Object.assign(pose.now, old.now);
    Object.assign(pose.speed, old.speed);
    write(card, pose);
    forget(leaving);
}

/** Keeps a card where it is on the screen after the hand itself moved down by `down` px; from there it follows. */
export function holdStill(card, down) {
    const pose = poses.get(card);
    if (!pose) return;
    pose.now.y -= down;
    write(card, pose);
    wake();
}

/** Stops moving a card and drops it from the page if it was leaving. */
export function forget(card) {
    if (poses.get(card)?.leaving) card.remove();
    poses.delete(card);
}

/** The cards follow the finger directly from now on, or settle again. */
export function followFinger(on) {
    followsFinger = on;
}

/** Calls `onMove()` whenever `card` has moved, until another card or null is followed. */
export function followCard(card, onMove) {
    followed = card && { card, onMove };
}

/** Where a card is now, on its way or not: see PARTS, and `lean`, by which it is turned too. */
export const placeOf = (card) => poses.get(card).now;

/** How fast a card moves sideways, in px per second. */
export const speedOf = (card) => poses.get(card)?.speed.x || 0;

/** Calls `layout` once, right before the next frame moves the cards; null takes back one that waits. */
export function layoutNextFrame(layout) {
    beforeFrame = layout;
    wake();
}

const calm = () => (isCalm = lessMotion());

function wake() {
    if (frame) return;
    calm();
    last = 0;
    frame = requestAnimationFrame(tick);
}

function tick(time) {
    // one late frame must not make the cards jump: a step grows by a third at most. When all
    // frames are slow it catches up within a few
    step = Math.min(last ? (time - last) / 1000 : 1 / 60, step * 1.3, LONGEST_FRAME);
    step = Math.max(step, 0.001);
    last = time;
    if (beforeFrame) {
        const layout = beforeFrame;
        beforeFrame = null;
        layout();
    }
    // only now: the layout must not start the clock again
    frame = 0;
    let isMoving = false;
    for (const [card, pose] of poses) if (advance(card, pose, step)) isMoving = true;
    if (isMoving && !frame) frame = requestAnimationFrame(tick);
}

/** Moves a card for `dt` seconds; returns whether it is still on its way. */
function advance(card, pose, dt) {
    if (pose.wait > 0) {
        pose.wait -= dt;
        if (pose.wait > 0) return true;
    }
    begin(pose);
    const { now, speed, to } = pose;
    if (pose.leaving) {
        pose.age += dt;
        if (!keepLeaving(pose, dt)) {
            forget(card);
            return false;
        }
    }
    const spring = followsFinger && !pose.leaving ? FINGER : pose.isFlying ? FLIGHT : SETTLE;
    const soft = isCalm && spring.damping < 1 ? { rate: spring.rate, damping: 1 } : spring;
    const falls = pose.leaving === "discard";
    let isMoving = !!pose.leaving;
    for (const key of PARTS) {
        if (key === "show" && pose.showAt && !pose.leaving) {
            now.show = pose.showAt(now.x);
            continue;
        }
        if ((falls && (key === "y" || key === "turn")) || rests(now, speed, key, to[key])) continue;
        const before = now[key] - to[key];
        pull(now, speed, key, to[key], key === "show" || key === "height" ? FADE : soft, dt);
        // even a card that was thrown stops at its goal
        if (isCalm && before * (now[key] - to[key]) <= 0) {
            now[key] = to[key];
            speed[key] = 0;
        }
        isMoving = true;
    }
    // the card leans back against its movement; at rest it stands straight
    const lean = isCalm ? 0 : -MOST_LEAN * Math.tanh(speed.x / LEAN_SPEED);
    if (!rests(now, speed, "lean", lean)) {
        pull(now, speed, "lean", lean, LEAN, dt);
        now.lean = Math.min(MOST_LEAN, Math.max(-MOST_LEAN, now.lean));
        isMoving = true;
    }
    if (pose.isFlying && !pose.leaving && Math.hypot(now.x - to.x, now.y - to.y) < 12) pose.isFlying = false;
    write(card, pose);
    return isMoving;
}

/** The part of leaving that is no spring: falling, and fading at the end of the way. Returns false once the card is gone. */
function keepLeaving(pose, dt) {
    const { now, speed, to } = pose;
    if (pose.leaving === "discard") {
        speed.y += GRAVITY * dt;
        now.y += speed.y * dt;
        now.turn += speed.turn * dt;
        return now.y < to.y;
    }
    if (pose.leaving === "play" && pose.age > DISSOLVE_AFTER) to.show = 0;
    if (pose.leaving === "deck") return Math.hypot(now.x - to.x, now.y - to.y) > 6;
    if (pose.leaving === "fade") to.show = 0;
    return now.show > 0.01;
}

/** Sets a style, only when it changes: every write makes the browser look at the element again. `written` holds the values set so far. */
function set(style, written, name, value) {
    if (written[name] === value) return;
    written[name] = value;
    style[name] = value;
}

/** Writes a card's place and its shadows to the page. */
function write(card, pose) {
    const { now, written, near, far } = pose;
    const isCovered = now.flip > 0.5;
    // the back is drawn on the same side as the face, so past the edge the card turns on from the other side
    const flip = now.flip ? ` perspective(900px) rotateY(${(Math.PI * (isCovered ? now.flip - 1 : now.flip)).toFixed(4)}rad)` : "";
    set(card.style, written.card, "transform", `translate(${now.x.toFixed(2)}px, ${now.y.toFixed(2)}px) rotate(${(now.turn + now.lean).toFixed(4)}rad)${flip} scale(${now.size.toFixed(4)})`);
    if (written.isCovered !== isCovered) card.classList.toggle("covered", (written.isCovered = isCovered));
    set(card.style, written.card, "opacity", String(Math.round(Math.min(1, Math.max(0, now.show)) * 100) / 100));
    // a card on its way down stays over the ones it was raised above until it has nearly landed
    set(card.style, written.card, "zIndex", String(pose.isRaised ? 50 : now.height > 0.3 && !pose.leaving ? 40 : pose.order));
    // close to the table the shadow is tight and dark, higher up it is wide and soft
    const height = Math.min(1, Math.max(0, now.height));
    set(near.style, written.near, "opacity", (1 - 0.75 * height).toFixed(2));
    set(far.style, written.far, "opacity", height.toFixed(2));
    set(far.style, written.far, "transform", `translateY(${(height * 1.3).toFixed(2)}em) scale(${(1 + height * 0.05).toFixed(3)})`);
    if (followed?.card === card) followed.onMove();
}

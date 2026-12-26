// The press on a card: what one pointer means, and that nothing is left over once it is up.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyAct, initialState, playOptions, rng, sha256 } from "../rules.js";
import { draggedCard, followPresses, isPastTap, meaningOf, pressState } from "./press.js";
import { game } from "./turn-fixture.js";
import { picks, syncTurn, turnSend } from "./turn.js";

const WHEEL = { card: 7, onlyUp: true, canTurn: true, canDrag: true };
const FAN = { card: 7, onlyUp: false, canTurn: false, canDrag: true };

describe("what a press means", () => {
    it("takes a finger that goes up for a drag and one that goes sideways for a turn of the wheel", () => {
        expect(meaningOf(3, -20, WHEEL)).toBe("drag");
        expect(meaningOf(-20, -5, WHEEL)).toBe("turn");
        expect(meaningOf(20, -19, WHEEL)).toBe("turn");
        expect(meaningOf(0, 40, WHEEL)).toBe(null);
        expect(meaningOf(4, -6, WHEEL)).toBe(null);
    });

    it("lets a mouse drag any way, but not for the slip of a click", () => {
        expect(meaningOf(30, 5, FAN)).toBe("drag");
        expect(meaningOf(0, 30, FAN)).toBe("drag");
        expect(meaningOf(5, -6, FAN)).toBe(null);
    });

    it("means nothing the hand can't do", () => {
        expect(meaningOf(3, -20, { ...WHEEL, canDrag: false })).toBe(null);
        expect(meaningOf(30, 5, { ...FAN, canDrag: false })).toBe(null);
        expect(meaningOf(-20, -5, { ...WHEEL, canTurn: false })).toBe(null);
    });
});

let heard;
let press;
/** Follows the pointers and notes in `heard` what they mean. */
function follow(canDrag = true) {
    heard = [];
    const hear = (name) => (...args) => void heard.push([name, ...args]);
    const on = Object.fromEntries(["turnStart", "turnTo", "turnEnd", "dragTo", "drop", "dragCancel", "hold"].map((name) => [name, hear(name)]));
    press = followPresses({ ...on, dragStart: (...args) => (heard.push(["dragStart", ...args]), canDrag) });
}
const finger = (clientX, clientY, more) => ({ pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, buttons: 1, clientX, clientY, ...more });
const mouse = (clientX, clientY, more) => finger(clientX, clientY, { pointerType: "mouse", ...more });
const second = (clientX, clientY, more) => finger(clientX, clientY, { pointerId: 2, isPrimary: false, ...more });
const MOUSE_MENU = { pointerType: "mouse" };
const FINGER_MENU = { pointerType: "touch" };
const isTap = () => press.isTap({ detail: 1 });

beforeEach(() => {
    vi.useFakeTimers();
    follow();
});
afterEach(() => {
    press.stop();
    vi.useRealTimers();
});

describe("a finger on the wheel", () => {
    it("is off it when the system takes the finger away (P1)", () => {
        press.down(finger(100, 500), WHEEL);
        press.move(finger(130, 500));
        press.gone(finger(130, 500));
        expect(heard).toEqual([["turnStart"], ["turnTo", 30], ["turnEnd", false]]);
        expect(pressState()).toBe("idle");

        heard = [];
        // the next one, on the board
        press.down(finger(300, 200, { pointerId: 2 }), null);
        press.move(finger(360, 200, { pointerId: 2 }));
        press.up(finger(360, 200, { pointerId: 2 }));
        expect(heard).toEqual([]);
        expect(pressState()).toBe("idle");
    });

    it("does not also open the card's details when it slips and stays there (P2)", () => {
        for (const slip of [8, 9, 10]) {
            press.down(finger(100, 500), WHEEL);
            press.move(finger(100 + slip, 500));
            vi.advanceTimersByTime(2000);
            expect(heard).toEqual([["turnStart"], ["turnTo", slip]]);
            press.up(finger(100 + slip, 500));
            expect(isTap()).toBe(false);
            heard = [];
        }
    });

    it("throws the wheel when it lifts, and never drags a card after it turned", () => {
        press.down(finger(100, 500), WHEEL);
        press.move(finger(120, 500));
        press.move(finger(120, 300));
        press.up(finger(120, 300));
        expect(heard).toEqual([["turnStart"], ["turnTo", 20], ["turnTo", 20], ["turnEnd", true]]);
        expect(isTap()).toBe(false);
    });

    it("leaves it to nobody when a second one comes", () => {
        press.down(finger(100, 500), WHEEL);
        press.move(finger(130, 500));
        expect(press.down(second(200, 500), WHEEL)).toBe(false);
        press.move(second(260, 500));
        press.move(finger(160, 500));
        expect(heard).toEqual([["turnStart"], ["turnTo", 30], ["turnEnd", false]]);
        press.up(finger(160, 500));
        expect(pressState()).toBe("spent");
        press.up(second(260, 500));
        expect(pressState()).toBe("idle");
    });
});

describe("a finger that stays", () => {
    it("opens the card's details, and means nothing more until it lifts", () => {
        press.down(finger(100, 500), WHEEL);
        press.move(finger(106, 494));
        vi.advanceTimersByTime(449);
        expect(heard).toEqual([]);
        vi.advanceTimersByTime(1);
        press.move(finger(100, 300));
        press.move(finger(200, 500));
        press.up(finger(200, 500));
        expect(heard).toEqual([["hold", 7]]);
        expect(isTap()).toBe(false);
    });

    it("does not after it has moved, lifted, or lost its card", () => {
        press.down(finger(100, 500), { ...WHEEL, canDrag: false });
        press.move(finger(100, 489));
        press.move(finger(100, 500));
        vi.advanceTimersByTime(2000);
        press.up(finger(100, 500));
        expect(isTap()).toBe(true);

        press.down(finger(100, 500), WHEEL);
        press.up(finger(100, 500));
        vi.advanceTimersByTime(2000);

        press.down(finger(100, 500), WHEEL);
        expect(press.pressedCard()).toBe(7);
        press.interrupt();
        vi.advanceTimersByTime(2000);
        expect(heard).toEqual([]);
    });

    it("is for fingers: a mouse button that is held is still a click", () => {
        press.down(mouse(100, 500), FAN);
        vi.advanceTimersByTime(2000);
        press.up(mouse(100, 500));
        expect(heard).toEqual([]);
        expect(isTap()).toBe(true);
    });
});

describe("dragging a card", () => {
    it("begins with a finger that goes up, and drops where it lifts", () => {
        press.down(finger(100, 500), WHEEL);
        press.move(finger(101, 495));
        press.move(finger(105, 400));
        press.move(finger(300, 400));
        press.up(finger(310, 390));
        expect(heard).toEqual([["dragStart", 7, 1], ["dragTo", 105, 400], ["dragTo", 300, 400], ["drop", 310, 390]]);
        expect(isTap()).toBe(false);
        expect(press.isTap({ detail: 0 })).toBe(true); // the keyboard
    });

    it("may begin after a way to the side when there is no wheel to turn", () => {
        press.down(finger(100, 500), { ...WHEEL, canTurn: false });
        press.move(finger(140, 495));
        press.move(finger(150, 420));
        expect(heard).toEqual([["dragStart", 7, 1], ["dragTo", 150, 420]]);
    });

    it("leaves a tap alone", () => {
        press.down(finger(100, 500), WHEEL);
        press.move(finger(103, 497));
        press.up(finger(103, 497));
        expect(heard).toEqual([]);
        expect(isTap()).toBe(true);
    });

    it("ends without a drop when something interrupts it, until the next press", () => {
        press.down(finger(100, 500), WHEEL);
        press.move(finger(100, 400));
        heard = [];
        press.interrupt();
        press.interrupt();
        press.move(finger(100, 300));
        press.up(finger(100, 300));
        expect(heard).toEqual([["dragCancel", 7]]);
        expect(isTap()).toBe(false);

        press.down(finger(100, 500), WHEEL);
        expect(isTap()).toBe(true);
    });

    it("ends when a second pointer goes down, which does nothing else", () => {
        press.down(finger(100, 500), WHEEL);
        press.move(finger(100, 400));
        expect(press.down(second(200, 200), null)).toBe(true);
        expect(heard.at(-1)).toEqual(["dragCancel", 7]);
        expect(isTap()).toBe(false);
    });

    it("does not begin once a second finger touched the screen, or with one that came second", () => {
        press.down(finger(100, 500), WHEEL);
        expect(press.down(second(200, 200), null)).toBe(false);
        press.move(finger(100, 300));
        press.up(finger(100, 300));
        press.up(second(200, 200));

        press.down(finger(200, 200), null);
        press.down(second(100, 500), WHEEL);
        press.move(second(100, 300));
        expect(heard).toEqual([]);
        expect(pressState()).toBe("spent");
    });

    it("hears only the first button, and only the pointer that pressed", () => {
        press.down(mouse(100, 500, { button: 2, buttons: 2 }), FAN);
        press.move(mouse(100, 300, { buttons: 2 }));
        press.up(mouse(100, 300));
        press.down(mouse(100, 500), FAN);
        press.move(finger(100, 300, { pointerId: 2 }));
        press.up(finger(100, 300, { pointerId: 2 }));
        expect(heard).toEqual([]);
        expect(pressState()).toBe("pressed");
    });

    it("drops nothing when the card can't be played, or was let go out of sight", () => {
        follow(false);
        press.down(finger(100, 500), WHEEL);
        press.move(finger(100, 400));
        press.up(finger(100, 300));
        expect(heard).toEqual([["dragStart", 7, 1]]);
        expect(isTap()).toBe(false);

        for (const lost of [() => press.move(mouse(100, 300, { buttons: 0 })), () => press.gone(mouse(100, 300)), () => press.down(mouse(100, 300), null)]) {
            follow();
            press.down(mouse(100, 500), FAN);
            press.move(mouse(100, 400));
            lost();
            press.up(mouse(100, 300));
            expect(heard).toEqual([["dragStart", 7, 1], ["dragTo", 100, 400], ["dragCancel", 7]]);
            expect(pressState()).toBe("idle");
        }
    });
});

describe("a finger that the browser may take for a tap", () => {
    it("is one until it has gone further than a tap does, or its press means something else", () => {
        follow();
        press.down(finger(100, 500), WHEEL);
        press.move(finger(103, 505));
        expect(isPastTap()).toBe(false);
        // down the screen means nothing, but a tap it is no more
        press.move(finger(100, 515));
        expect([pressState(), isPastTap()]).toEqual(["pressed", true]);
        press.up(finger(100, 515));

        press.down(finger(100, 500), WHEEL);
        expect(isPastTap()).toBe(false);
        press.move(finger(109, 500));
        expect([pressState(), isPastTap()]).toEqual(["turning", true]);
    });
});

describe("asking for a menu", () => {
    it("opens the details of a card under the mouse, pressed or not", () => {
        expect(press.menu(MOUSE_MENU)).toBe("details");
        press.down(mouse(100, 500, { button: 2, buttons: 2 }), FAN);
        expect(press.menu(MOUSE_MENU)).toBe("details");
        press.up(mouse(100, 500));

        press.down(mouse(100, 500), FAN);
        expect(press.menu(MOUSE_MENU)).toBe("details");
        press.move(mouse(100, 300));
        expect(heard).toEqual([]);
    });

    it("only ends a drag or a turn of the wheel", () => {
        press.down(mouse(100, 500), FAN);
        press.move(mouse(100, 300));
        expect(press.menu(MOUSE_MENU)).toBe("none");
        expect(heard.at(-1)).toEqual(["dragCancel", 7]);
        press.up(mouse(100, 300));

        press.down(mouse(100, 500), WHEEL);
        press.move(mouse(130, 500));
        expect(press.menu(MOUSE_MENU)).toBe("none");
        expect(heard.at(-1)).toEqual(["turnEnd", false]);
        expect(pressState()).toBe("spent");
    });

    it("is left to the hold when a held finger raises it", () => {
        press.down(finger(100, 500), WHEEL);
        expect(press.menu(FINGER_MENU)).toBe("");
        vi.advanceTimersByTime(450);
        expect(press.menu(FINGER_MENU)).toBe("");
        press.up(finger(100, 500));
        // some browsers don't say what raised it
        expect(press.menu({})).toBe("");
        expect(heard).toEqual([["hold", 7]]);
        // the menu key, after a finger
        expect(press.menu(MOUSE_MENU)).toBe("details");
    });

    it("does not end what a finger does that slipped a little and rests", () => {
        for (const [x, y, state] of [[109, 500, "turning"], [100, 487, "dragging"]]) {
            press.down(finger(100, 500), WHEEL);
            press.move(finger(x, y));
            expect(press.menu(FINGER_MENU)).toBe("none");
            expect(pressState()).toBe(state);
            press.up(finger(x, y));
        }
    });
});

describe("the dragged card", () => {
    it("is the picked one, until it lifts or its pick is gone", () => {
        const st = applyAct(applyAct(initialState(sha256("press")), { t: "keep" }), { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] });
        const card = st.hands[st.turn].find((id) => playOptions(st, st.turn, id).length);
        const drag = () => {
            press.down(finger(100, 500), { ...WHEEL, card });
            press.move(finger(100, 400));
        };
        syncTurn(game(st), st.turn);
        drag();
        expect(draggedCard()).toBe(-1);
        turnSend({ type: "card", id: card });
        expect([picks().card, draggedCard()]).toEqual([card, card]);
        turnSend("cancel");
        expect(draggedCard()).toBe(-1);

        turnSend({ type: "card", id: card });
        press.up(finger(100, 400));
        expect(draggedCard()).toBe(-1);
    });
});

describe("random fingers", () => {
    const STATES = ["idle", "pressed", "turning", "dragging", "held", "spent"];

    // two pointers go down, wander, lift, vanish and lift unseen in any order, with holds, menus and
    // redraws in between. `down` follows by hand which are down
    it("mean one thing per press, and nothing once all are up", () => {
        const random = rng(sha256("fingers").slice(0, 32));
        const oneOf = (list) => list[random() % list.length];
        const seen = new Set();
        const meant = { tap: 0, turnStart: 0, dragStart: 0, hold: 0 };
        let events = 0;
        for (let visit = 0; visit < 400; visit++) {
            const canDrag = random() % 4 > 0;
            follow(canDrag);
            const down = new Map(); // id -> the pointer's last event
            let meanings = []; // of the press that is on
            let isRefused = false;
            for (let step = 0; step < 100; step++) {
                const id = 1 + (random() % 2);
                const old = down.get(id);
                const at = [random() % 60, random() % 60].map((d, i) => d - 30 + (old ? [old.clientX, old.clientY][i] : 300));
                const before = pressState();
                heard = [];
                let isUp = false;
                const isBusy = down.size > 0;
                const isCrowded = down.size > 1;
                const act = oneOf(old ? ["move", "move", "move", "move", "up", "gone", "unseen", "wait", "menu", "interrupt"] : ["down", "down", "wait", "move"]);
                // the second pointer is a finger of the same hand, or the mouse next to it
                const pointerType = old ? old.pointerType : id === 1 || random() % 2 ? "touch" : "mouse";
                const isPrimary = old ? old.isPrimary : ![...down.values()].some((other) => other.pointerType === pointerType);
                const e = finger(...at, { pointerId: id, pointerType, isPrimary, button: random() % 8 ? 0 : 2 });
                const onCard = random() % 4 ? { ...oneOf([WHEEL, FAN]), canDrag: random() % 4 > 0 } : null;
                if (act === "down") {
                    if (!down.size) meanings = [];
                    press.down(e, onCard);
                    down.set(id, e);
                } else if (act === "move") {
                    press.move({ ...e, buttons: old ? 1 : 0 });
                    if (old) down.set(id, e);
                } else if (act === "wait") vi.advanceTimersByTime(oneOf([50, 300, 500]));
                else if (act === "menu" || act === "interrupt") press[act](e);
                else {
                    isUp = act === "up";
                    if (act === "unseen") press.move({ ...e, buttons: 0 });
                    else press[act](e);
                    down.delete(id);
                }
                events++;

                const where = `visit ${visit}, step ${step}, ${before} -> ${pressState()} after ${act}: `;
                const state = pressState();
                seen.add(state);
                if (!STATES.includes(state)) expect.fail(where + "no state");
                if ((state === "idle") !== (down.size === 0)) expect.fail(where + down.size + " pointers are down");
                if (down.size > 1 && state !== "spent") expect.fail(where + "two pointers");
                if (vi.getTimerCount() > (state === "pressed" ? 1 : 0)) expect.fail(where + "a hold is still to come");

                const names = heard.map(([name]) => name);
                const has = (name) => names.includes(name);
                isRefused = has("dragStart") && !canDrag;
                meanings.push(...names.filter((name) => name in meant));
                if (before === "pressed" && isUp) {
                    if (names.length) expect.fail(where + names);
                    if (!isTap()) expect.fail(where + "no tap");
                    meanings.push("tap");
                }
                if (meanings.length > 1) expect.fail(where + "it means " + meanings);
                if (meanings.length && meanings[0] !== "tap" && isTap()) expect.fail(where + "a tap too");
                // what begins ends once, and only a pointer that lifts drops the card or throws the wheel
                if ((has("turnStart") || before === "turning") !== (state === "turning" || has("turnEnd"))) expect.fail(where + names);
                if ((has("dragStart") || before === "dragging") !== (state === "dragging" || has("drop") || has("dragCancel") || isRefused)) expect.fail(where + names);
                if (has("drop") && !isUp) expect.fail(where + "a drop");
                if (heard.some(([name, isThrown]) => name === "turnEnd" && isThrown !== isUp)) expect.fail(where + "thrown");
                // a second pointer has no say in what the first one does
                if ((isCrowded || (act === "down" && isBusy)) && names.some((name) => !["turnEnd", "dragCancel"].includes(name))) expect.fail(where + names);
                if (state === "idle") {
                    for (const name of meanings) meant[name]++;
                    meanings = [];
                }
            }
            press.stop();
        }
        expect(events).toBe(40000);
        expect([...seen].sort()).toEqual([...STATES].sort());
        for (const [name, times] of Object.entries(meant)) expect([name, times > 100]).toEqual([name, true]);
    });
});

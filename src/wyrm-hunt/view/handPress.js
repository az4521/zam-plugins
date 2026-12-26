// Connects the press on a card (ui/press.js) to the page: it brings the machine the pointers, turns
// the wheel, opens a card's details, and drags a card to its target on the board. A dragged card
// itself stays in the hand, picked; an arrow from it to the pointer says where it goes.
import { hoverHex, worldHex } from "../ui/board-view.js";
import { dropCard, takeCard } from "../ui/choices.js";
import { takesDrop } from "../ui/drag.js";
import { draggedCard, followPresses, isPastTap, pressState } from "../ui/press.js";
import { PICKING, picks, turnState } from "../ui/turn.js";
import { arrowOutline } from "./aimArrow.js";
import { cardTop, cardWidth, isWheel, letGoOfWheel, takeWheel, turnWheel } from "./handLayout.js";
import { followCard } from "./handMotion.js";
import { showCardDetail } from "./store.js";

const SVG = "http://www.w3.org/2000/svg";

/** The board hex the player sees at a point of the screen, or null where there is none or something covers it. */
function hexInSight(x, y) {
    return document.elementFromPoint(x, y)?.closest("#stage") ? worldHex(x, y) : null;
}

/** The arrow from a dragged card to the pointer, which lights the hex under it. */
function aimArrow() {
    let aimed = null; // { card, x, y }: the card's element, and where the pointer is
    let frame = 0;
    const arrow = document.createElementNS(SVG, "svg");
    const path = arrow.appendChild(document.createElementNS(SVG, "path"));
    arrow.setAttribute("class", "aim-arrow");

    const draw = () => path.setAttribute("d", arrowOutline(cardTop(aimed.card), [aimed.x, aimed.y], cardWidth()));
    const aim = () => {
        frame = 0;
        const hex = hexInSight(aimed.x, aimed.y);
        hoverHex(hex);
        // lit while a drop would do something
        arrow.classList.toggle("lit", takesDrop(turnState(), picks(), hex));
        draw();
    };
    return {
        show(card) {
            aimed = { card, x: 0, y: 0 };
            // on the board, under the figures' health and the cards; a board that is not there yet, or
            // never comes, shows no health
            path.setAttribute("d", "");
            const stage = document.querySelector("#stage");
            stage.insertBefore(arrow, stage.querySelector(".board3d-labels"));
            followCard(card, draw);
        },
        to(x, y) {
            Object.assign(aimed, { x, y });
            frame ||= requestAnimationFrame(aim);
        },
        hide() {
            cancelAnimationFrame(frame);
            frame = 0;
            followCard(null);
            arrow.remove();
        },
    };
}

/**
 * Lets the cards of `hand` be pressed. Returns `check`, to call after every redraw: it ends a press
 * whose card is gone or no longer picked (Escape, the end of the game), and `stop`, the cleanup.
 */
export function setupHandPress(hand) {
    const arrow = aimArrow();
    let letGo = null; // gives back the pointer of the dragged card
    let isFirstOnCard = false; // whether the click with which a double click began was on a card
    const cardOf = (id) => hand.querySelector(`:scope > .card[data-id="${id}"]`);

    /** Puts away what a drag shows; the card goes where the game sends it. */
    const endDrag = () => {
        arrow.hide();
        letGo?.();
        letGo = null;
    };

    const press = followPresses({
        turnStart: takeWheel,
        turnTo: (dx) => turnWheel(hand, dx),
        turnEnd: (isThrown) => letGoOfWheel(hand, isThrown),
        dragStart(id, pointer) {
            // the I key can open a card's details under a pressed mouse
            if (document.querySelector("[aria-modal=true]") || !takeCard(id)) return false;
            const card = cardOf(id);
            // the pointer belongs to the card now: no other card and no button feels it, and
            // a release outside the page still arrives
            card.setPointerCapture(pointer);
            letGo = () => card.hasPointerCapture(pointer) && card.releasePointerCapture(pointer);
            arrow.show(card);
            return true;
        },
        dragTo: arrow.to,
        drop(x, y) {
            endDrag();
            dropCard(hexInSight(x, y));
        },
        dragCancel(id) {
            endDrag();
            if (picks().card === id) dropCard(null);
            else hoverHex(null);
        },
        hold: showCardDetail,
    });

    const swallow = (e) => {
        e.stopPropagation();
        e.preventDefault();
    };
    /** The card of the hand an event is on. */
    const cardAt = (e) => e.target.closest?.(".hand > .card");
    /** What the machine has to know of a press on a card. */
    const pressOn = (e, card) => {
        const canTurn = isWheel(hand);
        return {
            card: Number(card.dataset.id),
            onlyUp: canTurn || e.pointerType !== "mouse",
            canTurn,
            // while blocking, discarding or waiting, cards are only tapped, and the squares with a picked card's options are buttons of their own
            canDrag: PICKING.has(turnState()) && !e.target.closest(".choices"),
        };
    };
    const listeners = {
        pointerdown(e) {
            const card = cardAt(e);
            // a second finger or button that ends a drag does nothing else
            if (press.down(e, card && pressOn(e, card))) swallow(e);
        },
        pointermove: press.move,
        pointerup: press.up,
        pointercancel: press.gone,
        contextmenu(e) {
            const wish = press.menu(e);
            const card = cardAt(e);
            if (wish === "none") swallow(e);
            if (!card) return;
            e.preventDefault();
            if (wish === "details") showCardDetail(Number(card.dataset.id));
        },
        click(e) {
            const isOnCard = !!cardAt(e);
            if (e.detail < 2) isFirstOnCard = isOnCard;
            // the card made way at the first click (see WoundChoice.jsx): the second is not for what lay under it
            else if (isFirstOnCard && !isOnCard) return swallow(e);
            // the click at the end of a drag, a swipe or a hold is no tap on the card
            if (isOnCard && !press.isTap(e)) e.stopPropagation();
        },
        // the browser's own drag of the card's picture would take the pointer away
        dragstart(e) {
            if (cardAt(e)) e.preventDefault();
        },
        blur(e) {
            if (e.target === window) press.interrupt();
        },
    };
    for (const [type, listener] of Object.entries(listeners)) window.addEventListener(type, listener, { capture: true });
    // A finger that leaves in full motion is a fling to the browser, which then takes the player's next tap for the one that
    // stops it, and makes no click of it. Told that the page itself follows the finger, it does not
    const keepFromBrowser = (e) => isPastTap() && e.preventDefault();
    hand.addEventListener("touchmove", keepFromBrowser, { passive: false });
    return {
        check() {
            const pressed = press.pressedCard();
            if (pressed !== -1 && !cardOf(pressed)) press.interrupt();
            if (pressState() === "dragging" && draggedCard() === -1) press.interrupt();
        },
        stop() {
            press.stop();
            endDrag();
            for (const [type, listener] of Object.entries(listeners)) window.removeEventListener(type, listener, { capture: true });
            hand.removeEventListener("touchmove", keepFromBrowser);
        },
    };
}

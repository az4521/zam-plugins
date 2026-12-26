// The flat board's pictures, by name (see bake.mjs). The build inlines them in the widget; the
// web build serves each as a file of its own.
import cardBite from "./card-bite.avif";
import cardCrossbow from "./card-crossbow.avif";
import cardFire from "./card-fire.avif";
import cardFlight from "./card-flight.avif";
import cardGuard from "./card-guard.avif";
import cardMarch from "./card-march.avif";
import cardMove from "./card-move.avif";
import cardNet from "./card-net.avif";
import cardRally from "./card-rally.avif";
import cardShield from "./card-shield.avif";
import cardSide0 from "./card-side0.avif";
import cardSide1 from "./card-side1.avif";
import cardStep from "./card-step.avif";
import cardStrike from "./card-strike.avif";
import dragon from "./dragon.avif";
import dwarf0 from "./dwarf0.avif";
import dwarf1 from "./dwarf1.avif";
import dwarf2 from "./dwarf2.avif";
import flight from "./flight.avif";
import valley from "./valley.avif";

/** The board's own: the valley and the figures' sheets. */
export const PICTURES = { dragon, dwarf0, dwarf1, dwarf2, flight, valley };

/** What the cards and the lobby show, by card option and side. The 3D board starts with them too (see board/card-art.js). */
export const CARD_PICTURES = {
    side0: cardSide0,
    side1: cardSide1,
    move: cardMove,
    flight: cardFlight,
    bite: cardBite,
    fire: cardFire,
    guard: cardGuard,
    step: cardStep,
    march: cardMarch,
    strike: cardStrike,
    rally: cardRally,
    crossbow: cardCrossbow,
    net: cardNet,
    shield: cardShield,
};

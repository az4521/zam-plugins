// The pictures of the cards and the lobby, which do not wait for the board: it takes much longer to load than they do.
import { CARD_PICTURES } from "../flat/pictures.js";
import { ui } from "./state.js";

/** The address of the picture of a card option or a side ("side0", "side1"): the board's, or until it is there the ready-made one. Null when the browser can't show it. */
export function pictureOf(kind) {
    return ui.board3d ? ui.board3d.cardArt(kind) : CARD_PICTURES[kind];
}

let preloaded = [];
/** Loads all of them behind everything else, so that a card has its picture when it is dealt. */
export function preloadPictures() {
    preloaded = Object.values(CARD_PICTURES).map((src) => Object.assign(new Image(), { fetchPriority: "low", src }));
}

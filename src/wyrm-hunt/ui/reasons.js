// Why a card's options cannot be used, in the player's words: shown when a dim card is tapped,
// as the card's tooltip, and as marks on options the game has taken away.
import { AREAS, CARDS, defenceKind, KIND_NAME } from "../rules.js";

/**
 * Why option kind `k` is out of use for now: a dead dwarf, a full wound row on the dragon, or
 * the net. `mark` names the icon shown on the struck-out option ("" for none). Null when the
 * option is still usable in principle.
 */
export function lostReason(st, k) {
    const D = st.dragon;
    switch (k) {
        case "crossbow":
            return st.dwarves[0].alive ? null : { text: "The Archer is dead", mark: "" };
        case "net":
            return st.dwarves[2].alive ? null : { text: "The Netter is dead", mark: "" };
        case "move":
            if (D.netted) return { text: "Netted: the dragon can't move", mark: "net" };
            return D.w[3] >= AREAS[3].cap ? { text: "Its legs are wounded: the dragon can't move", mark: "drop" } : null;
        case "flight":
            if (D.netted) return { text: "Netted: the dragon can't fly", mark: "net" };
            return D.w[1] >= AREAS[1].cap ? { text: "Its wings are wounded: the dragon can't fly", mark: "drop" } : null;
        case "fire":
            return D.w[2] >= AREAS[2].cap ? { text: "Its throat is wounded: the dragon can't breathe fire", mark: "drop" } : null;
        default:
            return null;
    }
}

/** Why option kind `k` has no use in this position (the board decides it, so it may change next move). */
function positionReason(st, side, k) {
    switch (k) {
        case "bite":
        case "strike":
        case "rally":
            return "No dwarf stands next to the dragon";
        case "fire":
            return "No dwarf in a straight line from the dragon";
        case "crossbow":
            return "The Archer is not in a straight line with the dragon";
        case "net":
            return st.dragon.netted ? "The dragon is already netted" : "";
        case "guard":
        case "shield":
            return KIND_NAME[defenceKind(side)] + "s only block attacks";
        default:
            return "";
    }
}

/** Why card `id` has no legal play now, e.g. "No dwarf stands next to the dragon." */
export function unplayableReason(st, side, id) {
    const texts = [];
    for (const o of CARDS[id].opts) {
        const lost = lostReason(st, o.k);
        const text = lost ? lost.text : positionReason(st, side, o.k);
        if (text && !texts.includes(text)) texts.push(text);
    }
    return texts.length ? texts.join(". ") + "." : "That card can't be played now.";
}

// When a game ends, the board plays its closing scene; then the result appears on a band in the hand's
// place, with the next steps below it. When the scene is over the board knows (see scenes.js). How far
// this has come is the open game's `result` (see gameRecord in open-game.js).
import { SIDE_DWARVES } from "../rules.js";
import { refreshView, watch } from "../view/store.js";
import { nameOf } from "./members.js";
import { opened } from "./open-game.js";
import { isDone, seatOf } from "./room.js";
import { curGame } from "./screens.js";
import { me, ui } from "./state.js";

/** Has the result of the open game `g` wait for the board, or takes it back with the move that won the game. */
export function awaitResult(g) {
    const open = opened();
    if (!isDone(g) || g.cancelled) open.result = null;
    else open.result ??= "due";
    // without a board there is nothing to wait for
    if (!ui.board3d) showResult();
}

/** Shows the result of the open game, now that the board has nothing more to show of it. */
export function showResult() {
    const open = opened();
    if (open?.result !== "due") return;
    open.result = "shown";
    refreshView();
}

/** The title and the one line of the open game's result (`who`, if that is a player, and the `reason`), for the player or a watcher, while it shows; else null. */
export function shownResult() {
    watch();
    if (opened()?.result !== "shown") return null;
    const g = curGame();
    const slot = seatOf(g, me);
    const st = g.state;
    const won = slot !== -1 && st.winner === slot;
    const title = slot === -1 ? (st.winner === SIDE_DWARVES ? "Dwarves win" : "Dragon wins") : won ? "Victory" : "Defeat";
    return { title, ...endingReason(g), won: slot === -1 || won };
}

/** One line on how the game ended, in the players' terms. */
function endingReason(g) {
    const st = g.state;
    if (g.resignedBy !== -1 && g.resignedBy !== undefined) return { who: nameOf(g.players[g.resignedBy]), reason: "resigned." };
    if (st.reason === "claim") return { who: nameOf(g.players[1 - st.winner]), reason: "left the game." };
    if (st.winner === SIDE_DWARVES) return { reason: "The dwarves killed the dragon." };
    if (st.reason === "time") return { reason: "The dwarves ran out of cards, and the dragon got away." };
    return { reason: "All three dwarves are dead." };
}

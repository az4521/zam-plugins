// Sound and banners for what just happened in a game.
import { Sfx } from "../sfx.js";
import { cardSound, sound } from "../audio.js";
import { showTurnBand } from "../view/store.js";
import { seatOf } from "./room.js";
import { curGame } from "./screens.js";
import { FX_SOUND, me, ui } from "./state.js";

/** The effects whose sounds the 3D board plays itself, as each blow lands. */
const BOARD_CUES = new Set(["fire", "net", "hit", "wound", "dead", "block", "fury"]);

/** Plays the effects `fx` of a move in the open game. `winner` is the side that just won, if any. */
export function playFx(fx, winner) {
    const list = fx || [];
    const won = winner !== undefined && winner !== null && winner !== -1;
    // a piece is heard as it is put down; what else a move does sounds as it plays on the board, which may have to wait for its figures (see scenes.js)
    const moves = list.filter((f) => f.t === "dragon" || f.t === "dwarves");
    playSounds(moves);
    const g = curGame();
    const reason = g && g.state ? g.state.reason : undefined;
    const turn = list.find((f) => f.t === "turn");
    if (turn && g && !won) turnSplash(g, turn.side);
    const start = (boardCues = false) => {
        playSounds(list.filter((f) => !moves.includes(f) && !(boardCues && BOARD_CUES.has(f.t))));
        if (!won) return;
        const mine = seatOf(curGame() || { players: [] }, me);
        Sfx.later(250, mine === -1 || winner === mine ? "win" : "lose");
    };
    if (ui.board3d) ui.board3d.play(fx, won ? winner : undefined, reason, start);
    else start();
}

/** Plays the sound of each kind of effect in `list` once. */
function playSounds(list) {
    const own = seatOf(curGame() || { players: [] }, me);
    // the player's own cards sound as they move (see view/Hand.jsx); the other side's only here
    if (list.some((f) => (f.t === "draw" || f.t === "redraw") && f.side !== own)) cardSound("draw");
    const seen = new Set();
    for (const f of list) {
        const name = FX_SOUND[f.t];
        if (name && !seen.has(name)) {
            seen.add(name);
            Sfx.play(name);
        }
    }
}

/** A band across the board when the turn passes, so nobody misses whose move it is. */
function turnSplash(g, side) {
    const mine = side === seatOf(g, me);
    showTurnBand(mine ? "Your turn" : side === 0 ? "The dragon's turn" : "The dwarves' turn", mine);
    if (mine) sound("lock", { v: 0.5, rate: 0.8 });
}

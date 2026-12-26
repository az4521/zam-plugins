// Sending room events: moves, new games, joining, and revealing the creator's seed.
import { ZamWidget } from "../widget-api.js";
import { ZamGames } from "../zam-games.js";
import { sha256, randomHex, actorOf } from "../rules.js";
import { sound } from "../audio.js";
import { turnState } from "./turn.js";
import { storeSet } from "./dom.js";
import { addMention, seal, unseal } from "./host.js";
import { postInvite } from "./invite.js";
import { endSentence, reportFailure, say, sentence, wantInvite } from "../view/store.js";
import { nameOf } from "./members.js";
import { awaited, stopWaiting } from "./open-game.js";
import { applyLocal, botSoon } from "./practice.js";
import { sendDirect } from "./direct.js";
import { queueMove } from "./outbox.js";
import { playOwnMove, seatOf } from "./room.js";
import { maySend, roomErrand } from "./room-errand.js";
import { curGame, refresh, seenKey } from "./screens.js";
import { playFx } from "./sound.js";
import { CAP_SEND, games, HEX32, me, mySeeds, ui } from "./state.js";

/**
 * The text a new game's seed is sealed with, for the creator's own devices. A v2 game's id
 * is only known after the send, so the seal uses the seed's hash, which is in the event.
 */
function sealKeyText(seedHash) {
    return me + ":" + seedHash + ":seed";
}
/** The seal key of a game this player created: v2 games by hash, v1 games by their id. */
function sealKeyOf(g) {
    return ZamGames.isV2Id(g.gid) ? sealKeyText(g.seedHash) : me + ":" + g.gid + ":seed";
}
/** Whether a move takes cards from the player's hand or brings new ones: those make their own sounds (see cardSound in audio.js). */
function movesCards(act) {
    return act.t === "play" || act.t === "discard" || act.t === "draw" || act.t === "redraw" || (act.t === "respond" && act.block.length > 0);
}
/**
 * Plays `act` for the player. It shows at once; in a room game it then goes to the other
 * player's device and to the room.
 */
export function sendAct(act) {
    const g = curGame();
    if (!g || !g.state) return;
    if (turnState() === "watching") {
        say("It's not your turn.");
        return;
    }
    if (!g.local && !g.online && !maySend(g.gid)) {
        // back to the state the rules call for: the turn machine waits for this move to go
        refresh();
        return;
    }

    // who plays on here no longer waits for another game, and older news, such as a move that was not sent, is over
    stopWaiting(awaited());
    endSentence(sentence());
    if (!movesCards(act)) sound("lock", { v: 0.9 });
    if (g.online) {
        // the server checks the move; the board changes when it answers
        ui.online.play(g, act);
        refresh();
        return;
    }
    const isLegal = g.local ? applyLocal(g, me, act) : playInRoom(g, act);
    if (!isLegal) say("The rules don't allow that move.", { isNews: true });
    refresh();
    if (g.local) botSoon(g);
}
/** Plays the player's move in a room game. Returns whether the rules allow it. */
function playInRoom(g, act) {
    if (!playOwnMove(g, act)) return false;
    const { n, state } = g;
    storeSet(seenKey(g.gid), String(n));
    playFx(state.fx, state.winner);
    sendDirect(g, n, act);

    const content = { v: 1, kind: "move", n, act, players: g.players.slice() };
    const isOver = state.winner !== -1;
    const next = isOver ? g.players[1 - seatOf(g, me)] : g.players[actorOf(state)];
    addMention(content, next, nameOf(me) + " moved in Wyrm Hunt. Your turn.", true);
    // the move that ends the game names its winner, so the game can leave the live list
    queueMove(g, { n, content, end: isOver ? { winners: [g.players[state.winner]] } : null });
    return true;
}
/**
 * An errand that posts a new game; its go(side) says which side this player takes. The event it sends gives the game its
 * id. With `opponent` it is a rematch of game `rematchOf`. It has one try only: a failed one may have reached the room
 * all the same, and a second one would be a second game.
 */
export function newGame(opponent, rematchOf) {
    let seed;
    let side;
    let invite;
    return roomErrand({
        prepare(chosenSide) {
            side = chosenSide;
            invite = wantInvite();
            seed = randomHex(16);
            const seedHash = sha256(seed);
            // the genesis event: its own event id is the game's id, so nothing names the game yet
            const content = ZamGames.genesis({
                v: 1,
                kind: "new",
                side,
                seed_hash: seedHash,
                sealed: seal(seed, sealKeyText(seedHash)),
            });
            if (opponent) content.opponent = opponent;
            if (rematchOf) content.rematch = rematchOf;
            return addMention(content, invite ? null : opponent, nameOf(me) + " wants a rematch at Wyrm Hunt.");
        },
        onTaken(gid) {
            mySeeds.set(gid, seed);
            if (invite) postInvite(gid, opponent, side).catch(() => {});
        },
        onFailed: () => reportFailure(rematchOf, `The ${rematchOf ? "rematch" : "game"} couldn't be created. Check your connection and try again.`),
        retryAfter: [],
    });
}
/** Takes the player's seat in game `g`. Resolves with how that ended (see go in errand.js). */
export async function joinGame(g) {
    if (!maySend(g.gid)) return "failed";
    if (!g.errands.join) {
        // not kept: the creator reveals its own seed, which is what deals
        const content = addMention({ v: 1, kind: "join", seed: randomHex(16) }, g.creator, nameOf(me) + " joined your Wyrm Hunt game.");
        g.errands.join = roomErrand({
            prepare: () => ZamGames.link(g.gid, content),
            onFailed: () => reportFailure(g.gid, "You couldn't join the game. Check your connection and try again."),
        });
    }
    return g.errands.join.go();
}
/** The creator's client reveals the creator's seed once a player has joined, in every game where that is due. */
export function revealDue() {
    // the lobby says so already
    if (!ZamWidget.hasCapability(CAP_SEND)) return;
    for (const g of games.values()) {
        if (g.creator !== me || !g.joinSeed || g.creatorSeed || g.cancelled) continue;
        let seed = mySeeds.get(g.gid);
        if (!seed && g.sealed) {
            const s = unseal(g.sealed, sealKeyOf(g));
            if (s && HEX32.test(s) && sha256(s) === g.seedHash) seed = s;
        }
        if (!seed) continue;
        if (!g.errands.start) {
            // Names the join it accepts, so every device seats the same player. A later try names the same one, since
            // an earlier try may have reached the room
            const content = { v: 1, kind: "start", seed, join: g.join.id };
            g.errands.start = roomErrand({
                prepare: () => ZamGames.link(g.gid, content),
                onFailed: () => reportFailure(g.gid, "The cards couldn't be dealt. Check your connection and try again."),
            });
        }
        g.errands.start.go();
    }
}

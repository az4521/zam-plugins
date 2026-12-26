// The view's reactive state, and the bridge from the game logic to it.
//
// The game logic (ui/) keeps its state in plain objects that it changes in place: the games,
// the open game's record (ui/open-game.js) and the turn machine. After every change it calls
// refreshView(), which ticks one signal; every component that reads the game calls watch() first,
// so it recomputes from the current state. A few things have signals of their own: what only the
// interface knows (the lobby's picks, whether the rules are open) here, and what shows for a moment
// over a game (a sentence in the rail, the turn band, a card in full) in that game's record, so it ends with it.
import { createSignal } from "solid-js";
import { sound } from "../audio.js";
import { storeGet, storeSet } from "../ui/dom.js";
import { nameOf } from "../ui/members.js";
import { coverLesson, isOpen, opened } from "../ui/open-game.js";
import { readingTime } from "../ui/reading.js";
import { games, me } from "../ui/state.js";

const [tick, setTick] = createSignal(0);

/** Makes the calling computation recompute whenever the game state changes. */
export function watch() {
    tick();
}

/** Redraws the interface from the game state. */
export function refreshView() {
    setTick((n) => n + 1);
}

/* ---- a sentence in the rail for a few seconds --------------------------------------------- */

/** What the rail beside the board says now, { text, isNews, isCalm, cards, seconds } (see say), or null. */
export const sentence = () => opened()?.sentence.get() ?? null;

/**
 * Puts the sentence `text` into the open game's rail for a few seconds, in the prompt's place, and has screen
 * readers read it out. This is the one way to say something in a game. An answer to a tap, such as why a card
 * can't be played, goes as soon as the player is asked something else; `isNews`, such as a move that could not
 * be sent, stays its time. `isCalm` is a question or an explanation: nothing is wrong. The hand raises `cards`
 * as long as it stands. A long sentence stays longer. Returns what endSentence takes to end it sooner.
 */
export function say(text, { isNews = false, isCalm = false, cards = [] } = {}) {
    // a new object each time, so a repeated sentence plays its entrance again
    const said = { text, isNews, isCalm, cards, seconds: Math.max(4.5, readingTime(text)) };
    if (opened()) {
        opened().sentence.set(said);
        coverLesson(said.seconds);
    }
    // it ends itself when its fade-out finishes; the timer only clears one that no rail showed
    setTimeout(() => endSentence(said), (said.seconds + 3.5) * 1000);
    return said;
}

/** Clears `said`, unless a newer sentence has replaced it. */
export function endSentence(said) {
    if (sentence() === said) opened().sentence.set(null);
}

/** Clears the answer to an earlier tap; news stays. */
export function endAnswer() {
    const said = sentence();
    if (said && !said.isNews) endSentence(said);
}

/**
 * Says what went wrong in game `gid`: in its rail while it is open, else in the lobby, which says which game it is about.
 * Returns a function that takes the news back.
 */
export function reportFailure(gid, text) {
    if (isOpen(gid)) {
        const said = say(text, { isNews: true });
        return () => endSentence(said);
    }
    const other = games.get(gid)?.players.find((player) => player && player !== me);
    const note = showLobbyNote(other ? `Game with ${nameOf(other)}: ${text}` : text, true);
    return () => endLobbyNote(note);
}

/* ---- the lobby ------------------------------------------------------------------------------ */

const [lobbyNote, setLobbyNote] = createSignal(null);
export { lobbyNote };

/** A line under the lobby's buttons, e.g. "Game deleted."; an empty text hides it. Returns what endLobbyNote takes to hide it. */
export function showLobbyNote(text, isError) {
    return setLobbyNote(text ? { text, isError: !!isError } : null);
}
/** Hides `note`, unless a newer line has replaced it. */
export function endLobbyNote(note) {
    if (lobbyNote() === note) setLobbyNote(null);
}

// until the room's games have been read, an empty list says it is searching
const [gamesLoaded, setGamesLoaded] = createSignal(false);
export { gamesLoaded };
export function markGamesRead() {
    setGamesLoaded(true);
}

/** A choice kept in local storage between visits. */
function stored(key, read, write) {
    const [value, setValue] = createSignal(read(storeGet(key)));
    const set = (v) => {
        setValue(() => v);
        storeSet(key, write(v));
    };
    return [value, set];
}

/** The side the player picked in the lobby: 0 the dragon, 1 the dwarves. */
export const [chosenSide, setChosenSide] = stored("wyrmhunt.side", (s) => (s === "1" ? 1 : 0), String);
/** The computer's strength for practice games. */
export const [chosenLevel, setChosenLevel] = stored("wyrmhunt.level", (s) => (["easy", "medium", "hard"].includes(s) ? s : "easy"), String);
/** Whether a new room game also posts an invite card to the chat. */
export const [wantInvite, setWantInvite] = stored("wyrmhunt.invite", (s) => s !== "0", (on) => (on ? "1" : "0"));

/* ---- the rules ------------------------------------------------------------------------------ */

const [rulesOpen, setRulesOpen] = createSignal(false);
export { rulesOpen };
/** The title of the page that the rules opened at, or "" for the first. */
let rulesPage = "";
export const askedPage = () => rulesPage;

/** Opens or closes the rules, with the sound of a book. */
export function toggleRules() {
    if (rulesOpen()) {
        setRulesOpen(false);
        sound("bookClose", { v: 0.8 });
    } else openRules();
}
/** Opens the rules at the page with this title. */
export function openRules(page = "") {
    rulesPage = page;
    setRulesOpen(true);
    sound("bookOpen", { v: 0.8 });
    setTimeout(() => sound("page", { v: 0.5 }), 120);
}

/* ---- moments in a game ---------------------------------------------------------------------- */

/** Whether the pointer is on something that costs an action (a playable card, the deck). */
export const costHovered = () => !!opened()?.cost.get();
/** Makes the action orb that a play or draw would spend flicker while the pointer is on it. */
export function showCost(on) {
    opened()?.cost.set(!!on);
}

/** Whose turn it now is, on a band across the board: { text, mine }, or null before the first turn. */
export const turnBand = () => opened()?.band.get() ?? null;
export function showTurnBand(text, mine) {
    opened()?.band.set({ text, mine });
}

/** Whether the player has slid the 3D board's view off the board's centre. */
export const [viewPanned, setViewPanned] = createSignal(false);

/* ---- the card a long press opened in full ------------------------------------------------- */

export const detailCard = () => opened()?.detail.get() ?? -1;
/** Opens a card's details over the open game; -1 closes them. */
export function showCardDetail(id) {
    opened()?.detail.set(id);
}

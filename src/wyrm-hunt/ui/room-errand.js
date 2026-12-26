// Errands (errand.js) to the room this widget belongs to: a message that the room takes counts at once, before its
// event comes back.
//
// What a player has to tell the room about one game is in that game's `errands`: `join`, `start` (which deals the
// cards), `resign` and `rematch`; each is there from its first use on. Moves have one each in the outbox (outbox.js).
// Once the room has brought what such a message says, or it has come too late, room.js ends it.
import { ZamWidget } from "../widget-api.js";
import { refreshView, reportFailure } from "../view/store.js";
import { createErrand } from "./errand.js";
import { syncLessons } from "./lessons.js";
import { ingest } from "./room.js";
import { refresh } from "./screens.js";
import { CAP_SEND, EVENT_TYPE, games, me } from "./state.js";

export function sendGameEvent(content) {
    return ZamWidget.sendEvent(EVENT_TYPE, content);
}

/** Whether Zam lets the game send messages. If not, the player is told: in game `gid` while it is open, else in the lobby. */
export function maySend(gid) {
    if (ZamWidget.hasCapability(CAP_SEND)) return true;
    reportFailure(gid, "Zam hasn't given this game permission to send moves.");
    return false;
}

let isRedrawDue = false;
/**
 * Redraws the interface once the code that is running now is done. A message can begin or end in the middle of a change
 * to its game, for example while the game is being deleted, when there is nothing whole to draw.
 */
function redrawSoon() {
    if (isRedrawDue) return;
    isRedrawDue = true;
    queueMicrotask(() => {
        isRedrawDue = false;
        // news of a message takes the place of a tip
        syncLessons();
        refreshView();
    });
}

/**
 * An errand with a message of this player's to the room.
 *
 * @param {object} options
 * @param {(...args) => object} options.prepare makes the event's content, from what go() was given
 * @param {(eventId: string) => void} [options.onTaken] the room has it, and the game has taken it in
 * @param {() => (() => void) | void} options.onFailed the room did not take it. May return what takes the news of that
 *   back (see reportFailure): it is called when the message is sent anew, or turns out to have arrived
 * @param {number[]} [options.retryAfter] see createErrand
 */
export function roomErrand({ prepare, onTaken = () => {}, onFailed, retryAfter }) {
    let takeBackNews;
    const errand = createErrand({
        prepare(...args) {
            takeBackNews?.();
            takeBackNews = null;
            return prepare(...args);
        },
        async send(content) {
            const eventId = (await sendGameEvent(content))?.event_id;
            // the event of a new game gives it its id
            if (!eventId && !content.game) throw new Error("no event id");
            return eventId;
        },
        onTaken(eventId, content) {
            // never older than what was seen already: a slow clock must not turn a resignation into a cancel
            const seenTs = games.get(content.game)?.ts ?? 0;
            ingest({ type: EVENT_TYPE, sender: me, content, event_id: eventId, origin_server_ts: Math.max(Date.now(), seenTs) }, false);
            onTaken(eventId);
            refresh();
        },
        onFailed: () => (takeBackNews = onFailed()),
        onChange() {
            if (errand.state === "done") takeBackNews?.();
            redrawSoon();
        },
        retryAfter,
    });
    return errand;
}

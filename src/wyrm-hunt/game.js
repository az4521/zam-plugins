import { render } from "solid-js/web";
import { ZamWidget } from "./widget-api.js";
import { ZamGames } from "./zam-games.js";
import { Sfx } from "./sfx.js";
import { sound, music, thunder } from "./audio.js";
import { keepAreas } from "./board/areas-page.js";
import { hk } from "./rules.js";
import { cursorHex, hoverHex, placeCursor, resize, startBoard, stepCursor, worldHex } from "./ui/board-view.js";
import { boardPick, cardClick, press as pressButton, setOpt, tapHex } from "./ui/choices.js";
import { ON_BOARD, pickableHexes, picks, turnState, whyNot } from "./ui/turn.js";
import { listenForDirect } from "./ui/direct.js";
import { shownLesson, skipLessons } from "./ui/lessons.js";
import { hostRequest } from "./ui/host.js";
import { launch, openLaunched, parseLaunch } from "./ui/launch.js";
import { lobbyReady } from "./ui/loading.js";
import { takeMember } from "./ui/members.js";
import { revealDue, sendAct } from "./ui/moves.js";
import { awaited, isOpen, opened, waitFor } from "./ui/open-game.js";
import { sendWaiting } from "./ui/outbox.js";
import { preloadPictures } from "./ui/pictures.js";
import { BOT, restorePractice } from "./ui/practice.js";
import { botChoose } from "./ai.js";
import { ingestRedaction } from "./ui/redact.js";
import { ingest, lostSeat } from "./ui/room.js";
import { curGame, refresh } from "./ui/screens.js";
import { playFx } from "./ui/sound.js";
import { CAP_MEMBERS, CAP_SEND, displayNames, EVENT_TYPE, games, LAUNCH_KEY, me, ui, WIDGET_BUNDLE_ID } from "./ui/state.js";
import { applyTheme, loadRoom } from "./ui/sync.js";
import { refreshView, say, showLobbyNote } from "./view/store.js";
import { App } from "./view/App.jsx";

/* ---------------------------------------------------------------------------
 * Wyrm Hunt
 *
 * Two players in a room. The dragon's player and the dwarves' player each commit
 * to a random seed: the creator commits to a hash in "new" (and seals the seed for
 * its own devices), the joiner sends its seed in "join", and the creator reveals its
 * seed in "start". The deal seed hashes both, so nobody alone decides the decks.
 * Every move is a room event, and every device replays them with the rules above.
 *
 * Hands are not drawn from a dealer: every device can work out every hand from the
 * seeds, which is the same trust model as Last Card. Event values are integers or
 * strings only (unencrypted rooms refuse floats).
 *
 * The game logic lives in ui/ and rules.js; the interface over the 3D board is the
 * SolidJS view in view/, which redraws whenever the logic calls refreshView().
 * ------------------------------------------------------------------------- */

// ?perf exposes the games and the selection for profiling and scripted tests from the console
if (new URLSearchParams(location.search).has("perf"))
    window.wyrm = { games, opened, ui, refresh, curGame, playFx, turnState, picks, whyNot, cardClick, setOpt, tapHex, press: pressButton, sendAct, botChoose, shownLesson, skipLessons };

displayNames.set(BOT, "Computer");
if (!ZamWidget.userId) displayNames.set(me, "You");
// the shared games block: the event type and the bundle a genesis event is stamped with
ZamGames.configure({ eventType: EVENT_TYPE, bundle: WIDGET_BUNDLE_ID });

Sfx.define({
    fire(o) {
        Sfx.noise({ f: 520, f2: 160, ft: "lowpass", q: 0.7, d: 0.35, a: 0.02, v: 0.2 * o.v });
        Sfx.tone({ f: 180, f2: 90, type: "sawtooth", d: 0.3, v: 0.05 * o.v });
    },
    net(o) {
        Sfx.noise({ f: 2000, f2: 900, q: 3, d: 0.3, a: 0.01, v: 0.14 * o.v });
    },
    strike(o) {
        Sfx.tone({ f: 260, f2: 140, type: "triangle", d: 0.1, v: 0.25 * o.v });
        Sfx.noise({ f: 2200, q: 2, d: 0.05, v: 0.1 * o.v });
    },
    // steel on teeth
    clang(o) {
        for (const [f, d] of [[930, 0.32], [1410, 0.24], [2280, 0.16]]) Sfx.tone({ f, f2: f * 0.985, type: "triangle", d, a: 0.002, v: 0.07 * o.v });
        Sfx.noise({ f: 3600, q: 1.5, d: 0.05, v: 0.12 * o.v });
    },
    // something heavy hitting the ground
    thud(o) {
        Sfx.tone({ f: 95, f2: 38, type: "sine", d: 0.34, a: 0.004, v: 0.5 * o.v });
        Sfx.noise({ f: 340, f2: 90, ft: "lowpass", q: 0.6, d: 0.26, a: 0.004, v: 0.3 * o.v });
    },
    // the dragon's roar: a low growl that swells, breaks upwards and falls away
    roar(o) {
        Sfx.tone({ f: 74, f2: 112, type: "sawtooth", d: 0.6, a: 0.12, v: 0.16 * o.v });
        Sfx.tone({ f: 118, f2: 58, type: "sawtooth", at: 0.4, d: 1.25, a: 0.12, v: 0.17 * o.v });
        Sfx.tone({ f: 171, f2: 83, type: "square", at: 0.42, d: 1.1, a: 0.2, v: 0.05 * o.v });
        Sfx.noise({ f: 520, f2: 1150, q: 0.7, d: 0.7, a: 0.15, v: 0.2 * o.v });
        Sfx.noise({ f: 1050, f2: 260, q: 0.6, at: 0.45, d: 1.25, a: 0.12, v: 0.24 * o.v });
    },
    // distant thunder, a recording
    thunder(o) {
        thunder(o.v);
    },
    // a long swipe across paper
    swipe(o) {
        Sfx.noise({ f: 600, f2: 2600, q: 0.8, d: 0.45, a: 0.12, v: 0.13 * o.v });
    },
    // the hunt timer burns down: four quick crackles of a fuse
    crackle(o) {
        for (let i = 0; i < 4; i++) {
            const at = (i * 45 + Math.random() * 30) / 1000;
            Sfx.noise({ f: 5000, f2: 3000, q: 3, d: 0.02, a: 0.002, at, v: 0.09 * o.v });
        }
    },
});

/* ---- the board: hover lights hexes, a tap picks; a drag turns the camera ---------------------- */

const stage = document.getElementById("stage");
keepAreas(document.getElementById("app"));
stage.addEventListener("pointermove", (e) => {
    const g = curGame();
    let h = g && g.state && ON_BOARD.has(turnState()) ? worldHex(e.clientX, e.clientY) : null;
    // during an attack the board takes taps only on whoever is hit
    if (h && turnState() === "blocking" && !pickableHexes().has(hk(h[0], h[1]))) h = null;
    hoverHex(h);
});
stage.addEventListener("pointerleave", () => {
    // a resting mouse must not take the keyboard's cursor away
    if (document.activeElement === stage) return;
    hoverHex(null);
});
// the one pointer that may become a tap; a second finger makes it a camera gesture
let press = null;
stage.addEventListener("pointerdown", (e) => {
    press = !press && e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
});
stage.addEventListener("pointerup", (e) => {
    if (!press || e.pointerId !== press.id) return;
    const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    press = null;
    if (moved < 8) boardPick(e.clientX, e.clientY);
});
stage.addEventListener("pointercancel", () => (press = null));

/* ---- the board by keyboard: arrows move between the pickable hexes, Enter or Space picks ------ */

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
stage.addEventListener("keydown", (e) => {
    if (ARROWS[e.key]) {
        e.preventDefault();
        stepCursor(...ARROWS[e.key]);
    } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (e.repeat) return;
        // without a cursor yet, the first press only shows it
        const hex = cursorHex();
        if (hex) tapHex(hex[0], hex[1]);
        placeCursor();
    }
});
// a mouse or a tap never focuses the board, so its focus frame is the keyboard's alone
stage.addEventListener("mousedown", (e) => e.preventDefault());
// nor is a finger that flicks the board a fling, which would swallow the next tap on a card or button (see view/handPress.js)
stage.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
stage.addEventListener("focus", placeCursor);
stage.addEventListener("blur", () => hoverHex(null));

/* ---- the room: launch messages, theme, events ------------------------------------------------- */

window.addEventListener("message", (ev) => {
    if (ev.source !== window.parent) return;
    const m = ev.data;
    if (!m || m.api !== "toWidget" || m.action !== LAUNCH_KEY) return;
    if (m.widgetId !== ZamWidget.widgetId) return;
    const d = m.data || {};
    launch(parseLaunch(d.data || d));
});

applyTheme(ZamWidget.theme);
ZamWidget.onTheme(applyTheme);
new ResizeObserver(resize).observe(stage);
window.addEventListener("resize", resize);

ZamWidget.onEvent((ev) => {
    if (ev && ev.type === "m.room.member") {
        if (takeMember(ev)) refreshView();
        return;
    }
    if (ev && ev.type === "m.room.redaction") {
        ingestRedaction(ev);
        return;
    }
    const g = ingest(ev, true);
    if (!g) return;
    sendWaiting(g);
    revealDue();
    openLaunched(g.gid);
    if (isOpen(g.gid) && ev.content.kind === "start" && lostSeat(g)) say("Another player joined first, so you can only watch this game.", { isNews: true });
    showNews(g);
});
listenForDirect(showNews);

/** Redraws after a change to game `g`, and plays the other player's latest move if it has just arrived. */
function showNews(g) {
    if (!isOpen(g.gid)) {
        refreshView();
        return;
    }
    if (g.wasCorrected) say("The room has another last move, so the board was corrected.", { isNews: true });
    g.wasCorrected = false;
    if (g.last && g.last.live && !g.last.shown) {
        g.last.shown = true;
        playFx(g.last.fx, g.state ? g.state.winner : undefined);
    }
    refresh();
}

restorePractice();
render(App, document.getElementById("app"));
preloadPictures();
lobbyReady();
startBoard();
// the player waits for the message's game from the start, unless they open another while the room loads
const startLaunch = parseLaunch(new URLSearchParams(location.search).get("launch"));
if (startLaunch) waitFor(startLaunch);
ZamWidget.ready.then(async () => {
    if (!ZamWidget.hasCapability(CAP_SEND)) showLobbyNote("Zam hasn't given this game permission to send moves, so you can only watch.", true);
    // the members read runs alongside the games read; names fill in when it returns
    if (ZamWidget.hasCapability(CAP_MEMBERS)) {
        hostRequest("org.matrix.msc2876.read_events", { type: "m.room.member", state_key: true })
            .then((r) => {
                if (!r || !Array.isArray(r.events)) return;
                r.events.forEach(takeMember);
                refreshView();
            })
            .catch(() => {
                /* usernames instead */
            });
    }
    await loadRoom();
    // the load has not brought the game the player waits for: read it on its own
    if (awaited()?.gid) launch(awaited().gid);
});

// every button gives a short click; cards, their options, hits and the deck have their own sounds
document.addEventListener(
    "click",
    (e) => {
        const b = e.target.closest("button");
        if (!b || b.disabled || b.matches(".card-press, .choice, .hit, .deck, .wound-row")) return;
        sound("click", { v: 0.7 });
    },
    true,
);
if (!opened()) music("menu");

import { ZamWidget } from "./widget-api.js";
import { Sfx } from "./sfx.js";
import { hk } from "./rules.js";
import { mountIcons } from "./icons.js";
import { sound, music, musicEnabled, setMusicEnabled } from "./audio.js";
import { draw, resize, startBoard, worldHex } from "./ui/board-view.js";
import { boardPick, cardClick, clearSel, sendChosen, setOpt, tapHex } from "./ui/choices.js";
import { picks, turnState } from "./ui/turn.js";
import { $, storeGet, storeSet } from "./ui/dom.js";
import { layoutHand } from "./ui/hand.js";
import { showCost } from "./ui/panel.js";
import { addMention, hostRequest } from "./ui/host.js";
import { flash } from "./ui/hud.js";
import { launch, parseLaunch } from "./ui/launch.js";
import {
    chosenLevel,
    chosenSide,
    renderLobby,
    showLobbyNote,
    toggleRules,
} from "./ui/lobby.js";
import { nameOf, takeMember } from "./ui/members.js";
import {
    joinGame,
    newGame,
    revealDue,
    sendAct,
    sendGameEvent,
} from "./ui/moves.js";
import { BOT, newPractice } from "./ui/practice.js";
import { botChoose } from "./ai.js";
import {
    deleteGroup,
    dropGame,
    ingestRedaction,
    redactMine,
} from "./ui/redact.js";
import { ingest, mergeRematches, seatOf } from "./ui/room.js";
import { closeGame, curGame, openGame, refresh } from "./ui/screens.js";
import { playFx } from "./ui/sound.js";
import {
    CAP_MEMBERS,
    CAP_SEND,
    displayNames,
    EVENT_TYPE,
    games,
    LAUNCH_KEY,
    me,
    ui,
    view,
} from "./ui/state.js";
import { applyTheme, loadRoom } from "./ui/sync.js";
import { setupWheelSwipe } from "./ui/wheel.js";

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
 * ------------------------------------------------------------------------- */

window.addEventListener("resize", () => layoutHand(ui.handHover));
// ?perf exposes the games and the selection for profiling and scripted tests from the console
if (new URLSearchParams(location.search).has("perf"))
    window.wyrm = { games, view, ui, refresh, curGame, playFx, turnState, picks, cardClick, setOpt, tapHex, sendChosen, sendAct, botChoose };

setupWheelSwipe();
displayNames.set(BOT, "Computer");
if (!ZamWidget.userId) displayNames.set(me, "You");

Sfx.define({
    fire(o) {
        Sfx.noise({
            f: 520,
            f2: 160,
            ft: "lowpass",
            q: 0.7,
            d: 0.35,
            a: 0.02,
            v: 0.2 * o.v,
        });
        Sfx.tone({ f: 180, f2: 90, type: "sawtooth", d: 0.3, v: 0.05 * o.v });
    },
    net(o) {
        Sfx.noise({ f: 2000, f2: 900, q: 3, d: 0.3, a: 0.01, v: 0.14 * o.v });
    },
    strike(o) {
        Sfx.tone({ f: 260, f2: 140, type: "triangle", d: 0.1, v: 0.25 * o.v });
        Sfx.noise({ f: 2200, q: 2, d: 0.05, v: 0.1 * o.v });
    },
});
$("ending-again").addEventListener("click", () => $("rematch").click());
$("ending-exit").addEventListener("click", closeGame);
$("ending-view").addEventListener("click", () => {
    $("ending").hidden = true;
    $("game").classList.remove("ended");
});

const stage = $("stage");
stage.addEventListener("pointermove", (e) => {
    const g = curGame();
    const picking = ["placing", "target", "confirm"].includes(turnState());
    const h = g && g.state && picking ? worldHex(e.clientX, e.clientY) : null;
    const key = h ? hk(h[0], h[1]) : -1;
    if (key !== view.hover) {
        view.hover = key;
        draw();
    }
    stage.style.cursor = h ? "pointer" : "default";
});
stage.addEventListener("pointerleave", () => {
    view.hover = -1;
    draw();
});
// a left click or a tap picks; a drag turns the camera instead
let pressAt = null;
stage.addEventListener("pointerdown", (e) => {
    pressAt = e.button === 0 ? [e.clientX, e.clientY] : null;
});
stage.addEventListener("pointerup", (e) => {
    if (!pressAt) return;
    const moved = Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]);
    pressAt = null;
    if (moved < 8) boardPick(e.clientX, e.clientY);
});
$("deck").addEventListener("click", () => sendAct({ t: "draw" }));
$("deck").addEventListener("pointerenter", () => showCost($("deck").classList.contains("ready")));
$("deck").addEventListener("pointerleave", () => showCost(false));
$("break-free").addEventListener("click", () => sendAct({ t: "breakfree" }));
mountIcons(document);

$("back").addEventListener("click", closeGame);
$("rules-btn").addEventListener("click", toggleRules);
$("lobby-rules").addEventListener("click", toggleRules);
$("rules-close").addEventListener("click", toggleRules);
$("new-game").addEventListener("click", async () => {
    $("new-game").disabled = true;
    const gid = await newGame(null, null, chosenSide());
    $("new-game").disabled = false;
    if (gid) openGame(gid);
});
$("practice").addEventListener("click", () => openGame(newPractice(chosenSide(), chosenLevel())));
$("post-invite").checked = storeGet("wyrmhunt.invite") !== "0";
$("post-invite").addEventListener("change", () =>
    storeSet("wyrmhunt.invite", $("post-invite").checked ? "1" : "0"),
);
for (const radio of document.querySelectorAll('input[name="side"]')) {
    radio.checked = radio.value === (storeGet("wyrmhunt.side") === "1" ? "1" : "0");
    radio.addEventListener("change", () => storeSet("wyrmhunt.side", String(chosenSide())));
}
for (const radio of document.querySelectorAll('input[name="level"]')) {
    radio.checked = radio.value === (storeGet("wyrmhunt.level") || "easy");
    radio.addEventListener("change", () => storeSet("wyrmhunt.level", chosenLevel()));
}
$("join").addEventListener("click", async () => {
    const g = curGame();
    if (!g) return;
    try {
        await joinGame(g);
    } catch (e) {
        flash("Could not join this game.");
    }
});
$("play").addEventListener("click", sendChosen);
$("cancel-plan").addEventListener("click", () => {
    clearSel();
    refresh();
});
$("resign").addEventListener("click", async () => {
    const g = curGame();
    if (!g) return;
    if (!view.resignArmed) {
        view.resignArmed = true;
        refresh();
        setTimeout(() => {
            view.resignArmed = false;
            if (curGame()) refresh();
        }, 3000);
        return;
    }
    view.resignArmed = false;
    if (g.local) {
        clearTimeout(g.botTimer);
        g.resignedBy = seatOf(g, me);
        g.state = Object.assign({}, g.state, { winner: 1 - g.resignedBy });
        refresh();
        return;
    }
    const other = g.players[1 - seatOf(g, me)];
    const content = { v: 1, kind: "resign", game: g.gid };
    addMention(content, other, nameOf(me) + " resigned your Wyrm Hunt game.");
    try {
        const r = await sendGameEvent(content);
        ingest(
            {
                type: EVENT_TYPE,
                sender: me,
                content,
                event_id: r && r.event_id,
                origin_server_ts: Date.now(),
            },
            false,
        );
        refresh();
    } catch (e) {
        flash("Could not reach the room.");
    }
});
$("rematch").addEventListener("click", async () => {
    const g = curGame();
    if (!g) return;
    if (g.local) {
        openGame(newPractice(seatOf(g, me), g.level));
        return;
    }
    const other = g.players[1 - seatOf(g, me)];
    mergeRematches(g.gid);
    const twin = Array.from(games.values()).find(
        (o) =>
            o.rematchOf === g.gid &&
            !o.merged &&
            seatOf(o, me) !== -1 &&
            seatOf(o, other) !== -1,
    );
    if (twin) {
        openGame(twin.gid);
        return;
    }
    $("rematch").disabled = true;
    const gid = await newGame(
        other,
        g.gid,
        chosenSide(),
    );
    $("rematch").disabled = false;
    if (gid && view.gid === g.gid) openGame(gid);
});

$("delete").addEventListener("click", async () => {
    const g = curGame();
    if (!g || seatOf(g, me) === -1) return;
    if (!view.deleteArmed) {
        view.deleteArmed = true;
        refresh();
        setTimeout(() => {
            view.deleteArmed = false;
            if (curGame()) refresh();
        }, 3000);
        return;
    }
    view.deleteArmed = false;
    if (g.local) {
        clearTimeout(g.botTimer);
        games.delete(g.gid);
        closeGame();
        return;
    }
    const group = deleteGroup(g.gid);
    group.forEach(dropGame);
    closeGame();
    showLobbyNote("Deleting the game...", false);
    let failed = 0;
    for (let i = 0; i < group.length; i++) {
        try {
            failed += (await redactMine(group[i], i === 0)).failed;
        } catch (e) {
            failed++;
        }
    }
    showLobbyNote(
        failed
            ? "Some of the game's events could not be deleted."
            : "Game deleted.",
        !!failed,
    );
});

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
new ResizeObserver(resize).observe($("stage"));
window.addEventListener("resize", resize);

ZamWidget.onEvent((ev) => {
    if (ev && ev.type === "m.room.member") {
        if (takeMember(ev)) {
            renderLobby();
            if (view.gid) refresh();
        }
        return;
    }
    if (ev && ev.type === "m.room.redaction") {
        ingestRedaction(ev);
        return;
    }
    const g = ingest(ev, true);
    if (!g) return;
    revealDue();
    if (ui.pendingLaunch === g.gid) launch(g.gid);
    if (view.gid === g.gid) {
        if (g.last && g.last.live && !g.last.shown) {
            g.last.shown = true;
            playFx(g.last.fx, g.state ? g.state.winner : undefined);
        }
        refresh();
    } else renderLobby();
});

renderLobby();
startBoard();
const startLaunch = parseLaunch(
    new URLSearchParams(location.search).get("launch"),
);
ZamWidget.ready.then(async () => {
    if (!ZamWidget.hasCapability(CAP_SEND))
        showLobbyNote(
            "Zam did not allow this widget to send moves, so you can only watch.",
            true,
        );
    if (ZamWidget.hasCapability(CAP_MEMBERS)) {
        const members = hostRequest("org.matrix.msc2876.read_events", {
            type: "m.room.member",
            state_key: true,
        })
            .then((r) => {
                if (!r || !Array.isArray(r.events)) return;
                r.events.forEach(takeMember);
                renderLobby();
                if (view.gid) refresh();
            })
            .catch(() => {});
        await Promise.race([
            members,
            new Promise((ok) => setTimeout(ok, 2000)),
        ]);
    }
    await loadRoom();
    if (startLaunch) launch(startLaunch);
    else if (view.gid) refresh();
});

// every button gives a short click; cards and option buttons have their own sounds
document.addEventListener(
    "click",
    (e) => {
        const b = e.target.closest("button, label.side-card");
        if (!b || b.classList.contains("card") || b.classList.contains("opt-choice") || b.id === "deck") return;
        sound("click", { v: 0.7 });
    },
    true,
);
function paintMusic() {
    for (const b of document.querySelectorAll("[data-music-toggle]")) {
        b.classList.toggle("off", !musicEnabled());
        b.title = musicEnabled() ? "Music on" : "Music off";
        b.setAttribute("aria-pressed", musicEnabled() ? "false" : "true");
    }
}
for (const b of document.querySelectorAll("[data-music-toggle]"))
    b.addEventListener("click", () => {
        setMusicEnabled(!musicEnabled());
        paintMusic();
    });
paintMusic();
if (!view.gid) music("menu");

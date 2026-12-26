// Moving between the lobby and games: which game may open, and that nothing of one shows in the next.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { legalActions, rng, sha256, wireAct } from "../rules.js";
import { ZamWidget } from "../widget-api.js";
import { costHovered, detailCard, lobbyNote, say, sentence, showCardDetail, showCost, turnBand } from "../view/store.js";
import { joinOpenGame, rematch, resign, startPractice, startRoomGame } from "./actions.js";
import { showResult, shownResult } from "./ending.js";
import { launch, openLaunched } from "./launch.js";
import { sendAct } from "./moves.js";
import { opened, openState } from "./open-game.js";
import { ingestRedaction } from "./redact.js";
import { ingest, isDone } from "./room.js";
import { createScenes, figuresOf } from "./scenes.js";
import { closeGame, curGame, openGame, refresh } from "./screens.js";
import { playFx } from "./sound.js";
import { deleted, EVENT_TYPE, gameEvents, games, me, newEventGame, seenEvents, ui } from "./state.js";
import { turnState } from "./turn.js";

vi.hoisted(() => {
    const kept = new Map();
    globalThis.window = { parent: null, addEventListener() {}, localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) } };
    window.parent = window;
    globalThis.document = { getElementById: () => null };
    globalThis.location = { search: "" };
    globalThis.requestAnimationFrame = () => 0;
});
vi.mock("../audio.js", () => ({ sound() {}, music() {}, cardSound() {} }));
vi.mock("../sfx.js", () => ({ Sfx: { play() {}, cancel() {}, later() {} } }));
vi.mock("./board-view.js", () => ({ draw: () => showOnBoard(), resize() {}, worldHex() {} }));
vi.mock("./members.js", () => ({ nameOf: (user) => user }));
vi.mock("./sync.js", () => ({ loadRoom: async () => {}, readWholeGame: async () => {} }));
vi.mock("../ai.js", async () => {
    const rules = await import("../rules.js");
    return { LEVELS: ["easy"], thinkMove: async (st) => rules.legalActions(st).map((act) => (act.t === "play" ? rules.wireAct(act) : act))[0] };
});

const FOE = "@ben:x";
const [MY_SEED, FOE_SEED] = ["a".repeat(32), "b".repeat(32)];
const GID = "0123456789abcdef";
const OTHER = "fedcba9876543210";
const seconds = (n) => vi.advanceTimersByTimeAsync(n * 1000);

let eventCount = 0;
/** What the page does with an event from the room (see game.js). */
function receive(sender, gid, content) {
    eventCount++;
    const g = ingest({ type: EVENT_TYPE, sender, event_id: "e" + eventCount, origin_server_ts: eventCount, content: { v: 1, game: gid, ...content } }, true);
    if (g) openLaunched(g.gid);
    return g;
}
const invite = (gid) => receive(FOE, gid, { kind: "new", side: 1, seed_hash: sha256(FOE_SEED) });
/** A dealt room game in which this player has the dragon. */
function dealt(gid) {
    receive(me, gid, { kind: "new", side: 0, seed_hash: sha256(MY_SEED) });
    receive(FOE, gid, { kind: "join", seed: FOE_SEED });
    receive(me, gid, { kind: "start", seed: MY_SEED });
    return games.get(gid);
}
const deleteByFoe = (gid) => ingestRedaction({ type: "m.room.redaction", sender: FOE, redacts: "x", content: { reason: "Deleted Wyrm Hunt game " + gid } });
/** The open game is won by the player, with its closing scene. */
function win(g) {
    g.state = { ...g.state, winner: 0 };
    playFx([], 0);
    refresh();
}

/** A board without a picture, on which every scene is over at once but the last. */
function plainBoard() {
    const board = { time: 0, reset() {}, stand() {}, hold() {}, mark() {}, perform: () => new Map(), isMoving: () => false };
    const scenes = createScenes(board, showResult);
    let clock = 0;
    const step = (seconds) => {
        board.time += seconds;
        scenes.run();
    };
    return {
        play: (fx, winner, reason, onStart) => scenes.play({ fx, winner, reason, onStart }),
        update: (view) => scenes.show(view),
        hasPlayedOut: () => scenes.hasPlayedOut,
        resetEnding: () => scenes.reset(),
        setActive(isOn) {
            clearInterval(clock);
            if (isOn) clock = setInterval(() => scenes.advance(0.05, step), 50);
        },
    };
}
/** Shows the open game on the board (see draw in board-view.js). */
function showOnBoard() {
    const g = curGame();
    if (g?.state) ui.board3d.update({ ...figuresOf(g.state), over: !!isDone(g) && !g.cancelled });
}

/** Back to a lobby without games. */
function startOver() {
    closeGame();
    for (const kept of [games, deleted, seenEvents, gameEvents, newEventGame]) kept.clear();
    eventCount = 0;
}

beforeEach(() => {
    vi.useFakeTimers();
    startOver();
    ZamWidget.hasCapability = () => true;
    ZamWidget.sendEvent = vi.fn(async () => ({ event_id: "$sent" + ++eventCount }));
    ui.board3d = plainBoard();
});
afterEach(() => vi.useRealTimers());

describe("nothing of a game shows in the next one", () => {
    it("leaves the band with whose turn it was behind (S1)", () => {
        openGame(dealt(GID).gid);
        playFx([{ t: "turn", side: 1 }]);
        expect(turnBand().text).toBe("The dwarves' turn");
        closeGame();
        openGame(dealt(OTHER).gid);
        expect(turnBand()).toBe(null);
    });

    it("shows the result of a finished game at once, whatever scene another game was playing (S4)", async () => {
        openGame(dealt(GID).gid);
        win(curGame());
        const finished = dealt(OTHER);
        finished.state = { ...finished.state, winner: 1 };
        closeGame();
        openGame(OTHER);
        await seconds(0.1);
        expect(shownResult().title).toBe("Defeat");
    });

    it("closes a card's details with their game, also when the opponent deletes it (S5)", () => {
        openGame(dealt(GID).gid);
        showCardDetail(3);
        deleteByFoe(GID);
        expect(curGame()).toBe(null);
        openGame(dealt(OTHER).gid);
        expect(detailCard()).toBe(-1);
    });

    it("lets a sentence stay longer the longer it is", async () => {
        openGame(dealt(GID).gid);
        const short = say("Taken.");
        const long = say("Strike 1 and Rally 1: none of your dwarves is next to the dragon. Crossbow 2: your Archer isn't in a straight line with the dragon. Net: the dragon is already caught.");
        expect([short.seconds, long.seconds > 9, long.seconds < 11]).toEqual([4.5, true, true]);
        // the timer clears what no rail shows, but not before its time
        await seconds(9);
        expect(sentence()).toBe(long);
        await seconds(6);
        expect(sentence()).toBe(null);
    });

    it("leaves warnings, the hovered cost and an armed button behind", async () => {
        openGame(dealt(GID).gid);
        say("It's not your turn.");
        showCost(true);
        resign();
        await seconds(2);
        openGame(dealt(OTHER).gid);
        expect([sentence(), costHovered(), opened().armed]).toEqual([null, false, null]);
        // the first game's timer must not disarm this one's button
        resign();
        await seconds(2);
        expect(opened().armed).toBe("resign");
        await seconds(2);
        expect(opened().armed).toBe(null);
    });

    it("says in the lobby what went wrong in a game that has closed", async () => {
        ZamWidget.sendEvent = vi.fn(() => new Promise((_, reject) => setTimeout(() => reject(new Error("offline")), 1000)));
        openGame(dealt(GID).gid);
        resign();
        resign();
        openGame(dealt(OTHER).gid);
        // after the last try
        await seconds(120);
        expect(sentence()).toBe(null);
        expect(lobbyNote().text).toBe("Game with @ben:x: You haven't resigned. Check your connection and try again.");
    });
});

describe("the result of a game", () => {
    it("shows once the closing scene has played, and stays", async () => {
        openGame(dealt(GID).gid);
        win(curGame());
        await seconds(4);
        expect(shownResult()).toBe(null);
        await seconds(2);
        expect(shownResult().title).toBe("Victory");
        await seconds(10);
        expect(shownResult().title).toBe("Victory");
    });

    it("shows again when a win is taken back and the game is won again (S3)", async () => {
        const g = dealt(GID);
        openGame(GID);
        const before = g.state;
        win(g);
        await seconds(8);
        expect(shownResult()).not.toBe(null);
        g.state = before;
        refresh();
        expect(shownResult()).toBe(null);
        await seconds(8);
        expect(shownResult()).toBe(null);

        win(g);
        await seconds(4);
        expect(shownResult()).toBe(null);
        await seconds(2);
        expect(shownResult().title).toBe("Victory");
    });
});

describe("only a game the player still waits for opens", () => {
    it("opens the game of a message when the room brings it", () => {
        launch(GID);
        expect(curGame()).toBe(null);
        invite(GID);
        expect(curGame().gid).toBe(GID);
    });

    it("leaves the player in the practice game they have started since (S2)", () => {
        launch(GID);
        startPractice(0, "easy");
        const practice = curGame();
        invite(GID);
        expect(curGame()).toBe(practice);
    });

    it("leaves the player in the practice game when their challenge arrives late (S2)", async () => {
        ZamWidget.sendEvent = vi.fn(() => new Promise((resolve) => setTimeout(() => resolve({ event_id: "$late" }), 3000)));
        startRoomGame(0);
        startPractice(0, "easy");
        const practice = curGame();
        await seconds(5);
        expect(games.has("$late")).toBe(true);
        expect(curGame()).toBe(practice);
    });

    it("opens a challenge, and stays in the lobby when it can't be sent", async () => {
        await startRoomGame(0);
        expect(curGame().creator).toBe(me);
        closeGame();
        ZamWidget.sendEvent = vi.fn(async () => Promise.reject(new Error("offline")));
        await startRoomGame(0);
        expect(openState()).toBe("lobby");
    });

    it("keeps the finished game on screen until its rematch is there", async () => {
        const g = dealt(GID);
        openGame(GID);
        win(g);
        const made = rematch(false);
        expect([openState(), curGame()]).toEqual(["opening", g]);
        await made;
        expect([openState(), curGame().rematchOf]).toEqual(["game", GID]);
    });

    it("stops waiting once the player plays on in the open game", () => {
        openGame(dealt(GID).gid);
        launch(OTHER);
        sendAct({ t: "keep" });
        invite(OTHER);
        expect(curGame().gid).toBe(GID);
    });

    it("stops waiting once the player joins the open game", async () => {
        invite(GID);
        openGame(GID);
        launch(OTHER);
        const joined = joinOpenGame();
        invite(OTHER);
        await joined;
        expect(curGame().gid).toBe(GID);
    });

    it("says over the open game that the awaited one was deleted", () => {
        openGame(dealt(GID).gid);
        launch(OTHER);
        deleteByFoe(OTHER);
        expect([openState(), curGame().gid]).toEqual(["game", GID]);
        expect(sentence().text).toBe(FOE + " deleted that game.");
    });

    it("stops waiting for a game that is deleted, and says so", () => {
        launch(GID);
        deleteByFoe(GID);
        expect(openState()).toBe("lobby");
        launch(GID);
        expect([openState(), lobbyNote().text]).toEqual(["lobby", "That game was deleted."]);
    });
});

describe("a random visit", () => {
    /**
     * Opens, leaves, plays, finishes and deletes games in any order, with messages, challenges and
     * rematches that arrive late or never. `wanted` and `screen` follow by hand what the player asked for;
     * `since` counts what has been done in the open game since it opened.
     */
    async function visit(seed, steps) {
        const random = rng(sha256(seed).slice(0, 32));
        // the deals are the same every run too
        const deals = rng(sha256(seed + "deals").slice(0, 32));
        window.crypto = { getRandomValues: (bytes) => bytes.forEach((_, i) => (bytes[i] = deals() & 255)) };
        const pick = (list) => list[random() % list.length];
        const gids = Array.from({ length: 12 }, (_, i) => sha256(seed + i).slice(0, 16));
        ZamWidget.sendEvent = vi.fn(
            (type, content) =>
                new Promise((resolve, reject) => {
                    const isLost = random() % 4 === 0;
                    setTimeout(() => (isLost ? reject(new Error("offline")) : resolve({ event_id: content.kind + ++eventCount })), random() % 4000);
                }),
        );
        let screen = null; // the record of the open game
        let wanted = null; // { gid } or { made: true }: what the player waits for
        let since; // when the game opened, whether it was over then, when it was won last, and what can have shown in it
        const seen = { opened: 0, cameByItself: 0, results: 0 };
        const at = () => performance.now();
        /** The player did something of their own: the screen may change to what it changed to. */
        const chose = () => (wanted = null);

        const steppers = {
            practice: () => (chose(), startPractice(random() % 2, "easy")),
            tap() {
                if (!games.size) return;
                chose();
                openGame(pick([...games.keys()]));
            },
            leave: () => (chose(), closeGame()),
            message() {
                const gid = pick(gids);
                // a game that is here opens at once
                wanted = deleted.has(gid) || games.has(gid) ? null : { gid };
                // says that the game was deleted
                if (opened() && deleted.has(gid)) since.warned = true;
                launch(gid);
            },
            arrives: () => void dealt(pick(gids)),
            challenge() {
                wanted = { made: true };
                startRoomGame(random() % 2);
            },
            rematch() {
                const g = curGame();
                if (!g || !isDone(g) || !g.state || !g.players.every(Boolean) || !g.players.includes(me)) return;
                wanted = g.local ? null : { made: true };
                rematch(random() % 2 === 0);
            },
            play() {
                const g = curGame();
                if (!g?.state || turnState() === "watching") return;
                wanted = null;
                since.played = true;
                const act = pick(legalActions(g.state));
                sendAct(act.t === "play" ? wireAct(act) : act);
            },
            wins() {
                const g = curGame();
                if (!g?.state || isDone(g)) return;
                since.wonAt = at();
                win(g);
            },
            takeBack() {
                const g = curGame();
                if (!g?.state || !isDone(g) || g.cancelled || g.resigns?.length) return;
                g.state = { ...g.state, winner: -1 };
                g.resignedBy = -1;
                since.wonAt = 0;
                since.wasOver = false;
                refresh();
            },
            looksAround() {
                if (!opened()) return;
                since.looked = true;
                showCardDetail(random() % 5);
                showCost(true);
                say("Hello");
                opened().hover = opened().handHover = 1;
                if (random() % 2) resign();
            },
            deleted() {
                const gid = pick(gids);
                if (!games.has(gid)) return;
                deleteByFoe(gid);
                if (wanted?.gid === gid) wanted = null;
            },
        };
        const names = Object.keys(steppers);

        /** Compares the screen with what the player asked for. */
        function check(name) {
            const open = opened();
            const place = (what) => `${seed}, ${name}: ${what}`;
            if (open !== screen) {
                if (open && !["practice", "tap", "rematch", "message"].includes(name)) {
                    // it came by itself: then it is the one the player waited for
                    const isWanted = wanted && (wanted.made ? curGame().creator === me && !curGame().local : wanted.gid === open.gid || games.get(wanted.gid)?.merged === open.gid);
                    if (!isWanted) throw new Error(place(`${open.gid} opened, the player waits for ${JSON.stringify(wanted)}`));
                    seen.cameByItself++;
                }
                if (open) seen.opened++;
                if (!open && !["leave", "deleted"].includes(name)) throw new Error(place("the game closed"));
                if (open) wanted = null;
                screen = open;
                since = { openedAt: at(), wasOver: open && isDone(curGame()), wonAt: 0, played: false, looked: name === "looksAround" };
            }
            // a challenge or rematch that could not be sent
            if (wanted?.made && openState() !== "opening") wanted = null;
            if (openState() !== (wanted ? "opening" : open ? "game" : "lobby")) throw new Error(place(`the player waits for ${JSON.stringify(wanted)}, and the state is ${openState()}`));

            const shown = shownResult();
            if (!open) {
                expect([sentence(), detailCard(), turnBand(), costHovered(), shown], place("something shows in the lobby")).toEqual([null, -1, null, false, null]);
                return;
            }
            const g = curGame();
            if (!since.looked) expect([detailCard(), costHovered(), open.hover, open.handHover, open.armed], place("something of another game")).toEqual([-1, false, -1, -1, null]);
            // the computer plays on in practice games
            if (!since.played && !g.local && turnBand()) throw new Error(place("the turn band of another game"));
            // a send of this game that failed after the player had left it and come back is news of its own
            const isOwnNews = /wasn't sent|haven't resigned|couldn't be created/.test(sentence()?.text);
            if (!since.played && !since.looked && !since.warned && !isOwnNews && sentence()) throw new Error(place(`"${sentence().text}" from another game`));
            if (shown) seen.results++;
            if (shown && (!isDone(g) || g.cancelled)) throw new Error(place("a result while the game goes on"));
            if (shown && since.wonAt && at() < since.wonAt + 5000) throw new Error(place("the result came before the end of its scene"));
            if (since.wasOver && !g.cancelled && open.result !== "shown" && at() > since.openedAt + 600) throw new Error(place("the result of a finished game waits"));
            if (since.wonAt && isDone(g) && open.result !== "shown" && at() > since.wonAt + 5600) throw new Error(place("the result never came"));
        }
        for (let i = 0; i < steps; i++) {
            const name = pick(names);
            steppers[name]();
            check(name);
            await vi.advanceTimersByTimeAsync(pick([0, 50, 700, 3000, 8000]));
            check(`time after ${name}`);
        }
        return seen;
    }

    it("opens only games the player waits for, and shows nothing of the last game in the next", { timeout: 60_000 }, async () => {
        const total = { opened: 0, cameByItself: 0, results: 0 };
        for (let i = 0; i < 40; i++) {
            startOver();
            const seen = await visit("visit" + i, 120);
            for (const key in total) total[key] += seen[key];
        }
        // the visits were not idle
        for (const key in total) expect(total[key], key).toBeGreaterThan(50);
    });
});

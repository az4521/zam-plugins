// The player's messages to the room, with a fake room: whatever it does with them, each one ends, and the player hears of it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actorOf, legalActions, rng, sha256, wireAct } from "../rules.js";
import { ZamWidget } from "../widget-api.js";
import { promptOf, statusOf } from "../view/model.js";
import { lobbyNote, sentence, showLobbyNote } from "../view/store.js";
import { isChallenging, joinOpenGame, rematch, resign, startRoomGame } from "./actions.js";
import { RETRY_AFTER } from "./errand.js";
import { revealDue, sendAct } from "./moves.js";
import { opened } from "./open-game.js";
import { sendWaiting } from "./outbox.js";
import { ingestRedaction } from "./redact.js";
import { canJoin, ingest, isDone, seatOf, takeDirectMove } from "./room.js";
import { closeGame, curGame, openGame, refresh } from "./screens.js";
import { deleted, EVENT_TYPE, gameEvents, games, me, mySeeds, newEventGame, seenEvents } from "./state.js";
import { turnState } from "./turn.js";

vi.hoisted(() => {
    const kept = new Map();
    globalThis.window = { parent: null, addEventListener() {}, localStorage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) } };
    window.parent = window;
    globalThis.document = { getElementById: () => null, documentElement: { dataset: {} } };
    globalThis.location = { search: "" };
    globalThis.requestAnimationFrame = () => 0;
});
vi.mock("../audio.js", () => ({ sound() {}, music() {}, cardSound() {} }));
vi.mock("../sfx.js", () => ({ Sfx: { play() {}, cancel() {}, later() {} } }));
vi.mock("./board-view.js", () => ({ draw() {}, resize() {}, worldHex() {} }));
vi.mock("./members.js", () => ({ nameOf: (user) => user }));
vi.mock("./invite.js", () => ({ postInvite: async () => {} }));
// Solid does not redraw in node: each redraw checks instead that the open game is whole, as the components need it
vi.mock("../view/store.js", async (original) => ({ ...(await original()), refreshView: () => checkScreen() }));
vi.mock("./sync.js", () => ({ loadRoom: async () => {}, reloadRoom: async () => {}, readWholeGame: async () => {} }));

const FOE = "@ben:x";
const [MY_SEED, FOE_SEED] = ["a".repeat(32), "b".repeat(32)];
const GID = "0123456789abcdef";
const OTHER = "fedcba9876543210";
const seconds = (n) => vi.advanceTimersByTimeAsync(n * 1000);

const faults = [];
function checkScreen() {
    const g = curGame();
    if (opened() && !g) faults.push("the open game is gone from the games");
    if (g && !g.state && turnState() !== "watching") faults.push(`the turn machine is at "${turnState()}" in a game that is not dealt`);
}

let eventCount = 0;
/** What the page does with an event from the room (see game.js). */
function take(event) {
    const g = ingest(event, true);
    if (!g) return;
    sendWaiting(g);
    revealDue();
    refresh();
}
function receive(sender, gid, content) {
    eventCount++;
    take({ type: EVENT_TYPE, sender, event_id: "e" + eventCount, origin_server_ts: Date.now(), content: { v: 1, game: gid, ...content } });
}
/** A game this player has made with the dragon, and that the other one has joined: the cards are to be dealt. */
function joined(gid) {
    mySeeds.set(gid, MY_SEED);
    receive(me, gid, { kind: "new", side: 0, seed_hash: sha256(MY_SEED) });
    receive(FOE, gid, { kind: "join", seed: FOE_SEED });
    return games.get(gid);
}
/** The same game with its cards dealt. */
function dealt(gid) {
    receive(me, gid, { kind: "new", side: 0, seed_hash: sha256(MY_SEED) });
    receive(FOE, gid, { kind: "join", seed: FOE_SEED });
    receive(me, gid, { kind: "start", seed: MY_SEED });
    return games.get(gid);
}
/** A rematch the other player has posted, with a seat kept for this player. */
const invite = (gid) => receive(FOE, gid, { kind: "new", side: 0, seed_hash: sha256(FOE_SEED), opponent: me });

const deleteByFoe = (gid) => ingestRedaction({ type: "m.room.redaction", sender: FOE, redacts: "x", content: { reason: "Deleted Wyrm Hunt game " + gid } });

/** The room refuses the next `n` messages, and takes the ones after them. */
function refuse(n) {
    let left = n;
    ZamWidget.sendEvent = vi.fn(async () => {
        if (left-- > 0) throw new Error("offline");
        return { event_id: "$sent" + ++eventCount };
    });
}
const sentKinds = () => ZamWidget.sendEvent.mock.calls.map(([, content]) => content.kind);

/** Back to a lobby without games. */
function startOver() {
    closeGame();
    for (const kept of [games, deleted, seenEvents, gameEvents, newEventGame, mySeeds]) kept.clear();
    showLobbyNote("");
}

beforeEach(() => {
    vi.useFakeTimers();
    startOver();
    ZamWidget.hasCapability = () => true;
    refuse(0);
});
afterEach(() => {
    vi.useRealTimers();
    expect(faults.splice(0)).toEqual([]);
});

describe("a message the room does not take at once", () => {
    it("joins a rematch at a later try (R1)", async () => {
        invite(GID);
        refuse(1);
        openGame(GID);
        await seconds(5);
        expect(games.get(GID).joins.map((join) => join.sender)).toEqual([me]);
    });

    it("says that a rematch could not be joined, and joins it when the player tries again (R1)", async () => {
        invite(GID);
        refuse(Infinity);
        openGame(GID);
        await seconds(64);
        expect(sentence().text).toMatch(/couldn't join/);
        // later the prompt still says so, and there is a button for it
        await seconds(60);
        expect(sentence()).toBe(null);
        expect(statusOf(curGame())[0]).toMatch(/haven't joined/);
        expect([canJoin(curGame()), curGame().errands.join.isRunning]).toEqual([true, false]);

        refuse(0);
        joinOpenGame();
        await seconds(1);
        expect(games.get(GID).joins.map((join) => join.sender)).toEqual([me]);
    });

    it("tells a player whose seat went to somebody else that they can only watch", async () => {
        receive(FOE, GID, { kind: "new", side: 0, seed_hash: sha256(FOE_SEED) });
        openGame(GID);
        refuse(Infinity);
        joinOpenGame();
        receive("@eve:x", GID, { kind: "join", seed: MY_SEED });
        receive(FOE, GID, { kind: "start", seed: FOE_SEED });
        await seconds(1);
        expect(sentence().text).toMatch(/Another player joined first/);
        const { length } = sentKinds();
        await seconds(120);
        expect(sentKinds().length).toBe(length);
    });

    it("deals the cards at a later try, without waiting for another event (R2)", async () => {
        refuse(1);
        const g = joined(GID);
        openGame(GID);
        await seconds(5);
        expect(sentKinds()).toEqual(["start", "start"]);
        expect(g.state).not.toBe(null);
    });

    it("says that the cards could not be dealt, and deals them when the player tries again (R2)", async () => {
        refuse(Infinity);
        const g = joined(GID);
        openGame(GID);
        await seconds(64);
        expect(sentence().text).toMatch(/couldn't be dealt/);
        expect(statusOf(g)[0]).toMatch(/couldn't be dealt/);
        refuse(0);
        revealDue();
        // the news is over at once
        expect(sentence()).toBe(null);
        await seconds(1);
        expect(g.state).not.toBe(null);
    });

    it("names the same player in every try to deal the cards", async () => {
        refuse(Infinity);
        joined(GID);
        await seconds(120);
        // an older join comes late, and has the seat for now
        eventCount++;
        take({ type: EVENT_TYPE, sender: "@eve:x", event_id: "e" + eventCount, origin_server_ts: 1, content: { v: 1, game: GID, kind: "join", seed: MY_SEED } });
        expect(games.get(GID).join.sender).toBe("@eve:x");
        await seconds(120);
        const joins = ZamWidget.sendEvent.mock.calls.map(([, content]) => content.join);
        expect(joins.length).toBeGreaterThan(RETRY_AFTER.length + 1);
        expect(new Set(joins).size).toBe(1);
    });

    it("counts a resignation from a clock that is slow as one after the deal", async () => {
        const g = dealt(GID);
        openGame(GID);
        vi.setSystemTime(Date.now() - 3600_000);
        resign();
        resign();
        await seconds(1);
        expect([g.cancelled, g.resignedBy, g.state.winner]).toEqual([false, 0, 1]);
    });

    it("joins a rematch from a game in which it is the player's turn", async () => {
        dealt(OTHER);
        openGame(OTHER);
        expect(turnState()).toBe("hands");
        invite(GID);
        openGame(GID);
        await seconds(1);
        expect(games.get(GID).joins.length).toBe(1);
    });

    it("sends a resignation at a later try, and stops when the game is over meanwhile", async () => {
        const resigned = dealt(GID);
        openGame(GID);
        refuse(1);
        resign();
        resign();
        expect(promptOf(resigned)).toEqual({ title: "", text: "Sending your resignation...", note: "" });
        await seconds(0.5);
        expect(promptOf(resigned).text).toBe("Your resignation hasn't been sent yet. Trying again.");
        await seconds(5);
        expect([isDone(resigned), resigned.resignedBy]).toEqual([true, 0]);

        const left = dealt(OTHER);
        openGame(OTHER);
        refuse(Infinity);
        resign();
        resign();
        await seconds(1);
        receive(FOE, OTHER, { kind: "resign" });
        const { length } = sentKinds();
        await seconds(120);
        expect([sentKinds().length, left.resignedBy, left.state.winner]).toEqual([length, 1, 0]);
    });

    it("stops sending when the game is deleted", async () => {
        dealt(GID);
        openGame(GID);
        refuse(Infinity);
        sendAct({ t: "keep" });
        await seconds(1);
        const moves = () => sentKinds().filter((kind) => kind === "move").length;
        const before = moves();
        deleteByFoe(GID);
        await seconds(120);
        expect(moves()).toBe(before);
        expect(lobbyNote().text).toMatch(/deleted that game/);
    });

    it("stops sending a move when the room has another one in its place", async () => {
        const g = dealt(GID);
        openGame(GID);
        refuse(Infinity);
        sendAct({ t: "keep" });
        // this player's own, from another device
        receive(me, GID, { kind: "move", n: 1, act: { t: "redraw" } });
        const { length } = sentKinds();
        await seconds(120);
        expect([sentKinds().length, g.n, g.last.act]).toEqual([length, 1, { t: "redraw" }]);
    });

    it("posts one challenge at a time, and does not repeat one that may have reached the room", async () => {
        refuse(Infinity);
        startRoomGame(0);
        startRoomGame(1);
        await seconds(120);
        expect(sentKinds()).toEqual(["new"]);
        expect([isChallenging(), lobbyNote().text]).toEqual([false, "The game couldn't be created. Check your connection and try again."]);
    });

    it("leaves a game over that the other player has resigned, also when a move of before is taken back (R3)", async () => {
        const g = dealt(GID);
        openGame(GID);
        refuse(Infinity);
        sendAct({ t: "keep" });
        receive(FOE, GID, { kind: "resign" });
        expect([isDone(g), g.state.winner]).toEqual([true, 0]);
        await seconds(64);
        expect(g.n).toBe(0);
        expect([isDone(g), g.state.winner, g.resignedBy]).toEqual([true, 0, 1]);
        // there is no move to make again
        expect(sentence().text).toBe("Your move wasn't sent, so it was taken back.");
    });

    it("says what to do about a move that could not be sent", async () => {
        dealt(GID);
        openGame(GID);
        refuse(Infinity);
        sendAct({ t: "keep" });
        await seconds(64);
        expect(sentence().text).toBe("Your move wasn't sent. Check your connection and try again.");
        expect(turnState()).toBe("hands");
    });

    describe("when the widget closes before a move is sent", () => {
        const KEEP = { t: "keep" };
        /** What a new visit has: nothing but what the room and the device kept. The old one's tries stop with it. */
        async function reopen() {
            // the try under way fails first, so that its next one has a timer to stop
            await seconds(0.1);
            closeGame();
            vi.clearAllTimers();
            games.clear();
            seenEvents.clear();
            refuse(0);
        }
        /** Makes moves that the room does not take, and closes the widget. */
        async function closeWithUnsent(...acts) {
            dealt(GID);
            openGame(GID);
            refuse(Infinity);
            acts.forEach(sendAct);
            await reopen();
        }
        const moveEvents = () => ZamWidget.sendEvent.mock.calls.map(([, content]) => content).filter(({ kind }) => kind === "move");

        it("makes the move again in the next visit and sends it, once", async () => {
            await closeWithUnsent(KEEP);
            const g = dealt(GID);
            await seconds(1);
            expect(moveEvents().map(({ n, act }) => [n, act])).toEqual([[1, KEEP]]);
            expect([g.n, g.last.act, g.outbox.length]).toEqual([1, KEEP, 0]);

            await reopen();
            dealt(GID);
            await seconds(120);
            expect(moveEvents()).toEqual([]);
        });

        it("keeps the move through a second visit that can't send it either", async () => {
            await closeWithUnsent(KEEP);
            refuse(Infinity);
            dealt(GID);
            await reopen();
            dealt(GID);
            await seconds(1);
            expect(moveEvents().length).toBe(1);
        });

        it("sends nothing when the room has the move after all", async () => {
            await closeWithUnsent(KEEP);
            // the events come together, so nothing is sent before all are read
            const events = [
                [me, { kind: "new", side: 0, seed_hash: sha256(MY_SEED) }],
                [FOE, { kind: "join", seed: FOE_SEED }],
                [me, { kind: "start", seed: MY_SEED }],
                [me, { kind: "move", n: 1, act: KEEP }],
            ];
            events.forEach(([sender, content], i) => ingest({ type: EVENT_TYPE, sender, event_id: "r" + i, origin_server_ts: i, content: { v: 1, game: GID, ...content } }, false));
            sendWaiting(games.get(GID));
            await seconds(120);
            expect([games.get(GID).n, moveEvents()]).toEqual([1, []]);
        });

        it("sends moves on both sides of one by the other player, each when its turn comes", async () => {
            const g = dealt(GID);
            openGame(GID);
            refuse(Infinity);
            sendAct(KEEP);
            const place = legalActions(g.state).find((act) => act.t === "place");
            takeDirectMove(g, FOE, { n: 2, act: place });
            refresh();
            sendAct({ t: "draw" });
            expect(g.outbox.map(({ n }) => n)).toEqual([1, 3]);
            await reopen();

            const again = dealt(GID);
            await seconds(1);
            expect(moveEvents().map(({ n }) => n)).toEqual([1]);
            receive(FOE, GID, { kind: "move", n: 2, act: place });
            await seconds(1);
            expect(moveEvents().map(({ n }) => n)).toEqual([1, 3]);
            expect(again.n).toBe(3);
        });

        it("tells the player instead of making the move on another board", async () => {
            const g = dealt(GID);
            openGame(GID);
            refuse(Infinity);
            sendAct(KEEP);
            const [place, otherPlace] = legalActions(g.state).filter((act) => act.t === "place");
            takeDirectMove(g, FOE, { n: 2, act: place });
            refresh();
            sendAct({ t: "draw" });
            await reopen();

            dealt(GID);
            await seconds(1);
            receive(FOE, GID, { kind: "move", n: 2, act: otherPlace });
            await seconds(1);
            expect(moveEvents().map(({ n }) => n)).toEqual([1]);
            expect(lobbyNote().text).toMatch(/Your last move wasn't sent, and the game has changed since/);
        });

        it("forgets the move when every try has failed or the game is deleted", async () => {
            for (const end of [() => seconds(64), async () => deleteByFoe(GID)]) {
                startOver();
                dealt(GID);
                openGame(GID);
                refuse(Infinity);
                sendAct(KEEP);
                await end();
                await reopen();
                deleted.clear();
                dealt(GID);
                await seconds(1);
                expect(moveEvents()).toEqual([]);
            }
        });
    });

    it("takes the lobby's line about an unsent move back once the player has moved again", async () => {
        dealt(GID);
        openGame(GID);
        refuse(Infinity);
        sendAct({ t: "keep" });
        closeGame();
        await seconds(64);
        expect(lobbyNote().text).toMatch(/Your move wasn't sent/);
        openGame(GID);
        refuse(0);
        sendAct({ t: "keep" });
        closeGame();
        expect(lobbyNote()).toBe(null);
    });

    it("takes it back too when the room has the message after all", async () => {
        for (const [content, send] of [[{ kind: "move", n: 1, act: { t: "keep" } }, () => sendAct({ t: "keep" })], [{ kind: "resign" }, () => (resign(), resign())]]) {
            startOver();
            dealt(GID);
            openGame(GID);
            refuse(Infinity);
            send();
            closeGame();
            await seconds(64);
            expect(lobbyNote().text).toMatch(/Check your connection/);
            receive(me, GID, content);
            expect(lobbyNote()).toBe(null);
        }
    });

    it("says in the game that its rematch could not be posted (R4)", async () => {
        const g = dealt(GID);
        receive(FOE, GID, { kind: "resign" });
        openGame(GID);
        refuse(Infinity);
        rematch(false);
        await seconds(1);
        expect(curGame()).toBe(g);
        expect(sentence()?.text).toMatch(/rematch/);
        expect(lobbyNote()).toBe(null);
    });
});

describe("a random room", () => {
    const LONGEST_ANSWER = 6; // seconds until the room answers
    const LONGEST_ERRAND = RETRY_AFTER.reduce((sum, wait) => sum + wait) + (RETRY_AFTER.length + 1) * LONGEST_ANSWER;

    /**
     * Plays, resigns, joins, leaves and deletes games in any order, in a room that takes messages, loses them, or takes
     * them and says it did not, and brings each one back early, late or never before its answer.
     */
    async function visit(seed, steps) {
        const random = rng(sha256(seed).slice(0, 32));
        const seeds = rng(sha256(seed + "seeds").slice(0, 32));
        window.crypto = { getRandomValues: (bytes) => bytes.forEach((_, i) => (bytes[i] = seeds() & 255)) };
        const pick = (list) => list[random() % list.length];
        const gids = Array.from({ length: 5 }, (_, i) => sha256(seed + i).slice(0, 16));
        const seen = { done: 0, failed: 0, dropped: 0, resigned: 0, dealt: 0, moves: 0 };
        let isOnline = true;

        const record = []; // the messages of this player that the room has
        const inFlight = new Set(); // tries without an answer, by message
        ZamWidget.sendEvent = vi.fn((type, content) => {
            const key = [content.game, content.kind, content.n].join();
            const before = record.filter((c) => c.game === content.game && c.kind === "move").map((c) => c.n);
            if (content.kind === "move") {
                if (content.n > 1 && !hasMove(content.game, content.n - 1, before)) faults.push(`move ${content.n} was sent before the one before it`);
                const shown = games.get(content.game)?.early.find((move) => move.n === content.n);
                if (shown?.act !== content.act) faults.push(`move ${content.n} was sent, and it is not waiting for the room any more`);
            } else if (inFlight.has(key) && content.kind !== "new") faults.push(`two tries of ${key} at once`);
            inFlight.add(key);
            return new Promise((resolve, reject) => {
                const isTaken = isOnline && random() % 4 !== 0;
                const isLost = !isTaken || random() % 4 === 0;
                const event_id = "$mine" + ++eventCount;
                const event = { type, sender: me, event_id, origin_server_ts: Date.now(), content };
                const answerAfter = (random() % LONGEST_ANSWER) * 1000;
                if (isTaken) {
                    record.push(content);
                    setTimeout(() => take(event), (random() % 20) * 1000);
                }
                setTimeout(() => {
                    inFlight.delete(key);
                    if (isLost) reject(new Error("offline"));
                    else resolve({ event_id });
                }, answerAfter);
            });
        });
        const foeMoves = new Set();
        const hasMove = (gid, n, mine) => mine.includes(n) || foeMoves.has(gid + n);

        const isOurs = (g) => g?.state && seatOf(g, me) !== -1 && seatOf(g, FOE) !== -1 && !isDone(g);
        const oneOf = (test) => pick([...games.values()].filter(test).concat(null));
        const steppers = {
            weather: () => (isOnline = random() % 3 !== 0),
            created: () => games.has(gids[0]) || (mySeeds.set(gids[0], MY_SEED), gids.push(gids.shift()), receive(me, gids.at(-1), { kind: "new", side: random() % 2, seed_hash: sha256(MY_SEED) })),
            invited() {
                const gid = pick(gids);
                if (!games.has(gid)) receive(FOE, gid, { kind: "new", side: random() % 2, seed_hash: sha256(FOE_SEED), ...(random() % 2 && { opponent: me }) });
            },
            foeJoins() {
                const g = oneOf((o) => o.creator === me && !o.join);
                if (g) receive(FOE, g.gid, { kind: "join", seed: FOE_SEED });
            },
            foeDeals() {
                const g = oneOf((o) => o.creator === FOE && o.join && !o.creatorSeed);
                if (g) receive(FOE, g.gid, { kind: "start", seed: FOE_SEED, join: g.join.id });
            },
            foeMoves() {
                // the other player answers what the room has
                const g = oneOf((o) => isOurs(o) && !o.early.length && turnOf(o) === FOE);
                if (!g) return;
                foeMoves.add(g.gid + (g.n + 1));
                receive(FOE, g.gid, { kind: "move", n: g.n + 1, act: actOf(g) });
            },
            foeResigns() {
                const g = random() % 3 ? null : oneOf(isOurs);
                if (g) receive(FOE, g.gid, { kind: "resign" });
            },
            strangerJoins() {
                const g = oneOf((o) => o.creator === FOE && !o.state && o.players.includes(null));
                if (!g) return;
                receive("@eve:x", g.gid, { kind: "join", seed: MY_SEED });
                receive(FOE, g.gid, { kind: "start", seed: FOE_SEED, join: g.join.id });
            },
            foeDeletes() {
                const gid = random() % 5 ? null : pick(gids);
                if (games.has(gid)) deleteByFoe(gid);
            },
            open: () => games.size && openGame(pick([...games.keys()])),
            close: () => closeGame(),
            join: () => curGame() && canJoin(curGame()) && joinOpenGame(),
            deal: () => revealDue(),
            play() {
                const g = curGame();
                if (!isOurs(g) || turnOf(g) !== me) return;
                sendAct(actOf(g));
                seen.moves++;
            },
            resigns() {
                const g = curGame();
                if (!g || isDone(g) || seatOf(g, me) === -1 || random() % 3) return;
                opened().armed = "resign";
                resign();
            },
            again() {
                const g = curGame();
                if (g?.state && isDone(g) && !g.cancelled && seatOf(g, me) !== -1) rematch(random() % 2 === 0);
            },
        };
        const turnOf = (g) => g.players[actorOf(g.state)];
        const actOf = (g) => {
            const act = pick(legalActions(g.state));
            return act.t === "play" ? wireAct(act) : act;
        };

        const since = new Map(); // running errand -> when it began
        const resigned = new Set(); // the games the room has a resignation of, after their deal
        const states = new Map();
        const errandsOf = (g) => [...Object.values(g.errands), ...g.outbox.map((move) => move.errand)];
        function check(name) {
            const place = (what) => new Error(`${seed}, ${name}: ${what}`);
            // from sends too, where an error would only be a failed try
            if (faults.length) throw place(faults.splice(0).join(", "));
            for (const g of games.values()) {
                const { join, start, resign: resignation } = g.errands;
                const isHere = (list) => list.some((event) => event.sender === me);
                if ((join?.isRunning && isHere(g.joins)) || (start?.isRunning && g.creatorSeed) || (resignation?.isRunning && isHere(g.resigns))) throw place("the room has brought a message that is still being sent");
                for (const errand of errandsOf(g)) {
                    if (!errand.isRunning) since.delete(errand);
                    else if (!since.has(errand)) since.set(errand, Date.now());
                    else if (Date.now() - since.get(errand) > (LONGEST_ERRAND + 2) * 1000) throw place("a message is on its way for ever");
                }
                for (const [kind, errand] of Object.entries(g.errands)) {
                    const before = states.get(errand);
                    states.set(errand, errand.state);
                    if (before === errand.state || !before) continue;
                    if (errand.state === "done") {
                        seen.done++;
                        if (kind !== "rematch" && !record.some((c) => c.game === g.gid && c.kind === kind)) throw place(`${kind} is done, and the room does not have it`);
                    }
                    if (errand.state === "idle") seen.dropped++;
                    if (errand.state === "failed") {
                        seen.failed++;
                        // in the rail of the game, else in the lobby, whose one line another failure may have taken since
                        const news = opened()?.gid === g.gid ? sentence() : lobbyNote();
                        if (!news || !/Check your connection|was taken back/.test(news.text)) throw place(`${kind} failed without a word`);
                    }
                }
                if (g.resigns.length && g.state && !g.cancelled) resigned.add(g.gid);
                if (resigned.has(g.gid) && !isDone(g)) throw place("a resigned game goes on");
            }
            seen.resigned = resigned.size;
            seen.dealt = [...games.values()].filter((g) => g.state).length;
        }
        const names = Object.keys(steppers).concat("play", "play", "play", "foeMoves", "foeMoves", "foeMoves", "foeJoins", "foeDeals", "join", "open");
        for (let i = 0; i < steps; i++) {
            const name = pick(names);
            steppers[name]();
            check(name);
            for (let s = pick([0, 0, 1, 4, 12]); s > 0; s--) {
                await seconds(1);
                check("time after " + name);
            }
        }
        for (let s = 0; s < LONGEST_ERRAND + 30; s++) {
            await seconds(1);
            check("the end");
        }
        for (const g of games.values()) {
            expect(errandsOf(g).filter((errand) => errand.isRunning), seed).toEqual([]);
            expect(g.outbox, seed).toEqual([]);
        }
        return seen;
    }

    it("never leaves a message on its way for ever, and a resigned game stays over", { timeout: 60_000 }, async () => {
        const total = {};
        for (let i = 0; i < 200; i++) {
            startOver();
            const seen = await visit("room" + i, 200);
            for (const key in seen) total[key] = (total[key] ?? 0) + seen[key];
        }
        // the visits were not idle
        for (const key in total) expect(total[key], key).toBeGreaterThan(20);
    });
});

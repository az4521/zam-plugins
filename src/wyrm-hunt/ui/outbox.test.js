import "./room-stubs.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { legalActions, sha256 } from "../rules.js";
import { ZamWidget } from "../widget-api.js";
import { sendingNote } from "../view/model.js";
import { reportFailure } from "../view/store.js";
import { lastRecorded } from "./early.js";
import { queueMove, sendWaiting } from "./outbox.js";
import { ingest, playOwnMove, takeDirectMove } from "./room.js";
import { EVENT_TYPE, games, me, seenEvents } from "./state.js";

vi.mock("../sfx.js", () => ({ Sfx: { cancel() {}, play() {} } }));
vi.mock("../view/store.js", () => ({ reportFailure: vi.fn(), refreshView() {} }));
vi.mock("./screens.js", () => ({ refresh() {} }));

const OPPONENT = "@ben:x";
const GID = "0123456789abcdef";
const [MY_SEED, THEIR_SEED] = ["a".repeat(32), "b".repeat(32)];

let eventCount = 0;
function receive(sender, content) {
    eventCount++;
    ingest({ type: EVENT_TYPE, sender, event_id: "$" + eventCount, origin_server_ts: eventCount, content: { v: 1, game: GID, ...content } }, true);
}
/** A dealt game in which this player has the dwarves, once the dragon has kept its hand. */
function dealtGame() {
    receive(me, { kind: "new", side: 1, seed_hash: sha256(MY_SEED) });
    receive(OPPONENT, { kind: "join", seed: THEIR_SEED });
    receive(me, { kind: "start", seed: MY_SEED });
    receive(OPPONENT, { kind: "move", n: 1, act: { t: "keep" } });
    return games.get(GID);
}
function play(g, act) {
    playOwnMove(g, act);
    queueMove(g, { n: g.n, content: { v: 1, kind: "move", n: g.n, act }, end: null });
}
const REDRAW = { t: "redraw" };
const placing = (g) => legalActions(g.state).find((act) => act.t === "place");
const sentNumbers = () => ZamWidget.sendEvent.mock.calls.map(([, content]) => content.n);
const seconds = (n) => vi.advanceTimersByTimeAsync(n * 1000);

beforeEach(() => {
    vi.useFakeTimers();
    games.clear();
    seenEvents.clear();
    reportFailure.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("the outbox", () => {
    it("lets the player go on while a move is on its way, and sends the moves in order", async () => {
        ZamWidget.sendEvent = vi.fn((type, { n }) => new Promise((resolve) => setTimeout(() => resolve({ event_id: "$sent" + n }), 5000)));
        const g = dealtGame();
        play(g, REDRAW);
        play(g, placing(g));
        expect(g.n).toBe(3);
        expect(sentNumbers()).toEqual([2]);

        await seconds(3);
        expect(sendingNote(g)).toMatch(/still being sent/);
        await seconds(3);
        expect(sentNumbers()).toEqual([2, 3]);
        await seconds(5);
        expect([lastRecorded(g), g.outbox.length, sendingNote(g)]).toEqual([3, 0, ""]);
    });

    it("tries a failed send again with the same event", async () => {
        ZamWidget.sendEvent = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ event_id: "$sent" });
        const g = dealtGame();
        play(g, REDRAW);
        await seconds(0.5);
        expect(sendingNote(g)).toMatch(/Trying again/);

        await seconds(1);
        const [first, second] = ZamWidget.sendEvent.mock.calls;
        expect(second).toEqual(first);
        expect([lastRecorded(g), sendingNote(g)]).toEqual([2, ""]);
    });

    it("takes the moves back when every try has failed", async () => {
        ZamWidget.sendEvent = vi.fn().mockRejectedValue(new Error("offline"));
        const g = dealtGame();
        const { state } = g;
        play(g, REDRAW);
        play(g, placing(g));

        await seconds(120);
        expect(g.state).toBe(state);
        expect([g.n, g.outbox.length]).toEqual([1, 0]);
        expect(reportFailure).toHaveBeenCalledOnce();
    });

    it("holds the answer to a move that came from device to device until the room has that move", async () => {
        ZamWidget.sendEvent = vi.fn(async (type, { n }) => ({ event_id: "$sent" + n }));
        const g = dealtGame();
        play(g, placing(g));
        await seconds(1);
        const draw = { t: "draw" };
        takeDirectMove(g, OPPONENT, { n: 3, act: draw });
        play(g, legalActions(g.state)[0]);
        await seconds(1);
        expect(sentNumbers()).toEqual([2]);

        receive(OPPONENT, { kind: "move", n: 3, act: draw });
        sendWaiting(g);
        await seconds(1);
        expect(sentNumbers()).toEqual([2, 4]);
        expect(lastRecorded(g)).toBe(4);
    });
});

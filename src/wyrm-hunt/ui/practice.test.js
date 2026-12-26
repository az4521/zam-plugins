// The computer of a practice game goes on playing when its thinking fails.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actorOf, legalActions, wireAct } from "../rules.js";
import { thinkMove } from "../ai.js";
import { BOT, applyLocal, botSoon, newPractice } from "./practice.js";
import { isDone } from "./room.js";
import { closeGame } from "./screens.js";
import { deleted, games, ui } from "./state.js";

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
vi.mock("./board-view.js", () => ({ draw() {}, resize() {}, worldHex() {} }));
vi.mock("./members.js", () => ({ nameOf: (user) => user }));
vi.mock("./sync.js", () => ({ loadRoom: async () => {}, readWholeGame: async () => {} }));
vi.mock("../ai.js", async () => {
    const rules = await import("../rules.js");
    return { LEVELS: ["easy"], thinkMove: vi.fn(async (st) => rules.legalActions(st).map((act) => (act.t === "play" ? rules.wireAct(act) : act))[0]) };
});

const seconds = (n) => vi.advanceTimersByTimeAsync(n * 1000);
const good = thinkMove.getMockImplementation();
const crash = () => Promise.reject(new Error("thinking failed"));

/** The player's own move: the last legal action, so that the game does not stall. */
function playerMoves(g) {
    const legal = legalActions(g.state);
    const act = legal[legal.length - 1];
    return applyLocal(g, g.players[actorOf(g.state)], act.t === "play" ? wireAct(act) : act);
}

beforeEach(() => {
    vi.useFakeTimers();
    closeGame();
    games.clear();
    deleted.clear();
    ui.board3d = null;
    thinkMove.mockReset();
    thinkMove.mockImplementation(good);
    vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

/** A practice game with the computer to move first (the player has the dwarves). */
function started() {
    const g = games.get(newPractice(1, "easy"));
    expect(g.players[actorOf(g.state)]).toBe(BOT);
    return g;
}

describe("the computer when its thinking fails", () => {
    it("still makes a legal move, and warns, when thinking rejects once", async () => {
        thinkMove.mockImplementationOnce(crash);
        const g = started();
        const before = g.state;
        await seconds(10);
        expect(console.warn).toHaveBeenCalledTimes(1);
        expect(g.n).toBeGreaterThan(0);
        expect(g.state).not.toBe(before);
        expect(g.players[actorOf(g.state)] === BOT ? !!g.botTimer : true).toBe(true);
    });

    it("also covers a throw", async () => {
        thinkMove.mockImplementationOnce(() => {
            throw new Error("sync");
        });
        const g = started();
        await seconds(10);
        expect(g.n).toBeGreaterThan(0);
    });

    it("keeps a whole game going when thinking always rejects", async () => {
        thinkMove.mockImplementation(crash);
        const g = started();
        let moves = 0;
        for (let i = 0; i < 400 && moves < 30 && !isDone(g); i++) {
            await seconds(10);
            if (g.players[actorOf(g.state)] !== BOT && !isDone(g)) {
                expect(playerMoves(g)).toBe(true);
                moves++;
                botSoon(g);
            }
        }
        expect(g.n).toBeGreaterThanOrEqual(30);
    });

    it("moves nothing when thinking rejects after the player resigned", async () => {
        thinkMove.mockImplementation(async () => {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            throw new Error("late");
        });
        const g = started();
        await seconds(1);
        g.resignedBy = 1;
        g.state = { ...g.state, winner: 1 - actorOf(g.state) };
        await seconds(10);
        expect(g.n).toBe(0);
        expect(g.botTimer).toBe(0);
    });

    it("moves nothing when thinking rejects after the game was deleted", async () => {
        thinkMove.mockImplementation(async () => {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            throw new Error("late");
        });
        const g = started();
        await seconds(1);
        games.delete(g.gid);
        await seconds(10);
        expect(g.n).toBe(0);
        expect(g.botTimer).toBe(0);
    });

    it("plays as before in a later game, with no warning", async () => {
        thinkMove.mockImplementationOnce(crash);
        started();
        await seconds(10);
        console.warn.mockClear();
        games.clear();
        const g = started();
        await seconds(10);
        expect(g.n).toBeGreaterThan(0);
        expect(console.warn).not.toHaveBeenCalled();
    });
});

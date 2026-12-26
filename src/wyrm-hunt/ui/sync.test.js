// Loading the room's games, with a fake room.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "../rules.js";
import { gamesLoaded, lobbyNote, showLobbyNote } from "../view/store.js";
import { ZamWidget } from "../widget-api.js";
import { ZamGames } from "../zam-games.js";
import { EVENT_TYPE, games, seenEvents } from "./state.js";
import { loadRoom, reloadRoom } from "./sync.js";

vi.hoisted(() => {
    globalThis.window = { parent: null, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
    window.parent = window;
    globalThis.document = { getElementById: () => null };
    globalThis.location = { search: "" };
});
vi.mock("../audio.js", () => ({ sound() {}, music() {}, cardSound() {} }));
vi.mock("../sfx.js", () => ({ Sfx: { play() {}, cancel() {}, later() {} } }));
vi.mock("./board-view.js", () => ({ draw() {}, resize() {}, worldHex() {} }));

const GID = "0123456789abcdef";
const newGame = { type: EVENT_TYPE, sender: "@ben:x", event_id: "$1", origin_server_ts: 1, content: { v: 1, game: GID, kind: "new", side: 1, seed_hash: sha256("a".repeat(32)) } };
const seconds = (n) => vi.advanceTimersByTimeAsync(n * 1000);
/** The reads of game events so far; each load has two, the newest events and the history. */
const reads = () => ZamWidget.readEvents.mock.calls.filter(([type]) => type === EVENT_TYPE).length;

beforeEach(() => {
    vi.useFakeTimers();
    ZamGames.configure({ eventType: EVENT_TYPE });
    games.clear();
    seenEvents.clear();
    showLobbyNote("");
    ZamWidget.readEvents = vi.fn();
});
afterEach(() => vi.useRealTimers());

describe("loading the room", () => {
    it("says that it failed, tries again, and takes that back once a load works", async () => {
        ZamWidget.readEvents.mockRejectedValue(new Error("offline"));
        loadRoom();
        await seconds(0.5);
        expect(lobbyNote().text).toBe("The games in this room couldn't be loaded. Trying again.");
        expect(gamesLoaded()).toBe(false);

        ZamWidget.readEvents.mockImplementation(async (type) => (type === EVENT_TYPE ? [newGame] : []));
        await seconds(2);
        expect([lobbyNote(), gamesLoaded(), games.has(GID)]).toEqual([null, true, true]);
        // and that was the last one
        const before = reads();
        await seconds(120);
        expect(reads()).toBe(before);
    });

    it("tries again also when the redactions take longer than the wait for that", async () => {
        ZamWidget.readEvents.mockImplementation((type) => (type === EVENT_TYPE ? Promise.reject(new Error("offline")) : new Promise((resolve) => setTimeout(() => resolve([]), 3000))));
        loadRoom();
        await seconds(2);
        ZamWidget.readEvents.mockImplementation(async () => []);
        await seconds(2);
        expect(lobbyNote()).toBe(null);
    });

    it("leaves another line in the lobby alone", async () => {
        ZamWidget.readEvents.mockRejectedValue(new Error("offline"));
        loadRoom();
        await seconds(0.5);
        showLobbyNote("Game deleted.");
        ZamWidget.readEvents.mockImplementation(async () => []);
        await seconds(2);
        expect(lobbyNote().text).toBe("Game deleted.");
    });

    it("gives up after some tries, and says what the player can do", async () => {
        ZamWidget.readEvents.mockRejectedValue(new Error("offline"));
        loadRoom();
        await seconds(120);
        expect(lobbyNote().text).toBe("The games in this room couldn't be loaded. Close the game and open it again.");
        const before = reads();
        await seconds(600);
        expect(reads()).toBe(before);
        // a load for another reason works later
        ZamWidget.readEvents.mockImplementation(async () => []);
        await reloadRoom();
        expect(lobbyNote()).toBe(null);
    });

    it("never runs twice at once: who asks meanwhile gets the load under way, and a missing event is looked for after it", async () => {
        let running = 0;
        let most = 0;
        ZamWidget.readEvents.mockImplementation(async (type) => {
            if (type !== EVENT_TYPE) return [];
            most = Math.max(most, ++running);
            await new Promise((resolve) => setTimeout(resolve, 1000));
            running--;
            return [];
        });
        expect(loadRoom()).toBe(loadRoom());
        reloadRoom();
        reloadRoom();
        await seconds(10);
        expect([most, reads()]).toEqual([1, 4]);
    });
});

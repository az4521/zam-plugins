import { beforeEach, describe, expect, it } from "vitest";
import { rng } from "../rules.js";
import { awaited, gameRecord, isOpen, opened, openSend, openState, stopWaiting, waitFor } from "./open-game.js";

const open = (gid, wish) => openSend({ type: "open", record: gameRecord(gid), wish });

beforeEach(() => openSend("close"));

describe("which game is open", () => {
    it("starts in the lobby, with no game and no wish", () => {
        expect([openState(), opened(), awaited()]).toEqual(["lobby", null, null]);
    });

    it("keeps the screen while the player waits, and opens the game they wait for", () => {
        open("a");
        const wish = waitFor("b");
        expect([openState(), isOpen("a")]).toEqual(["opening", true]);
        open("b", wish);
        expect([openState(), isOpen("b"), awaited()]).toEqual(["game", true, null]);
    });

    it("does not open a game for a wish the player has given up", () => {
        for (const turnElsewhere of [() => open("mine"), () => openSend("close"), () => waitFor("other")]) {
            const wish = waitFor("b");
            turnElsewhere();
            const before = [openState(), opened(), awaited()];
            expect(open("b", wish)).toBe(false);
            expect([openState(), opened(), awaited()]).toEqual(before);
        }
    });

    it("goes back to what was on screen when the game can't come", () => {
        stopWaiting(waitFor());
        expect(openState()).toBe("lobby");
        open("a");
        stopWaiting(waitFor());
        expect([openState(), isOpen("a")]).toEqual(["game", true]);
    });

    it("drops the record of a deleted game, and a wish for one", () => {
        open("a");
        waitFor("b");
        openSend({ type: "gone", gid: "a" });
        expect([openState(), opened(), awaited().gid]).toEqual(["opening", null, "b"]);
        openSend({ type: "gone", gid: "b" });
        expect([openState(), awaited()]).toEqual(["lobby", null]);
    });

    it("goes on with a game that is opened again while it is open", () => {
        open("a");
        const record = opened();
        open("a");
        expect(opened()).toBe(record);
    });

    it("never opens a game nobody waits for, whatever happens in whatever order", () => {
        const random = rng("0f".repeat(16));
        const pick = (list) => list[random() % list.length];
        const gids = ["a", "b", "c", "d"];
        // what the player wants, kept by hand: `screen` is the open game, `wish` the one they wait for
        let screen = null;
        let wish = null;
        const wishes = [];
        const events = {
            tap() {
                screen = pick(gids);
                wish = null;
                open(screen);
            },
            ask() {
                const asked = waitFor(pick([...gids, null]));
                // the open game is here already
                wish = screen && asked.gid === screen ? null : asked;
                wishes.push(asked);
            },
            // a game arrives for any wish there ever was
            arrive() {
                const asked = pick(wishes);
                if (!asked) return;
                const gid = asked.gid || pick(gids);
                open(gid, asked);
                if (asked === wish) [screen, wish] = [gid, null];
            },
            fail() {
                const asked = pick(wishes);
                if (asked) stopWaiting(asked);
                if (asked === wish) wish = null;
            },
            leave() {
                openSend("close");
                screen = wish = null;
            },
            deleted() {
                const gid = pick(gids);
                openSend({ type: "gone", gid });
                if (screen === gid) screen = null;
                if (wish?.gid === gid) wish = null;
            },
        };
        const names = Object.keys(events);
        for (let i = 0; i < 100_000; i++) {
            const name = pick(names);
            const before = opened();
            events[name]();
            const state = wish ? "opening" : screen ? "game" : "lobby";
            if (openState() !== state || awaited() !== wish || (opened()?.gid ?? null) !== screen) throw new Error(`event ${i}, ${name}: expected ${state} with ${screen}, got ${openState()} with ${opened()?.gid}`);
            // a record lives from the opening of its game to its closing
            if (before && opened() && (before === opened()) !== (before.gid === screen)) throw new Error(`event ${i}, ${name}: the record of another game`);
        }
    });
});

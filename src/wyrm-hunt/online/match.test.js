import { describe, expect, it } from "vitest";
import { botChoose } from "../ai.js";
import { actorOf, legalActions, sha256 } from "../rules.js";
import {
    answerRematch,
    CLAIM_AFTER_MS,
    claim,
    createMatch,
    join,
    offerRematch,
    play,
    resign,
    updatePresence,
    viewFor,
} from "./match.js";

const T0 = 1_000_000;

/** A match between Ann (dragon, person 0) and Bo (dwarves, person 1), dealt from `seed`. */
function startedMatch(seed = "a") {
    const match = createMatch({
        code: "abcdefghijkmnpqr",
        side: 0,
        name: "Ann",
        token: "t0",
        now: T0,
    });
    join(match, { name: "Bo", token: "t1", seed: sha256(seed), now: T0 });
    return match;
}

/** Plays the computer for whoever has to act, until the game ends. Calls `check` after every move. */
function playOut(match, check) {
    for (let i = 0; i < 600 && match.state.winner === -1; i++) {
        const side = actorOf(match.state);
        const act = botChoose(match.state, "easy");
        expect(
            play(match, match.seats[side], { n: match.n, act }, T0 + i).error,
        ).toBeUndefined();
        check(match);
    }
    expect(match.state.winner).not.toBe(-1);
}

/** Checks that `view` holds no card its viewer may not see. */
function expectHidden(view, viewerSide) {
    const st = view.state;
    for (const side of [0, 1]) {
        expect(st.decks[side].every((c) => c === null)).toBe(true);
        if (side !== viewerSide)
            expect(st.hands[side].every((c) => c === null)).toBe(true);
    }
    const moves = view.moves ?? [view.last].filter(Boolean);
    for (const move of moves)
        if (move.act.t === "discard" && move.side !== viewerSide)
            expect(move.act.cards).toBeUndefined();
}

describe("hidden cards", () => {
    it.each(["a", "b", "c"])(
        "no player or watcher sees a card they may not, through a whole game (deal %s)",
        (seed) => {
            const match = startedMatch(seed);
            playOut(match, (m) => {
                for (const person of [0, 1])
                    expectHidden(
                        viewFor(m, person, true),
                        m.seats.indexOf(person),
                    );
                expectHidden(viewFor(m, -1, true), -1);
            });
            // the players' own hands stay visible to them
            const own = viewFor(match, 0, false).state.hands[0];
            expect(own).toEqual(match.state.hands[0]);
        },
    );

    it("hand and deck sizes stay visible", () => {
        const match = startedMatch();
        const view = viewFor(match, -1, false);
        expect(view.state.hands.map((h) => h.length)).toEqual(
            match.state.hands.map((h) => h.length),
        );
        expect(view.state.decks.map((d) => d.length)).toEqual(
            match.state.decks.map((d) => d.length),
        );
    });
});

describe("moves", () => {
    it("refuses a move from the wrong player, a watcher, and a repeated message", () => {
        const match = startedMatch();
        const act = legalActions(match.state)[0];
        expect(play(match, 1, { n: 0, act }, T0).error).toBe(
            "It's not your turn.",
        );
        expect(play(match, -1, { n: 0, act }, T0).error).toBe(
            "You are watching this game.",
        );
        expect(play(match, 0, { n: 0, act }, T0).error).toBeUndefined();
        expect(play(match, 0, { n: 0, act }, T0).error).toMatch(/moved on/);
        expect(match.n).toBe(1);
    });

    it("gives the seat to the first person who joins", () => {
        const match = createMatch({
            code: "abcdefghijkmnpqr",
            side: 1,
            name: "Ann",
            token: "t0",
            now: T0,
        });
        expect(
            join(match, { name: "Bo", token: "t1", seed: sha256("x"), now: T0 })
                .token,
        ).toBe("t1");
        expect(
            join(match, { name: "Cy", token: "t2", seed: sha256("x"), now: T0 })
                .error,
        ).toBeDefined();
        expect(match.seats).toEqual([1, 0]);
    });

    it("cancels the match when its creator resigns before anyone joined", () => {
        const match = createMatch({
            code: "abcdefghijkmnpqr",
            side: 0,
            name: "Ann",
            token: "t0",
            now: T0,
        });
        resign(match, 0, T0);
        expect(match.cancelled).toBe(true);
        expect(
            join(match, { name: "Bo", token: "t1", seed: sha256("x"), now: T0 })
                .error,
        ).toBeDefined();
    });
});

describe("claiming a win", () => {
    it("is allowed only after the opponent was away for 3 minutes while the claimant was there", () => {
        const match = startedMatch();
        updatePresence(match, new Set([0, 1]), T0);
        // Bo leaves; Ann waits two minutes, leaves for an hour, and comes back for another minute
        updatePresence(match, new Set([0]), T0);
        updatePresence(match, new Set([]), T0 + 2 * 60_000);
        updatePresence(match, new Set([0]), T0 + 62 * 60_000);
        updatePresence(match, new Set([0]), T0 + 63 * 60_000 - 1);
        expect(claim(match, 0, T0).error).toBeDefined();
        updatePresence(match, new Set([0]), T0 + 63 * 60_000);
        expect(match.waited[0]).toBe(CLAIM_AFTER_MS);
        expect(claim(match, 1, T0).error).toBeDefined();
        expect(claim(match, 0, T0).error).toBeUndefined();
        expect(match.state.winner).toBe(0);
        expect(match.state.reason).toBe("claim");
        expect(match.people[0].score).toBe(1);
    });

    it("starts counting again when the opponent comes back", () => {
        const match = startedMatch();
        updatePresence(match, new Set([0]), T0);
        updatePresence(match, new Set([0, 1]), T0 + CLAIM_AFTER_MS - 1);
        updatePresence(match, new Set([0]), T0 + CLAIM_AFTER_MS);
        updatePresence(match, new Set([0]), T0 + CLAIM_AFTER_MS + 1000);
        expect(claim(match, 0, T0).error).toBeDefined();
    });
});

describe("rematch", () => {
    it("swaps sides by default, and the score follows the players", () => {
        const match = startedMatch();
        resign(match, 1, T0);
        expect(match.people.map((p) => p.score)).toEqual([1, 0]);
        offerRematch(match, 1, { keepSides: false }, sha256("r"), T0);
        expect(match.offer).toEqual({ by: 1, seats: [1, 0] });
        answerRematch(match, 0, { accept: true }, sha256("r"), T0);
        expect(match.game).toBe(2);
        expect(match.seats).toEqual([1, 0]);
        expect(match.n).toBe(0);
        // Ann now plays the dwarves; her resignation scores for Bo, the dragon
        resign(match, 0, T0);
        expect(match.people.map((p) => p.score)).toEqual([1, 1]);
        const view = viewFor(match, 1, false);
        expect(view.seats).toEqual([1, 0]);
        expect(view.scores).toEqual([1, 1]);
    });

    it("keeps sides when asked, starts on matching offers and replaces a different one", () => {
        const match = startedMatch();
        resign(match, 0, T0);
        offerRematch(match, 0, { keepSides: true }, sha256("r"), T0);
        offerRematch(match, 1, { keepSides: false }, sha256("r"), T0);
        expect(match.offer).toEqual({ by: 1, seats: [1, 0] });
        expect(match.game).toBe(1);
        offerRematch(match, 0, { keepSides: false }, sha256("r"), T0);
        expect(match.game).toBe(2);
        expect(match.seats).toEqual([1, 0]);
    });

    it("drops a declined offer", () => {
        const match = startedMatch();
        resign(match, 0, T0);
        offerRematch(match, 0, { keepSides: true }, sha256("r"), T0);
        answerRematch(match, 1, { accept: false }, sha256("r"), T0);
        expect(match.offer).toBe(null);
        expect(match.game).toBe(1);
    });
});

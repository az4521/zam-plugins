import "./room-stubs.js";
import { beforeEach, describe, expect, it } from "vitest";
import { CARDS, actorOf, applyAct, dealSeed, fitAlloc, initialState, legalActions, optName, rng, sha256, shuffle, wireAct, woundPlan } from "../rules.js";
import { describeMove, ingest, resolveGame } from "./room.js";
import { EVENT_TYPE, games, seenEvents } from "./state.js";

const ANNA = "@anna:x"; // creates the game and plays the dragon
const BEN = "@ben:x";
const EVE = "@eve:x"; // only watches
const SEEDS = { [ANNA]: "a".repeat(32), [BEN]: "b".repeat(32) };

/** The acts of one whole game, random but the same every run, and the state they end in. */
function playGame(seed) {
    const random = rng(sha256(seed).slice(0, 32));
    let state = initialState(dealSeed(SEEDS[ANNA], SEEDS[BEN]));
    const moves = [];
    while (state.winner === -1) {
        const actions = legalActions(state);
        const chosen = actions[random() % actions.length];
        const plan = chosen.t === "play" && woundPlan(state, chosen);
        const act = chosen.t === "play" ? wireAct(chosen, plan ? fitAlloc(state, plan) : undefined) : chosen;
        moves.push({ sender: [ANNA, BEN][actorOf(state)], act });
        state = applyAct(state, act);
    }
    return { moves, state };
}
const GAME = playGame("room");

/**
 * The room events of one game, in the order they were sent. `send` adds an event; `version`
 * picks how events name their game: v1 by a random id, v2 by the genesis event's own id.
 */
function room(version = 2, { gid = version === 2 ? "$genesis" : "0123456789abcdef", newFields = {}, opponent = BEN } = {}) {
    const events = [];
    const send = (sender, content, id = gid + "-" + events.length) => {
        const fields = { v: 1, ...content };
        if (version === 1) fields.game = gid;
        else if (events.length) Object.assign(fields, { "m.relates_to": { rel_type: "moe.crafty.game", event_id: gid }, prev_events: [events.at(-1).event_id] });
        else fields["moe.crafty.game"] = { v: 2 };
        const event = { type: EVENT_TYPE, sender, content: fields, event_id: id, origin_server_ts: 1000 + events.length };
        events.push(event);
        return event;
    };
    send(ANNA, { kind: "new", side: 0, seed_hash: sha256(SEEDS[ANNA]), opponent: opponent || undefined, ...newFields }, version === 2 ? gid : gid + "-new");
    return {
        gid,
        events,
        send,
        join: (sender = BEN, seed = SEEDS[BEN]) => send(sender, { kind: "join", seed }),
        start: (accepted) => send(ANNA, { kind: "start", seed: SEEDS[ANNA], join: accepted?.event_id }),
        move: (i, sender = GAME.moves[i].sender, act = GAME.moves[i].act) => send(sender, { kind: "move", n: i + 1, act }),
        resign: (sender) => send(sender, { kind: "resign" }),
    };
}
const take = (events) => events.forEach((event) => ingest(event, false));
/** What every device has to agree on. */
function outcome(gid) {
    const { state, n, players, cancelled, resignedBy, merged } = games.get(gid);
    return { state, n, players, cancelled, resignedBy, merged };
}
function forget() {
    games.clear();
    seenEvents.clear();
}
/** The outcome of taking `events` into an empty widget. */
function outcomeOf(gid, events) {
    forget();
    take(events);
    return outcome(gid);
}
/** `events` in several shuffled orders, the one that creates the game first. */
const orders = ([first, ...rest]) => Array.from({ length: 6 }, (_, i) => [first, ...shuffle(rest, sha256("order" + i).slice(0, 32))]).concat([[first, ...rest.toReversed()]]);

beforeEach(forget);

describe("ingest", () => {
    for (const version of [1, 2])
        it(`reaches the same finished game when v${version} events arrive in any order`, () => {
            const game = room(version);
            game.join();
            game.start();
            GAME.moves.forEach((_, i) => game.move(i));

            const inOrder = outcomeOf(game.gid, game.events);

            expect(inOrder.state).toEqual(GAME.state);
            expect(inOrder.n).toBe(GAME.moves.length);
            for (const events of orders(game.events)) expect(outcomeOf(game.gid, events)).toEqual(inOrder);
        });

    it("seats the player the start names when two joined at once, whatever the order", () => {
        const game = room(2, { opponent: null });
        game.join(EVE, "e".repeat(32));
        const bens = game.join(BEN);
        game.start(bens);
        game.move(0);
        game.move(1);

        const inOrder = outcomeOf(game.gid, game.events);

        expect(inOrder).toMatchObject({ n: 2, players: [ANNA, BEN] });
        for (const events of orders(game.events)) expect(outcomeOf(game.gid, events)).toEqual(inOrder);
    });

    it("deals the accepted join's cards when one player joined from two devices", () => {
        const game = room();
        game.join(BEN, "c".repeat(32));
        const accepted = game.join(BEN);
        game.start(accepted);
        game.move(0);

        const inOrder = outcomeOf(game.gid, game.events);

        expect(inOrder.n).toBe(1);
        for (const events of orders(game.events)) expect(outcomeOf(game.gid, events)).toEqual(inOrder);
    });

    it("seats the oldest join when an older widget's start names none", () => {
        const game = room(2, { opponent: null });
        const bens = game.join(BEN);
        const eves = game.join(EVE, "e".repeat(32));
        const start = game.start();

        const players = [[bens, eves], [eves, bens]].map((joins) => outcomeOf(game.gid, [game.events[0], ...joins, start]).players);

        expect(players).toEqual([[ANNA, BEN], [ANNA, BEN]]);
    });

    it("plays a move when it arrived before the start", () => {
        const game = room();
        const join = game.join();
        const start = game.start();
        const move = game.move(0);

        take([game.events[0], move, join, start]);

        expect(games.get(game.gid).n).toBe(1);
    });

    it("changes nothing when events arrive twice", () => {
        const game = room();
        game.join();
        game.start();
        game.move(0);
        game.move(1);
        const once = outcomeOf(game.gid, game.events);
        const log = games.get(game.gid).log;

        take(game.events);

        expect(outcome(game.gid)).toEqual(once);
        expect(games.get(game.gid).log).toEqual(log);
    });

    it("plays the real move when a spectator, the wrong side and an illegal act claimed its number first", () => {
        const game = room(2, { opponent: null });
        // nobody has joined yet, so the spectator cannot be told apart from a player
        const spectator = game.move(0, EVE);
        const join = game.join();
        const start = game.start();
        const wrongSide = game.move(0, BEN);
        const illegal = game.move(0, ANNA, { t: "draw" });
        const real = game.move(0);

        take([game.events[0], spectator, join, wrongSide, illegal, start, real]);

        expect(games.get(game.gid).n).toBe(1);
        expect(games.get(game.gid).last.act).toEqual(GAME.moves[0].act);
    });

    it("gives the win to the other player when one resigns, whatever the order", () => {
        const game = room();
        game.join();
        game.start();
        game.move(0);
        game.move(1);
        game.move(2);
        game.resign(BEN);

        const inOrder = outcomeOf(game.gid, game.events);

        expect(inOrder).toMatchObject({ n: 3, cancelled: false, resignedBy: 1, state: { winner: 0 } });
        for (const events of orders(game.events)) expect(outcomeOf(game.gid, events)).toEqual(inOrder);
    });

    it("cancels the game when a player resigns before the start, whatever the order", () => {
        const game = room();
        game.join();
        game.resign(ANNA);
        game.start();

        const inOrder = outcomeOf(game.gid, game.events);

        expect(inOrder).toMatchObject({ cancelled: true, state: { winner: -1 } });
        for (const events of orders(game.events)) expect(outcomeOf(game.gid, events)).toEqual(inOrder);
    });

    it("ignores a resignation when it comes from a spectator", () => {
        const game = room(2, { opponent: null });
        game.resign(EVE);
        game.join();
        game.start();

        take(game.events);

        expect(games.get(game.gid)).toMatchObject({ cancelled: false, resignedBy: -1, state: { winner: -1 } });
    });

    it("keeps the win by the rules when a resignation follows it", () => {
        const game = room();
        game.join();
        game.start();
        GAME.moves.forEach((_, i) => game.move(i));
        game.resign([ANNA, BEN][GAME.state.winner]);

        for (const events of [game.events, ...orders(game.events)]) expect(outcomeOf(game.gid, events)).toMatchObject({ resignedBy: -1, state: { winner: GAME.state.winner } });
    });

    it("shows both players the same rematch when both asked for one, whatever the order", () => {
        const rematch = (gid, creator) => {
            const game = room(2, { gid, newFields: { rematch: "$previous", side: creator === ANNA ? 0 : 1 }, opponent: creator === ANNA ? BEN : ANNA });
            game.events[0].sender = creator;
            return game.events[0];
        };
        const annas = rematch("$rematch-b", ANNA);
        const bens = rematch("$rematch-a", BEN);

        for (const events of [[annas, bens], [bens, annas]]) {
            forget();
            take(events);

            expect(resolveGame(annas.event_id).gid).toBe("$rematch-a");
            expect(resolveGame(bens.event_id).gid).toBe("$rematch-a");
        }
    });
});

describe("what the log says", () => {
    const say = (act, fx, { netted = false, winner = -1 } = {}) => describeMove("@ann:x", act, { fx, dragon: { netted }, winner }).text;
    const wound = (area) => ({ t: "wound", area });

    it("counts the wounds, names who moves, and says each thing once", () => {
        const rally = CARDS.findIndex(({ opts }) => opts[0].k === "rally");
        const march = CARDS.findIndex(({ opts }) => opts[0].k === "march");
        expect(say({ t: "play", card: rally, opt: 0, dwarves: [0, 1] }, [wound(0), wound(0)])).toBe("played Rally 1: 2 wounds on Armour, no card to block.");
        expect(say({ t: "respond", block: [] }, [wound(0), wound(2)])).toBe("took the hits: 2 wounds on Armour and Fire.");
        expect(say({ t: "respond", block: [0] }, [{ t: "block" }, wound(3)])).toBe("blocked 1 hit, not all: 1 wound on Move.");
        expect(say({ t: "respond", block: [0] }, [{ t: "block" }])).toBe("blocked 1 hit.");
        expect(say({ t: "play", card: march, opt: 0, moves: [[0, 1, 1]] }, [])).toBe(`played ${optName(CARDS[march].opts[0])}: Archer moves.`);
        expect(say({ t: "play", card: march, opt: 0, moves: [[0, 1, 1], [2, 0, 1]] }, [])).toMatch(/: Archer and Netter move\.$/);
    });

    it("says that the net outlives the Netter, while that matters", () => {
        const dies = (target) => [{ t: "hit", target, dmg: 2 }, { t: "dead", target }];
        const hits = { t: "respond", block: [] };
        expect(say(hits, dies(2), { netted: true })).toBe("took the hits: Netter takes 2, Netter dies, his net stays.");
        expect(say(hits, dies(2))).toBe("took the hits: Netter takes 2, Netter dies.");
        expect(say(hits, dies(0), { netted: true })).toBe("took the hits: Archer takes 2, Archer dies.");
        expect(say(hits, dies(2), { netted: true, winner: 0 })).toBe("took the hits: Netter takes 2, Netter dies.");
    });
});

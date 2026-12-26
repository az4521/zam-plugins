import "./room-stubs.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CARDS, applyAct, initialState, sha256 } from "../rules.js";
import { ZamWidget } from "../widget-api.js";
import { reportFailure, say } from "../view/store.js";
import { boardPick, cardClick, clickDeck, dropCard, isFuryAsked, press, pressFury, setOpt, tapHex, tapHit } from "./choices.js";
import { closeGame, openGame } from "./screens.js";
import { games, me, ui } from "./state.js";
import { picks, turnState } from "./turn.js";

// a point of the screen is the hex with these numbers
vi.mock("./board-view.js", () => ({ draw() {}, resize() {}, worldHex: (q, r) => [q, r] }));
vi.mock("../sfx.js", () => ({ Sfx: { cancel() {}, play() {} } }));
vi.mock("../audio.js", () => ({ sound() {}, music() {} }));
vi.mock("./sound.js", () => ({ playFx() {} }));
vi.mock("../view/store.js", () => ({ say: vi.fn(), reportFailure: vi.fn(), sentence: () => null, endSentence() {}, endAnswer: vi.fn(), refreshView() {}, showLobbyNote() {}, wantInvite: () => false }));
vi.mock("./practice.js", async (original) => ({ ...(await original()), botSoon() {} }));

const cardWith = (side, ...kinds) => CARDS.findIndex((c) => c.side === side && c.opts.map((o) => o.k).join() === kinds.join());

/** Opens a game in which the player is the dwarves and has two actions, after `change` has set the scene. */
function openDwarves(change = () => {}, fields = { local: true }) {
    const kept = applyAct(initialState(sha256("choices")), { t: "keep" });
    const state = structuredClone(applyAct(kept, { t: "place", pos: [[2, 0], [0, 2], [-2, 0]] }));
    Object.assign(state, { turn: 1, actionsUsed: 0, actionsMax: 2 });
    change(state);
    const g = { gid: "practice-1", creator: me, players: ["@other:x", me], state, n: 0, log: [], joins: [], outbox: [], ts: 0, ...fields };
    games.set(g.gid, g);
    openGame(g.gid);
    return g;
}

vi.stubGlobal("requestAnimationFrame", () => 0);
/** The last sentence in the rail. */
const said = () => say.mock.lastCall?.[0];
/** The answer the board shows: { hex, tag, isWrong }, or null. */
let shown = null;
beforeEach(() => {
    closeGame();
    shown = null;
    ui.board3d = { resetEnding() {}, setActive() {}, pulseDwarves: vi.fn(), answer: (hex, tag, isWrong) => (shown = hex && { hex, tag, isWrong }) };
    vi.restoreAllMocks();
    say.mockClear();
    games.clear();
});

describe("a press on Fury", () => {
    it("says what it costs first, and uses it when pressed again", () => {
        const g = openDwarves();
        const now = vi.spyOn(performance, "now").mockReturnValue(10000);
        vi.spyOn(window.localStorage, "setItem");
        const health = () => g.state.dwarves[1].hp;
        pressFury();
        expect([health(), said()]).toEqual([6, expect.stringMatching(/costs the Warden 1 health/)]);
        // no tip says it again
        expect(window.localStorage.setItem).toHaveBeenLastCalledWith("wyrmhunt.lessons", expect.stringContaining("fury"));
        // a double click is no answer
        pressFury();
        expect([health(), isFuryAsked()]).toEqual([6, true]);
        // after a move it asks again
        press("draw");
        expect(isFuryAsked()).toBe(false);
        pressFury();
        expect(health()).toBe(6);
        // a slow reader is no later than a quick one
        now.mockReturnValue(90000);
        pressFury();
        expect([health(), g.state.actionsMax]).toEqual([5, 3]);
        pressFury();
        expect([health(), said()]).toEqual([5, "The dwarves can use Fury only once in a game."]);
    });
});

describe("clicks on the deck", () => {
    it("draw once for a double click, and again for a click later", () => {
        const now = vi.spyOn(performance, "now").mockReturnValue(10000);
        const g = openDwarves();

        clickDeck();
        now.mockReturnValue(10250);
        clickDeck();

        expect(g.state.actionsUsed).toBe(1);

        now.mockReturnValue(11000);
        clickDeck();
        expect(g.state.actionsUsed).toBe(2);
    });
});

describe("a card too many to discard", () => {
    it("is refused with a reason", () => {
        const g = openDwarves((st) => (st.needDiscard = 1));
        const [first, second] = g.state.hands[1];

        cardClick(first);
        expect(say).not.toHaveBeenCalled();
        cardClick(second);

        expect(picks().discard).toEqual([first]);
        expect(said()).toBe("You only have to discard 1 card. Tap a picked one to keep it instead.");
    });
});

describe("a move that the game may not send", () => {
    const openRoom = (change) => {
        vi.spyOn(ZamWidget, "hasCapability").mockReturnValue(false);
        return openDwarves(change, { local: false });
    };

    it("goes back to the hand, and the player can go on", () => {
        const step = cardWith(1, "step", "shield");
        const g = openRoom((st) => (st.hands[1] = [step]));
        cardClick(step);
        tapHex(2, 0);
        tapHex(1, 0);

        expect(reportFailure).toHaveBeenCalledWith(g.gid, "Zam hasn't given this game permission to send moves.");
        expect(g.n).toBe(0);
        expect(turnState()).toBe("ready");
        expect(picks().card).toBe(-1);
        cardClick(step);
        expect(turnState()).toBe("target");
    });

    it("leaves the buttons working", () => {
        openRoom();

        press("draw");

        expect(turnState()).toBe("ready");
    });
});

describe("a tap that is refused", () => {
    it("asks who strikes when the dragon is tapped and two dwarves can", () => {
        const strike = cardWith(1, "strike");
        openDwarves((st) => {
            st.dwarves[0].pos = [1, 0];
            st.dwarves[1].pos = [0, 1];
            st.hands[1] = [strike];
        });
        cardClick(strike);

        tapHex(0, 0);

        expect(say).toHaveBeenLastCalledWith("Tap the dwarf who should strike.", expect.objectContaining({ isCalm: true }));
        expect(turnState()).toBe("target");
        // a question, and no mistake
        expect(shown).toEqual({ hex: [0, 0], tag: "Who strikes?", isWrong: false });
        expect(ui.board3d.pulseDwarves).toHaveBeenCalledWith([0, 1]);
    });

    it("is answered over the hex and in the rail, until a tap does something", () => {
        const step = cardWith(1, "step", "shield");
        openDwarves((st) => (st.hands[1] = [step]));
        cardClick(step);

        tapHex(0, 0);
        expect(shown).toEqual({ hex: [0, 0], tag: "Pick a dwarf", isWrong: true });
        expect(say).toHaveBeenLastCalledWith("First tap the dwarf who should move.", expect.objectContaining({ isCalm: false }));

        tapHex(2, 0);
        expect(shown).toBe(null);
        tapHex(-1, 0);
        expect(shown.tag).toMatch(/^Too far/);
        expect(said()).toMatch(/^The Archer moves up to/);
        expect(picks().card).toBe(step);
    });

    it("is answered with nothing picked and in the other side's turn too", () => {
        openDwarves();
        boardPick(1, 0);
        expect(shown).toMatchObject({ hex: [1, 0], tag: "Pick a card" });

        closeGame();
        openDwarves((st) => (st.turn = 0));
        boardPick(1, 0);
        expect(shown).toMatchObject({ hex: [1, 0], tag: "Not your turn" });
    });

    it("raises the cards that have a use for a figure tapped with nothing picked", () => {
        const [strike, step, shield] = [cardWith(1, "strike"), cardWith(1, "step", "shield"), cardWith(1, "shield")];
        openDwarves((st) => {
            st.dwarves[0].pos = [1, 0];
            st.hands[1] = [strike, step, shield];
        });

        tapHex(1, 0);
        expect(shown).toEqual({ hex: [1, 0], tag: "Pick a card", isWrong: false });
        expect(say).toHaveBeenLastCalledWith("The Archer can use Step and Strike. Pick one of the raised cards.", { isCalm: true, cards: [strike, step] });

        tapHex(0, 2);
        expect(say.mock.lastCall[1].cards).toEqual([step]);
        expect(turnState()).toBe("ready");
    });

    it("asks who strikes when a tap on the dragon has picked the strike of a card with two options", () => {
        const either = cardWith(1, "strike", "step");
        openDwarves((st) => {
            st.dwarves[0].pos = [1, 0];
            st.dwarves[1].pos = [0, 1];
            st.hands[1] = [either];
        });
        cardClick(either);

        tapHex(0, 0);

        expect([turnState(), picks().cands[0].k]).toEqual(["target", "strike"]);
        expect(shown).toEqual({ hex: [0, 0], tag: "Who strikes?", isWrong: false });
        tapHex(0, 1);
        expect(picks().card).toBe(-1); // played
    });

    it("tells when the only block goes to another hit", () => {
        const shield = cardWith(1, "shield");
        openDwarves((st) => {
            st.hands[1] = [shield];
            st.turn = 0;
            st.pending = { attacker: 0, defender: 1, k: "fire", by: [], hits: [{ target: 0, dmg: 1 }, { target: 1, dmg: 1 }], alloc: [] };
        });
        tapHit(0);
        expect(say).not.toHaveBeenCalled();
        tapHit(1);
        expect(picks().blocks).toEqual([1]);
        expect(said()).toBe("You have only one Shield. It blocks this hit now.");
    });

    it("tells which card blocks when the player tapped another one", () => {
        const [march, shield] = [cardWith(1, "march", "shield"), cardWith(1, "shield")];
        openDwarves((st) => {
            st.hands[1] = [march, shield];
            st.pending = { attacker: 0, defender: 1, k: "bite", by: [], hits: [{ target: 1, dmg: 2 }], alloc: [] };
        });
        cardClick(march);
        expect([picks().blocks, said()]).toEqual([[0], "The block spends a plain Shield, so you keep March 1."]);
        press("cancel");
        say.mockClear();
        cardClick(shield);
        expect([picks().blocks, said()]).toEqual([[0], undefined]);
        // taken back and put on the other hit, it moves without a word
        press("cancel");
        say.mockClear();
        tapHit(0);
        expect(say).not.toHaveBeenCalled();
    });

    it("tells why a card dropped on a wrong hex goes back to the hand", () => {
        const step = cardWith(1, "step", "shield");
        openDwarves((st) => {
            st.dwarves[1].alive = st.dwarves[2].alive = false;
            st.hands[1] = [step];
        });
        cardClick(step);
        dropCard([0, 0]);
        expect(picks().card).toBe(-1);
        expect(shown).toEqual({ hex: [0, 0], tag: "Taken", isWrong: true });

        // beside the board the player only puts it back
        cardClick(step);
        dropCard(null);
        expect(shown).toBe(null);
    });

    it("tells that a dropped card with two options has no use on a hex, and asks for the option", () => {
        const either = cardWith(1, "strike", "step");
        openDwarves((st) => {
            st.dwarves[0].pos = [1, 0];
            st.hands[1] = [either];
        });
        cardClick(either);
        dropCard([0, -2]);
        expect(turnState()).toBe("option");
        expect(shown).toEqual({ hex: [0, -2], tag: "No use there", isWrong: true });

        // both fit the dwarf beside the dragon: that is no mistake
        dropCard([1, 0]);
        expect([turnState(), shown]).toEqual(["option", null]);
    });

    it("does not ask again which dwarf is meant when the card went to him before its option was picked", () => {
        const either = cardWith(1, "strike", "step");
        const [strike, step] = [0, 1];
        const ways = { drop: dropCard, tap: ([q, r]) => tapHex(q, r) };
        for (const [way, goTo] of Object.entries(ways)) {
            const open = () => {
                const g = openDwarves((st) => {
                    // two could strike, and all three could step
                    st.dwarves[0].pos = [1, 0];
                    st.dwarves[1].pos = [0, 1];
                    st.hands[1] = [either];
                });
                cardClick(either);
                goTo([0, 1]);
                expect(turnState(), way).toBe("option");
                return g;
            };

            const g = open();
            setOpt(strike);
            expect(g.last.act, way).toMatchObject({ t: "play", opt: strike, dwarves: [1] });
            closeGame();

            open();
            setOpt(step);
            expect([turnState(), picks().cur], way).toEqual(["target", 1]);
            closeGame();

            // the last figure counts, and a card that is put back and picked again starts over
            open();
            goTo([1, 0]);
            setOpt(step);
            expect(picks().cur, way).toBe(0);
            press("cancel");
            cardClick(either);
            setOpt(step);
            expect(picks().cur, way).toBe(-1);
            closeGame();
        }
    });

    it("does not tell a player to tap something for a card that is back in the hand", () => {
        const strike = cardWith(1, "strike");
        openDwarves((st) => {
            st.dwarves[0].pos = [1, 0];
            st.dwarves[1].pos = [0, 1];
            st.hands[1] = [strike];
        });
        cardClick(strike);
        dropCard([-1, 0]);
        expect(shown.tag).toBe("No dwarf there");
        expect(said()).not.toMatch(/tap/i);

        // on the dragon it stays picked, and the game asks who strikes
        cardClick(strike);
        dropCard([0, 0]);
        expect(turnState()).toBe("target");
        expect(shown).toEqual({ hex: [0, 0], tag: "Who strikes?", isWrong: false });
    });

    it("tells why a greyed card is no use, and keeps the picked one", () => {
        const [march, shield] = [cardWith(1, "march"), cardWith(1, "shield")];
        openDwarves((st) => (st.hands[1] = [march, shield]));
        cardClick(march);

        cardClick(shield);

        expect(said()).toBe("Shield: you can only use it to block an attack.");
        expect(picks().card).toBe(march);
    });
});

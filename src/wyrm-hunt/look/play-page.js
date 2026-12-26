// The part of look.mjs play that runs in the built widget's page (see play.mjs): it lets the game's time pass, holds what the
// screen shows against the rules after every move, and says where the next tap towards a move has to go.
import { ALL_HEXES, DWARVES, HAND_MAX, WOUNDS, actorOf, applyAct, hasDefence, hk, keyOf, legalActions, onBoard, totalWounds } from "../rules.js";
import { BOARDS } from "../board/standing.js";
import { DRAGON } from "../ui/scenes.js";
import { tapsFor } from "../ui/turn-fixture.js";
import { playsOf, targetsIn } from "../ui/turn-plays.js";
import { nameOf, tapTaker } from "./seen-page.js";
import "./taps-page.js";

/** The game's time from one frame to the next, in ms. */
const FRAME = 1000 / 30;
/** So long after a move, in ms, everything has played out, the end of a game too. */
const PLAYED_OUT = 8800;
/** For so long, in ms, the 3D board's dragon holds its breath or its bite at least while a slow player thinks about the answer (see HELD_FOR in board/dragon.js). */
const HOLDS_ITS_BREATH = 29000;
/** How far, in units, the player has to have moved the 3D board's camera for a hex to be allowed out of reach. */
const MOVED = 0.01;
/**
 * Of a card in the hand at most this share of its width may be off the screen: with six cards on a square one, a raised
 * card pushes the outermost over the edge by 4%. Where the others make way for several, it is up to 12%: one picked and
 * another under the pointer, or some that a block would spend.
 */
const CARD_EDGE = 0.05;
const CARD_EDGE_FOR_SEVERAL = 0.12;

const w = window.wyrm;
const board = window.wyrmBoard;
const clock = window.playClock;
const kind = board.renderer ? "3d" : "flat";
const { standing, expected } = BOARDS[kind];
const watchFrame = BOARDS[kind].watch(board);

const $ = (selector) => document.querySelector(selector);
const all = (selector) => [...document.querySelectorAll(selector)];
const wordsOf = (el) => el?.textContent.replace(/\s+/g, " ").trim() ?? "";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isAt = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];

/** What was wrong since the last takeFaults(), each thing once: { what, detail }. */
let faults = new Map();
const say = (what, detail = "") => faults.has(what) || faults.set(what, { what, detail: `${detail ? detail + ", " : ""}move ${w.curGame()?.n}, ${w.turnState()}` });
/** Notes a fault when two values that should be the same are not. */
const compare = (what, is, should) => same(is, should) || say(what, `${JSON.stringify(is)} instead of ${JSON.stringify(should)}`);

/* ---- the game by the rules alone ------------------------------------------------------------------- */

/** The state that the moves so far lead to, worked out here: nothing the interface does may change it. */
let shadow = null;
let side = -1;
let moves = 0;
let movedAt = 0;
let followed = null;

/** Follows the open game from the state it has now. With `kept`, the state before the page was loaded again, it has to be that one. */
function follow(kept) {
    const g = w.curGame();
    if (kept) compare("the game that was kept is another one", g.state, kept);
    if (g === followed) return;
    followed = g;
    side = g.players.findIndex((player) => player !== "@computer:practice");
    shadow = structuredClone(g.state);
    let { last } = g;
    Object.defineProperty(g, "last", {
        configurable: true,
        enumerable: true,
        get: () => last,
        set(value) {
            last = value;
            moves++;
            movedAt = clock.now;
            const next = applyAct(shadow, value.act);
            if (!next) say("the game took a move that the rules forbid", JSON.stringify(value.act));
            shadow = next ?? structuredClone(g.state);
        },
    });
}
const isOver = (g) => g.state.winner !== -1;
const isMine = (g) => !isOver(g) && actorOf(g.state) === side;

/* ---- what shows ---------------------------------------------------------------------------------------- */

const PICKING = new Set(["ready", "option", "target", "more", "confirm", "wounds"]);

/** The states of the turn machine that the rules' state allows. */
function statesFor(g) {
    const st = g.state;
    if (!isMine(g)) return ["watching"];
    if (st.phase === "hands") return ["hands"];
    if (st.phase === "setup") return [w.picks().place.includes(null) ? "placing" : "placed"];
    if (st.pending) return ["blocking"];
    return st.needDiscard ? ["discarding"] : [...PICKING];
}

/** The words on the buttons of the rail that belong to the present state. */
function buttonsFor({ state: st }, state, sel) {
    const isBlocker = st.hands[side].some((id) => hasDefence(id, side));
    switch (state) {
        case "hands":
            return ["Keep", "New hand"];
        case "placing":
        case "placed":
            return [...(st.redrawn[side] ? [] : ["New hand"]), ...(state === "placed" ? ["Confirm"] : [])];
        case "blocking":
            return sel.blocks.length ? ["Cancel", "Confirm block"] : [isBlocker ? "Don't block" : "Take the hits"];
        case "discarding":
            return [`Discard ${sel.discard.length}/${st.needDiscard}`];
        case "ready":
            return side === 0 && st.dragon.netted ? ["Break free"] : [];
        case "option":
        case "target":
            return ["Cancel"];
        case "more":
            return ["Cancel", wordsOf($(".rail .btn.primary")) === "Place wound" ? "Place wound" : "Play"];
        case "confirm":
        case "wounds":
            return ["Cancel", "Play"];
        default:
            return [];
    }
}

/** Holds everything that has to show at once, whatever still moves, against the game. */
function checkScreen() {
    const g = w.curGame();
    if (!g) return;
    const st = g.state;
    const sel = w.picks();
    const state = w.turnState();
    // a player who resigns makes no move
    compare("the game is not where its moves lead", st, g.resignedBy === -1 ? shadow : { ...shadow, winner: 1 - g.resignedBy });
    if (!statesFor(g).includes(state)) say("the player is asked for something else than the rules want", `${state} instead of ${statesFor(g)}`);

    // the hand and the deck
    const cards = all(".hand > .card");
    compare("the hand shows other cards", cards.map((card) => Number(card.dataset.id)), st.hands[side]);
    const isUseless = (id) => (PICKING.has(state) || state === "blocking") && !!w.whyNot({ type: "card", id });
    compare("other cards are greyed", cards.filter((card) => card.classList.contains("dim")).map((card) => Number(card.dataset.id)), st.hands[side].filter(isUseless));
    compare("another card stands out as picked", cards.filter((card) => card.classList.contains("sel")).map((card) => Number(card.dataset.id)), sel.card === -1 ? [] : [sel.card]);
    compare("other cards are marked to be thrown away", cards.filter((card) => card.classList.contains("discard")).map((card) => Number(card.dataset.id)).sort(), state === "discarding" ? sel.discard.slice().sort() : []);
    compare("another number of cards is marked to block", cards.filter((card) => card.classList.contains("spend")).length, state === "blocking" ? sel.blocks.length : 0);
    compare("the deck shows another number", wordsOf($(".deck .count-tag")), String(st.decks[side].length));
    compare("the deck looks as if it could be drawn from, or not", $(".deck").classList.contains("ready"), !w.whyNot({ type: "draw" }));
    compare("the count of the hand is another one", wordsOf($(".hand-count")), st.phase === "play" ? `${st.hands[side].length}/${HAND_MAX}` : "");

    // how the game stands
    compare("the timer shows another number", wordsOf($(".fuse .count")), String(st.decks[1].length + st.hands[1].length));
    const tags = all(".player-tag");
    compare("the players' tags count other cards", tags.map((tag) => wordsOf(tag.querySelector(".cards"))), st.hands.map((hand) => String(hand.length)));
    compare("another player's tag is lit", tags.map((tag) => tag.classList.contains("active")), [0, 1].map((seat) => !isOver(g) && actorOf(st) === seat));
    const woundsIn = (selector) => all(selector).map((row) => row.querySelectorAll(".slot.wound").length);
    compare("the dragon's ledger shows another health", wordsOf($(".ledger.dragon .tally")), String(WOUNDS - totalWounds(st)));
    compare("the dragon's ledger shows other wounds", woundsIn(".ledger.dragon .lrow:not(.netted)"), st.dragon.w);
    compare("the dragon's ledger shows a net, or none", !!$(".ledger.dragon .netted"), st.dragon.netted);
    compare("the dwarves' ledger shows another health", wordsOf($(".ledger.dwarves .tally")), String(st.dwarves.reduce((sum, { hp }) => sum + hp, 0)));
    compare("the dwarves' ledger shows other wounds", woundsIn(".ledger.dwarves .lrow"), st.dwarves.map(({ hp }, i) => DWARVES[i].hp - hp));
    compare("the dwarves' ledger shows others as dead", all(".ledger.dwarves .lrow").map((row) => row.classList.contains("down")), st.dwarves.map(({ alive }) => !alive));
    const hasOrbs = !isOver(g) && st.phase === "play";
    compare("the orbs show other actions", [all(".actions > .orb").length, all(".actions > .orb.spent").length], hasOrbs ? [st.actionsMax, st.actionsUsed] : [0, 0]);
    compare("the Fury button is there, or not", !!$(".btn.fury"), hasOrbs && side === 1 && PICKING.has(state));

    // what the player is asked
    compare("the rail has other buttons", all(".rail .buttons .btn").map(wordsOf), buttonsFor(g, state, sel));
    compare("the rail shows another number of hits", all(".rail .hit").length, isOver(g) ? 0 : (st.pending?.hits.length ?? 0));
    compare("another number of hits is marked as blocked", all(".rail .hit.blocked").length, sel.blocks.length);
    compare("the wounds' place is asked for, or not", !!$(".wound-choice"), state === "wounds" && !$(".game.dragging"));
    if (isMine(g) && !all(".words, .lesson").some(wordsOf)) say("nothing says what to do");
    compare("another number of moves is in the log", g.log.length, g.n);
    if (g.log.length && !wordsOf($(".log .line:last-child")).endsWith(g.log.at(-1).text)) say("the latest move does not show", wordsOf($(".log .line:last-child")));
    if (!isOver(g) && $(".ending")) say("the result shows before the end");

    // the marks and tags on the board
    const { view } = board;
    if (!view?.dragon) return say("the board does not show the game");
    if (isOver(g)) return;
    // a dragged card lights what it can be let go on instead
    if (!$(".game.dragging")) {
        const { hexes, dwarves } = targetsIn(state, sel);
        compare("other hexes glow", view.targetHexes.map(String), ALL_HEXES.filter(([q, r]) => hexes.has(hk(q, r))).map(String));
        compare("other dwarves are ringed", view.targetDwarves.slice().sort(), [...dwarves].sort());
        if (["placing", "placed", "target", "more"].includes(state)) for (const [q, r] of view.targetHexes) if (w.whyNot({ type: "tap", q, r })) say("a hex glows that takes no tap", `${q},${r}`);
    }
    const tagOf = (label) => (label.hidden ? null : JSON.parse(label.dataset.key).slice(1).filter((_, i) => i !== 1));
    const hitsOn = (target) => (st.pending?.hits ?? []).flatMap((hit, i) => (hit.target === target ? [{ target, dmg: hit.dmg, blocked: sel.blocks.includes(i) }] : []));
    compare("the dragon's tag is another one", tagOf(board.dragon.label), [String(WOUNDS - totalWounds(st)), hitsOn(DRAGON)]);
    st.dwarves.forEach(({ hp, alive }, i) => {
        const isUp = alive && (st.phase === "play" || !!view.dwarves[i].pos);
        compare(`the ${DWARVES[i].name}'s tag is another one`, tagOf(board.dwarves[i].label), isUp ? [String(hp), hitsOn(i)] : null);
    });
}

/** Holds the figures against the game, once nothing plays. Until all is still the dragon may finish what it did last, a roar for example, or still brace itself for its fire. */
function checkFigures(isStill) {
    const g = w.curGame();
    const st = g.state;
    if (st.phase !== "play") {
        // the player tries out where the dwarves stand; one who is not placed yet shows under the pointer
        const { place } = w.picks();
        board.view.dwarves.forEach(({ ghost, pos }, i) => {
            const hex = place[i] ?? (ghost ? pos : null);
            const { visible } = board.dwarves[i].figure ?? board.dwarves[i];
            if (visible !== !!hex) say(`the ${DWARVES[i].name} stands on the board before he is placed, or does not once he is`);
        });
        return;
    }
    const [is, should] = [standing(board), expected(st)];
    // the end has a scene of its own: the dragon leaves the valley, or the dwarves come together to cheer
    if (isOver(g)) return compare("others lie dead", is.dwarves.map((d) => d.isDead), should.dwarves.map((d) => d.isDead));
    if (!isStill && !st.pending) for (const { dragon } of [is, should]) dragon.act = dragon.pose = null;
    if (!isStill && is.dragon.act === "brace") is.dragon.act = "inhale";
    if (is.dragon.act === null && clock.now - movedAt > HOLDS_ITS_BREATH) should.dragon.act = null;
    for (const [who, figure, goal] of [["dragon", is.dragon, should.dragon], ...is.dwarves.map((d, i) => [DWARVES[i].name, d, should.dwarves[i]])]) {
        if (figure.at.some((x, k) => Math.abs(x - goal.at[k]) > 1e-6)) say(`the ${who} stands on another place`, `${figure.at.map((x) => x.toFixed(2))} instead of ${goal.at.map((x) => x.toFixed(2))}`);
        delete figure.at;
        delete goal.at;
        compare(`the ${who} stands wrongly`, figure, goal);
    }
}

/** The cards at rest: each is in sight and can be tapped, but for a phone's wheel, which shows a part of them. */
function checkHand() {
    const g = w.curGame();
    if ($(".leaving").children.length) say("a card never leaves", `${$(".leaving").children.length}`);
    const cards = all(".hand > .card");
    const boxes = cards.map((card) => card.getBoundingClientRect());
    const edge = all(".hand > .card:is(.raised, .spend)").length > 1 ? CARD_EDGE_FOR_SEVERAL : CARD_EDGE;
    const isInSight = ({ left, right, top, width }, card) => left > -edge * width && right < innerWidth + edge * width && top < innerHeight - 40 && Number(card.style.opacity) > 0.95;
    const shown = cards.filter((card, i) => isInSight(boxes[i], card));
    if (cards.some((card) => card.classList.contains("covered"))) say("a card in the hand lies face down");
    const isWheel = document.documentElement.dataset.shape === "tall" && cards.length > 3;
    // the wounds' sheet lies over the hand, and after the end the result does
    if (isOver(g) || w.turnState() === "wounds") return;
    if (cards.length && (isWheel ? !shown.length : shown.length < cards.length)) say("a card is out of sight", `${shown.length} of ${cards.length} show`);
    if (["ready", "watching", "discarding"].includes(w.turnState())) for (const card of shown) if (!window.lookAt(card.querySelector(".card-press")).point) say("something lies over a card", window.lookAt(card.querySelector(".card-press")).cover);
}

/** The page as text, without what only says how a part came in. */
const pageNow = () => $("#app").innerHTML.replace(/ new\b/g, "").replace(/ style="[^"]*"/g, "");
const viewNow = () => JSON.stringify({ ...board.view, snap: null });

/** Everything once nothing moves any more: what shows at once, the figures, the cards, and that drawing it all again changes nothing. */
function checkAtRest() {
    const g = w.curGame();
    if (!g || $("[aria-modal=true]") || clock.now - movedAt < PLAYED_OUT) return;
    checkScreen();
    if (!board.hasPlayedOut()) say("the board never comes to rest");
    else checkFigures(true);
    checkHand();
    if (isOver(g) && !$(".ending")) say("the result never shows");
    const [page, view] = [pageNow(), viewNow()];
    w.refresh();
    if (viewNow() !== view) say("the board was not up to date", `${view} became ${viewNow()}`);
    const after = pageNow();
    if (after !== page) {
        const from = [...page].findIndex((letter, i) => letter !== after[i]);
        say("the page was not up to date", `...${page.slice(Math.max(0, from - 60), from + 60)}... became ...${after.slice(Math.max(0, from - 60), from + 60)}...`);
    }
}

/* ---- the time ------------------------------------------------------------------------------------------------ */

let hasJumped = true;
let jumps = 0;
const { reset, update } = board;
board.reset = function () {
    hasJumped = true;
    jumps++;
    return reset.call(this);
};
board.update = function (view) {
    const isGoingOn = !!this.view && !view.snap;
    const before = jumps;
    update.call(this, view);
    // the room takes no move back here
    if (isGoingOn && jumps !== before) say("the board jumps to where a move leads instead of playing it", JSON.stringify(w.curGame().last?.fx));
};
let boardTime = board.time;
let movesSeen = 0;
let wasPlaying = false;

function afterFrame() {
    const g = w.curGame();
    if (!g) return;
    const isInPlay = g.state.phase === "play";
    watchFrame((what) => isInPlay && say(what), board.time - boardTime, hasJumped, isOver(g));
    // the dwarves stand wherever the player tries them
    hasJumped = !isInPlay;
    boardTime = board.time;
    if (movesSeen !== moves) {
        movesSeen = moves;
        checkScreen();
    }
    const isPlaying = !board.hasPlayedOut();
    if (wasPlaying && !isPlaying) checkFigures(false);
    wasPlaying = isPlaying;
}

/** The styles' animations run by the browser's clock: takes those that end along with the game's. */
function advanceAnimations(ms) {
    for (const animation of document.getAnimations()) {
        const { endTime } = animation.effect.getComputedTiming();
        if (animation.playState !== "running" || endTime === Infinity) continue;
        const to = (animation.currentTime ?? 0) + ms;
        if (to >= endTime) animation.finish();
        else animation.currentTime = to;
    }
}

/** Lets `ms` of the game's time pass, or less: until `isEnough()`. */
async function run(ms, isEnough = () => false) {
    let passed = 0;
    while (passed < ms && !isEnough()) {
        await clock.frame(FRAME);
        passed += FRAME;
        afterFrame();
    }
    advanceAnimations(passed);
    // the browser tells the page of the ends, and of new sizes, with its next frame
    await clock.realFrame();
}

/* ---- the next tap towards a move ------------------------------------------------------------------------------- */

const buttonWith = (text) => all(".rail .btn").find((button) => wordsOf(button).startsWith(text));
/** A tap on an element: where, or what is in the way. */
function on(el, what) {
    if (!el) return { what, problem: "it is not there" };
    const { point, isAway, cover } = window.lookAt(el);
    if (point) return { what, point };
    return isAway ? { what, swipe: el.getBoundingClientRect().left + el.offsetWidth / 2 > innerWidth / 2 ? -1 : 1 } : { what, problem: cover ? `it is under the ${cover}` : "it is off the screen" };
}
const cardAt = (id) => $(`.hand > .card[data-id="${id}"] .card-press`);
const onCard = (id) => on(cardAt(id), "a card");
const onButton = (text) => on(buttonWith(text), `the button "${text}"`);

function isCameraMoved() {
    if (kind === "flat") return false;
    const { camera, controls, fittedAt } = board;
    return camera.position.distanceTo(fittedAt) > MOVED || controls.target.length() > MOVED;
}

/** A tap on a hex that means something. The player may have turned the board so that nobody can reach it: then it is `hidden`. */
function onHex([q, r]) {
    const what = `hex ${q},${r}`;
    const point = board.screenOf(q, r);
    const cover = tapTaker(point);
    const hit = cover ? null : board.hexAt(...point);
    if (isAt(hit, [q, r])) return { what, point };
    if (isCameraMoved()) return { what, hidden: [q, r] };
    return { what, problem: cover ? `it is under the ${cover}` : `a tap on it means ${hit ? `hex ${hit}` : "no hex"}`, isMoving: !board.hasPlayedOut() };
}

/** The next tap of the player who wants to make the move `act`, or null when the present state leads nowhere. */
function stepTo(act) {
    const g = w.curGame();
    const st = g.state;
    const sel = w.picks();
    const state = w.turnState();
    switch (act.t) {
        case "keep":
            return onButton("Keep");
        case "redraw":
            return onButton("New hand");
        case "breakfree":
            return state === "ready" ? onButton("Break free") : onButton("Cancel");
        case "draw":
            return on($(".deck"), "the deck");
        case "fury":
            return { ...on($(".btn.fury"), "Fury"), pause: 500 };
        case "place": {
            const wrong = sel.place.findIndex((hex, i) => hex && !isAt(hex, act.pos[i]));
            if (wrong !== -1) return onHex(sel.place[wrong]);
            return state === "placed" ? onButton("Confirm") : onHex(act.pos[sel.place.indexOf(null)]);
        }
        case "respond": {
            const wrong = sel.blocks.find((i) => !act.block.includes(i));
            const missing = act.block.find((i) => !sel.blocks.includes(i));
            // a tap on a hit that is blocked already is the answer
            if (wrong !== undefined) return onButton("Cancel");
            if (missing !== undefined) return on(all(".rail .hit")[missing], "a hit");
            return sel.blocks.length ? onButton("Confirm block") : on($(".rail .buttons .btn"), "the button that takes the hits");
        }
        case "discard": {
            const wrong = sel.discard.find((id) => !act.cards.includes(id));
            const missing = act.cards.find((id) => !sel.discard.includes(id));
            return wrong !== undefined ? onCard(wrong) : missing !== undefined ? onCard(missing) : onButton("Discard");
        }
    }
    if (sel.card !== act.card) return state === "wounds" ? onButton("Cancel") : onCard(act.card);
    if (state === "option") return on(all(".hand .choice")[[...new Set(sel.all.map(({ opt }) => opt))].indexOf(act.opt)], "a use of the card");
    if (sel.opt !== act.opt) return onButton("Cancel");
    if (state === "wounds") return onButton("Play");
    if (sel.chosen && keyOf(sel.chosen) === keyOf(act)) return onButton(buttonWith("Place wound") ? "Place wound" : "Play");
    if (state === "confirm") return onButton("Cancel");
    const taps = tapsFor(st, act).map(({ q, r }) => [q, r]);
    if (act.moves) {
        if (sel.seq.length >= act.moves.length || !same(sel.seq, act.moves.slice(0, sel.seq.length))) return onButton("Cancel");
        const [mover, ...to] = act.moves[sel.seq.length];
        return onHex(sel.cur === mover ? to : st.dwarves[mover].pos);
    }
    if (act.k === "rally") {
        const other = act.dwarves.find((i) => !sel.picks.includes(i)) ?? sel.picks.find((i) => !act.dwarves.includes(i));
        return onHex(st.dwarves[other].pos);
    }
    return onHex(taps[0]);
}

/* ---- what a tap does -------------------------------------------------------------------------------------------- */

/** What a tap could change: the game and all that is picked. */
function picked() {
    const { card, opt, picks, seq, cur, alloc, discard, blocks, place } = w.picks();
    return JSON.stringify([w.curGame()?.n, w.turnState(), card, opt, picks, seq, cur, alloc, discard, blocks, place]);
}
let promise = null;
/** A tap that needs no answer. */
const BESIDE = "a tap beside the board";
/** What the browser has told the page since the last tap began, to tell a tap that the game ignores from one that never came. */
let events = [];
let pressed = null;
for (const type of ["pointerdown", "pointerup", "pointercancel", "click"]) {
    const note = (e) => {
        events.push(`${type} on ${nameOf(e.target)}`);
        if (type === "pointerdown") pressed = e.target;
    };
    window.addEventListener(type, note, { capture: true });
}
/** Before a tap at `point`: notes what the game says it will do there (see whyNot in ui/turn.js), when that is a card or a hex. */
function beforeTap([x, y]) {
    promise = pressed = null;
    events = [];
    if (!w.curGame() || $("[aria-modal=true]")) return;
    const el = document.elementFromPoint(x, y);
    const card = el?.closest(".hand > .card");
    let event = null;
    if (card && !el.closest(".choices")) event = { type: "card", id: Number(card.dataset.id) };
    else if (el && !tapTaker([x, y])) {
        const hex = board.hexAt(x, y);
        event = hex && onBoard(...hex) ? { type: "tap", q: hex[0], r: hex[1] } : null;
        if (!event) promise = { name: BESIDE, no: { text: "" }, before: picked() };
    }
    if (promise) promise.el = el;
    if (event) promise = { el, name: event.type === "card" ? "a card" : `hex ${event.q},${event.r}`, no: w.whyNot(event), before: picked() };
}
/** After that tap: whether it did so, and whether one that does nothing was answered. */
function afterTap() {
    if (!promise) return;
    const { el, name, no, before } = promise;
    promise = null;
    // the browser gives a tap at an edge to what it thinks the finger meant
    if (pressed && pressed !== el) return;
    const has = picked() !== before;
    if (!no && !has) say("a tap that is allowed does nothing", `${name} (${events.join(", ")})`);
    if (no && has) say("a tap that is refused does something", `${name}: ${no.text}`);
    if (no && !no.text && name !== BESIDE) say("a tap that is refused has no answer", name);
    if (no?.text && !has && wordsOf($(".notice")) !== no.text.replace(/\s+/g, " ")) say("a tap that is refused gets another answer, or none", `${name}: "${wordsOf($(".notice"))}" instead of "${no.text}" (${events.join(", ")})`);
}

/* ---- for play.mjs --------------------------------------------------------------------------------------------------- */

window.play = {
    follow,
    run,
    beforeTap,
    afterTap,
    checkScreen,
    checkAtRest,
    stepTo(act) {
        const step = stepTo(act);
        // the open menu of the tools lies over it: a tap on its button closes it
        return step.problem && $(".tools.open") ? on($(".tools.open .more"), "the button that closes the menu") : step;
    },
    /** Where the player is: in the lobby, in front of a dialog, or in the game, and whether the move is theirs. */
    look() {
        const g = w.curGame();
        const dialog = $("[aria-modal=true]");
        return { screen: dialog ? "dialog" : g ? "game" : "lobby", dialog: dialog?.getAttribute("aria-label"), n: g?.n, moves, isMine: !!g && isMine(g), isOver: !!g && isOver(g), state: w.turnState(), wounds: w.turnState() === "wounds" };
    },
    /** Lets time pass until the player has to do something, or the game is over; at most `ms`. */
    untilMine: (ms) => run(ms, () => !w.curGame() || isMine(w.curGame()) || isOver(w.curGame())),
    /** Every move that the player can pick. */
    moves() {
        const { state: st } = w.curGame();
        const others = legalActions(st).filter(({ t }) => t !== "play");
        return st.phase === "play" && !st.pending && !st.needDiscard ? others.concat(st.hands[side].flatMap((id) => playsOf(st, side, id))) : others;
    },
    state: () => w.curGame().state,
    /** Where a tap finds the `nth` element that `selector` stands for, or null. */
    pointOn(selector, nth = 0) {
        const found = all(selector);
        return found.length ? window.lookAt(found[nth % found.length]).point : null;
    },
    pointOfHex: (hex) => board.screenOf(...hex),
    partAt: ([x, y]) => (tapTaker([x, y]) ? nameOf(document.elementFromPoint(x, y) ?? document.body) : "the board"),
    /** Draws the board again, for a picture. */
    draw() {
        delete (board.composer ?? board)[board.composer ? "render" : "draw"];
        board.changed = board.cameraChanged = true;
    },
    takeFaults() {
        const taken = [...faults.values()];
        faults = new Map();
        return taken;
    },
};

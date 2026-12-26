// The rail beside the board (board/areas.js): the one place that tells the player what they can do now, why
// something is refused, and that holds the buttons and the hits of an attack. It never covers a hex. The turn
// machine says what is allowed (whyNot in ui/turn.js); a button that does nothing now is greyed and says why.
import { createEffect, createMemo, Index, Match, on, onCleanup, onMount, Show, Switch } from "solid-js";
import { DWARVES, KIND_NAME, SIDE_DRAGON, defenceKind } from "../rules.js";
import { joinOpenGame } from "../ui/actions.js";
import { cancelPick, cardOptions, press, takeAnswerBack, tapHit } from "../ui/choices.js";
import { closeLesson, shownLesson } from "../ui/lessons.js";
import { revealDue } from "../ui/moves.js";
import { canJoin, isDone, seatOf } from "../ui/room.js";
import { curGame } from "../ui/screens.js";
import { DWARF_LETTER, DWARF_SEAL, me } from "../ui/state.js";
import { ON_BOARD, picks, turnState, whyNot } from "../ui/turn.js";
import { playLabel, promptOf, sendingNote } from "./model.js";
import { Icon, Numbers, Orb, Wax, torn } from "./parts.jsx";
import { asksForPlace } from "./WoundChoice.jsx";
import { endSentence, openRules, sentence, watch } from "./store.js";

/** What the rail offers now, from the game and the turn machine. */
function railModel() {
    watch();
    const g = curGame();
    const st = g.state;
    const slot = seatOf(g, me);
    const state = turnState();
    const sel = picks();
    const m = { state, st, sel, slot };
    m.join = canJoin(g);
    // the message that deals the cards did not reach the room
    m.deal = !st && !isDone(g) && g.errands.start?.state === "failed";
    m.placing = state === "placing" || state === "placed";
    m.isPicked = sel.card !== -1;
    // a card is picked, and the player picks its target on the board, or has just picked it
    m.aiming = ON_BOARD.has(state) && m.isPicked && state !== "option";
    m.playLabel = whyNot({ type: "play" }) ? "" : playLabel();
    m.canRedraw = !whyNot({ type: "redraw" });
    // it stays, greyed, when an action of this turn is used: a tap then says what it costs
    m.breakFree = state === "ready" && slot === SIDE_DRAGON && st.dragon.netted;
    m.choosing = cardOptions().length > 0;
    if (st?.pending && (state === "blocking" || state === "watching") && st.winner === -1) m.hits = hitsOf(st, state === "blocking" ? sel.blocks : []);
    // the game waits for an answer that takes no tap on the board: on a large screen it is asked for in the middle
    m.isDeciding = m.join || m.deal || state === "hands" || state === "blocking" || state === "discarding";
    m.isWarned = !!sentence();
    // while the other side plays, the prompt only says so, and with nothing picked it is one line that leaves room for the latest move
    const { text, note } = promptOf(g);
    m.asks = m.isWarned || m.join || m.deal || !!m.hits || m.breakFree || !!note || (state !== "watching" && state !== "ready" && !!text);
    return m;
}

/** One entry per hit of the attack waiting for an answer: who is hit, by what, how hard, and whether the player can block it. */
function hitsOf(st, blocks) {
    const P = st.pending;
    return P.hits.map((h, i) => ({
        i,
        target: h.target,
        name: h.target === -1 ? "Dragon" : DWARVES[h.target].name,
        dmg: h.dmg,
        blocked: blocks.includes(i),
        kind: P.k || null,
        by: P.by ? P.by[i] : undefined,
        canBlock: !whyNot({ type: "block", i }),
        defence: defenceKind(P.defender),
    }));
}

export function Rail() {
    const model = createMemo(railModel, undefined, { equals: false });
    // what stands around the rail makes way for it by these classes: the hand and the latest move (cards.css, rail.css and decisions.css in style/)
    const classes = () => {
        const { aiming, isWarned, asks, hits, isDeciding } = model();
        return { aiming, wounding: asksForPlace(), attacked: !!hits, deciding: isDeciding, warned: isWarned, asks: !!asks, teaches: !!lessonNow() };
    };
    let rail;
    // whether the player presses the rail's buttons with keys: from such a press on, until a pointer goes down anywhere
    let isByKeyboard = false;
    onMount(() => {
        // noted before the button does its thing, which redraws at once. A click without a pointer came from the keyboard
        rail.addEventListener("click", (e) => (isByKeyboard = e.detail === 0), true);
        const byPointer = () => (isByKeyboard = false);
        document.addEventListener("pointerdown", byPointer, true);
        onCleanup(() => document.removeEventListener("pointerdown", byPointer, true));
    });
    // a button may go with what it did: the focus moves on, and does not fall off the page
    createEffect(() => {
        model();
        if (!isByKeyboard || document.activeElement !== document.body) return;
        (rail.querySelector("button:not(.lesson button)") || document.querySelector(".hand .card-press"))?.focus();
    });
    return (
        <div
            class="rail"
            classList={classes()}
            role="group"
            aria-label="What you can do"
            ref={rail}
            // a held key must not press the button that comes next
            onKeyDown={(e) => e.repeat && (e.key === "Enter" || e.key === " ") && e.preventDefault()}
        >
            <div class="words">
                <Prompt />
                <Sentence />
            </div>
            <Lesson />
            <Switch>
                <Match when={model().state === "hands"}>
                    <div class="buttons">
                        <button type="button" class="btn primary" onClick={() => press("keep")}>
                            Keep
                        </button>
                        <RedrawButton />
                    </div>
                </Match>
                <Match when={model().placing}>
                    <div class="buttons">
                        <Show when={model().canRedraw}>
                            <RedrawButton />
                        </Show>
                        <Show when={model().state === "placed"}>
                            <button type="button" class="btn primary" onClick={() => press("place")}>
                                Confirm
                            </button>
                        </Show>
                    </div>
                </Match>
                <Match when={model().choosing}>
                    <div class="buttons">
                        <button type="button" class="btn" onClick={cancelPick}>
                            Cancel
                        </button>
                    </div>
                </Match>
                <Match when={model().hits}>
                    <Hits hits={model().hits} blocking={model().state === "blocking"} anyBlocked={model().hits.some((h) => h.blocked)} />
                </Match>
                <Match when={model().state === "discarding"}>
                    <div class="buttons">
                        <ActButton type="discard">
                            <Icon name="close" />
                            Discard {model().sel.discard.length}/{model().st.needDiscard}
                        </ActButton>
                    </div>
                </Match>
                <Match when={model().isPicked}>
                    <div class="buttons">
                        <button type="button" class="btn" onClick={cancelPick}>
                            Cancel
                        </button>
                        <Show when={model().playLabel}>
                            <button type="button" class="btn primary" onClick={() => press("play")}>
                                {model().playLabel}
                            </button>
                        </Show>
                    </div>
                </Match>
            </Switch>
            <Show when={model().breakFree}>
                <div class="buttons">
                    <ActButton type="breakfree" title="This takes your whole turn">
                        <Orb />
                        <Orb />
                        <Icon name="breakfree" />
                        Break free
                    </ActButton>
                </div>
            </Show>
            <Show when={model().join}>
                <div class="buttons">
                    <JoinButton />
                </div>
            </Show>
            <Show when={model().deal}>
                <div class="buttons">
                    <button type="button" class="btn primary" onClick={revealDue}>
                        Deal the cards
                    </button>
                </div>
            </Show>
        </div>
    );
}

/** A button of the turn machine that also shows while it does nothing (see whyNot): then it is greyed, and a tap says why. `onPress` is for one that asks first. */
export function ActButton(props) {
    const no = () => {
        watch();
        return whyNot({ type: props.type });
    };
    return (
        <button type="button" class={"btn " + (props.class || "primary")} aria-disabled={no() ? "true" : undefined} title={no() ? no().text : props.title} onKeyDown={props.onKeyDown} onClick={() => (props.onPress ? props.onPress() : press(props.type))}>
            {props.children}
        </button>
    );
}

/**
 * What the game has to say, such as why a greyed card cannot be played (see say in store.js). It takes the
 * prompt's place for a few seconds. Each new one replaces the last and plays its entrance again.
 */
function Sentence() {
    return (
        <Show when={sentence()} keyed>
            {(said) => (
                <div class="notice" classList={{ calm: said.isCalm, long: said.text.length > 90 }} style={{ "--stays": said.seconds + "s" }} role="alert" onAnimationEnd={(e) => e.animationName === "notice-out" && endSentence(said)}>
                    <Numbers text={said.text} />
                </div>
            )}
        </Show>
    );
}

/** The lesson to show now, or null. It gives way to news of a message that is slow to reach the room, which stands in the prompt. */
const lessonNow = () => (sendingNote(curGame()) ? null : shownLesson());

/** A plain cross: the drawn one of the icons is a blot at this size. */
const CROSS = '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';

/**
 * What the game teaches now (see lessons.js). It has a place of its own in the rail, and takes the prompt's where there
 * is no room for both. "More" opens the page of the rules it is about.
 */
function Lesson() {
    const lesson = createMemo(
        () => {
            watch();
            return curGame() ? lessonNow() : null;
        },
        undefined,
        { equals: (a, b) => a?.id === b?.id && a?.cue === b?.cue && a?.text === b?.text },
    );
    return (
        <Show when={lesson()} keyed>
            {({ cue, text, page }) => (
                <div class="lesson" role="status">
                    <p>
                        <Show when={cue}>
                            <span class="cue">{cue}</span>{" "}
                        </Show>
                        {text} <span class="more-word" aria-hidden="true">More</span>
                    </p>
                    <button type="button" class="more" title={`The rules: ${page}`} onClick={() => openRules(page)}>
                        <span>More</span>
                    </button>
                    <button type="button" class="close" title="Close this tip" aria-label="Close this tip" onClick={closeLesson}>
                        <span class="icon" aria-hidden="true" innerHTML={CROSS} />
                    </button>
                </div>
            )}
        </Show>
    );
}

/** What to do now, before the buttons: e.g. "Tap a glowing hex for the Archer." */
function Prompt() {
    const prompt = createMemo(
        () => {
            watch();
            const g = curGame();
            return g ? promptOf(g) : { title: "", text: "", note: "" };
        },
        undefined,
        { equals: (a, b) => a.title === b.title && a.text === b.text && a.note === b.note },
    );
    // the player has gone on to something else: what an earlier tap was told no longer matters
    createEffect(on(prompt, takeAnswerBack, { defer: true }));
    return (
        <Show when={prompt().title || prompt().text}>
            <div class="prompt" aria-live="polite">
                <Show when={prompt().title}>
                    <div class="title">
                        <Numbers text={prompt().title} />
                    </div>
                </Show>
                <Show when={prompt().text}>
                    <div class="text">
                        <Numbers text={prompt().text} />
                    </div>
                </Show>
                {/* it answers the tap on the card, so look.mjs taps has to find it */}
                <Show when={prompt().note}>
                    <div class="note" data-answer="">
                        <Numbers text={prompt().note} />
                    </div>
                </Show>
            </div>
        </Show>
    );
}

/** The advanced rule: the whole starting hand for four new cards, once. */
function RedrawButton() {
    return (
        <button type="button" class="btn" title="Shuffle your cards back into the deck and draw four new ones. You can do this once." onClick={() => press("redraw")}>
            New hand
        </button>
    );
}

/** Whether the player's message `name` about the open game (see room-errand.js) is on its way to the room. */
export function isOnItsWay(name) {
    watch();
    return !!curGame()?.errands?.[name]?.isRunning;
}

/** Takes the player's seat. It says so until the room has the message, which can take a while. */
function JoinButton() {
    return (
        <button type="button" class="btn primary" disabled={isOnItsWay("join")} onClick={joinOpenGame}>
            {isOnItsWay("join") ? "Joining..." : "Join this game"}
        </button>
    );
}

/** What a tap on hit `h` does, for a pointer that rests on it and for a screen reader. */
function hitLabel(h) {
    // two hits on the dragon differ only in who strikes
    const hit = h.name + " takes " + h.dmg + (h.by === undefined ? "" : " from the " + DWARVES[h.by].name);
    if (!h.canBlock) return hit + ".";
    return h.blocked ? h.name + ": blocked. Tap again to confirm." : hit + ". Tap to block.";
}

/**
 * The attack waiting for an answer: a dark slip per hit. A defender with a card to block with taps a hit, or
 * the figure on the board, to block it (and again to answer), or answers with the buttons below.
 */
function Hits(props) {
    return (
        <>
            <div class="hits">
                <Index each={props.hits}>
                    {(h, n) => (
                        <button
                            type="button"
                            class="paper dark hit"
                            classList={{ blocked: h().blocked, blockable: h().canBlock, struck: h().target === -1 }}
                            ref={torn("tb", 3, 70 + n)}
                            style={{ "animation-delay": n * 70 + "ms, " + (400 + n * 200) + "ms" }}
                            // a tap on it still says why it can't be blocked
                            aria-disabled={h().canBlock ? undefined : "true"}
                            aria-pressed={h().canBlock ? h().blocked : undefined}
                            title={hitLabel(h())}
                            aria-label={hitLabel(h())}
                            onClick={() => tapHit(h().i)}
                        >
                            <span class="portrait">
                                <Show when={h().target !== -1} fallback={<Wax class="face" icon="dragon" />}>
                                    <Wax class="face" kind={DWARF_SEAL[h().target]}>
                                        {DWARF_LETTER[h().target]}
                                    </Wax>
                                </Show>
                                <Wax class="dmg" kind="blood">
                                    −{h().dmg}
                                </Wax>
                            </span>
                            <span class="name">{h().name}</span>
                            <Show when={h().kind}>
                                <span class="by">
                                    <Icon name={h().kind} />
                                    <span class="kind">{KIND_NAME[h().kind]}</span>
                                    <Show when={h().by !== undefined}>
                                        <b>by {DWARVES[h().by].name}</b>
                                    </Show>
                                </span>
                            </Show>
                            <Show when={h().canBlock}>
                                <span class="btn block call">
                                    <Icon name={h().defence} />
                                    Block
                                </span>
                            </Show>
                            <span class="stamp">
                                <Icon name={h().defence} />
                                Blocking
                            </span>
                        </button>
                    )}
                </Index>
            </div>
            <Show when={props.blocking}>
                <div class="buttons">
                    <Show when={props.anyBlocked}>
                        <button type="button" class="btn" onClick={cancelPick}>
                            Cancel
                        </button>
                        <button type="button" class="btn block" onClick={() => press("respond")}>
                            <Icon name={props.hits[0].defence} />
                            Confirm block
                        </button>
                    </Show>
                    <Show when={!props.anyBlocked}>
                        {/* red only when there is no choice, so it never looks like the only answer */}
                        <Show
                            when={props.hits[0].canBlock}
                            fallback={
                                <button type="button" class="btn danger" onClick={() => press("respond")}>
                                    <Icon name="drop" />
                                    Take the hits
                                </button>
                            }
                        >
                            <button type="button" class="btn" title="Take the hits and keep your cards" onClick={() => press("respond")}>
                                Don't block
                            </button>
                        </Show>
                    </Show>
                </div>
            </Show>
        </>
    );
}

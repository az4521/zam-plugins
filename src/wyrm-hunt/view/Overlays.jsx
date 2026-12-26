// What lies over the game screen for a moment or on request: the turn band, the result of a game,
// and the rules.
import { createEffect, createMemo, For, onMount, Show } from "solid-js";
import { Sfx } from "../sfx.js";
import { rematch } from "../ui/actions.js";
import { shownResult } from "../ui/ending.js";
import { closeGame, curGame } from "../ui/screens.js";
import { CARDS, KIND_NAME } from "../rules.js";
import { ui } from "../ui/state.js";
import { optionText } from "./cardText.js";
import { useDialog } from "./dialog.js";
import { Icon, Orb, Token, Wax, torn } from "./parts.jsx";
import { isOnItsWay } from "./Rail.jsx";
import { askedPage, detailCard, rulesOpen, showCardDetail, toggleRules, turnBand, watch } from "./store.js";

/** Whose turn it now is: a dark band across the board that opens, holds and fades. */
export function TurnBand() {
    let el;
    createEffect(() => {
        const band = turnBand();
        if (!band) return;
        el.classList.remove("go");
        void el.offsetWidth; // restarts the animation
        el.classList.add("go");
        Sfx.play("swipe");
    });
    return (
        <div class="turn-band" classList={{ mine: !!(turnBand() && turnBand().mine) }} ref={el} aria-hidden="true">
            <span class="bar" />
            <span class="text">{turnBand() ? turnBand().text : ""}</span>
        </div>
    );
}

/** The result of a finished game, on a band in the hand's place, with the next steps below: the board and the ledgers stay free. */
export function Ending(props) {
    const shown = createMemo(shownResult);
    return (
        <Show when={shown()}>
            {(result) => (
                <div class={"ending " + (result().won ? "won" : "lost")}>
                    <div class="band">
                        <h2>{result().title}</h2>
                        <p class="sub">
                            <Show when={result().who}>
                                <span class="who">{result().who}</span>{" "}
                            </Show>
                            {result().reason}
                        </p>
                    </div>
                    <div class="buttons">
                        <Show when={props.canRematch}>
                            <PlayAgain />
                        </Show>
                        <button type="button" class="btn big" onClick={closeGame}>
                            Exit
                        </button>
                    </div>
                </div>
            )}
        </Show>
    );
}

/** Another game with the same players, on the same sides or swapped. */
function PlayAgain() {
    // an online match offers the rematch to the other player first
    if (curGame()?.online) return <ui.online.Rematch />;
    return (
        <>
            <button type="button" class="btn primary big" disabled={isOnItsWay("rematch")} onClick={() => rematch(false)}>
                Play again
            </button>
            <button type="button" class="btn big" disabled={isOnItsWay("rematch")} onClick={() => rematch(true)}>
                Swap sides
            </button>
        </>
    );
}

const kw = (icon, text) => (
    <span class="kw">
        <Icon name={icon} />
        {text}
    </span>
);

/** The rules on torn pages, and the credits from the build. */
const PAGES = [
    ["Goal", "dragon", "", () => [<>The dwarves win when the dragon has 11 wounds.</>, <>The dragon wins when all three dwarves are dead, or when the dwarves run out of cards. The bar with the hourglass shows how many they have left.</>, <>Cards that the dwarves play, block with or discard shorten the bar. Cards that they draw don't.</>, <>The valley shows who is ahead: it burns for the dragon, and the sun breaks through for the dwarves.</>]],
    [
        "Your turn",
        "wait",
        "",
        () => [
            <>You have two actions each turn, shown as glowing orbs. The dragon has only one on its first turn.</>,
            <>For one action you can draw two cards from your deck or play a card. After the last action your turn ends by itself.</>,
            <>If you have more than six cards after an action, you discard down to six.</>,
            <>Before the first turn, the dwarves take their places, at least two hexes away from the dragon, and each player can swap their whole starting hand once.</>,
        ],
    ],
    [
        "Dragon cards",
        "dragon",
        "",
        () => [
            <>{kw("move", "Move")}: move the dragon up to the number of hexes on the card.</>,
            <>{kw("flight", "Flight")}: fly to any empty hex.</>,
            <>{kw("bite", "Bite")}: hit a dwarf next to the dragon.</>,
            <>{kw("fire", "Fire")}: hit every dwarf in a straight line from the dragon.</>,
        ],
    ],
    [
        "Dwarf cards",
        "dwarf",
        "dwarves",
        () => [
            <>{kw("step", "Step")}: move one dwarf.</>,
            <>{kw("march", "March")}: move one or two dwarves.</>,
            <>{kw("strike", "Strike")}: a dwarf next to the dragon hits it.</>,
            <>{kw("rally", "Rally")}: one or two dwarves next to the dragon hit it.</>,
            <>{kw("crossbow", "Crossbow")}: the Archer shoots the dragon in a straight line, if no other dwarf stands in between.</>,
            <>{kw("net", "Net")}: the dragon can't move or fly until it spends a whole turn breaking free.</>,
        ],
    ],
    [
        "Blocking",
        "shield",
        "",
        () => [
            <>
                The dragon blocks a hit with a {kw("guard", "Guard")} card, and the dwarves with a {kw("shield", "Shield")} card.
            </>,
            <>Each card blocks one hit. Blocking costs no action.</>,
        ],
    ],
    [
        "Wounds",
        "drop",
        "",
        () => [
            <>The dragon's first four wounds go to its Armour row.</>,
            <>After that, the dwarves choose where each wound goes: Flight, Fire or Move. When a row is full, the dragon can't do that any more.</>,
            <>The Archer dies after 5 wounds, the Warden after 6 and the Netter after 4.</>,
            <>{kw("fury", "Fury")}: once per game, the Warden can take a wound to give the dwarves a third action.</>,
        ],
    ],
    [
        "Controls",
        "rules",
        "",
        () => [
            <>Tap a card, then a glowing hex or dwarf. If the card can only be played in one way, tap it again to play it.</>,
            <>Or drag a card up to its target. A plain Net may go anywhere over the board.</>,
            <>Tap a figure, the hourglass bar, a row of wounds or the orbs, and the game tells you what they are about.</>,
            <>To see what a card does, hold a finger on it, right-click it or press I.</>,
            <>On a keyboard, use Tab and Enter for cards and buttons, the arrow keys on the board, and Escape to cancel.</>,
            <>On the 3D board, drag with one finger or the right mouse button to turn the view. Pinch or scroll to zoom.</>,
            <>To slide the 3D board, drag with two fingers, or with the right mouse button while you hold Shift. The round button above your deck brings it back to the middle.</>,
            <>Practice games are against the computer. They stay on this device.</>,
        ],
    ],
];

export function Rules() {
    return (
        <Show when={rulesOpen()}>
            <RulesDialog />
        </Show>
    );
}

function RulesDialog() {
    const credits = document.getElementById("credits");
    const dialog = useDialog(toggleRules);
    let asked;
    onMount(() => asked?.scrollIntoView());
    return (
        <section class="rules" ref={dialog} role="dialog" aria-modal="true" aria-label="How to play" tabindex="-1">
            <header>
                <h2>How to play</h2>
                <Token icon="close" title="Close" onClick={toggleRules} />
            </header>
            <div class="rule-pages">
                <For each={PAGES}>
                    {([title, icon, cls, items], n) => (
                        <article
                            class={"paper burnt rule-page " + cls}
                            classList={{ asked: title === askedPage() }}
                            ref={(el) => {
                                torn("tblr", 5, 80 + n())(el);
                                if (title === askedPage()) asked = el;
                            }}
                            style={{ "animation-delay": n() * 60 + "ms" }}
                        >
                            <h3>
                                <Icon name={icon} />
                                {title}
                            </h3>
                            <div class="ruled" />
                            <ul>
                                <For each={items()}>{(item) => <li>{item}</li>}</For>
                            </ul>
                        </article>
                    )}
                </For>
                <article class="paper burnt rule-page credits" ref={torn("tblr", 5, 99)} style={{ "animation-delay": PAGES.length * 60 + "ms" }}>
                    <h3>
                        <Icon name="rules" />
                        Credits
                    </h3>
                    <div class="ruled" />
                    <div innerHTML={credits ? credits.innerHTML : ""} />
                </article>
            </div>
        </section>
    );
}

/**
 * A card in full, opened by holding, right-clicking or pressing I on it: its picture, and
 * what each option does. A tap anywhere or Escape closes it.
 */
export function CardDetail() {
    return (
        <Show when={detailCard() !== -1 && CARDS[detailCard()]}>
            {(card) => {
                const kind = card().opts[0].k;
                const art = () => {
                    watch();
                    return ui.board3d && ui.board3d.cardArt ? ui.board3d.cardArt(kind) : null;
                };
                // it is larger here than in the hand: the 3D board draws it anew for that, except on a phone
                const sharpen = (e) => ui.board3d.sharpenCard?.(kind, Math.ceil(e.currentTarget.clientWidth * devicePixelRatio));
                let pressed = false;
                const dialog = useDialog(() => showCardDetail(-1));
                const blocks = card().opts.map((o) => o.k === "guard" || o.k === "shield");
                const free = blocks.every(Boolean);
                const cost = free ? "Blocking costs no action." : blocks.some(Boolean) ? "Playing it costs one action. Blocking with it costs none." : "Playing it costs one action.";
                return (
                    // closes on a tap that starts on it: the click from lifting the finger that opened it is ignored
                    <section
                        class="card-detail"
                        ref={dialog}
                        role="dialog"
                        aria-modal="true"
                        aria-label="Card details"
                        tabindex="-1"
                        onPointerDown={() => (pressed = true)}
                        onClick={() => pressed && showCardDetail(-1)}
                    >
                        <div class={"sheet " + (card().side ? "dwarves" : "dragon")}>
                            <Show when={art()}>
                                <img class="art" src={art()} alt="" onLoad={sharpen} />
                            </Show>
                            <For each={card().opts}>
                                {(o, i) => (
                                    <>
                                        <Show when={i() > 0}>
                                            <div class="or">or</div>
                                        </Show>
                                        <div class="opt">
                                            <Wax kind={card().side ? "woad" : ""} icon={o.k} />
                                            <div>
                                                <h3>
                                                    {KIND_NAME[o.k]}
                                                    <Show when={o.n}>
                                                        <span class="num"> {o.n}</span>
                                                    </Show>
                                                </h3>
                                                <p>{optionText(o)}</p>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </For>
                            <div class="cost">
                                <Orb state={free ? "free" : ""} />
                                {cost}
                            </div>
                        </div>
                    </section>
                );
            }}
        </Show>
    );
}

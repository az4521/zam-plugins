// The game screen's standing pieces: the top bar, the status ribbon, the hunt timer, the two
// ledgers and the action orbs.
import { createMemo, createSignal, Index, onCleanup, onMount, Show } from "solid-js";
import { ZamWidget } from "../widget-api.js";
import { AREAS, DWARVES, SIDE_DWARVES, WOUNDS, actorOf, cardIds, totalWounds } from "../rules.js";
import { sound } from "../audio.js";
import { Sfx } from "../sfx.js";
import { deleteGame, resign } from "../ui/actions.js";
import { isFuryAsked, pressFury, tell } from "../ui/choices.js";
import { repeatLessons } from "../ui/lessons.js";
import { nameOf } from "../ui/members.js";
import { opened } from "../ui/open-game.js";
import { isDone, seatOf } from "../ui/room.js";
import { closeGame, curGame } from "../ui/screens.js";
import { CAP_REDACT, DWARF_LETTER, DWARF_SEAL, me, ui } from "../ui/state.js";
import { PICKING, picks, turnState } from "../ui/turn.js";
import { NET_TEXT, UNDEALT, actionsText, areaText, dragonText, dwarfText, dwarvesText, incomingWounds, sendingNote, timerText } from "./model.js";
import { Icon, MusicToggle, Orb, Readout, ShakeToggle, SoundToggle, Token, Wax, torn } from "./parts.jsx";
import { ActButton } from "./Rail.jsx";
import { costHovered, toggleRules, viewPanned, watch } from "./store.js";

/** The open game, read again on every redraw. */
const game = () => {
    watch();
    return curGame();
};

/** Whether game `g` has a second player, so resigning it is more than cancelling. An online game has one once it is dealt. */
const hasOpponent = (g) => (g.online ? !!g.state : !!g.players[1]);

/** Three dots in a column, for the phone's tool menu. */
const MORE_ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.2" fill="currentColor"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="19" r="2.2" fill="currentColor"/></svg>';

/** A ring with a dot in the middle and four ticks, as on the button of a map that returns to your place. */
const RECENTRE_ICON =
    '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="6.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></g><circle cx="12" cy="12" r="2.8" fill="currentColor"/></svg>';

/** A light bulb. */
const TIPS_ICON =
    '<svg viewBox="0 0 24 24"><path d="M12 2.6a6.6 6.6 0 0 0-3.8 12c.6.5 1 1.1 1.1 1.8h5.4c.1-.7.5-1.3 1.1-1.8a6.6 6.6 0 0 0-3.8-12z" fill="currentColor"/><path d="M9.3 18.3h5.4M10.2 20.9h3.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';

/** Slides the 3D board back to the middle; it shows only while the player has slid the view away. */
export function RecentreButton() {
    return (
        <Show when={viewPanned()}>
            <Token svg={RECENTRE_ICON} title="Recenter the view" class="recentre" onClick={() => ui.board3d.recentre()} />
        </Show>
    );
}

export function TopBar() {
    const model = createMemo(
        () => {
            const g = game();
            const st = g.state;
            const slot = seatOf(g, me);
            const finished = isDone(g);
            const { armed } = opened();
            return {
                players: [0, 1].map((s) => ({
                    side: s,
                    who: g.players[s] ? (s === slot ? "You" : nameOf(g.players[s])) : "Open seat",
                    cards: st ? st.hands[s].length : null,
                    active: !!st && st.winner === -1 && actorOf(st) === s,
                    mine: s === slot,
                    sending: s === slot ? sendingNote(g) : "",
                })),
                canResign: !finished && slot !== -1,
                // resigning a game nobody has joined cancels it
                resignLabel: armed === "resign" ? (hasOpponent(g) ? "Tap again to resign" : "Tap again to cancel") : hasOpponent(g) ? "Resign" : "Cancel game",
                canDelete: finished && slot !== -1 && (g.local || ZamWidget.hasCapability(CAP_REDACT)),
                deleteLabel: armed === "delete" ? "Tap again to delete" + (g.local ? "" : " for both players") : g.local ? "Delete" : "Delete for both",
                armed,
            };
        },
        undefined,
        { equals: false },
    );
    // on a phone the tools fold into a menu behind a three-dot button; a tap elsewhere closes it
    let tools;
    const [menuOpen, setMenuOpen] = createSignal(false);
    onMount(() => {
        const closeOutside = (e) => {
            if (menuOpen() && !tools.contains(e.target)) setMenuOpen(false);
        };
        document.addEventListener("pointerdown", closeOutside, true);
        onCleanup(() => document.removeEventListener("pointerdown", closeOutside, true));
    });
    return (
        <header class="topbar">
            <Token icon="back" title="Back to the games" onClick={closeGame} />
            <div class="players">
                {/* Index keeps the tags' elements, so a tag flashes only when its turn starts */}
                <Index each={model().players}>
                    {(p, side) => (
                        <div
                            class="paper player-tag"
                            classList={{ active: p().active, idle: !p().active, mine: p().mine }}
                            ref={torn("b", 3, 40 + side)}
                            title={p().active ? (p().mine ? "Your turn" : "Their turn") : undefined}
                        >
                            <Wax kind={side ? "woad" : ""} icon={side ? "dwarf" : "dragon"} />
                            <span class="who">{p().who}</span>
                            <Show when={p().sending}>
                                <span class="sending" title={p().sending}>
                                    <Icon name="wait" />
                                </span>
                            </Show>
                            <Show when={p().cards !== null}>
                                <span class="cards" title={p().cards + " cards in hand"}>
                                    <Icon name="hand" />
                                    <span class="num">{p().cards}</span>
                                </span>
                            </Show>
                        </div>
                    )}
                </Index>
            </div>
            <div class="tools" classList={{ open: menuOpen() }} ref={tools}>
                <Token svg={MORE_ICON} title="More" class="more" onClick={() => setMenuOpen(!menuOpen())} />
                <div class="tool-list">
                    <Token
                        icon="rules"
                        title="Rules"
                        label="Rules"
                        onClick={() => {
                            setMenuOpen(false);
                            toggleRules();
                        }}
                    />
                    <Token
                        svg={TIPS_ICON}
                        title="Show tips again"
                        label="Show tips again"
                        onClick={() => {
                            setMenuOpen(false);
                            // most of them wait for their moment
                            if (!repeatLessons()) tell("The tips will show again as you play.");
                        }}
                    />
                    <MusicToggle />
                    <SoundToggle />
                    <ShakeToggle />
                    <Show when={model().canResign}>
                        <Token
                            icon="resign"
                            title={model().resignLabel}
                            label={model().resignLabel}
                            class={model().armed === "resign" ? "armed" : ""}
                            onClick={() => {
                                // the menu stays open on the first tap, which only arms
                                if (model().armed === "resign") setMenuOpen(false);
                                resign();
                            }}
                        />
                    </Show>
                    <Show when={model().canDelete}>
                        <Token icon="delete" title={model().deleteLabel} label={model().deleteLabel} class={model().armed === "delete" ? "armed" : ""} onClick={deleteGame} />
                    </Show>
                </div>
            </div>
        </header>
    );
}

const DWARF_DECK_SIZE = cardIds(SIDE_DWARVES).length;

/**
 * The hunt timer: the dwarves' cards left in deck and hand, as a bar that shrinks towards an
 * hourglass on the dwarves' blue seal. When it is gone, the dragon wins.
 */
export function HuntTimer() {
    let last = -1;
    const left = createMemo(() => {
        const st = game().state;
        if (!st) return null;
        const n = st.decks[SIDE_DWARVES].length + st.hands[SIDE_DWARVES].length;
        if (last > n) Sfx.play("crackle");
        last = n;
        return n;
    });
    return (
        <Show when={left() !== null}>
            <Readout class={"fuse" + (left() <= 8 ? " low" : "")} text={timerText(left(), game().state.winner !== -1)} style={{ "--left": String(left() / DWARF_DECK_SIZE) }}>
                <Wax class="end" kind="woad" icon="wait" />
                <span class="groove">
                    <span class="track">
                        <span class="fill" />
                    </span>
                </span>
                <span class="paper flat count" ref={torn("lr", 2, 9)}>
                    <span class="num">{left()}</span>
                    <Icon name="deck" />
                </span>
            </Readout>
        </Show>
    );
}

export const AREA_ICON = ["armor", "flight", "fire", "move"];

/**
 * A row of blood-drop spaces. Wounds fill them; the `coming` wounds of an attack being picked
 * or answered pulse after them. Wounds added since the last redraw fall in one after another.
 */
export function Drops(props) {
    let seen = props.wounds;
    // the wounds before this change: the ones after them fall in, one after another
    const fresh = createMemo(() => {
        const before = seen;
        seen = props.wounds;
        for (let i = before; i < props.wounds; i++) setTimeout(() => sound("stamp", { v: 0.9, gap: 0 }), (i - before) * 120 + 250);
        return before;
    });
    return (
        <span class="slots">
            <Index each={Array.from({ length: props.total })}>
                {(_, i) => {
                    const cls = () => (i < props.wounds ? "wound" + (i >= fresh() ? " new" : "") : i < props.wounds + (props.coming || 0) ? "ghost" : "");
                    const delay = () => (i >= fresh() && i < props.wounds ? (i - fresh()) * 120 + "ms" : undefined);
                    return <span class={"slot " + cls()} style={{ "animation-delay": delay() }} />;
                }}
            </Index>
        </span>
    );
}

export function DragonLedger() {
    const model = createMemo(
        () => {
            const st = game().state ?? UNDEALT;
            const incoming = incomingWounds(st);
            return {
                left: WOUNDS - totalWounds(st),
                text: dragonText(st),
                netted: st.dragon.netted,
                rows: AREAS.map((A, a) => {
                    const w = st.dragon.w[a];
                    const coming = incoming ? incoming.areas[a] : 0;
                    return {
                        a,
                        name: A.name,
                        cap: A.cap,
                        w,
                        coming,
                        lost: a > 0 && w >= A.cap,
                        losing: a > 0 && coming > 0 && w < A.cap && w + coming >= A.cap,
                        text: areaText(st, a),
                    };
                }),
            };
        },
        undefined,
        { equals: false },
    );
    return (
        <aside class="paper ledger dragon" ref={torn("b", 4, 21)} aria-label="Dragon wounds">
            <Readout class="ledger-head" text={model().text}>
                <Wax icon="dragon" />
                <h3 class="ledger-title">Dragon</h3>
                <span class="tally">
                    <span class="num">{model().left}</span>
                    <span class="slot wound" />
                </span>
            </Readout>
            <div class="ruled" />
            <Index each={model().rows}>
                {(row) => (
                    <Readout class="lrow" classList={{ lost: row().lost, losing: row().losing }} text={row().text}>
                        <Icon name={AREA_ICON[row().a]} />
                        <span class="name">{row().name}</span>
                        <Drops wounds={row().w} total={row().cap} coming={row().coming} />
                    </Readout>
                )}
            </Index>
            <Show when={model().netted}>
                <Readout class="lrow netted" text={NET_TEXT}>
                    <Icon name="net" />
                    <span class="name">Netted</span>
                    <span class="slots">
                        <Icon name="move" />
                        <Icon name="flight" />
                    </span>
                </Readout>
            </Show>
        </aside>
    );
}

export function DwarfLedger() {
    const model = createMemo(
        () => {
            const st = game().state ?? UNDEALT;
            const incoming = incomingWounds(st);
            const dwarves = DWARVES.map((info, i) => {
                const d = st.dwarves[i];
                const coming = incoming ? incoming.dwarves[i] : 0;
                return { i, name: info.name, max: info.hp, hp: d.hp, alive: d.alive, coming, losing: coming > 0 && coming >= d.hp, text: dwarfText(st, i) };
            });
            return { dwarves, health: dwarves.reduce((n, d) => n + d.hp, 0), text: dwarvesText(st), hasFury: !st.furyUsed && st.dwarves[1].hp > 1 };
        },
        undefined,
        { equals: false },
    );
    return (
        <aside class="paper ledger dwarves" ref={torn("b", 4, 33)} aria-label="Dwarves">
            <Readout class="ledger-head" text={model().text}>
                <Wax kind="woad" icon="dwarf" />
                <h3 class="ledger-title">Dwarves</h3>
                <span class="tally woad">
                    <span class="num">{model().health}</span>
                    <span class="slot wound" />
                </span>
            </Readout>
            <div class="ruled" />
            <Index each={model().dwarves}>
                {(d) => (
                    <Readout class="lrow" classList={{ down: !d().alive, losing: d().losing }} text={d().text}>
                        <Wax kind={DWARF_SEAL[d().i]}>{DWARF_LETTER[d().i]}</Wax>
                        <span class="name">
                            {d().name}
                            <Show when={d().i === 1}>
                                <span class={"fury-chip" + (model().hasFury ? "" : " used")}>
                                    <Icon name="fury" />
                                </span>
                            </Show>
                        </span>
                        <Drops wounds={d().max - d().hp} total={d().max} coming={d().coming} />
                    </Readout>
                )}
            </Index>
        </aside>
    );
}

/**
 * The actions left this turn: one ember orb per action, spent ones dark. Two sit side by side;
 * a third (from Fury) sits on top. The orb a play would spend flickers.
 */
export function ActionOrbs() {
    const model = createMemo(
        () => {
            const g = game();
            const st = g.state;
            if (!st || st.winner !== -1 || st.phase !== "play") return null;
            const slot = seatOf(g, me);
            const left = st.actionsMax - st.actionsUsed;
            // dim in the other side's turn, and until an attack is answered or the cards are discarded
            const mine = st.turn === slot && !st.pending && !st.needDiscard;
            const spending = PICKING.has(turnState()) && (costHovered() || picks().card >= 0);
            const orbs = [];
            for (let i = 0; i < st.actionsMax; i++) {
                const spent = i < st.actionsMax - left;
                orbs.push(spent ? "spent" : spending && i === st.actionsMax - left ? "next" : mine ? "pulse" : "");
            }
            return { orbs, mine, three: st.actionsMax === 3, text: actionsText(st, slot), hasFury: slot === SIDE_DWARVES && PICKING.has(turnState()) };
        },
        undefined,
        { equals: false },
    );
    return (
        <Show when={model()}>
            {(m) => (
                <div class={"paper flat actions" + (m().three ? " three" : "") + (m().mine ? "" : " theirs")} title={m().text} data-readout="" onClick={(e) => e.target.closest("button") || tell(m().text)}>
                    <Index each={m().orbs}>{(state) => <Orb state={state()} />}</Index>
                    {/* no Readout, which would hide the button in it from a screen reader */}
                    <span class="sr-only">{m().text}</span>
                    <Show when={m().hasFury}>
                        <FuryButton />
                    </Show>
                </div>
            )}
        </Show>
    );
}

/** Fury: the Warden takes a wound for a third action, once a game. It sits beside the action orbs it adds to. */
function FuryButton() {
    const isAsked = () => {
        watch();
        return isFuryAsked();
    };
    return (
        <ActButton type="fury" class={"fury" + (isAsked() ? " primary" : "")} onPress={pressFury} onKeyDown={(e) => e.repeat && (e.key === "Enter" || e.key === " ") && e.preventDefault()} title="Once a game: the Warden takes a wound, and the dwarves get a third action">
            <Orb state="plus" />
            {isAsked() ? "Use Fury" : "Fury"}
        </ActButton>
    );
}

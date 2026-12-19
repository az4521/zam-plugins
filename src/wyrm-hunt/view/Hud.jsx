// The game screen's standing pieces: the top bar, the status ribbon, the hunt timer, the two
// ledgers, the log and the action orbs.
import { createMemo, createSignal, For, Index, onCleanup, onMount, Show } from "solid-js";
import { ZamWidget } from "../widget-api.js";
import { AREAS, DWARVES, SIDE_DWARVES, WOUNDS, actorOf, canFury, cardIds, totalWounds } from "../rules.js";
import { sound } from "../audio.js";
import { Sfx } from "../sfx.js";
import { deleteGame, resign } from "../ui/actions.js";
import { pickArea } from "../ui/choices.js";
import { nameOf } from "../ui/members.js";
import { sendAct } from "../ui/moves.js";
import { isDone, seatOf } from "../ui/room.js";
import { closeGame, curGame } from "../ui/screens.js";
import { CAP_REDACT, me, view } from "../ui/state.js";
import { PICKING, picks, turnState } from "../ui/turn.js";
import { choosingArea, incomingWounds } from "./model.js";
import { Icon, MusicToggle, Orb, SoundToggle, Token, Wax, torn } from "./parts.jsx";
import { costHovered, toggleRules, watch } from "./store.js";

/** The open game, read again on every redraw. */
const game = () => {
    watch();
    return curGame();
};

/** Three dots in a column, for the phone's tool menu. */
const MORE_ICON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.2" fill="currentColor"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="19" r="2.2" fill="currentColor"/></svg>';

export function TopBar() {
    const model = createMemo(
        () => {
            const g = game();
            const st = g.state;
            const slot = seatOf(g, me);
            const finished = isDone(g);
            return {
                players: [0, 1].map((s) => ({
                    side: s,
                    who: g.players[s] ? (s === slot ? "You" : nameOf(g.players[s])) : "Open seat",
                    cards: st ? st.hands[s].length : null,
                    active: !!st && st.winner === -1 && actorOf(st) === s,
                })),
                canResign: !finished && slot !== -1,
                resignTitle: view.resignArmed ? "Tap again to resign" : g.players[1] ? "Resign" : "Cancel",
                canDelete: slot !== -1 && (g.local || ZamWidget.hasCapability(CAP_REDACT)),
                resignArmed: view.resignArmed,
                deleteArmed: view.deleteArmed,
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
                <For each={model().players}>
                    {(p) => (
                        <div class={"paper player-tag" + (p.active ? " active" : " idle")} ref={torn("b", 3, 40 + p.side)} title={p.active ? "Their turn" : undefined}>
                            <Wax kind={p.side ? "woad" : ""} icon={p.side ? "dwarf" : "dragon"} />
                            <span class="who">{p.who}</span>
                            <Show when={p.cards !== null}>
                                <span class="cards" title={p.cards + " cards in hand"}>
                                    <Icon name="hand" />
                                    <span class="num">{p.cards}</span>
                                </span>
                            </Show>
                        </div>
                    )}
                </For>
            </div>
            <div class="tools" classList={{ open: menuOpen() }} ref={tools}>
                <Token svg={MORE_ICON} title="More" class="more" onClick={() => setMenuOpen(!menuOpen())} />
                <div class="tool-list">
                <Token icon="rules" title="Rules" onClick={toggleRules} />
                <MusicToggle />
                <SoundToggle />
                <Show when={model().canResign}>
                    <Token icon="resign" title={model().resignTitle} class={model().resignArmed ? "armed" : ""} onClick={resign} />
                </Show>
                <Show when={model().canDelete}>
                    <Token icon="delete" title={model().deleteArmed ? "Tap again to delete" : "Delete this game"} class={model().deleteArmed ? "armed" : ""} onClick={deleteGame} />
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
            <div
                class={"fuse" + (left() <= 8 ? " low" : "")}
                title="Dwarf cards left in deck and hand. When they run out, the dragon wins."
                style={{ "--left": String(left() / DWARF_DECK_SIZE) }}
            >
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
            </div>
        </Show>
    );
}

const AREA_ICON = ["armor", "flight", "fire", "move"];
/** What a full wound area takes from the dragon. */
const AREA_LOSS = ["", "it can no longer fly", "it can no longer breathe fire", "it can no longer move"];

/**
 * A row of blood-drop spaces. Wounds fill them; the `coming` wounds of an attack being picked
 * or answered pulse after them. Wounds added since the last redraw fall in one after another.
 */
function Drops(props) {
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
            const g = game();
            const st = g.state;
            const incoming = st ? incomingWounds(st) : null;
            const choosing = !!st && choosingArea(st);
            return {
                left: st ? WOUNDS - totalWounds(st) : WOUNDS,
                netted: !!st && st.dragon.netted,
                choosing,
                preselected: choosing && !picks().woundOrder.length,
                rows: AREAS.map((A, a) => {
                    const w = st ? st.dragon.w[a] : 0;
                    const coming = incoming ? incoming.areas[a] : 0;
                    return {
                        a,
                        name: A.name,
                        cap: A.cap,
                        w,
                        coming,
                        lost: a > 0 && w >= A.cap,
                        losing: coming > 0 && w < A.cap && w + coming >= A.cap,
                        pick: choosing && a > 0 && w < A.cap,
                        title: a === 0 ? "Armour: the first " + A.cap + " wounds land here" : A.name + ": " + w + " of " + A.cap + " wounds. When full, " + AREA_LOSS[a] + ".",
                    };
                }),
            };
        },
        undefined,
        { equals: false },
    );
    return (
        <aside class="paper ledger dragon" classList={{ choosing: model().choosing, preselected: model().preselected }} ref={torn("b", 4, 21)} aria-label="Dragon wounds">
            <div class="ledger-head">
                <Wax icon="dragon" />
                <h3 class="ledger-title">Dragon</h3>
                <span class="tally" title="Wounds left to slay the dragon">
                    <span class="num">{model().left}</span>
                    <span class="slot wound" />
                </span>
            </div>
            <div class="ruled" />
            <Index each={model().rows}>
                {(row) => (
                    <button
                        type="button"
                        class="lrow"
                        classList={{ lost: row().lost, losing: row().losing, pick: row().pick }}
                        disabled={!row().pick}
                        aria-pressed={row().pick ? row().coming > 0 : undefined}
                        title={row().title}
                        onClick={() => pickArea(row().a)}
                    >
                        <Icon name={AREA_ICON[row().a]} />
                        <span class="name">{row().name}</span>
                        <Drops wounds={row().w} total={row().cap} coming={row().coming} />
                    </button>
                )}
            </Index>
            <Show when={model().netted}>
                <div class="lrow netted" title="Netted: the dragon can't move or fly until it breaks free">
                    <Icon name="net" />
                    <span class="name">Netted</span>
                    <span class="slots">
                        <Icon name="move" />
                        <Icon name="flight" />
                    </span>
                </div>
            </Show>
        </aside>
    );
}

const DWARF_SEAL = ["archer", "warden", "netter"];
const DWARF_LETTER = ["A", "W", "N"];

export function DwarfLedger() {
    const model = createMemo(
        () => {
            const st = game().state;
            const incoming = st ? incomingWounds(st) : null;
            const dwarves = DWARVES.map((info, i) => {
                const d = st ? st.dwarves[i] : { hp: info.hp, alive: true };
                const coming = incoming ? incoming.dwarves[i] : 0;
                return { i, name: info.name, max: info.hp, hp: d.hp, alive: d.alive, coming, losing: coming > 0 && coming >= d.hp };
            });
            return { dwarves, health: dwarves.reduce((n, d) => n + d.hp, 0), fury: st ? (st.furyUsed ? "used" : "ready") : "ready" };
        },
        undefined,
        { equals: false },
    );
    return (
        <aside class="paper ledger dwarves" ref={torn("b", 4, 33)} aria-label="Dwarves">
            <div class="ledger-head">
                <Wax kind="woad" icon="dwarf" />
                <h3 class="ledger-title">Dwarves</h3>
                <span class="tally woad" title="Health left">
                    <span class="num">{model().health}</span>
                    <span class="slot wound" />
                </span>
            </div>
            <div class="ruled" />
            <Index each={model().dwarves}>
                {(d) => (
                    <div class="lrow" classList={{ down: !d().alive, losing: d().losing }} title={d().name + ": " + d().hp + " of " + d().max + " health"}>
                        <Wax kind={DWARF_SEAL[d().i]}>{DWARF_LETTER[d().i]}</Wax>
                        <span class="name">
                            {d().name}
                            <Show when={d().i === 1}>
                                <span class={"fury-chip" + (model().fury === "used" ? " used" : "")} title={model().fury === "used" ? "Fury used" : "Fury: once a game, the Warden takes a wound for a third action"}>
                                    <Icon name="fury" />
                                </span>
                            </Show>
                        </span>
                        <Drops wounds={d().max - d().hp} total={d().max} coming={d().coming} />
                    </div>
                )}
            </Index>
        </aside>
    );
}

/** The last three moves. Their numbers are set in the figures' font: the log's own draws a 1 like an i. */
export function Log() {
    const lines = () => (game().log || []).slice(-3);
    return (
        <Show when={lines().length}>
            <ol class="log">
                <For each={lines()}>
                    {(line) => (
                        <li>
                            <For each={line.split(/(\d+)/)}>{(part, i) => (i() % 2 ? <span class="num">{part}</span> : part)}</For>
                        </li>
                    )}
                </For>
            </ol>
        </Show>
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
            const left = st.pending || st.needDiscard ? 0 : st.actionsMax - st.actionsUsed;
            const mine = actorOf(st) === slot;
            const spending = PICKING.has(turnState()) && (costHovered() || picks().card >= 0);
            const orbs = [];
            for (let i = 0; i < st.actionsMax; i++) {
                const spent = i < st.actionsMax - left;
                orbs.push(spent ? "spent" : spending && i === st.actionsMax - left ? "next" : mine ? "pulse" : "");
            }
            return { orbs, mine, three: st.actionsMax === 3 };
        },
        undefined,
        { equals: false },
    );
    return (
        <Show when={model()}>
            {(m) => (
                <div class={"paper flat actions" + (m().three ? " three" : "") + (m().mine ? "" : " theirs")} title={m().mine ? "Your actions left this turn" : "The other side's actions this turn"}>
                    <Index each={m().orbs}>{(state) => <Orb state={state()} />}</Index>
                    <FuryButton />
                </div>
            )}
        </Show>
    );
}

/** Fury: the Warden takes a wound for a third action, once a game. It sits beside the action orbs it adds to. */
export function FuryButton() {
    const show = () => {
        const g = game();
        const st = g.state;
        return !!st && seatOf(g, me) === 1 && PICKING.has(turnState()) && canFury(st);
    };
    return (
        <Show when={show()}>
            <button type="button" class="btn fury" title="The Warden loses 1 health; the dwarves get a third action" onClick={() => sendAct({ t: "fury" })}>
                <Orb state="plus" />
                Fury
            </button>
        </Show>
    );
}

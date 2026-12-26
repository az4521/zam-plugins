// The moves of the open game: the latest ones over the board, the whole history on a sheet, and
// what the other side did since the player last looked.
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { movesSince } from "../ui/log.js";
import { nameOf } from "../ui/members.js";
import { isDone, seatOf } from "../ui/room.js";
import { opened } from "../ui/open-game.js";
import { curGame } from "../ui/screens.js";
import { me } from "../ui/state.js";
import { useDialog } from "./dialog.js";
import { Numbers, Token, Wax, torn } from "./parts.jsx";
import { refreshView, watch } from "./store.js";

/** What one move did. */
function MoveText(props) {
    const who = () => {
        watch();
        return props.move.side === props.slot ? "You" : nameOf(props.move.sender);
    };
    return (
        <>
            <span class="mover">{who()}</span>{" "}
            <Numbers text={props.move.text} />
        </>
    );
}

/** A move on a sheet, marked with its side's seal. */
function MoveItem(props) {
    return (
        <li>
            <Wax kind={props.move.side ? "woad" : ""} icon={props.move.side ? "dwarf" : "dragon"} />
            <span>
                <MoveText move={props.move} slot={props.slot} />
            </span>
        </li>
    );
}

/** The last moves over the board (a phone shows only the latest); a tap opens all of them. */
export function MoveLog() {
    const [open, setOpen] = createSignal(false);
    const model = createMemo(
        () => {
            watch();
            const g = curGame();
            return g ? { moves: g.log, slot: seatOf(g, me) } : { moves: [], slot: -1 };
        },
        undefined,
        { equals: false },
    );
    return (
        <>
            <Show when={model().moves.length}>
                <button type="button" class="log" title="All moves" aria-haspopup="dialog" onClick={() => setOpen(true)}>
                    <For each={model().moves.slice(-3)}>
                        {(move) => (
                            <span class={"line side-" + move.side}>
                                <MoveText move={move} slot={model().slot} />
                            </span>
                        )}
                    </For>
                </button>
            </Show>
            <Show when={open()}>
                <History moves={model().moves} slot={model().slot} onClose={() => setOpen(false)} />
            </Show>
        </>
    );
}

/** Every move of the game, the newest at the bottom, with a rule where the turn passes. */
function History(props) {
    let list;
    const dialog = useDialog(() => props.onClose());
    createEffect(() => {
        if (props.moves.length) list.scrollTop = list.scrollHeight;
    });
    const turnName = (side) => (side === props.slot ? "Your turn" : side === 0 ? "The dragon's turn" : "The dwarves' turn");
    return (
        <div class="sheet-backdrop" ref={dialog} role="dialog" aria-modal="true" aria-label="Move history" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
            <section class="paper move-sheet history" ref={torn("tb", 4, 51)}>
                <header>
                    <h3>Moves</h3>
                    <Token icon="close" title="Close" onClick={() => props.onClose()} />
                </header>
                <ol ref={list}>
                    <For each={props.moves}>
                        {(move) => (
                            <>
                                <MoveItem move={move} slot={props.slot} />
                                <Show when={move.passes !== undefined}>
                                    <li class="turn">{turnName(move.passes)}</li>
                                </Show>
                            </>
                        )}
                    </For>
                </ol>
            </section>
        </div>
    );
}

/** The other side's moves since the player last looked at this game; a tap puts them away. */
export function SinceYouLeft() {
    const model = createMemo(
        () => {
            watch();
            const g = curGame();
            const { since } = opened();
            if (since === null || isDone(g)) return null;
            const slot = seatOf(g, me);
            const moves = movesSince(g.log, since, slot);
            return moves.length ? { moves, slot } : null;
        },
        undefined,
        { equals: false },
    );
    const dismiss = () => {
        opened().since = curGame().n;
        refreshView();
    };
    return (
        <Show when={model()}>
            {(m) => {
                const dialog = useDialog(dismiss);
                return (
                    <div class="sheet-backdrop" ref={dialog} role="dialog" aria-modal="true" aria-label="Since you left" onClick={dismiss}>
                        <section class="paper move-sheet since" ref={torn("tb", 4, 57)}>
                            <header>
                                <h3>Since you left</h3>
                            </header>
                            <ol>
                                <For each={m().moves}>{(move) => <MoveItem move={move} slot={m().slot} />}</For>
                            </ol>
                            <button type="button" class="btn">
                                Close
                            </button>
                        </section>
                    </div>
                );
            }}
        </Show>
    );
}

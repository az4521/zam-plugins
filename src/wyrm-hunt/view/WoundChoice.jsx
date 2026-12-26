// The wound choice: which part of the dragon takes the wounds that go past its armour. A sheet in the hand's
// place (board/areas.js), so the board and the dragon's ledger stay free. The rail asks the question and holds
// Play and Cancel.
import { createMemo, Index, Show } from "solid-js";
import { pickArea } from "../ui/choices.js";
import { draggedCard } from "../ui/press.js";
import { curGame } from "../ui/screens.js";
import { picks, turnState } from "../ui/turn.js";
import { AREA_ICON, Drops } from "./Hud.jsx";
import { woundParts } from "./model.js";
import { Icon, Numbers, Wax, torn } from "./parts.jsx";
import { watch } from "./store.js";

/** What wounds do to a part, in a few words: "full: can't fly", or how many more it takes until then. */
function effectOf({ left, coming, loss }) {
    // the armour takes its wounds without being asked, and costs the dragon nothing
    if (!loss) return coming ? `takes ${coming}, then full` : "full: takes no more";
    return (left ? left + " more" : coming ? "then full" : "full") + ": " + loss;
}

/** Whether the player is asked for the wounds' place now. A dragged card asks once it is let go. */
export const asksForPlace = () => turnState() === "wounds" && draggedCard() === -1;

export function WoundChoice() {
    const model = createMemo(
        () => {
            watch();
            if (!asksForPlace()) return null;
            // until the player picks a part, the marked ones are the game's own pick
            return { parts: woundParts(curGame().state), isPreselected: !picks().woundOrder.length };
        },
        undefined,
        { equals: false },
    );
    return <Show when={model()}>{(shown) => <Sheet parts={shown().parts} isPreselected={shown().isPreselected} />}</Show>;
}

function Sheet(props) {
    return (
        <div
            class="paper wound-choice"
            classList={{ preselected: props.isPreselected }}
            ref={torn("t", 4, 21)}
            role="group"
            aria-label="Where the wound goes"
            // the key that picked the card may still be held
            onKeyDown={(e) => e.repeat && (e.key === "Enter" || e.key === " ") && e.preventDefault()}
        >
            <Index each={props.parts}>
                {(part, a) => (
                    <button
                        type="button"
                        class="wound-row"
                        classList={{ losing: part().isPicked && !part().left }}
                        // a tap on a part that can't take a wound says why
                        aria-disabled={part().isLocked ? "true" : undefined}
                        aria-pressed={part().isLocked ? undefined : part().isPicked}
                        onClick={() => pickArea(a)}
                    >
                        <Show when={!a}>
                            <Wax icon="dragon" />
                        </Show>
                        <Icon name={AREA_ICON[a]} />
                        <span class="name">{part().name}</span>
                        <span class="effect">
                            <Numbers text={effectOf(part())} />
                        </span>
                        <Drops wounds={part().wounds} total={part().cap} coming={part().coming} />
                    </button>
                )}
            </Index>
        </div>
    );
}

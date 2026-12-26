// Why the player can't do something now, in the player's words. Each reason is { tag, text }: a
// short tag for the spot that was tapped, and a full sentence. refusalOf() answers for every tap
// and button in every state of the turn machine (turn.js), which takes only what it allows.
import { AREAS, CARDS, DIRS, DWARVES, HAND_MAX, KIND_NAME, SIDE_DRAGON, blockCards, canFury, defenceKind, hasDefence, hexDist, hk, optName } from "../rules.js";
import { AT_DRAGON, dragonAt, dwarfAt, fireLine, hitAt, pickableIn, playsOf, waysOf, waysTo } from "./turn-plays.js";

const [ARMOUR, FLIGHT, FIRE, MOVE] = AREAS.keys();

const because = (tag, text) => ({ tag, text });
/** A reason whose sentence says what to tap, which means nothing to a player who has let a dragged card go. */
const advise = (tag, text) => ({ tag, text, isAdvice: true });
/** An answer that asks the player to pick, as nothing is wrong with the tap; `more` says from what. */
const ask = (tag, text, more) => ({ tag, text, isQuestion: true, ...more });
const cards = (n) => (n === 1 ? "1 card" : n + " cards");
const hexes = (n) => (n === 1 ? "1 hex" : n + " hexes");
/** The same in a sentence, whose font has a 1 that looks like a letter. */
const hexesInWords = (n) => (n === 1 ? "one hex" : `${["no", "one", "two", "three"][n] ?? n} hexes`);
/** "Bite", "Bite and Fire", "Bite, Fire and Move". */
const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0]);
/** The sentence `text` about whatever has this `name`: "Bite 2: no dwarf is next to your dragon." */
const about = (name, text) => `${name}: ${text[0].toLowerCase()}${text.slice(1)}`;
/** The same for several, given as [name, text]: those with the same reason share a sentence. Without a name the text stands for itself. */
function aboutAll(reasons) {
    const names = new Map();
    for (const [name, text] of reasons) names.set(text, [...(names.get(text) || []), name]);
    return Array.from(names, ([text, of]) => (of[0] ? about(listed(of), text) : text)).join(" ");
}
/** What a card is called in a sentence: "Bite 2 or Move 2". */
const nameOf = (id) => CARDS[id].opts.map(optName).join(" or ");

/* ---- cards ------------------------------------------------------------------------------------ */

/**
 * Why option kind `k` is out of use for now: a dead dwarf, a full wound row on the dragon, or
 * the net. `mark` names the icon shown on the struck-out option ("" for none). Null when the
 * option is still usable in principle.
 */
export function lostReason(st, k) {
    const { dragon, dwarves } = st;
    const [archer, , netter] = dwarves;
    const isFull = (area) => dragon.w[area] >= AREAS[area].cap;
    const wounded = (tag, text) => ({ tag, text, mark: "drop" });
    const netted = (text) => ({ tag: "Netted", text, mark: "net" });
    const dead = (tag, text) => ({ tag, text, mark: "" });

    switch (k) {
        case "crossbow":
            return archer.alive ? null : dead("Archer dead", "Your Archer is dead, so nobody can shoot the crossbow.");
        case "net":
            return netter.alive ? null : dead("Netter dead", "Your Netter is dead, so nobody can throw the net.");
        case "move":
            if (dragon.netted) return netted("Your dragon is caught in a net, so it can't move.");
            return isFull(MOVE) ? wounded("Legs wounded", "Your dragon's legs are fully wounded, so it can't move.") : null;
        case "flight":
            if (dragon.netted) return netted("Your dragon is caught in a net, so it can't fly.");
            return isFull(FLIGHT) ? wounded("Wings wounded", "Your dragon's wings are fully wounded, so it can't fly.") : null;
        case "fire":
            return isFull(FIRE) ? wounded("Throat wounded", "Your dragon's throat is fully wounded, so it can't breathe fire.") : null;
        default:
            return null;
    }
}

/** Why option kind `k` has no use in this position (the board decides it, so it may change next move). */
function positionReason(st, k) {
    switch (k) {
        case "bite":
            return because("Nobody near", "No dwarf is next to your dragon.");
        case "fire":
            return because("Not in line", "No dwarf is in a straight line from your dragon.");
        case "strike":
        case "rally":
            return because("Too far away", "None of your dwarves is next to the dragon.");
        case "crossbow":
            return isArcherInLine(st)
                ? because("Line blocked", "Another dwarf stands between your Archer and the dragon.")
                : because("Not in line", "Your Archer isn't in a straight line with the dragon.");
        case "net":
            return because("Already netted", "The dragon is already caught in a net.");
        case "guard":
        case "shield":
            return because("Only blocks", "You can only use it to block an attack.");
        default:
            return because("Way blocked", "No free hex is within reach.");
    }
}

/** Whether a straight line of hexes joins the Archer and the dragon, whoever stands on it. */
function isArcherInLine({ dwarves, dragon }) {
    const [archer] = dwarves;
    const dq = archer.pos[0] - dragon.pos[0];
    const dr = archer.pos[1] - dragon.pos[1];
    return dq === 0 || dr === 0 || dq === -dr;
}

/** Why an option of kind `k` can't be played now. */
const optionReason = (st, k) => lostReason(st, k) ?? positionReason(st, k);

/** Why card `id` has no legal play now: a sentence for each of its options, by its name, under the tag of the first. */
export function unplayableReason(st, id) {
    const { opts } = CARDS[id];
    return because(optionReason(st, opts[0].k).tag, aboutAll(opts.map((o) => [optName(o), optionReason(st, o.k).text])));
}

/**
 * Why the other option of the picked card is out, when the card went on with the only one it had left by itself; "" when
 * there is nothing to tell. That a Guard or Shield only blocks is on the card.
 */
export function otherOptionReason({ st, card, opt, all }) {
    if (opt === -1 || all.some((o) => o.opt !== opt)) return "";
    const other = CARDS[card].opts.find((o, oi) => oi !== opt && o.k !== "guard" && o.k !== "shield");
    return other ? about(optName(other), optionReason(st, other.k).text) : "";
}

function cardRefusal(state, ctx, id) {
    const { st, slot, card, discard, blocks } = ctx;
    switch (state) {
        case "blocking": {
            if (!hasDefence(id, slot)) return because("Can't block", `${nameOf(id)}: this card can't block. Only a ${KIND_NAME[defenceKind(slot)]} can.`);
            const isSpent = blockCards(st.hands[slot], slot, blocks.length).includes(id);
            return isSpent || blocks.length < st.pending.hits.length ? null : because("All blocked", "Every hit is blocked already. Confirm the block, or cancel it.");
        }
        case "discarding":
            if (discard.includes(id) || discard.length < st.needDiscard) return null;
            return because("Enough picked", `You only have to discard ${cards(st.needDiscard)}. Tap a picked one to keep it instead.`);
        case "hands":
        case "placing":
        case "placed":
            return first(state);
        default:
            return card === id || playsOf(st, slot, id).length ? null : unplayableReason(st, id);
    }
}

/* ---- the board ---------------------------------------------------------------------------------- */

const PICK_DWARF = advise("Pick a dwarf", "First tap the dwarf who should move.");
const taken = (who) => because("Taken", `The ${who} stands there.`);

/* A figure tapped with nothing picked: which cards of the hand have a use for it. It is called `i`: a dwarf's number, or -1 for the dragon. */

/** What the cards that have to do with figure `i` are for, from the seat `slot`. */
function kindsFor(slot, i) {
    if (slot === SIDE_DRAGON) return i === -1 ? ["bite", "fire", "move", "flight"] : ["bite", "fire"];
    if (i === -1) return ["strike", "rally", "crossbow", "net"];
    return ["step", "march", "strike", "rally", ...(i === 0 ? ["crossbow"] : []), ...(i === 2 ? ["net"] : [])];
}
/** Whether figure `i` has a part in play `o`: it makes the play, or is what the play is aimed at. */
function isIn(o, slot, i) {
    if (slot === SIDE_DRAGON) return i === -1 || o.hits?.some((hit) => hit.target === i);
    if (i === -1) return AT_DRAGON.has(o.k);
    return o.k === "net" ? i === 2 : o.moves ? o.moves.some(([dwarf]) => dwarf === i) : o.dwarves.includes(i);
}
/** Why nothing of kind `k` can be played with figure `i`, though the player holds such a card, for aboutAll. */
function figureReason(st, i, k) {
    if (i === -1 || k === "net" || k === "crossbow" || lostReason(st, k)) return [KIND_NAME[k], optionReason(st, k).text];
    const { name } = DWARVES[i];
    switch (k) {
        case "bite":
            return ["", `Bite needs the ${name} next to your dragon.`];
        case "fire":
            return ["", `Fire needs the ${name} in a straight line from your dragon.`];
        case "strike":
        case "rally":
            return ["", `The ${name} is not next to the dragon, so he can't strike it.`];
        default:
            return ["", `The ${name} has no free hex to go to.`];
    }
}
/** The answer to a tap on figure `i` with nothing picked: the `cards` that have a use for it, or why none has. */
function figureAnswer({ st, slot }, i) {
    const isOwn = (slot === SIDE_DRAGON) === (i === -1);
    const who = i !== -1 ? `the ${DWARVES[i].name}` : isOwn ? "your dragon" : "the dragon";
    const plays = st.hands[slot].flatMap((id) => playsOf(st, slot, id).filter((o) => isIn(o, slot, i)));
    const kinds = kindsFor(slot, i);
    if (plays.length) {
        const ids = [...new Set(plays.map((o) => o.card))];
        const names = listed(kinds.filter((k) => plays.some((o) => o.k === k)).map((k) => KIND_NAME[k]));
        const can = isOwn ? `${who[0].toUpperCase()}${who.slice(1)} can use ${names}.` : `${names} can reach ${who}.`;
        return ask("Pick a card", `${can} ${ids.length > 1 ? "Pick one of the raised cards." : "Pick the raised card."}`, { cards: ids, dwarves: i === -1 ? [] : [i] });
    }
    // every card of the dragon's player is for the dragon, and has a tag that says why it is no use
    if (isOwn && i === -1) return because("No card for it", st.hands[slot].length ? "None of your cards can be played now. Each one says why." : "You hold no cards.");
    const held = kinds.filter((k) => st.hands[slot].some((id) => CARDS[id].opts.some((o) => o.k === k)));
    if (!held.length) return isOwn ? because("No card for him", `You hold no card that ${who} can use now.`) : because("No attack card", `You hold no card to attack ${who} with.`);
    const tag = i === -1 && held.length === 1 ? optionReason(st, held[0]).tag : isOwn ? "No card for him" : "Out of reach";
    return because(tag, aboutAll(held.map((k) => figureReason(st, i, k))));
}

/**
 * Why a tap on hex (q, r) picks nothing, or null when it does. With `isQuestion` the player is asked to pick:
 * from the `dwarves` the tap could mean, the `cards` that have a use for the figure there, or a card's options.
 * The board rings the `dwarves`; with `cards` it is the one who was tapped.
 */
export function tapRefusal(state, ctx, q, r) {
    if (pickableIn(state, ctx).has(hk(q, r))) return null;
    switch (state) {
        case "placing":
            return because("Too close", "Your dwarves start at least two hexes away from the dragon.");
        case "placed":
            return because("All placed", "All your dwarves are placed. Confirm, or tap one to pick him up.");
        case "ready": {
            const i = dwarfAt(ctx.st, q, r);
            return i !== -1 || dragonAt(ctx.st, q, r) ? figureAnswer(ctx, i) : first(state);
        }
        case "option":
            if (waysTo(state, ctx, q, r).length) return ask("Pick a use", "Both uses of this card work there. Pick one of them first.");
            // a Step or March gets there, but not before it is clear who goes
            if (ctx.all.some((o) => o.moves?.some((move) => move[1] === q && move[2] === r))) return PICK_DWARF;
            return noUseRefusal(state, ctx, q, r);
        case "target":
        case "more":
            return targetRefusal(ctx, q, r);
        case "blocking":
            return hitRefusal(ctx, q, r);
        case "confirm":
            return advise("Not the target", "That is not what this card is aimed at. Tap the glowing target or the card.");
        default:
            return first(state);
    }
}

/** The plays between the dragon and a dwarf next to it. */
const NEXT_TO_DRAGON = new Set(["bite", "strike", "rally"]);

/** Why neither option of the picked card has a use for hex (q, r): what each has against it, unless all they say is what to tap instead. */
function noUseRefusal(state, ctx, q, r) {
    const reasons = waysOf(state, ctx).map(({ state, ctx }) => {
        const [o] = ctx.cands;
        // with one target only it is picked already, and yet this one could have been another
        const no = NEXT_TO_DRAGON.has(o.k) ? targetRefusal(ctx, q, r) : tapRefusal(state === "wounds" ? "confirm" : state, ctx, q, r);
        return [optName(o), no];
    });
    const real = reasons.filter(([, no]) => !no.isAdvice && !no.isQuestion);
    if (!real.length) return because("No use there", "Neither use of this card works there.");
    return because(real.length === 1 ? real[0][1].tag : "No use there", aboutAll(real.map(([name, no]) => [name, no.text])));
}

/** Why the picked card has no use on hex (q, r), on which it was let go. */
export function dropRefusal(state, ctx, q, r) {
    // with its wounds still to be placed, its target is as clear as that of a card that waits for Play
    const no = tapRefusal(state === "wounds" ? "confirm" : state, ctx, q, r);
    return no.isAdvice ? because(no.tag, "The card is of no use there. Let it go on a hex or figure that glows.") : no;
}

/** Why hex (q, r) is no target of the picked option. */
function targetRefusal(ctx, q, r) {
    const { st, cands } = ctx;
    const { k, n } = cands[0];
    const i = dwarfAt(st, q, r);
    const name = i === -1 ? "" : DWARVES[i].name;
    const isDragon = dragonAt(st, q, r);
    switch (k) {
        case "move":
            if (name) return taken(name);
            if (isDragon) return because("Already there", "Your dragon is there already. It moves to another hex.");
            return hexDist(st.dragon.pos, [q, r]) > n ? because(`Too far: ${hexes(n)} at most`, `Your dragon moves up to ${hexesInWords(n)} with this card.`) : wayBlocked(n);
        case "flight":
            return name ? taken(name) : because("Already there", "Your dragon is there already. It flies to another hex.");
        case "bite":
            if (name) return because("Not next to the dragon", `The ${name} is not next to your dragon, so it can't bite there.`);
            return advise(isDragon ? "Your dragon" : "No dwarf there", "Your dragon bites a dwarf next to it. Tap a glowing one.");
        case "fire":
            if (isDragon) return advise("Your dragon", "Tap a glowing line to breathe fire along it.");
            return DIRS.some((_, dir) => fireLine(st, dir).some((hex) => hex[0] === q && hex[1] === r))
                ? because("Nobody in line", "No dwarf stands in that direction, so the fire would hit nobody.")
                : because("Not in line", "Fire goes in a straight line from your dragon, and that hex is not on one.");
        case "strike":
        case "rally":
            if (isDragon) return ask("Who strikes?", k === "rally" ? "Tap the dwarves who should strike." : "Tap the dwarf who should strike.", { dwarves: [...new Set(cands.flatMap((c) => c.dwarves))] });
            return name ? because("Not next to the dragon", `The ${name} is not next to the dragon, so he can't strike it.`) : advise("No dwarf there", "Tap a glowing dwarf to strike with him.");
        default:
            return moveRefusal(ctx, q, r, i);
    }
}
const wayBlocked = (n) => because("Way blocked", `No free way leads there in ${hexesInWords(n)}.`);

/** Why hex (q, r), with dwarf i on it before the play, takes no pick in a Step or March. */
function moveRefusal({ st, cands, seq, cur }, q, r, i) {
    const { k, n } = cands[0];
    const hasMoved = (dwarf) => seq.some((m) => m[0] === dwarf);
    const arriving = seq.find((m) => m[1] === q && m[2] === r);
    if (arriving) return because("Taken", `The ${DWARVES[arriving[0]].name} is going there.`);
    if (cur === -1) {
        if (i === -1) return PICK_DWARF;
        if (hasMoved(i)) return because("Has moved", `The ${DWARVES[i].name} is moving already. Tap another dwarf.`);
        return because("No way out", `The ${DWARVES[i].name} has no free hex to go to.`);
    }
    const mover = DWARVES[cur].name;
    if (i === cur) return advise("Pick a hex", `Only the ${mover} can move. Tap a glowing hex for him.`);
    if (dragonAt(st, q, r)) return taken("dragon");
    if (i !== -1 && !hasMoved(i)) return taken(DWARVES[i].name);
    return hexDist(st.dwarves[cur].pos, [q, r]) > n ? because(`Too far: ${KIND_NAME[k]} moves ${n}`, `The ${mover} moves up to ${hexesInWords(n)} with this card.`) : wayBlocked(n);
}

/* ---- options, hits and wounds ------------------------------------------------------------------- */

function optionRefusal(state, { st, card, all }, oi) {
    if (state !== "option") return first(state);
    return all.some((o) => o.opt === oi) ? null : optionReason(st, CARDS[card].opts[oi].k);
}

function blockRefusal(state, { st, slot }) {
    if (state !== "blocking") return because("No attack", "There is no attack to block.");
    if (st.hands[slot].some((id) => hasDefence(id, slot))) return null;
    const defence = KIND_NAME[defenceKind(slot)];
    return because("No " + defence, `You have no ${defence} to block with.`);
}

/** Why a tap on hex (q, r) blocks no hit. */
function hitRefusal(ctx, q, r) {
    if (hitAt(ctx, q, r) !== -1) return blockRefusal("blocking", ctx);
    const i = dwarfAt(ctx.st, q, r);
    if (i === -1 && !dragonAt(ctx.st, q, r)) return first("blocking");
    return because("Not hit", `The ${i === -1 ? "dragon" : DWARVES[i].name} is not hit by this attack.`);
}

function areaRefusal(state, { st, alloc }, a) {
    if (state !== "wounds") return first(state);
    const { name, cap } = AREAS[a];
    if (a === ARMOUR) return because("Armour is full", "The armour can't take this wound. Pick another part of the dragon.");
    if (st.dragon.w[a] >= cap) return because("Full", `${name} is full of wounds. Pick another part of the dragon.`);
    // the wounds past the armour
    const placed = alloc.slice(AREAS[ARMOUR].cap - st.dragon.w[ARMOUR]);
    if (placed.every((x) => x === a)) return because("There already", `The wound${placed.length > 1 ? "s go" : " goes"} to ${name} already.`);
    return st.dragon.w[a] + placed.filter((x) => x === a).length < cap ? null : because("No room left", `${name} has no room for another wound.`);
}

/* ---- buttons -------------------------------------------------------------------------------------- */

const TOO_LATE = because("Too late", "You can only do that before the first move.");

/** Why button `type` does nothing now, in a state in which the player can act. The game's own moves have the names the rules give them. */
function buttonRefusal(state, ctx, type) {
    const { st, slot, card, blocks, discard, place } = ctx;
    const isPlacing = state === "placing" || state === "placed";
    switch (type) {
        case "keep":
            if (slot !== SIDE_DRAGON) return because("Dragon only", "Only the dragon chooses whether to keep its hand.");
            return state === "hands" ? null : TOO_LATE;
        case "redraw":
            if (state !== "hands" && !isPlacing) return TOO_LATE;
            return st.redrawn[slot] ? because("Only once", "You have swapped your hand already.") : null;
        case "place":
            if (slot === SIDE_DRAGON) return because("Dwarves only", "Only the dwarves are placed on the board.");
            if (state === "placing") return because("Not all placed", `First place the ${DWARVES[place.indexOf(null)].name}.`);
            return state === "placed" ? null : TOO_LATE;
        case "respond":
            return state === "blocking" ? null : because("No attack", "There is no attack to answer.");
        case "discard": {
            if (state !== "discarding") return because("Nothing to discard", `You only discard when you hold more than ${HAND_MAX} cards.`);
            const missing = st.needDiscard - discard.length;
            return missing ? because("Pick " + missing + " more", `First pick ${missing} more ${missing === 1 ? "card" : "cards"} to discard.`) : null;
        }
        case "cancel":
            return card !== -1 || blocks.length || discard.length ? null : because("Nothing picked", "There is nothing to put back.");
        case "play":
            return state === "confirm" || state === "more" || state === "wounds" ? null : first(state);
    }
    // the rest are moves of the player's turn, with a card picked or without
    if (isPlacing || state === "hands" || state === "blocking" || state === "discarding") return first(state);
    switch (type) {
        case "draw":
            return st.decks[slot].length ? null : because("Deck empty", "Your deck is empty, so you can't draw.");
        case "breakfree":
            if (slot !== SIDE_DRAGON) return because("Dragon only", "Only the dragon can be caught in a net.");
            if (!st.dragon.netted) return because("Not netted", "Your dragon is not caught in a net.");
            return st.actionsUsed ? because("Next turn", "Breaking free takes a whole turn, and you have used an action of this one.") : null;
        case "fury":
            return furyRefusal(st, slot);
    }
}

function furyRefusal(st, slot) {
    if (slot === SIDE_DRAGON) return because("Dwarves only", "Only the dwarves have Fury.");
    if (canFury(st)) return null;
    if (st.furyUsed) return because("Used", "The dwarves can use Fury only once in a game.");
    if (!st.dwarves[1].alive) return because("Warden dead", "Your Warden is dead, so the dwarves have no Fury.");
    return because("Too wounded", "Fury costs the Warden a wound, and he has only one health left.");
}

/* ---- all of them ----------------------------------------------------------------------------------- */

/** What the player has to do before anything that belongs to a later step. */
const FIRST = {
    hands: because("Keep or swap?", "First decide whether to keep your hand."),
    placing: because("Place first", "First place your dwarves on the board."),
    placed: because("Confirm first", "First confirm where your dwarves stand."),
    blocking: because("Under attack", "First answer the attack."),
    discarding: because("Discard first", `First discard down to ${HAND_MAX} cards.`),
    ready: because("Pick a card", "First pick a card."),
    option: because("Pick a use", "First pick what to use the card for."),
    target: because("Pick a target", "First pick a target for the card."),
    more: because("Join or play", "Tap another dwarf to join, or go on without one."),
    confirm: because("Ready to play", "The card is ready. Tap it again or press Play."),
    wounds: because("Place the wound", "First pick the part of the dragon that takes the wound, then press Play."),
};
const first = (state) => FIRST[state];

/** Why the player can do nothing at all: it is not their move, or it is on its way. */
function waitReason(state, { st, slot, done }) {
    if (state === "sent") return because("One moment", "Your move is on its way.");
    if (!st) return because("Not started", "The game has not started yet.");
    if (done || st.winner !== -1) return because("Game over", "This game is over.");
    if (slot === -1) return because("Only watching", "You are only watching this game.");
    if (st.phase === "hands") return because("Not yet", "The dragon is still choosing its starting hand.");
    if (st.phase === "setup") return because("Not yet", "The dwarves are still being placed.");
    if (st.pending) return because("Not yet", "The other side has to answer your attack first.");
    return because("Not your turn", "It's not your turn.");
}

/** What the player is told when the hit they tapped took the block of another one: every card they can block with is in use. */
export function movedBlockText({ st, slot, blocks }) {
    const { length } = blocks;
    const defence = KIND_NAME[defenceKind(slot)];
    return length === 1 ? `You have only one ${defence}. It blocks this hit now.` : `You have only ${length} ${defence}s. One of them blocks this hit now.`;
}

/** What the player is told when a tap on card `id` blocks with another one: the rules pick the card. "" when it is the one. */
export function otherBlockText({ st, slot, blocks }, id) {
    const spent = blockCards(st.hands[slot], slot, blocks.length);
    // what else a card could do is what sets it apart
    const useOf = (card) => CARDS[card].opts.filter(({ k }) => k !== defenceKind(slot)).map(optName)[0];
    const [taken, kept] = [useOf(spent.at(-1)), useOf(id)];
    return spent.includes(id) || taken === kept ? "" : `The block spends ${taken ?? "a plain " + KIND_NAME[defenceKind(slot)]}, so you keep ${kept}.`;
}

/** Why the player can't do `event` in this state with these picks, or null when they can. See whyNot() in turn.js. */
export function refusalOf(state, ctx, event) {
    const no = eventRefusal(state, ctx, event);
    // a tap on the deck at the wrong time also says what it is for
    if (!no || event.type !== "draw" || !ctx.st?.decks[ctx.slot]?.length) return no;
    return { ...no, text: `${no.text} ${state === "watching" ? "On your turn, one" : "One"} action draws two cards.` };
}
function eventRefusal(state, ctx, event) {
    // a move that could not be sent can always be taken back
    if (state === "sent" && event.type === "cancel") return null;
    if (state === "watching" || state === "sent") return waitReason(state, ctx);
    switch (event.type) {
        case "card":
            return cardRefusal(state, ctx, event.id);
        case "tap":
            return tapRefusal(state, ctx, event.q, event.r);
        case "aim":
            return state === "option" && waysTo(state, ctx, event.q, event.r).length > 1 ? null : because("No use there", "The card does not wait for its use there.");
        case "option":
            return optionRefusal(state, ctx, event.oi);
        case "block":
            return blockRefusal(state, ctx);
        case "area":
            return areaRefusal(state, ctx, event.a);
        default:
            return buttonRefusal(state, ctx, event.type);
    }
}

// The lobby: pick a side, start a practice or room game, and the room's games in four lists, with the leaderboard.
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { ZamGames } from "../zam-games.js";
import { cardSound } from "../audio.js";
import { isChallenging, startPractice, startRoomGame } from "../ui/actions.js";
import { avatarOf, nameOf } from "../ui/members.js";
import { movesSince } from "../ui/log.js";
import { storeGet } from "../ui/dom.js";
import { gameStatus, isDone, seatOf } from "../ui/room.js";
import { pictureOf } from "../ui/pictures.js";
import { openGame, seenKey } from "../ui/screens.js";
import { DWARF_LETTER, DWARF_SEAL, games, HOSTED, me, ui } from "../ui/state.js";
import { Avatar, Icon, MusicToggle, Picture, ShakeToggle, SoundToggle, Wax, torn } from "./parts.jsx";
import { chosenLevel, chosenSide, gamesLoaded, lobbyNote, setChosenLevel, setChosenSide, setWantInvite, toggleRules, wantInvite, watch } from "./store.js";

const SIDES = [
    {
        side: 0,
        name: "The Dragon",
        blurb: "You are trapped in the valley. Kill all three dwarves, or survive until they run out of cards.",
        roster: () => ["bite", "fire", "flight", "guard"].map((k) => <Wax icon={k} />),
    },
    {
        side: 1,
        name: "The Dwarves",
        blurb: "You lead the Archer, the Warden and the Netter. Kill the dragon before you run out of cards.",
        roster: () => DWARF_SEAL.map((kind, i) => <Wax kind={kind}>{DWARF_LETTER[i]}</Wax>),
    },
];

export function Lobby() {
    const starting = () => {
        watch();
        return isChallenging();
    };
    const [boardOpen, setBoardOpen] = createSignal(false);
    // on a phone the line can lie below the screen's edge
    let noteLine;
    createEffect(() => lobbyNote() && noteLine.scrollIntoView({ block: "nearest" }));
    const lists = () => {
        watch();
        const mine = [];
        const open = [];
        const done = [];
        const playing = [];
        const all = Array.from(games.values()).sort((a, b) => b.ts - a.ts);
        for (const g of all) {
            // an online match is reached through its link or **Continue your match**
            if (g.merged || g.online) continue;
            const slot = seatOf(g, me);
            if (isDone(g)) {
                if (slot !== -1 && !g.cancelled) done.push(g);
            } else if (slot !== -1) mine.push(g);
            else if (g.players.indexOf(null) !== -1 && g.creator !== me) open.push(g);
            else if (g.state && !g.local) playing.push(g);
        }
        // games in progress between two other players, most recent first; a game waiting for a player is not live
        const byGid = new Map(playing.map((g) => [g.gid, g]));
        const live = ZamGames.liveGames(
            playing.map((g) => ({
                gid: g.gid,
                players: g.players.slice(),
                ts: g.ts,
                over: isDone(g) || !!ZamGames.over(g.gid),
            })),
        ).map((item) => byGid.get(item.gid));
        return { mine, live, open, done: done.slice(0, 10) };
    };
    // the leaderboard counts every finished room game this device knows, v1 and v2 alike
    const board = createMemo(() => {
        watch();
        const results = [];
        for (const g of games.values()) {
            if (g.local || g.cancelled || !isDone(g)) continue;
            const winner = g.state.winner;
            results.push({
                players: g.players.filter((p) => !!p),
                winners: winner !== -1 && g.players[winner] ? [g.players[winner]] : [],
                ts: g.ts,
            });
        }
        return ZamGames.leaderboard(results);
    });
    return (
        <section class="lobby" ref={(el) => (ui.lobbyEl = el)}>
            <header class="paper burnt title-banner" ref={torn("tblr", 6, 3)}>
                <h1>Wyrm Hunt</h1>
                <p>A two-player card game: one dragon against three dwarves</p>
            </header>
            <div class="side-pick" role="radiogroup" aria-label="Play as">
                <For each={SIDES}>{(s) => <SideCard {...s} />}</For>
                <Wax kind="gilt" class="versus">
                    vs
                </Wax>
            </div>
            <div class="paper lobby-ledger" ref={torn("t", 5, 17)}>
                <div class="bar">
                    <button type="button" class="btn primary big" title="A game against the computer on this device only" onClick={() => startPractice(chosenSide(), chosenLevel())}>
                        Practice
                    </button>
                    <Show when={lists().mine.find((g) => g.local)}>
                        {(game) => (
                            <button type="button" class="btn big" title="Go on with your practice game" onClick={() => openGame(game().gid)}>
                                Continue
                            </button>
                        )}
                    </Show>
                    <span class="seg" role="radiogroup" aria-label="Computer strength" title="How well the computer plays in practice games">
                        <For each={["easy", "medium", "hard"]}>
                            {(level) => (
                                <label>
                                    <input type="radio" name="level" checked={chosenLevel() === level} onChange={() => setChosenLevel(level)} />
                                    <span>{level[0].toUpperCase() + level.slice(1)}</span>
                                </label>
                            )}
                        </For>
                    </span>
                    <Show when={HOSTED}>
                        <button type="button" class="btn big" disabled={starting()} onClick={() => startRoomGame(chosenSide())}>
                            {starting() ? "Creating the game..." : "Challenge the room"}
                        </button>
                        <label class="check">
                            <input type="checkbox" checked={wantInvite()} onChange={(e) => setWantInvite(e.currentTarget.checked)} /> Post an invite
                        </label>
                    </Show>
                    {/* grouped, so these never wrap one at a time */}
                    <span class="tail">
                        <Show when={HOSTED}>
                            <button type="button" class="btn" aria-expanded={boardOpen()} onClick={() => setBoardOpen(!boardOpen())}>
                                Leaderboard
                            </button>
                        </Show>
                        <button type="button" class="btn" onClick={toggleRules}>
                            <Icon name="rules" />
                            Rules
                        </button>
                        <MusicToggle />
                        <SoundToggle />
                        <ShakeToggle />
                    </span>
                </div>
                {ui.online && <ui.online.LobbyPanel />}
                <Show when={lobbyNote()}>{(note) => <p ref={noteLine} class={"note" + (note().isError ? " err" : "")}>{note().text}</p>}</Show>
                <div class="lists">
                    <GameList title="Your games" idle="No games yet." games={lists().mine} />
                    <Show when={HOSTED}>
                        <GameList title="Live now" idle="No games are being played right now." games={lists().live} live />
                        <GameList title="Open challenges" idle="Nobody is waiting for a player." games={lists().open} />
                    </Show>
                    <GameList title="Finished" idle="No finished games." games={lists().done} />
                </div>
                <Show when={boardOpen()}>
                    <section>
                        <h2>Leaderboard</h2>
                        <Leaderboard rows={board} />
                    </section>
                </Show>
            </div>
            {ui.online && <ui.online.LobbyNotice />}
        </section>
    );
}

/** One half of the side picker: the side's picture, name and pieces. */
function SideCard(props) {
    const art = () => {
        watch();
        return pictureOf("side" + props.side);
    };
    const chosen = () => chosenSide() === props.side;
    return (
        <button
            type="button"
            role="radio"
            aria-checked={chosen()}
            class={"side-card " + (props.side ? "dwarves" : "dragon") + (chosen() ? " chosen" : "")}
            onPointerEnter={() => cardSound("hover")}
            onClick={() => setChosenSide(props.side)}
        >
            {/* what shows until the picture lies over it */}
            <Icon name={props.side ? "dwarf" : "dragon"} />
            <Show when={art()}>
                <Picture src={art()} />
            </Show>
            <span class="text">
                <span class="name">{props.name}</span>
                <span class="blurb">{props.blurb}</span>
                <span class="roster">{props.roster()}</span>
            </span>
        </button>
    );
}

function GameList(props) {
    return (
        <section>
            <h2>{props.title}</h2>
            <Show when={props.games.length} fallback={<p class="entry-empty">{gamesLoaded() || !HOSTED ? props.idle : "Looking for games..."}</p>}>
                <ul>
                    <For each={props.games}>{(g) => <GameEntry game={g} live={props.live} />}</For>
                </ul>
            </Show>
        </section>
    );
}

/** A game in a list: the other player's face, who plays what, and where the game stands. A live game is watched, so it says so. */
function GameEntry(props) {
    const info = () => {
        watch();
        const g = props.game;
        const slot = seatOf(g, me);
        const other = g.players[1 - slot];
        const vs =
            slot === -1
                ? (g.players[0] ? nameOf(g.players[0]) : "Open seat") + " vs " + (g.players[1] ? nameOf(g.players[1]) : "Open seat")
                : (slot === 0 ? "Dragon" : "Dwarves") + ", " + (other ? "vs " + nameOf(other) : "waiting for an opponent");
        const status = props.live ? { text: "Watch", go: false, done: false } : gameStatus(g);
        const seen = !g.local && slot !== -1 && !isDone(g) ? storeGet(seenKey(g.gid)) : null;
        const fresh = seen !== null && movesSince(g.log, Number(seen), slot).length > 0;
        return { vs, status, fresh, face: slot === -1 ? g.players[0] || g.players[1] : other };
    };
    return (
        <li>
            <button type="button" class="entry" onClick={() => openGame(props.game.gid)}>
                <Show when={info().face} fallback={<span class="avatar empty" aria-hidden="true" />}>
                    <Avatar user={info().face} />
                </Show>
                <span class="what">{info().vs}</span>
                <Show when={info().fresh}>
                    <span class="tag new">New moves</span>
                </Show>
                <span class={"tag" + (info().status.go ? " go" : "")}>{info().status.text}</span>
            </button>
        </li>
    );
}

/** The leaderboard rows, drawn by the shared block into this element each time they change. */
function Leaderboard(props) {
    let box;
    createEffect(() => {
        const rows = props.rows();
        if (box) ZamGames.renderLeaderboard(box, rows, nameOf, leaderAvatar);
    });
    return <div class="leaderboard" ref={box} />;
}

/** A player's avatar as a plain element, for the leaderboard block. */
function leaderAvatar(userId) {
    const face = avatarOf(userId);
    const el = document.createElement("span");
    el.className = "avatar";
    el.setAttribute("aria-hidden", "true");
    el.style.background = face.colour;
    if (face.src) {
        const img = document.createElement("img");
        img.src = face.src;
        img.alt = "";
        el.appendChild(img);
    } else el.textContent = face.initial;
    return el;
}

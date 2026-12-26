// The online screens: starting a match with a friend in the lobby, and over the board the
// invite, the join form, the connection, an absent opponent, the score and the rematch offer.
// Only the online build includes this file (see online/entry.js).
import { createSignal, onCleanup, Show } from "solid-js";
import {
    answerRematch,
    claimWin,
    createMatch,
    currentCode,
    join,
    matchLink,
    offerRematch,
    online,
    openMatch,
    opponentAway,
    savedName,
    savedPassword,
    toStartScreen,
    watchOnly,
} from "../online/client.js";
import { isDone } from "../ui/room.js";
import { curGame } from "../ui/screens.js";
import { SIDE_NAME } from "../ui/state.js";
import { torn } from "./parts.jsx";
import { chosenSide, watch } from "./store.js";

/** **Play with a friend** in the lobby, with the name and password it needs the first time. */
export function LobbyPanel() {
    const [name, setName] = createSignal(savedName());
    const [password, setPassword] = createSignal(savedPassword());
    const [askPassword, setAskPassword] = createSignal(!savedPassword());
    const [busy, setBusy] = createSignal(false);
    const [error, setError] = createSignal("");
    const continuing = () => {
        watch();
        return currentCode();
    };
    const create = async (e) => {
        e.preventDefault();
        if (!name().trim()) return setError("Type your name first.");
        setBusy(true);
        setError("");
        const failed = await createMatch(
            chosenSide(),
            name().trim(),
            password(),
        );
        setBusy(false);
        if (!failed) return;
        setError(failed);
        if (!savedPassword()) {
            setPassword("");
            setAskPassword(true);
        }
    };
    return (
        <form class="online-start" onSubmit={create}>
            <label class="field">
                <span>Your name</span>
                <input
                    type="text"
                    maxLength={24}
                    autocomplete="nickname"
                    value={name()}
                    onInput={(e) => setName(e.currentTarget.value)}
                />
            </label>
            <Show when={askPassword()}>
                <label class="field">
                    <span>Password</span>
                    <input
                        type="password"
                        autocomplete="current-password"
                        value={password()}
                        onInput={(e) => setPassword(e.currentTarget.value)}
                    />
                </label>
            </Show>
            <button type="submit" class="btn primary big" disabled={busy()}>
                {busy() ? "Creating the match..." : "Play with a friend"}
            </button>
            <Show when={continuing()}>
                {(code) => (
                    <button
                        type="button"
                        class="btn big"
                        onClick={() => openMatch(code())}
                    >
                        Continue your match
                    </button>
                )}
            </Show>
            <Show when={error()}>
                <p class="note err">{error()}</p>
            </Show>
        </form>
    );
}

/** A deleted match, or a page too old for the server, over the lobby. */
export function LobbyNotice() {
    const notice = () => {
        watch();
        if (online.reload)
            return {
                text: "Wyrm Hunt has been updated. Reload the page to go on.",
                button: "Reload",
                go: () => location.reload(),
            };
        if (online.gone)
            return {
                text: "This match no longer exists.",
                button: "Start screen",
                go: toStartScreen,
            };
        return null;
    };
    return (
        <Show when={notice()}>
            {(n) => (
                <div
                    class="online-notice paper burnt"
                    ref={torn("tblr", 5, 61)}
                    role="alertdialog"
                    aria-modal="true"
                >
                    <p>{n().text}</p>
                    <button
                        type="button"
                        class="btn primary big"
                        onClick={n().go}
                    >
                        {n().button}
                    </button>
                </div>
            )}
        </Show>
    );
}

/** Everything online over the board of the open match. */
export function MatchOverlay() {
    const [now, setNow] = createSignal(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    onCleanup(() => clearInterval(timer));
    const model = () => {
        watch();
        const g = curGame();
        const v = online.match;
        if (!g || !g.online || !v) return null;
        return { g, v };
    };
    return (
        <Show when={model()}>
            {(m) => (
                <div class="online-overlay">
                    <Status v={m().v} />
                    <LobbyNotice />
                    <Show when={m().v.cancelled}>
                        <div
                            class="online-card paper"
                            ref={torn("tblr", 4, 65)}
                        >
                            <h2>This match was cancelled</h2>
                            <div class="buttons">
                                <button
                                    type="button"
                                    class="btn primary"
                                    onClick={toStartScreen}
                                >
                                    Start screen
                                </button>
                            </div>
                        </div>
                    </Show>
                    <Invite v={m().v} />
                    <Join v={m().v} />
                    <Away now={now()} />
                </div>
            )}
        </Show>
    );
}

/** Trouble with the connection, and whether this person only watches. */
function Status(props) {
    const text = () => {
        watch();
        const v = props.v;
        if (online.status !== "open")
            return online.status === "connecting"
                ? "Connecting..."
                : "Reconnecting...";
        if (v.you === -1 && !v.seats.includes(null)) return "Watching";
        return "";
    };
    return (
        <Show when={text()}>
            <div
                class="online-status"
                classList={{ warn: online.status !== "open" }}
                aria-live="polite"
            >
                {text()}
            </div>
        </Show>
    );
}

/** The players' wins on this link, e.g. "You 2 – 1 Bo"; empty before a friend has joined. */
function scoreText(v) {
    if (v.names.length < 2) return "";
    const [first, second] = v.you === 1 ? [1, 0] : [0, 1];
    const label = (p) => (p === v.you ? "You" : v.names[p]);
    return `${label(first)} ${v.scores[first]} – ${v.scores[second]} ${label(second)}`;
}

/** While the creator waits for the friend: the link to send them. */
function Invite(props) {
    const [copied, setCopied] = createSignal(false);
    const waiting = () => {
        watch();
        return props.v.you >= 0 && !props.v.state && !props.v.cancelled;
    };
    const link = () => matchLink(props.v.code);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(link());
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (_) {
            // the link stays selectable in the box
        }
    };
    const share = () =>
        navigator
            .share({
                title: "Wyrm Hunt",
                text: "Play Wyrm Hunt with me",
                url: link(),
            })
            .catch(() => {});
    return (
        <Show when={waiting()}>
            <div class="online-card paper" ref={torn("tblr", 4, 62)}>
                <h2>Send this link to your friend</h2>
                <input
                    type="text"
                    readOnly
                    value={link()}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Match link"
                />
                <div class="buttons">
                    <button type="button" class="btn primary" onClick={copy}>
                        {copied() ? "Copied" : "Copy link"}
                    </button>
                    <Show when={navigator.share}>
                        <button type="button" class="btn" onClick={share}>
                            Share
                        </button>
                    </Show>
                </div>
                <p>
                    You play the{" "}
                    {SIDE_NAME[
                        props.v.seats.indexOf(props.v.you)
                    ].toLowerCase()}
                    . The game starts when your friend joins.
                </p>
            </div>
        </Show>
    );
}

/** A visitor with a free seat: their name and **Join**, or just watch. */
function Join(props) {
    const [name, setName] = createSignal(savedName());
    const [busy, setBusy] = createSignal(false);
    const open = () => {
        watch();
        const v = props.v;
        return (
            v.you === -1 &&
            v.seats.includes(null) &&
            !v.cancelled &&
            !online.watching
        );
    };
    const side = () => SIDE_NAME[props.v.seats.indexOf(null)].toLowerCase();
    const submit = (e) => {
        e.preventDefault();
        if (!name().trim()) return;
        setBusy(true);
        join(name().trim());
        setTimeout(() => setBusy(false), 3000);
    };
    return (
        <Show when={open()}>
            <form
                class="online-card paper"
                ref={torn("tblr", 4, 63)}
                onSubmit={submit}
            >
                <h2>{props.v.names[0]} invites you to Wyrm Hunt</h2>
                <p>You would play the {side()}.</p>
                <label class="field">
                    <span>Your name</span>
                    <input
                        type="text"
                        maxLength={24}
                        autocomplete="nickname"
                        value={name()}
                        onInput={(e) => setName(e.currentTarget.value)}
                    />
                </label>
                <div class="buttons">
                    <button
                        type="submit"
                        class="btn primary"
                        disabled={busy() || !name().trim()}
                    >
                        Join
                    </button>
                    <button type="button" class="btn" onClick={watchOnly}>
                        Just watch
                    </button>
                </div>
            </form>
        </Show>
    );
}

/** The opponent has gone: after 3 minutes the player may claim the win, or keep waiting. */
function Away(props) {
    const [dismissedAt, setDismissedAt] = createSignal(0);
    const away = () => {
        watch();
        return opponentAway(props.now);
    };
    return (
        <Show when={away()}>
            {(a) => (
                <div
                    class="online-card paper compact"
                    ref={torn("tblr", 4, 64)}
                >
                    <p>{a().name} disconnected.</p>
                    <Show
                        when={a().left > 0}
                        fallback={
                            <ClaimButtons
                                dismissed={dismissedAt() > 0}
                                onWait={() => setDismissedAt(Date.now())}
                            />
                        }
                    >
                        <p class="dim">
                            You may claim the win in {formatLeft(a().left)}, or
                            keep waiting.
                        </p>
                    </Show>
                </div>
            )}
        </Show>
    );
}

function ClaimButtons(props) {
    return (
        <Show
            when={!props.dismissed}
            fallback={<p class="dim">Waiting for them to come back.</p>}
        >
            <div class="buttons">
                <button type="button" class="btn primary" onClick={claimWin}>
                    Claim the win
                </button>
                <button type="button" class="btn" onClick={props.onWait}>
                    Keep waiting
                </button>
            </div>
        </Show>
    );
}

function formatLeft(ms) {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** After a game: offer a rematch, or answer the other player's offer. */
export function Rematch() {
    const state = () => {
        watch();
        const v = online.match;
        const g = curGame();
        if (!v || !g || !isDone(g) || v.you === -1) return null;
        const offer = v.offer;
        const other = v.names[1 - v.you];
        const score = scoreText(v);
        if (!offer) return { kind: "none", score };
        if (offer.by === v.you) return { kind: "mine", other, score };
        return {
            kind: "theirs",
            other,
            score,
            side: SIDE_NAME[offer.seats.indexOf(v.you)].toLowerCase(),
        };
    };
    return (
        <Show when={state()}>
            {(s) => (
                <>
                    <p class="online-wait">{s().score}</p>
                    <Show
                        when={s().kind === "theirs"}
                        fallback={
                            <Show
                                when={s().kind === "none"}
                                fallback={
                                    <p class="online-wait">
                                        Waiting for {s().other} to accept the
                                        rematch...
                                    </p>
                                }
                            >
                                <button
                                    type="button"
                                    class="btn primary big"
                                    onClick={() => offerRematch(false)}
                                >
                                    Rematch
                                </button>
                                <button
                                    type="button"
                                    class="btn big"
                                    onClick={() => offerRematch(true)}
                                >
                                    Rematch, same sides
                                </button>
                            </Show>
                        }
                    >
                        <p class="online-wait">
                            {s().other} offers a rematch. You would play the{" "}
                            {s().side}.
                        </p>
                        <button
                            type="button"
                            class="btn primary big"
                            onClick={() => answerRematch(true)}
                        >
                            Accept
                        </button>
                        <button
                            type="button"
                            class="btn big"
                            onClick={() => answerRematch(false)}
                        >
                            Decline
                        </button>
                    </Show>
                </>
            )}
        </Show>
    );
}

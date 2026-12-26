// Small pieces the screens share: icons, wax seals, action orbs, round tokens, the music, sound
// and screen shake switches, avatars, and the torn edges of paper.
import { children, createEffect, createMemo, createSignal, For, onMount, Show, splitProps } from "solid-js";
import { Sfx } from "../sfx.js";
import { endThunder, musicEnabled, setMusicEnabled } from "../audio.js";
import { writeCentred } from "./ink.js";
import { ICONS } from "../icons.js";
import { tell } from "../ui/choices.js";
import { avatarOf } from "../ui/members.js";
import { onMotionChange } from "../motion.js";
import { setShakeEnabled, shakeEnabled } from "../ui/shake.js";

const MUSIC_ICON =
    '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/></svg>';
const SOUND_ICON =
    '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.47 4.47 0 0 0 2.5-4zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>';

const SHAKE_ICON =
    '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M0 15h2V9H0v6zm3 2h2V7H3v10zm19-8v6h2V9h-2zm-3 8h2V7h-2v10zM16.5 3h-9C6.67 3 6 3.67 6 4.5v15c0 .83.67 1.5 1.5 1.5h9c.83 0 1.5-.67 1.5-1.5v-15c0-.83-.67-1.5-1.5-1.5zM16 19H8V5h8v14z"/></svg>';

/** An icon from icons.js, drawn in the current colour. */
export function Icon(props) {
    // the memo skips equal markup: setting innerHTML again would rebuild and restyle the svg
    const svg = createMemo(() => ICONS[props.name] || "");
    return <span class={"icon" + (props.class ? " " + props.class : "")} aria-hidden="true" innerHTML={svg()} />;
}

/** A wax seal holding an icon or a letter. `kind` picks its colour: "", "woad", "gilt", "blood", a dwarf... */
export function Wax(props) {
    return (
        <span class={"wax" + (props.kind ? " " + props.kind : "") + (props.class ? " " + props.class : "")} title={props.title}>
            {props.icon ? <Icon name={props.icon} /> : <Letters>{props.children}</Letters>}
        </span>
    );
}

/** The letters or number of a seal, in its middle. */
function Letters(props) {
    let el;
    const text = children(() => props.children);
    createEffect(() => writeCentred(el, text.toArray().join("")));
    return <b ref={el} />;
}

/** A text with its numbers set in the figures' font: the text's own draws a 1 like an i. */
export function Numbers(props) {
    return <For each={props.text.split(/(\d+)/)}>{(part, i) => (i() % 2 ? <span class="num">{part}</span> : part)}</For>;
}

/**
 * A part of the screen that shows how the game stands, in pictures and numbers. `text` says it in words: to a pointer
 * that rests on it, to a screen reader, and in the rail after a tap, as a finger can't rest on it.
 */
export function Readout(props) {
    const [own, rest] = splitProps(props, ["text", "children"]);
    return (
        <div role="img" aria-label={own.text} title={own.text} data-readout="" onClick={() => tell(own.text)} {...rest}>
            {own.children}
        </div>
    );
}

/** An ember orb: one action. `state` is "", "spent", "free", "plus", "next" or "pulse". */
export function Orb(props) {
    return <span class={"orb" + (props.state ? " " + props.state : "")} title={props.title} />;
}

/** A round paper token holding one icon (back, rules, resign...). Its `label` shows in the phone's menu and while it is armed. */
export function Token(props) {
    return (
        <button type="button" class={"token-btn" + (props.class ? " " + props.class : "")} title={props.title} aria-label={props.title} onClick={props.onClick}>
            {props.svg ? <span class="icon" aria-hidden="true" innerHTML={props.svg} /> : <Icon name={props.icon} />}
            <Show when={props.label}>
                <span class="label">{props.label}</span>
            </Show>
        </button>
    );
}

// the switches can show in the lobby and the game at once: they share state
const [musicOn, setMusicOn] = createSignal(musicEnabled());
const [soundOn, setSoundOn] = createSignal(!Sfx.muted);
const [shakeOn, setShakeOn] = createSignal(shakeEnabled());
onMotionChange(() => setShakeOn(shakeEnabled()));

export function MusicToggle() {
    return (
        <Token
            svg={MUSIC_ICON}
            title={musicOn() ? "Music on" : "Music off"}
            label={musicOn() ? "Music on" : "Music off"}
            class={musicOn() ? "" : "off"}
            onClick={() => {
                setMusicEnabled(!musicOn());
                setMusicOn(musicEnabled());
            }}
        />
    );
}

/** A picture that fades in over what lies under it once it has loaded; one that is loaded already shows at once. */
export function Picture(props) {
    const [isLoaded, setLoaded] = createSignal(false);
    let img;
    onMount(() => {
        if (img.complete && img.naturalWidth) setLoaded(true);
    });
    return <img class="picture" classList={{ loaded: isLoaded() }} ref={img} src={props.src} alt="" onLoad={() => setLoaded(true)} />;
}

export function SoundToggle() {
    return (
        <Token
            svg={SOUND_ICON}
            title={soundOn() ? "Sound on" : "Sound off"}
            label={soundOn() ? "Sound on" : "Sound off"}
            class={soundOn() ? "" : "off"}
            onClick={() => {
                Sfx.setMuted(soundOn());
                if (Sfx.muted) endThunder();
                setSoundOn(!Sfx.muted);
            }}
        />
    );
}

export function ShakeToggle() {
    return (
        <Token
            svg={SHAKE_ICON}
            title={shakeOn() ? "Screen shake on" : "Screen shake off"}
            label={shakeOn() ? "Screen shake on" : "Screen shake off"}
            class={shakeOn() ? "" : "off"}
            onClick={() => {
                setShakeEnabled(!shakeOn());
                setShakeOn(!shakeOn());
            }}
        />
    );
}

/** A room member's picture, or their initial on a colour of their own. */
export function Avatar(props) {
    const face = () => avatarOf(props.user);
    return (
        <span class="avatar" aria-hidden="true" style={{ background: face().colour }}>
            {face().src ? <img src={face().src} alt="" /> : face().initial}
        </span>
    );
}

/* ---- torn paper ------------------------------------------------------------------------------ */

/** A small seeded random generator, so a torn edge keeps its shape from one render to the next. */
function seeded(seed) {
    let s = seed >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return (s >>> 0) / 4294967296;
    };
}

let nextSeed = 11;

/**
 * A ref that tears an element's paper: the edges listed in `edges` ("t", "r", "b", "l") get a
 * jagged line `amp` px deep. The paper's background lives on ::before and reads --torn.
 */
export function torn(edges, amp = 4, seed = (nextSeed += 7)) {
    const rand = seeded(seed);
    const pts = [];
    const jag = (on) => (on ? (rand() * amp).toFixed(1) : 0);
    const step = () => 2.2 * (0.6 + rand() * 0.8);
    for (let p = 0; p < 100; p += step()) pts.push(`${p.toFixed(1)}% ${jag(edges.includes("t"))}px`);
    for (let p = 0; p < 100; p += step()) pts.push(`calc(100% - ${jag(edges.includes("r"))}px) ${p.toFixed(1)}%`);
    for (let p = 100; p > 0; p -= step()) pts.push(`${p.toFixed(1)}% calc(100% - ${jag(edges.includes("b"))}px)`);
    for (let p = 100; p > 0; p -= step()) pts.push(`${jag(edges.includes("l"))}px ${p.toFixed(1)}%`);
    const path = `polygon(${pts.join(",")})`;
    return (el) => el.style.setProperty("--torn", path);
}

/**
 * The outline of a card: rounded corners and two or three small V-shaped nicks along the
 * edges, the way a well-handled card looks. In em, so it scales with the card.
 */
export function cardEdge(seed) {
    const rand = seeded(seed + 1);
    const r = 0.8;
    const corner = (cx, cy, a0) => {
        const out = [];
        for (let i = 0; i <= 4; i++) {
            const a = ((a0 + i * 22.5) * Math.PI) / 180;
            out.push(`calc(${cx} + ${(Math.cos(a) * r).toFixed(3)}em) calc(${cy} + ${(Math.sin(a) * r).toFixed(3)}em)`);
        }
        return out;
    };
    const nicks = [];
    const count = 2 + Math.floor(rand() * 2);
    for (let i = 0; i < count; i++) nicks.push(["trbl"[Math.floor(rand() * 4)], 18 + rand() * 64, 0.25 + rand() * 0.3, 1.5 + rand() * 2]);
    const edge = (side) => {
        const out = [];
        for (const [, p, d, w] of nicks.filter((n) => n[0] === side).sort((a, b) => a[1] - b[1])) {
            const at = (q, depth) => {
                if (side === "t") return `${q.toFixed(1)}% ${depth}em`;
                if (side === "r") return `calc(100% - ${depth}em) ${q.toFixed(1)}%`;
                if (side === "b") return `${(100 - q).toFixed(1)}% calc(100% - ${depth}em)`;
                return `${depth}em ${(100 - q).toFixed(1)}%`;
            };
            out.push(at(p - w, 0), at(p - w * 0.2, d.toFixed(2)), at(p + w * 0.3, (d * 0.4).toFixed(2)), at(p + w, 0));
        }
        return out;
    };
    const R = `${r}em`;
    return `polygon(${[
        ...corner(R, R, 180),
        ...edge("t"),
        ...corner(`100% - ${R}`, R, 270),
        ...edge("r"),
        ...corner(`100% - ${R}`, `100% - ${R}`, 0),
        ...edge("b"),
        ...corner(R, `100% - ${R}`, 90),
        ...edge("l"),
    ].join(",")})`;
}

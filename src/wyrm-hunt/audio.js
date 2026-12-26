/* Recorded sounds and music for Wyrm Hunt.
 *
 * UI sounds are short CC0 recordings (Kenney's Casino, RPG, Interface and UI audio packs).
 * Music is two CC0 loops by RandomMind on OpenGameArt: one for the lobby, one for games.
 * Everything is inlined as data URLs and decoded on the first user gesture.
 * The sound toggle (Sfx.muted) mutes the UI sounds; music has its own toggle.
 */
import { Sfx } from "./sfx.js";
import hover1 from "./sounds/card-hover-1.mp3";
import hover2 from "./sounds/card-hover-2.mp3";
import hover3 from "./sounds/card-hover-3.mp3";
import pick1 from "./sounds/card-pick-1.mp3";
import pick2 from "./sounds/card-pick-2.mp3";
import pick3 from "./sounds/card-pick-3.mp3";
import pick4 from "./sounds/card-pick-4.mp3";
import back1 from "./sounds/card-back-1.mp3";
import back2 from "./sounds/card-back-2.mp3";
import back3 from "./sounds/card-back-3.mp3";
import draw1 from "./sounds/card-draw-1.mp3";
import draw2 from "./sounds/card-draw-2.mp3";
import draw3 from "./sounds/card-draw-3.mp3";
import draw4 from "./sounds/card-draw-4.mp3";
import play1 from "./sounds/card-play-1.mp3";
import play2 from "./sounds/card-play-2.mp3";
import play3 from "./sounds/card-play-3.mp3";
import discard1 from "./sounds/card-discard-1.mp3";
import discard2 from "./sounds/card-discard-2.mp3";
import discard3 from "./sounds/card-discard-3.mp3";
import lock from "./sounds/lock.mp3";
import click from "./sounds/click.mp3";
import tick from "./sounds/tick.mp3";
import stamp from "./sounds/stamp.mp3";
import bookOpen from "./sounds/book-open.mp3";
import bookClose from "./sounds/book-close.mp3";
import page from "./sounds/page.mp3";
// to try another thunder, name one of the other *--thunder-*.webm files here
import thunderclap from "./sounds/fission9--thunder-crackling.webm";
import menuMusic from "./sounds/music-menu.webm";
import gameMusic from "./sounds/music-game.webm";
import { LEAD, LOOPS } from "./sounds/loops.js";

/**
 * What a card can do, and the paper sounds of it: `takes` are recordings of the same step, and
 * `volume` is how loud a very fast card is.
 */
const CARD_STEPS = {
    hover: { takes: [hover1, hover2, hover3], volume: 0.3 }, // the pointer brushes over it
    pick: { takes: [pick1, pick2, pick3, pick4], volume: 1 }, // taken up
    putBack: { takes: [back1, back2, back3], volume: 1 }, // laid back into the hand or onto the deck
    draw: { takes: [draw1, draw2, draw3, draw4], volume: 0.7 }, // slides off the deck
    play: { takes: [play1, play2, play3], volume: 0.9 }, // pushed out towards the board
    discard: { takes: [discard1, discard2, discard3], volume: 0.6 }, // thrown off the table
};
const CARD_PITCH = 0.06; // how far the pitch strays, up or down
const CARD_REST = 0.55; // how loud a card that hardly moves is, of a very fast one
const CARD_FAST = 1200; // px per second at which most of the rest is reached
const MOST_CARDS = 3; // card sounds heard at once
const CARD_CUT = 0.012; // seconds in which the oldest one goes silent for a fourth
const ONE_MOMENT = 25; // ms: cards that do the same thing together sound once
const SOUNDS = { lock, click, tick, stamp, bookOpen, bookClose, page, thunderclap };
const THUNDER_CUT = 0.3; // seconds in which a thunder goes silent when the player leaves the game or mutes it
const MUSIC = { menu: menuMusic, game: gameMusic };
const MUSIC_KEY = "zam.wyrm-hunt.music";
const MUSIC_VOLUME = 0.32;
const JOIN = 0.05; // seconds in which the end of a loop turns into what comes before its start

let ac = null;
let sfxBus = null;
let musicBus = null;
const buffers = new Map(); // name, or the address of a card's sound -> AudioBuffer, once decoded
const lastAt = new Map();
const lastTake = new Map(); // step of a card -> the recording it played last
let cardVoices = []; // the card sounds being heard, oldest first: { source, gain, end }
let rolling = null; // the thunder that was heard last: { source, gain }
let musicOn = true;
try {
    musicOn = localStorage.getItem(MUSIC_KEY) !== "0";
} catch (e) {}
let wantTrack = null; // the loop that should play: "menu", "game" or null
let playing = null; // { name, source, gain }

/** The bytes of a sound. The build inlines sounds as data: URLs, which pages with a strict content policy may not fetch. */
async function load(url) {
    if (!url.startsWith("data:")) return (await fetch(url)).arrayBuffer();
    const text = atob(url.slice(url.indexOf(",") + 1));
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return bytes.buffer;
}

async function decode(name, url) {
    const bytes = await load(url);
    const buffer = await ac.decodeAudioData(bytes);
    if (LOOPS[name]) {
        const { start, end } = loopIn(name, buffer.sampleRate);
        joinLoop(buffer.getChannelData(0), start, end, Math.round(JOIN * buffer.sampleRate));
    }
    buffers.set(name, buffer);
    return buffer;
}

/** Starts audio on the first user gesture; browsers refuse it before one. */
function unlock() {
    if (!ac) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        ac = new C();
        sfxBus = ac.createGain();
        sfxBus.gain.value = 0.8;
        sfxBus.connect(ac.destination);
        musicBus = ac.createGain();
        musicBus.gain.value = MUSIC_VOLUME;
        musicBus.connect(ac.destination);
        for (const [name, url] of Object.entries(SOUNDS)) decode(name, url).catch(() => {});
        for (const { takes } of Object.values(CARD_STEPS)) for (const url of takes) decode(url, url).catch(() => {});
    }
    if (ac.state === "suspended" && !document.hidden) ac.resume().catch(() => {});
    syncMusic();
}
for (const t of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(t, unlock, { capture: true, passive: true });

// Nothing plays while the page is hidden. Suspending the context also holds a music loop
// that starts in the meantime (the toggle, or a decode finishing) until the page returns.
function suspend() {
    if (ac) ac.suspend().catch(() => {});
}
function resume() {
    if (ac && !document.hidden) ac.resume().catch(() => {});
}
document.addEventListener("visibilitychange", () => (document.hidden ? suspend() : resume()));
window.addEventListener("pagehide", suspend);
window.addEventListener("pageshow", resume);

/** Whether a sound can be heard now; ones that cannot are dropped. */
const isAudible = () => !!ac && !Sfx.muted && ac.state === "running";

/** Whether `name` played less than `gap` ms ago; if not, it counts as playing now. */
function repeats(name, gap) {
    const now = performance.now();
    if (now - (lastAt.get(name) ?? -1e9) < gap) return true;
    lastAt.set(name, now);
    return false;
}

/** Starts a recording, `wait` seconds from now. */
function start(buffer, volume, rate, wait = 0) {
    const source = ac.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = ac.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(sfxBus);
    source.start(ac.currentTime + wait);
    return { source, gain };
}

/** Plays a UI sound. `v` scales the volume, `rate` the pitch; repeats within `gap` ms are dropped. */
export function sound(name, { v = 1, rate = 1, gap = 40 } = {}) {
    if (!isAudible()) return;
    const buffer = buffers.get(name);
    if (!buffer || repeats(name, gap)) return;
    start(buffer, v, rate * (0.97 + Math.random() * 0.06)); // a little variety
}

/**
 * Plays the paper sound of a card that does `step` (see CARD_STEPS); `speed`, in px per second,
 * makes it louder. No recording plays twice in a row, and a fourth sound at once cuts off the
 * oldest.
 */
export function cardSound(step, speed = 0) {
    if (!isAudible()) return;
    const { takes, volume } = CARD_STEPS[step];
    const choice = takes.filter((url) => buffers.has(url) && url !== lastTake.get(step));
    if (!choice.length || repeats("card " + step, ONE_MOMENT)) return;
    const take = choice[Math.floor(Math.random() * choice.length)];
    lastTake.set(step, take);

    const now = ac.currentTime;
    cardVoices = cardVoices.filter((voice) => voice.end > now);
    const isCrowded = cardVoices.length === MOST_CARDS;
    if (isCrowded) {
        const { source, gain } = cardVoices.shift();
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + CARD_CUT);
        source.stop(now + CARD_CUT);
    }
    const wait = isCrowded ? CARD_CUT : 0;
    const rate = 1 + (Math.random() * 2 - 1) * CARD_PITCH;
    const loud = CARD_REST + (1 - CARD_REST) * (1 - Math.exp(-speed / CARD_FAST));
    const buffer = buffers.get(take);
    cardVoices.push({ ...start(buffer, volume * loud, rate, wait), end: now + wait + buffer.duration / rate });
}

/** Plays a thunder. The quieter (`volume`, 0 to 1), the farther off: duller, deeper and longer. */
export function thunder(volume) {
    const buffer = buffers.get("thunderclap");
    if (!isAudible() || !buffer) return;
    endThunder();
    rolling = start(buffer, volume, 0.8 + 0.2 * volume + Math.random() * 0.08);

    // air swallows the high tones first
    const air = ac.createBiquadFilter();
    air.type = "lowpass";
    air.frequency.value = 500 * 2 ** (4 * volume);
    rolling.gain.disconnect();
    rolling.gain.connect(air);
    air.connect(sfxBus);
}
/** Lets the thunder that still rolls go silent. */
export function endThunder() {
    if (!rolling) return;
    rolling.gain.gain.setTargetAtTime(0, ac.currentTime, THUNDER_CUT / 3);
    rolling.source.stop(ac.currentTime + THUNDER_CUT);
    rolling = null;
}

/** Where the loop of the music `name` starts and ends in its file, in samples. */
function loopIn(name, sampleRate) {
    const { from, to } = LOOPS[name];
    const start = Math.round(LEAD * sampleRate);
    return { start, end: start + Math.round((to - from) * sampleRate) };
}

/**
 * Turns the last `fade` samples before `end` into those before `start`, bit by bit. The coding gives
 * the same moment another shape in both places, and a loop that jumped from one to the other would click.
 */
export function joinLoop(samples, start, end, fade) {
    for (let i = 1; i <= fade; i++) samples[end - i] += (samples[start - i] - samples[end - i]) * (1 - (i - 1) / fade);
}

/** Chooses the music loop for the current screen; it cross-fades once audio can play. */
export function music(track) {
    // another screen opens: the storm of the game before is over
    endThunder();
    wantTrack = track;
    syncMusic();
}

export function musicEnabled() {
    return musicOn;
}

export function setMusicEnabled(on) {
    musicOn = on;
    try {
        localStorage.setItem(MUSIC_KEY, on ? "1" : "0");
    } catch (e) {}
    syncMusic();
}

async function syncMusic() {
    if (!ac) return;
    const target = musicOn ? wantTrack : null;
    if (playing && playing.name === target) return;
    if (playing) {
        const old = playing;
        old.gain.gain.setTargetAtTime(0, ac.currentTime, 0.4);
        old.source.stop(ac.currentTime + 2);
        playing = null;
    }
    if (!target) return;
    const buffer = buffers.get(target) || (await decode(target, MUSIC[target]).catch(() => null));
    // the wanted track may have changed while it was decoding
    if (!buffer || wantTrack !== target || (playing && playing.name === target)) return;
    if (!musicOn) return;
    const source = ac.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const { start, end } = loopIn(target, buffer.sampleRate);
    [source.loopStart, source.loopEnd] = [start / buffer.sampleRate, end / buffer.sampleRate];
    const gain = ac.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, ac.currentTime, 0.6);
    source.connect(gain);
    gain.connect(musicBus);
    source.start(0, source.loopStart);
    playing = { name: target, source, gain };
}


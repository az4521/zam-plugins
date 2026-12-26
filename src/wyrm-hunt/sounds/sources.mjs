// Where each sound in this folder comes from, and how it is encoded.
// encode.mjs turns these into the audio files next to this one.
//
// `inputs` are paths in the folder of original recordings (WYRM_AUDIO_SOURCES, by default
// ~/sand/wyrm-assets/audio): the Kenney audio packs and RandomMind's WAVs, which are
// Loop_The_Bards_Tale.wav (here bards.wav) from https://opengameart.org/content/medieval-the-bards-tale and
// battle_1.wav (here battle.wav) from https://opengameart.org/content/medieval-battle. The thunder is from
// Freesound: thunder/<number>.mp3 is the high-quality preview of https://freesound.org/s/<number>/. `filter`, when
// present, is an ffmpeg filter graph that cuts the input or mixes several into one. `codec` is a key of
// CODECS and `kbps` its bitrate, one of the codec's levels.

import { LEAD, LOOPS } from "./loops.js";

/** The music's bitrates. Versions up to 1.24 had { menu: 40, game: 48 }, which takes 220 KB more of the widget. */
const MUSIC_KBPS = { menu: 32, game: 32 };

/**
 * One recording of a step of a card (see CARD_STEPS in audio.js): the part of a Kenney
 * recording from `from` to `to` seconds, without the quiet before and after it, made `gain`
 * decibels louder. The recordings of a step are equally loud.
 */
function cut(path, from, to, gain) {
    const length = to - from;
    const filter = `[0]atrim=${from}:${to},asetpts=PTS-STARTPTS,volume=${gain}dB,afade=t=in:d=0.004,afade=t=out:st=${(length - 0.05).toFixed(3)}:d=0.05`;
    return { inputs: [path], filter, codec: "mp3", kbps: 64 };
}

/** The music `name` (one of LOOPS): its loop, with the loop's end before it and its start after it. */
function loop(path, name) {
    const { from, to } = LOOPS[name];
    const part = (start, end) => `atrim=${start}:${end},asetpts=PTS-STARTPTS`;
    const filter = `[0]asplit=3[a][b][c];[a]${part(to - LEAD, to)}[end];[b]${part(from, to)}[loop];[c]${part(from, from + LEAD)}[start];[end][loop][start]concat=n=3:v=0:a=1`;
    return { inputs: [path], filter, codec: "opus", kbps: MUSIC_KBPS[name] };
}

/**
 * A thunder: the part of Freesound's sound `number` from `from` to `to` seconds, made `gain` decibels louder, without
 * the wind below what speakers can play. It fades over its last 2.5 seconds. All of them are about equally loud.
 */
function thunder(number, from, to, gain) {
    const length = to - from;
    const filter = `[0]atrim=${from}:${to},asetpts=PTS-STARTPTS,highpass=f=35,volume=${gain}dB,alimiter=limit=0.8:level=0,afade=t=in:d=0.03,afade=t=out:st=${(length - 2.5).toFixed(2)}:d=2.5`;
    return { inputs: [`thunder/${number}.mp3`], filter, codec: "opus", kbps: 24 };
}

/** @type {Record<string, { inputs: string[], filter?: string, codec: keyof typeof CODECS, kbps: number }>} */
export const SOUNDS = {
    "card-hover-1": cut("rpg-audio/Audio/bookFlip3.ogg", 0.02, 0.21, 3.7),
    "card-hover-2": cut("rpg-audio/Audio/bookFlip2.ogg", 0.02, 0.19, 8.2),
    "card-hover-3": cut("rpg-audio/Audio/bookFlip2.ogg", 0.19, 0.37, 11.9),
    "card-pick-1": cut("casino-audio/Audio/card-slide-2.ogg", 0.04, 0.16, -0.6),
    "card-pick-2": cut("casino-audio/Audio/card-slide-3.ogg", 0.04, 0.22, 0.1),
    "card-pick-3": cut("casino-audio/Audio/card-slide-1.ogg", 0.1, 0.22, 0.9),
    "card-pick-4": cut("casino-audio/Audio/card-place-1.ogg", 0.11, 0.28, 0.1),
    "card-back-1": cut("casino-audio/Audio/card-place-2.ogg", 0.12, 0.3, 0.5),
    "card-back-2": cut("casino-audio/Audio/card-place-3.ogg", 0.36, 0.56, -1.4),
    "card-back-3": cut("casino-audio/Audio/card-place-4.ogg", 0.24, 0.46, -2),
    "card-draw-1": cut("casino-audio/Audio/card-slide-5.ogg", 0.05, 0.26, 0),
    "card-draw-2": cut("casino-audio/Audio/card-slide-6.ogg", 0.09, 0.28, 1.6),
    "card-draw-3": cut("casino-audio/Audio/card-slide-7.ogg", 0.24, 0.46, 0.8),
    "card-draw-4": cut("casino-audio/Audio/card-slide-8.ogg", 0.19, 0.4, 0.2),
    "card-play-1": cut("casino-audio/Audio/card-shove-1.ogg", 0.09, 0.5, 0.2),
    "card-play-2": cut("casino-audio/Audio/card-shove-2.ogg", 0.15, 0.52, 0.5),
    "card-play-3": cut("casino-audio/Audio/card-shove-3.ogg", 0.1, 0.46, 0),
    "card-discard-1": cut("casino-audio/Audio/cards-pack-take-out-1.ogg", 0, 0.42, -4.8),
    "card-discard-2": cut("casino-audio/Audio/cards-pack-take-out-2.ogg", 0.02, 0.5, 0.5),
    "card-discard-3": cut("casino-audio/Audio/cards-pack-open-2.ogg", 0, 0.36, 1.4),
    lock: { inputs: ["rpg-audio/Audio/metalLatch.ogg"], codec: "mp3", kbps: 64 },
    click: { inputs: ["ui-audio/Audio/click3.ogg"], codec: "mp3", kbps: 64 },
    tick: { inputs: ["interface-sounds/Audio/tick_002.ogg"], codec: "mp3", kbps: 64 },
    stamp: { inputs: ["casino-audio/Audio/chip-lay-1.ogg"], codec: "mp3", kbps: 64 },
    "book-open": { inputs: ["rpg-audio/Audio/bookOpen.ogg"], codec: "mp3", kbps: 64 },
    "book-close": { inputs: ["rpg-audio/Audio/bookClose.ogg"], codec: "mp3", kbps: 64 },
    page: { inputs: ["rpg-audio/Audio/bookFlip1.ogg"], codec: "mp3", kbps: 64 },
    // audio.js plays one of these; the others are there to swap it for
    // from its first crack to its last, without the long tail
    "fission9--thunder-crackling": thunder(581125, 4.35, 10.4, 1.2),
    "fission9--thunder-boom": thunder(581124, 0.4, 7.9, 10.5),
    "sarson--thunder-roll": thunder(195522, 5.4, 14, -2.2),
    "martineerok--thunder-roar": thunder(264825, 4.9, 14.4, 0.2),
    "roisin-gleeson--thunder-dry": thunder(844680, 9.3, 18.8, 1.9),
    "bansemer--thunder-far": thunder(648668, 4.8, 15.8, 13.9),
    "music-menu": loop("bards.wav", "menu"),
    "music-game": loop("battle.wav", "game"),
};

/**
 * The codecs a sound can be encoded with. `sampleRates` maps each bitrate the codec offers
 * to the sample rate it is encoded at; `args` are the ffmpeg output options for a bitrate.
 */
export const CODECS = {
    mp3: {
        extension: "mp3",
        // MPEG-1 (44.1 kHz) goes no lower than 32 kbps; below it MP3 needs MPEG-2 (22.05 kHz)
        // or MPEG-2.5 (11.025 kHz). ID3 tags are left out: they hold only the encoder name.
        sampleRates: { 64: 44100, 56: 44100, 48: 44100, 40: 44100, 32: 44100, 24: 22050, 16: 22050, 8: 11025 },
        args: (kbps) => ["-c:a", "libmp3lame", "-b:a", `${kbps}k`, "-id3v2_version", "0", "-write_id3v1", "0"],
    },
    vorbis: {
        extension: "ogg",
        // libvorbis has no mono 44.1 kHz mode below 32 kbps, nor a 22.05 kHz one below 16
        sampleRates: { 64: 44100, 56: 44100, 48: 44100, 40: 44100, 32: 44100, 24: 22050, 16: 22050 },
        args: (kbps) => ["-c:a", "libvorbis", "-b:a", `${kbps}k`, "-map_metadata", "-1"],
    },
    opus: {
        // Safari decodes Opus for Web Audio from WebM since 15.4, but from Ogg only since 18.4
        extension: "webm",
        sampleRates: { 64: 48000, 56: 48000, 48: 48000, 40: 48000, 32: 48000, 24: 48000, 16: 48000 },
        // long frames cost a loop nothing and save a few per cent; bitexact leaves out the random file id
        args: (kbps) => ["-c:a", "libopus", "-b:a", `${kbps}k`, "-frame_duration", "60", "-map_metadata", "-1", "-fflags", "+bitexact"],
    },
};

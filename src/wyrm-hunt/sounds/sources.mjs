// Where each sound in this folder comes from, and how it is encoded.
// encode.mjs turns these into the audio files next to this one.
//
// `inputs` are paths in the folder of original recordings (WYRM_AUDIO_SOURCES, by default
// ~/sand/wyrm-assets/audio): the Kenney audio packs and RandomMind's WAVs. `filter`, when
// present, is an ffmpeg filter graph that mixes several inputs into one. `codec` is a key of
// CODECS and `kbps` its bitrate, one of the codec's levels.

/** @type {Record<string, { inputs: string[], filter?: string, codec: keyof typeof CODECS, kbps: number }>} */
export const SOUNDS = {
    hover: { inputs: ["casino-audio/Audio/card-slide-2.ogg"], codec: "mp3", kbps: 64 },
    pick: { inputs: ["casino-audio/Audio/card-place-1.ogg"], codec: "mp3", kbps: 64 },
    unpick: { inputs: ["casino-audio/Audio/card-shove-1.ogg"], codec: "mp3", kbps: 64 },
    lock: { inputs: ["rpg-audio/Audio/metalLatch.ogg"], codec: "mp3", kbps: 64 },
    // two card slides 150 ms apart, like two cards sliding off the deck
    draw: {
        inputs: ["casino-audio/Audio/card-slide-5.ogg", "casino-audio/Audio/card-slide-6.ogg"],
        filter: "[1]adelay=150|150[b];[0][b]amix=inputs=2:duration=longest:normalize=0,volume=0.9",
        codec: "mp3",
        kbps: 64,
    },
    click: { inputs: ["ui-audio/Audio/click3.ogg"], codec: "mp3", kbps: 64 },
    pop: { inputs: ["interface-sounds/Audio/select_002.ogg"], codec: "mp3", kbps: 64 },
    tick: { inputs: ["interface-sounds/Audio/tick_002.ogg"], codec: "mp3", kbps: 64 },
    stamp: { inputs: ["casino-audio/Audio/chip-lay-1.ogg"], codec: "mp3", kbps: 64 },
    "book-open": { inputs: ["rpg-audio/Audio/bookOpen.ogg"], codec: "mp3", kbps: 64 },
    "book-close": { inputs: ["rpg-audio/Audio/bookClose.ogg"], codec: "mp3", kbps: 64 },
    page: { inputs: ["rpg-audio/Audio/bookFlip1.ogg"], codec: "mp3", kbps: 64 },
    spend: { inputs: ["casino-audio/Audio/chips-collide-2.ogg"], codec: "mp3", kbps: 64 },
    "music-menu": { inputs: ["bards.wav"], codec: "mp3", kbps: 64 },
    "music-game": { inputs: ["battle.wav"], codec: "mp3", kbps: 64 },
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
};

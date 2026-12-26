// The part of each music recording that plays round and round, in seconds of the original.
//
// The files hold LEAD seconds more of the loop before its start and after its end (see sources.mjs):
// Opus needs a moment to settle, and browsers cut or pad a file's ends differently. audio.js plays
// only what lies between, and joins its end to its start.

export const LEAD = 0.1;

export const LOOPS = {
    menu: { from: 0, to: 57.72986 },
    game: { from: 0.0327, to: 72.3675 }, // without the silence after the last note
};

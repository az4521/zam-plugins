// Encodes the widget's sounds from the original recordings (see sources.mjs). Needs ffmpeg
// with libmp3lame and libvorbis.
//
//   npm run sounds:wyrm-hunt
//       writes each sound at its chosen codec and bitrate
//   npm run sounds:wyrm-hunt -- --compare [codec] [sound ...]
//       encodes the sounds (default: all) at every bitrate of the codec (default: mp3) and
//       writes a page to listen and pick; paste its choices into sources.mjs, then run
//       without --compare

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { CODECS, SOUNDS } from "./sources.mjs";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const sources = process.env.WYRM_AUDIO_SOURCES || join(homedir(), "sand", "wyrm-assets", "audio");

/** Runs ffmpeg on a sound's inputs, mixed by its filter, to mono at `sampleRate`, with `codecArgs` for the output. */
async function ffmpeg(sound, sampleRate, codecArgs, out) {
    const inputs = sound.inputs.flatMap((path) => ["-i", join(sources, path)]);
    const filter = sound.filter ? ["-filter_complex", sound.filter] : [];
    await run("ffmpeg", ["-v", "error", "-y", ...inputs, ...filter, "-ac", "1", "-ar", String(sampleRate), ...codecArgs, out]);
}

function encode(sound, codec, kbps, out) {
    return ffmpeg(sound, CODECS[codec].sampleRates[kbps], CODECS[codec].args(kbps), out);
}

/** The sound's file in this folder, in whichever codec it is encoded now. */
function currentFile(name) {
    return Object.values(CODECS)
        .map((codec) => join(here, `${name}.${codec.extension}`))
        .find(existsSync);
}

/** Runs `tasks` (functions returning promises), a few at a time. */
async function inParallel(tasks, limit = 8) {
    const queue = [...tasks];
    const worker = async () => {
        while (queue.length) await queue.shift()();
    };
    await Promise.all(Array.from({ length: limit }, worker));
}

async function writeChosen() {
    const tasks = Object.entries(SOUNDS).map(([name, sound]) => async () => {
        const out = join(here, `${name}.${CODECS[sound.codec].extension}`);
        const old = currentFile(name);
        if (old && old !== out) rmSync(old);
        await encode(sound, sound.codec, sound.kbps, out);
        console.log(`${name}: ${sound.codec} ${sound.kbps} kbps, ${(statSync(out).size / 1024).toFixed(1)} KB`);
    });
    await inParallel(tasks);
}

async function writeComparison(codec, names) {
    const out = join(root, "_artifacts", "sound-compare");
    mkdirSync(out, { recursive: true });
    const { extension, sampleRates } = CODECS[codec];
    const levels = Object.keys(sampleRates)
        .map(Number)
        .sort((a, b) => b - a);

    const tasks = [];
    for (const name of names) {
        // the original, unencoded, for reference
        tasks.push(() => ffmpeg(SOUNDS[name], 44100, ["-c:a", "pcm_s16le"], join(out, `${name}-original.wav`)));
        for (const kbps of levels) tasks.push(() => encode(SOUNDS[name], codec, kbps, join(out, `${name}-${codec}-${kbps}.${extension}`)));
    }
    await inParallel(tasks);

    const rows = names.map((name) => ({
        name,
        current: `${SOUNDS[name].codec} ${SOUNDS[name].kbps} kbps`,
        currentSize: statSync(currentFile(name)).size,
        chosen: SOUNDS[name].codec === codec ? SOUNDS[name].kbps : null,
        files: Object.fromEntries(levels.map((kbps) => [kbps, `${name}-${codec}-${kbps}.${extension}`])),
        sizes: Object.fromEntries(levels.map((kbps) => [kbps, statSync(join(out, `${name}-${codec}-${kbps}.${extension}`)).size])),
    }));
    const data = { codec, levels, rows };
    const page = readFileSync(join(here, "compare.html"), "utf8").replace("/*DATA*/", () => JSON.stringify(data));
    writeFileSync(join(out, "index.html"), page);
    console.log(join(out, "index.html"));
}

const compare = process.argv.indexOf("--compare");
if (compare < 0) await writeChosen();
else {
    const [codec = "mp3", ...names] = process.argv.slice(compare + 1);
    if (!CODECS[codec]) throw new Error(`unknown codec ${codec}: one of ${Object.keys(CODECS).join(", ")}`);
    await writeComparison(codec, names.length ? names : Object.keys(SOUNDS));
}

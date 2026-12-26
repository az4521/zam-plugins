// Codes the flat board's pictures as AVIF, which needs about two thirds of WebP's bytes here for the
// same likeness. Needs ffmpeg for the figures' sheets.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

/**
 * sharp's AVIF options for a picture, by the start of its name. These pictures are what gives when the
 * widget grows too large. Versions up to 1.24 had effort 6, tune "iq", and quality 45 (valley), 43
 * (dragon, flight), 55 (dwarves) and 57 (cards), with the outlines in the same quality.
 *
 * `outline` is the quality of a figure's outline, which can be coarser: at 20 the dwarves' thin axe
 * hafts would fade. The other pictures have none. `sharpen` gives edges back what shrinking and coding take:
 * a phone shows an opened card's picture at 1.6 times its size.
 */
const CODING = {
    valley: { quality: 45, tune: "iq" },
    // below 55 the dragon's scales smear when he is enlarged
    dragon: { quality: 57, tune: "ssim", outline: 20 },
    flight: { quality: 57, tune: "ssim", outline: 20 },
    dwarf: { quality: 53, tune: "ssim", outline: 30 },
    // the two large ones of the lobby, then the twelve of the cards
    "card-side": { quality: 57, tune: "iq" },
    card: { quality: 54, tune: "iq", sharpen: { sigma: 0.5, m1: 0, m2: 0.5 } },
};
// full colour detail: halving it blurs the figures' small gold parts and the dragon's scales, which differ mostly in their red
const ALWAYS = { effort: 9, chromaSubsampling: "4:4:4" };

// every further thread cuts the picture into more tiles, which costs up to 5% more bytes; so the size does not depend on the computer either
sharp.concurrency(1);

/** Pixels less opaque than this (of 255) hardly show, so their colour need not be right. */
const FAINT = 24;

/** Writes the picture `name` to `file`, from the bytes of a PNG, and returns its size in bytes. */
export async function writeAvif(name, png, file) {
    const { outline, sharpen, ...coding } = CODING[Object.keys(CODING).find((start) => name.startsWith(start))];
    if (!outline) {
        const picture = sharp(png).removeAlpha();
        if (sharpen) picture.sharpen(sharpen);
        return (await picture.avif({ ...coding, ...ALWAYS }).toFile(file)).size;
    }

    // colours and outline apart, since sharp has one quality for both; ffmpeg joins them as they are
    const folder = mkdtempSync(join(tmpdir(), "wyrm-avif-"));
    try {
        const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
        fillClear(data);
        const parts = { colours: join(folder, "colours.avif"), outline: join(folder, "outline.avif") };
        await Promise.all([
            sharp(data, { raw: info }).removeAlpha().avif({ ...coding, ...ALWAYS }).toFile(parts.colours),
            sharp(png).linear([0, 0, 0, 1], [0, 0, 0, 0]).avif({ quality: outline, tune: "iq", ...ALWAYS }).toFile(parts.outline),
        ]);
        // an AVIF's outline is its second stream
        execFileSync("ffmpeg", ["-v", "error", "-y", "-i", parts.colours, "-i", parts.outline, "-map", "0:v:0", "-map", "1:v:1", "-c", "copy", "-fflags", "+bitexact", file], { windowsHide: true });
        return statSync(file).size;
    } finally {
        rmSync(folder, { recursive: true });
    }
}

/**
 * Gives the clear pixels round a figure (RGBA bytes) its mean colour. They are black otherwise, and
 * a sharp edge between it and black costs bytes and smears into the figure.
 */
function fillClear(pixels) {
    const sum = [0, 0, 0];
    let weight = 0;
    for (let i = 0; i < pixels.length; i += 4) {
        weight += pixels[i + 3];
        for (let k = 0; k < 3; k++) sum[k] += pixels[i + k] * pixels[i + 3];
    }
    const mean = sum.map((x) => Math.round(x / weight));
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] < FAINT) for (let k = 0; k < 3; k++) pixels[i + k] = mean[k];
}

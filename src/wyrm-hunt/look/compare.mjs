// Puts the pictures of two folders next to each other: one sheet per picture that both have.
import { readdirSync } from "node:fs";
import { basename, join } from "node:path";
import sharp from "sharp";

/** Pictures wider than this are shrunk to it. */
const WIDEST = 2000;
/** Pictures this much wider than tall go above each other instead. */
const WIDE = 1.8;
const TITLE = 44;
const GAP = 12;

const picturesIn = (folder) => readdirSync(folder).filter((name) => /\.(png|jpg)$/.test(name));

const escape = (text) => text.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The picture `name` of `folder` under a title that names both. */
async function titled(folder, name) {
    const { data, info } = await sharp(join(folder, name)).resize({ width: WIDEST, withoutEnlargement: true }).flatten({ background: "#ffffff" }).png().toBuffer({ resolveWithObject: true });
    const title = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${TITLE}"><text x="10" y="30" font-family="sans-serif" font-size="24" font-weight="bold" fill="#fff">${escape(basename(folder))}</text></svg>`);
    return { data, title, width: info.width, height: info.height };
}

/** Writes a sheet to `out` for each picture that is in both folders, `a` first, and names those that only one of them has. */
export async function compare(a, b, out) {
    const [ofA, ofB] = [picturesIn(a), picturesIn(b)];
    for (const [folder, mine, others] of [[a, ofA, ofB], [b, ofB, ofA]]) {
        const alone = mine.filter((name) => !others.includes(name));
        if (alone.length) console.log(`only in ${folder}: ${alone.join(", ")}`);
    }
    const shared = ofA.filter((name) => ofB.includes(name));
    if (!shared.length) throw new Error(`no picture is in both ${a} and ${b}`);
    for (const name of shared) {
        const [one, two] = await Promise.all([titled(a, name), titled(b, name)]);
        const isStacked = one.width > one.height * WIDE;
        const second = isStacked ? { left: 0, top: TITLE + one.height + GAP } : { left: one.width + GAP, top: 0 };
        const file = join(out, name.replace(/\.\w+$/, ".png"));
        await sharp({
            create: {
                width: Math.max(one.width, second.left + two.width),
                height: Math.max(TITLE + one.height, second.top + TITLE + two.height),
                channels: 3,
                background: "#202020",
            },
        })
            .composite([
                { input: one.title, left: 0, top: 0 },
                { input: one.data, left: 0, top: TITLE },
                { input: two.title, left: second.left, top: second.top },
                { input: two.data, left: second.left, top: second.top + TITLE },
            ])
            .png()
            .toFile(file);
        console.log(file);
    }
}

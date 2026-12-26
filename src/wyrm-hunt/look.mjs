// Pictures and measurements of how the game looks, from fixed cameras in fixed situations, so that
// those of two builds compare.
//
//   node src/wyrm-hunt/look.mjs dwarves    each dwarf close up from all sides, his face, and the pose he was modelled in
//   node src/wyrm-hunt/look.mjs dragon     the dragon from four sides, on watch and in the air
//   node src/wyrm-hunt/look.mjs outlines   the dwarves as black outlines 20 pixels tall, shuffled, and who is who (outlines.json)
//   node src/wyrm-hunt/look.mjs game       the game on a desktop and a phone in both themes, and each dwarf turned three ways at that distance
//   node src/wyrm-hunt/look.mjs hexes      every state of a hex at once, and how the states differ from each other (hexes.json); fails when two are too alike
//   node src/wyrm-hunt/look.mjs world      the game as the world shows who is winning, from the dwarves (tide -1) to the dragon (1), early and late in the game,
//                                          and how the storm grows from the start to the end of a game, without and with a flash of lightning
//   node src/wyrm-hunt/look.mjs wounds     how the dragon and the dwarves show their wounds: every state close up, and in the game on a desktop and a phone;
//                                          and which share of a figure's pixels each wound changes from the game's camera, and how hurt dwarves stand out
//                                          from the ground (wounds.json); fails when either is too little
//   node src/wyrm-hunt/look.mjs cards      the card pictures
//   node src/wyrm-hunt/look.mjs lobby      the lobby on a desktop and a phone, and the invite card
//   node src/wyrm-hunt/look.mjs measure    proportions, triangles, draws and how the figures stand out from the ground (measure.json)
//   node src/wyrm-hunt/look.mjs contacts   how far weapon, jaws or hands are from what they touch when a blow, bite, guard, dive or high five lands, or as the Archer reloads
//                                          (contacts.json, and a picture of each in contacts.html), and how long the weapons of a dying dwarf are in the dragon that kills
//                                          him; fails when that is too long; env KINDS=strike,guard,rally,netted,bite,parry,fire,bolt,reload,dive,death,run
//                                          and "high five" picks some, SIDES=0,60 (degrees to the dragon's left) where dwarves strike from,
//                                          WAITS=0,1.5 how many seconds later into the dragon's idle
//   node src/wyrm-hunt/look.mjs screens    every moment of a game in which the player has something to look for or to tap, at every size the game serves,
//                                          for both sides and on both boards (see look/screens.mjs); env SIZES=600x600,360x640, MOMENTS=option,hits2,
//                                          BOARD_KIND=flat and THEME=light pick some, for `reach` and `taps` too
//   node src/wyrm-hunt/look.mjs reach      what covers the hexes, figures and buttons in those moments, and how large they are (reach.json, see look/reach.mjs);
//                                          fails when something is covered or too small
//   node src/wyrm-hunt/look.mjs taps       the taps a player makes by mistake, and what the game says to each (taps.json, see look/taps.mjs); fails when it says nothing
//   node src/wyrm-hunt/look.mjs smoke      plays the built widget once through on both boards, and in a browser without WebGL; fails on any error (see look/smoke.mjs)
//   node src/wyrm-hunt/look.mjs play <n>              plays n whole games by random taps on each board, and holds the screen against the game after every move
//                                          (play.json, see look/play.mjs); fails on anything that is wrong
//   node src/wyrm-hunt/look.mjs counts [part ...]     the speed and the faults of the build (counts.json, see look/counts.mjs)
//   node src/wyrm-hunt/look.mjs compare <A> <B>       the pictures of two folders side by side
//
// All but the last three can run several at once: look.mjs dwarves game measure.
//
// env OUT=<name or path>  where the files go: a name is a folder in _artifacts/look/ (default "now",
//                         for compare "compare"); so are the folders that compare takes,
//     BASE=<name or path> for `reach` and `taps`: the folder of an earlier run, of the branch before a change. Only what was not
//                         wrong there fails,
//     TIDE=<-1 to 1>      `game`, `hexes` and `measure` show the world as when the dwarves (-1) or the dragon (1) win, PROGRESS=<0 to 1> after so much of the game,
//     WYRM_GPU=1          draws on the graphics card, many times quicker (see browser.mjs),
//     WIDGET_FILE=<path>  looks at another built widget. `dwarves`, `dragon`, `outlines`, `contacts`, the
//                         proportions, and the `jolts` and `check` of `counts` always show this checkout.
//
// The widget must be built first (pnpm build:wyrm-hunt).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { writePage } from "./anim/run.mjs";
import { launchBrowser } from "./browser.mjs";
import { DRAGON, DRAGON_HAND, openScene, root, saveArtSheet, serveWidget, stageScene } from "./jig.mjs";
import { compare } from "./look/compare.mjs";
import { COUNTS, counts } from "./look/counts.mjs";
import { play } from "./look/play.mjs";
import { reach } from "./look/reach.mjs";
import { screens } from "./look/screens.mjs";
import { smoke } from "./look/smoke.mjs";
import { DEVICES, eachStill } from "./look/still.mjs";
import { taps } from "./look/taps.mjs";
import { woundShares } from "./look/wound-shares.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const looks = join(root, "_artifacts", "look");
const DWARVES = ["archer", "warden", "netter"];
/** A dwarf reads well when he is at least this much lighter or darker than the ground around him (luma, of 100). */
const CLEAR_DIFFERENCE = 15;
/** The dragon stands out by its deep red, and only has to be this much lighter, by theme: more turns it to salmon. */
const CLEAR_DRAGON = { dark: 6.7, light: 3.9 };

/** Two states of a hex are told apart by this much difference in luma (of 100) or by this much in hue (degrees). */
const CLEAR_STATES = { luma: 20, hue: 30 };
/** A colour this near to grey has no hue that anyone sees (the range of its red, green and blue, of 100). */
const GREYISH = 5;

/** The folder a name or a path stands for. */
const folderOf = (name) => (isAbsolute(name) || /[\\/]/.test(name) ? resolve(name) : join(looks, name));

const save = (out, name, contents) => {
    writeFileSync(join(out, name), contents);
    console.log(join(out, name));
};
const savePicture = (out, name, dataUrl) => save(out, name, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
const saveJson = (out, name, value) => save(out, name, JSON.stringify(value, null, 2) + "\n");

/* ---- the figures by themselves ------------------------------------------------------------------- */

let figuresPage = null;
/** The page with the figures by themselves (look/figures-page.js), opened once. */
function openFigures(browser) {
    figuresPage ??= (async () => {
        mkdirSync(looks, { recursive: true });
        const file = await writePage(join(here, "look", "figures-page.js"), join(looks, "figures.html"));
        const page = await browser.newPage();
        page.on("pageerror", (e) => console.error("figures: " + e.message));
        await page.goto(pathToFileURL(file).href);
        await page.waitForFunction(() => window.figuresReady, null, { timeout: 120000 });
        return page;
    })();
    return figuresPage;
}

async function dwarves(browser, out) {
    const page = await openFigures(browser);
    for (const [i, name] of DWARVES.entries()) {
        savePicture(out, name + ".png", await page.evaluate((i) => window.dwarfSheet(i, false), i));
        savePicture(out, name + "-bind.png", await page.evaluate((i) => window.dwarfSheet(i, true), i));
    }
}

async function dragon(browser, out) {
    const page = await openFigures(browser);
    savePicture(out, "dragon.png", await page.evaluate(() => window.dragonSheet(false)));
    savePicture(out, "dragon-flying.png", await page.evaluate(() => window.dragonSheet(true)));
}

async function outlines(browser, out) {
    const page = await openFigures(browser);
    const { real, large, key } = await page.evaluate(() => window.outlines(20));
    savePicture(out, "outlines.png", large);
    savePicture(out, "outlines-real-size.png", real);
    saveJson(out, "outlines.json", key);
}

/* ---- the game --------------------------------------------------------------------------------------- */

const screenshot = async (page, out, name) => {
    await page.screenshot({ path: join(out, name), animations: "disabled" });
    console.log(join(out, name));
};

async function game(browser, out) {
    await eachStill(browser, async (page, device, theme) => {
        const name = `game-${device}-${theme}`;
        await screenshot(page, out, name + ".png");
        const { real, large } = await page.evaluate(() => window.look.turns(window.wyrmBoard));
        savePicture(out, name + "-turns.png", large);
        savePicture(out, name + "-turns-real-size.png", real);
    });
}

const lumaOf = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** The hue of a colour in degrees, or null for one that is nearly grey. */
function hueOf([r, g, b]) {
    const most = Math.max(r, g, b);
    const range = most - Math.min(r, g, b);
    if (range < GREYISH) return null;
    const sixth = most === r ? (g - b) / range : most === g ? 2 + (b - r) / range : 4 + (r - g) / range;
    return (sixth * 60 + 360) % 360;
}
/** How far apart two colours are in luma and in hue, and how clearly: 1 or more is clear. */
function difference(a, b) {
    const luma = Math.abs(lumaOf(a) - lumaOf(b));
    const hues = [hueOf(a), hueOf(b)];
    const turn = hues.includes(null) ? 0 : Math.abs(hues[0] - hues[1]);
    const hue = Math.min(turn, 360 - turn);
    return { luma: Math.round(luma), hue: Math.round(hue), clear: Math.max(luma / CLEAR_STATES.luma, hue / CLEAR_STATES.hue) };
}

async function hexes(browser, out) {
    const all = {};
    await eachStill(browser, async (page, device, theme) => {
        await page.evaluate(() => window.look.showHexStates(window.wyrmBoard));
        await screenshot(page, out, `hexes-${device}-${theme}.png`);
        const colours = await page.evaluate(() => window.look.hexColours(window.wyrmBoard));
        const states = Object.keys(colours);
        // of every two states, the hex on which they are most alike
        const pairs = states.flatMap((a, i) => states.slice(i + 1).map((b) => [a, b]));
        const worst = pairs
            .filter(([a, b]) => a.split(",")[0] !== b.split(",")[0])
            .map(([a, b]) => {
                const onHexes = Object.keys(colours[a]).map((hex) => ({ hex, ...difference(colours[a][hex].edge, colours[b][hex].edge) }));
                return { states: `${a} / ${b}`, ...onHexes.reduce((least, d) => (d.clear < least.clear ? d : least)) };
            });
        const lumas = Object.fromEntries(states.map((s) => [s, Object.values(colours[s]).map((c) => [lumaOf(c.edge), lumaOf(c.whole)])]));
        const mean = (list) => +(list.reduce((sum, x) => sum + x, 0) / list.length).toFixed(1);
        all[`${device} ${theme}`] = { worst, luma: Object.fromEntries(states.map((s) => [s, { edge: mean(lumas[s].map(([edge]) => edge)), whole: mean(lumas[s].map(([, whole]) => whole)) }])) };
    });
    for (const [screen, { worst, luma }] of Object.entries(all)) {
        console.log(`hexes, ${screen}: luma along the edge ${Object.entries(luma).map(([state, l]) => `${state} ${l.edge}`).join(", ")}`);
        if (worst.some(({ clear }) => clear < 1)) process.exitCode = 1;
        for (const { states, hex, luma, hue, clear } of worst) console.log(`  ${states}: at least ${luma} of luma or ${hue} degrees of hue apart (hex ${hex})${clear < 1 ? ", UNCLEAR" : ""}`);
    }
    saveJson(out, "hexes.json", all);
}

/** How a game can stand (see board/tide.js): who is winning, early and late. */
const TIDES = [-1, -0.4, 0, 0.4, 1];
const PROGRESSES = [0.2, 0.9];
/** How far the game has come in the pictures of the storm. */
const STORMS = [0.2, 0.6, 1];

async function world(browser, out) {
    await eachStill(browser, async (page, device, theme) => {
        for (const progress of PROGRESSES)
            for (const tide of TIDES) {
                await page.evaluate(([tide, progress]) => window.look.world(window.wyrmBoard, tide, progress), [tide, progress]);
                await screenshot(page, out, `world-${device}-${theme}-progress${progress}-tide${tide}.png`);
            }
        for (const progress of STORMS)
            for (const flash of [0, 1]) {
                await page.evaluate(([progress, flash]) => window.look.world(window.wyrmBoard, 0, progress, flash), [progress, flash]);
                await screenshot(page, out, `storm-${device}-${theme}-progress${progress}${flash ? "-flash" : ""}.png`);
            }
    });
}

/** What the dragon has lost in the pictures of each area: the number of wounds to its armour, flight, fire and legs. */
const LOST = {
    armour: [[1, 0, 0, 0], [2, 0, 0, 0], [3, 0, 0, 0], [4, 0, 0, 0]],
    flight: [[0, 1, 0, 0], [0, 2, 0, 0]],
    fire: [[0, 0, 1, 0], [0, 0, 2, 0]],
    move: [[0, 0, 0, 1], [0, 0, 0, 2], [0, 0, 0, 3]],
    all: [[4, 1, 1, 1], [4, 2, 2, 3]],
};
/** The wounds and the dwarves' health in the pictures of the game. */
const HURT_GAMES = { unhurt: [[0, 0, 0, 0], [5, 6, 4]], early: [[2, 0, 0, 0], [2, 2, 2]], middle: [[4, 0, 0, 1], [5, 2, 1]], late: [[4, 2, 1, 3], [1, 1, 1]] };

async function wounds(browser, out) {
    const page = await openFigures(browser);
    for (const [area, states] of Object.entries(LOST)) for (const state of states) savePicture(out, `dragon-${area}-${state.join("")}.png`, await page.evaluate((w) => window.woundedDragonSheet(w), state));
    // with both its wings lost it no longer flies, but for its leaving a valley it has won
    for (const state of LOST.flight) savePicture(out, `dragon-flying-${state.join("")}.png`, await page.evaluate((w) => window.woundedDragonSheet(w, true), state));
    for (const [i, name] of DWARVES.entries()) for (const hp of [3, 2, 1]) savePicture(out, `${name}-${hp}-left.png`, await page.evaluate(([i, hp]) => window.hurtDwarfSheet(i, hp), [i, hp]));
    const shares = {};
    await eachStill(browser, async (page, device, theme) => {
        shares[`${device} ${theme}`] = await woundShares(page, out, `${device} ${theme}`);
        for (const [name, [lost, health]] of Object.entries(HURT_GAMES)) {
            await stageScene(page, { side: DRAGON, hand: DRAGON_HAND, wounds: lost, health });
            await page.evaluate(() => window.look.settle(window.wyrmBoard));
            await screenshot(page, out, `game-${device}-${theme}-${name}.png`);
        }
    });
    saveJson(out, "wounds.json", shares);
}

/** Opens the lobby on `device` and calls `visit(page)`. */
async function inLobby(browser, device, visit) {
    const { url, close } = await serveWidget();
    try {
        const { context, page } = await openScene(browser, url, { device: DEVICES[device], lobby: true }, "lobby");
        await page.waitForTimeout(800);
        await visit(page);
        await context.close();
    } finally {
        close();
    }
}

async function lobby(browser, out) {
    for (const device of Object.keys(DEVICES)) await inLobby(browser, device, (page) => screenshot(page, out, `lobby-${device}.png`));
    await inLobby(browser, "desktop", async (page) => {
        const card = await page.evaluate(async () => {
            const reader = new FileReader();
            reader.readAsDataURL(await window.wyrmInviteCard());
            await new Promise((resolve) => (reader.onload = resolve));
            return reader.result;
        });
        savePicture(out, "invite.png", card);
    });
}

async function cards(browser, out) {
    await inLobby(browser, "desktop", async (page) => {
        // drawn now, as for the bake: the game shows the ones that the last bake left in flat/
        const art = await page.evaluate(async () => {
            const board = window.wyrmBoard;
            for await (const [kind, url] of board.drawArt(Object.keys(board.art), { card: 480, side: 720 })) board.art[kind] = url;
            return board.art;
        });
        for (const [kind, picture] of Object.entries(art)) savePicture(out, `card-${kind}.jpg`, picture);
        await saveArtSheet(page, join(out, "cards.png"));
        console.log(join(out, "cards.png"));
    });
}

/* ---- measuring --------------------------------------------------------------------------------------- */

const percent = (share) => (share * 100).toFixed(0) + "%";

async function measure(browser, out) {
    const figures = await (await openFigures(browser)).evaluate(() => window.measureFigures());
    const board = {};
    const luma = {};
    await eachStill(browser, async (page, device, theme) => {
        board[device] ??= await page.evaluate(() => window.look.frameCost(window.wyrmBoard));
        luma[`${device} ${theme}`] = await page.evaluate(() => window.look.luma(window.wyrmBoard));
    }, undefined, [...Object.keys(DEVICES), "laptop"]);

    for (const [name, d] of Object.entries(figures.dwarves))
        console.log(
            `${name}: ${d.heads.toFixed(1)} heads tall (chin at ${d.chin.toFixed(2)}, top at ${d.top.toFixed(2)}, headgear included), shoulders ${d.shoulders.toFixed(2)} of his height, ` +
                `head ${percent(d.headShare.withoutGear)} of the figure from the game's camera (${percent(d.headShare.withGear)} with what he carries), ` +
                `${d.triangles} triangles, ${d.draws} draws, ${d.skeletons} skeleton${d.skeletons === 1 ? "" : "s"}`,
        );
    console.log(`Dragon: ${figures.dragon.triangles} triangles, ${figures.dragon.draws} draws`);
    for (const [device, cost] of Object.entries(board)) console.log(`the board standing still, ${device}: ${cost.triangles} triangles, ${cost.draws} draws`);
    for (const [screen, all] of Object.entries(luma)) {
        const [device, theme] = screen.split(" ");
        // the dragon stays as dark as he is, also where that is less clear
        const needed = (name) => (name !== "Dragon" ? CLEAR_DIFFERENCE : device === "laptop" ? 0 : CLEAR_DRAGON[theme]);
        const parts = Object.entries(all).map(([name, l]) => `${name} ${l.figure} on ${l.ground} (${l.difference > 0 ? "+" : ""}${l.difference}${Math.abs(l.difference) < needed(name) ? ", UNCLEAR" : ""})`);
        console.log(`luma, ${screen}: ${parts.join(", ")}`);
    }
    saveJson(out, "measure.json", { ...figures, board, luma });
}

/* ---- where blows land -------------------------------------------------------------------------------- */

/** At a contact the gap, or how far the one is in the other, is at most this. */
const CLOSE = 0.04;
/** What a dying dwarf holds, or drops, is never in the dragon for longer than this many seconds at a time. */
const CROSSED = 0.05;
/** As he reloads, the Archer has time to take hold properly. */
const CLOSE_HOLD = 0.03;
/**
 * How far a contact is off. Weapons, shields and wings are so thin that nothing is ever deep in them, so
 * there it counts how far a blow has gone past where it touched; only jaws in a dwarf's body and hand in hand go by depth.
 */
const offBy = ({ kind, gap, deep, back }) => gap || (kind === "bite" || kind === "high five" ? deep : back);
const listOf = (text) => text?.split(",").map((part) => part.trim());

async function contacts(browser, out) {
    const page = await browser.newPage({ viewport: { width: 800, height: 520 } });
    page.on("pageerror", (e) => console.error("contacts: " + e.message));
    const file = await writePage(join(here, "look", "contacts-page.js"), join(looks, "contacts-page.html"));
    await page.goto(pathToFileURL(file).href + "?plain");
    await page.waitForFunction(() => window.contactsReady, null, { timeout: 240000 });

    const kinds = listOf(process.env.KINDS) || [];
    const wants = (kind) => !kinds.length || kinds.includes(kind);
    const options = { sides: (listOf(process.env.SIDES) || [0, 60, 120, 180, -120, -60]).map(Number), waits: (listOf(process.env.WAITS) || [0, 0.44, 1.56, 3.19]).map(Number), pictures: true };
    const found = await page.evaluate(([k, o]) => window.contacts(k, o), [kinds, options]);
    const line = (c) => (c.missed ? `${c.label}: never landed` : `${c.label}: ${c.gap ? "gap " + c.gap : `${c.deep} deep, free ${c.back} further back`}${offBy(c) > (c.kind === "reload" ? CLOSE_HOLD : CLOSE) ? "  OFF" : ""}`);
    for (const contact of found) console.log(line(contact));
    const dives = {};
    if (wants("dive"))
        for (const [i, name] of DWARVES.entries()) {
            dives[name] = await page.evaluate((i) => window.dive(i, true), i);
            console.log(`${name} dives: his lowest point is between ${dives[name].low} (${dives[name].lowAt} s) and ${dives[name].high} (${dives[name].highAt} s) above his base`);
        }
    const deaths = {};
    if (wants("death"))
        for (const [i, name] of DWARVES.entries())
            for (const how of ["bite", "fire"]) {
                const death = await page.evaluate(([i, how]) => window.death(i, how, true), [i, how]);
                deaths[`${name}, ${how}`] = death;
                for (const { name: thing, crossings } of death.things) {
                    // each frame it is in there counts whole
                    const times = crossings.map(({ from, to, deep }) => ({ from, deep, seconds: to - from + 1 / 60 }));
                    const isLong = times.some(({ seconds }) => seconds > CROSSED + 0.002);
                    if (isLong) process.exitCode = 1;
                    console.log(`${name} dies of the ${how}: his ${thing} is ${times.length ? "" : "never "}in the dragon${times.map(({ from, deep, seconds }) => `, for ${seconds.toFixed(2)} s from ${from} s after the blow, ${deep} deep`).join("")}${isLong ? "  OFF" : ""}`);
                }
            }
    const paces = {};
    if (wants("run"))
        for (const clip of ["Running_A", "Walking_A"]) {
            paces[clip] = await page.evaluate((clip) => window.pace(clip), clip);
            console.log(`${clip}: their feet pass over the ground at ${paces[clip].join(", ")}`);
        }
    await page.close();

    const cell = (text, pictures) => `<figure>${pictures.map((src) => `<img src="${src}">`).join("")}<figcaption>${text}</figcaption></figure>`;
    const cells = [...found.map((c) => cell(line(c), c.picture ? [c.picture] : [])), ...Object.entries(dives).map(([name, d]) => cell(`${name} dives`, d.pictures)), ...Object.entries(deaths).map(([name, d]) => cell(`${name}: dies`, d.pictures))];
    save(out, "contacts.html", `<!doctype html><meta charset="utf-8"><style>body{background:#222;color:#eee;font:15px sans-serif}figure{display:inline-block;margin:4px}</style>${cells.join("\n")}\n`);
    saveJson(out, "contacts.json", { contacts: found.map(({ picture, ...rest }) => rest), dives: Object.fromEntries(Object.entries(dives).map(([name, { pictures, ...rest }]) => [name, rest])), deaths: Object.fromEntries(Object.entries(deaths).map(([name, { things }]) => [name, things])), paces });
}

/* ---- the command line --------------------------------------------------------------------------------- */

const COMMANDS = { dwarves, dragon, outlines, contacts, game, hexes, world, wounds, cards, lobby, measure, screens, reach, taps, smoke };
const [first, ...rest] = process.argv.slice(2);
const ALONE = ["play", "counts", "compare"];
const known = [...Object.keys(COMMANDS), ...ALONE];
const wanted = ALONE.includes(first) ? [first] : process.argv.slice(2);
const unknown = wanted.filter((name) => !known.includes(name));
if (!wanted.length || unknown.length) throw new Error(`${unknown.length ? "no command " + unknown.join(", ") : "name a command"}; there are ${known.join(", ")}`);

const out = folderOf(process.env.OUT || (first === "compare" ? "compare" : "now"));
const base = process.env.BASE && folderOf(process.env.BASE);
mkdirSync(out, { recursive: true });
if (first === "compare") {
    if (rest.length !== 2) throw new Error("compare takes two folders");
    await compare(...rest.map(folderOf), out);
} else if (first === "counts") {
    const missing = rest.filter((part) => !COUNTS.includes(part));
    if (missing.length) throw new Error(`no part ${missing.join(", ")}; there are ${COUNTS.join(", ")}`);
    await counts(out, rest.length ? rest : COUNTS);
} else {
    const games = Number(rest[0]);
    if (first === "play" && !(games > 0)) throw new Error("play takes the number of games");
    const browser = await launchBrowser();
    try {
        if (first === "play") await play(browser, out, games);
        else for (const name of wanted) await COMMANDS[name](browser, out, base);
    } finally {
        await browser.close();
    }
}

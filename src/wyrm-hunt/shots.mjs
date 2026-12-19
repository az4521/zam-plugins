// Screenshots of the game in fixed situations, the same every run: the deal and the computer's
// choices use a seeded random generator, and each scene sets the hands and the pieces itself.
// Output goes to _artifacts/shots/.
//
//   node src/wyrm-hunt/shots.mjs              every scene
//   node src/wyrm-hunt/shots.mjs choice art   the named scenes
//   PROBE='<js>' node src/wyrm-hunt/shots.mjs choice   also prints what the expression returns in the page
//
// The widget must be built first (pnpm build:wyrm-hunt).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DESKTOP, DRAGON, DRAGON_HAND, DWARF_HAND, DWARVES, PHONE, cardIds, launch, openScene, root, serveWidget } from "./jig.mjs";

const out = join(root, "_artifacts", "shots");

/**
 * Each scene: the device, the side played, the hand, the pieces, and what to show:
 * "hand" (the cards), "card" (the picked card and its options), "page" (the whole screen)
 * or "art" (every baked card picture). `pick` picks that card; `hover` hovers its first option;
 * `pending` is an attack waiting for the player's answer, and `tapHit` blocks its first hit;
 * `hold` holds a finger on that card; `menu` opens the phone's three-dot menu; `rules` opens the rules; `tapCard` taps that card last, e.g. to show why it
 * cannot be played.
 */
const SCENES = {
    table: { device: DESKTOP, side: DRAGON, hand: DRAGON_HAND, show: "page" },
    "dragon-hand": { device: DESKTOP, side: DRAGON, hand: DRAGON_HAND, show: "hand" },
    "dwarf-hand": { device: DESKTOP, side: DWARVES, hand: DWARF_HAND, show: "hand" },
    choice: { device: DESKTOP, side: DRAGON, hand: DRAGON_HAND, pick: "bite 2/move 2", show: "card" },
    "choice-hover": { device: DESKTOP, side: DRAGON, hand: DRAGON_HAND, pick: "bite 2/move 2", hover: true, show: "card" },
    "dwarf-choice": { device: DESKTOP, side: DWARVES, hand: DWARF_HAND, pick: "strike 1/step 1", show: "card" },
    // The Warden's first wound fills the armour; pick where the second lands.
    wound: { device: { ...DESKTOP, deviceScaleFactor: 1 }, side: DWARVES, hand: ["strike 2"], wounds: [3, 0, 0, 0], pick: "strike 2", show: "page" },
    "phone-wound": { device: { ...PHONE, deviceScaleFactor: 1 }, side: DWARVES, hand: ["strike 2"], wounds: [3, 0, 0, 0], pick: "strike 2", show: "page" },
    // the dragon breathes fire on the Archer; the dwarves may block with a Shield card
    "phone-block": { device: PHONE, side: DWARVES, hand: DWARF_HAND, pending: { attacker: DRAGON, defender: DWARVES, k: "fire", by: [], hits: [{ target: 0, dmg: 2 }], alloc: [] }, tapHit: true, show: "page" },
    "phone-notice": { device: PHONE, side: DWARVES, hand: DWARF_HAND, pending: { attacker: DRAGON, defender: DWARVES, k: "fire", by: [], hits: [{ target: 0, dmg: 2 }], alloc: [] }, tapHit: true, tapCard: "rally 1", show: "page" },
    // at 2x, the software renderer captures a frame from before the notice appeared
    notice: { device: { ...DESKTOP, deviceScaleFactor: 1 }, side: DRAGON, hand: DRAGON_HAND, tapCard: "guard", show: "page" },
    // the dragon under the Netter's net, seen close
    netted: { device: DESKTOP, side: DRAGON, hand: DRAGON_HAND, netted: true, zoom: true, show: "page" },
    // three cards: the options of the rightmost one rise next to the deck
    "phone-right-choice": { device: PHONE, side: DRAGON, hand: ["fire 2", "flight", "bite 2/move 2"], pick: "bite 2/move 2", show: "page" },
    "phone-dwarf": { device: PHONE, side: DWARVES, hand: DWARF_HAND, show: "page" },
    "phone-menu": { device: PHONE, side: DRAGON, hand: DRAGON_HAND, menu: true, show: "page" },
    "phone-choice": { device: PHONE, side: DRAGON, hand: DRAGON_HAND, pick: "bite 2/move 2", show: "page" },
    start: { device: DESKTOP, side: DWARVES, fresh: true, show: "page" },
    "phone-start": { device: PHONE, side: DWARVES, fresh: true, show: "page" },
    rules: { device: DESKTOP, side: DRAGON, hand: DRAGON_HAND, rules: true, show: "page" },
    "phone-rules": { device: PHONE, side: DRAGON, hand: DRAGON_HAND, rules: true, show: "page" },
    lobby: { device: DESKTOP, lobby: true, show: "page" },
    "phone-lobby": { device: PHONE, lobby: true, show: "page" },
    // a finger held on a card opens its details
    "phone-hold": { device: PHONE, side: DRAGON, hand: DRAGON_HAND, hold: "bite 2/move 2", show: "page" },
    "phone-hold-dwarf": { device: PHONE, side: DWARVES, hand: DWARF_HAND, hold: "net/step 1", show: "page" },
    art: { device: DESKTOP, side: DRAGON, hand: DRAGON_HAND, show: "art" },
};

async function shoot(browser, name, scene) {
    const { context, page } = await openScene(browser, url, scene, name);

    if (scene.pick) {
        const spec = cardIds(scene.hand)[scene.hand.indexOf(scene.pick)];
        await page.click(`.hand .card[data-id="${spec}"]`);
        await page.waitForTimeout(600);
    }
    if (scene.menu) {
        await page.click(".tools .more");
        await page.waitForTimeout(300);
    }
    if (scene.tapHit) {
        await page.click(".hit");
        await page.waitForTimeout(600);
    }
    if (scene.rules) {
        await page.evaluate(() => document.querySelector('[title="Rules"]').click());
        await page.waitForTimeout(800);
    }
    if (scene.tapCard) {
        const spec = cardIds(scene.hand)[scene.hand.indexOf(scene.tapCard)];
        // a click event, since on the phone the card may be scrolled out of the wheel
        await page.$eval(`.hand .card[data-id="${spec}"]`, (el) => el.click());
        await page.waitForTimeout(500);
        // the notice fades after two seconds, sooner than a slow software render can capture it;
        // it is shown at rest
        await page.evaluate(() => document.querySelectorAll(".notice").forEach((el) => el.getAnimations().forEach((a) => a.cancel())));
    }
    if (scene.zoom) {
        // wheel in on the middle of the board, where the dragon stands
        const size = page.viewportSize();
        await page.mouse.move(size.width / 2, size.height * 0.42);
        for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -300);
        await page.waitForTimeout(1500);
    }
    if (scene.hold) {
        const spec = cardIds(scene.hand)[scene.hand.indexOf(scene.hold)];
        // a touch held still past the hold time, then lifted: the lift's click must not pick the card
        await page.$eval(`.hand .card[data-id="${spec}"]`, async (el) => {
            const r = el.getBoundingClientRect();
            const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerType: "touch", bubbles: true, isPrimary: true };
            el.dispatchEvent(new PointerEvent("pointerdown", at));
            await new Promise((done) => setTimeout(done, 600));
            el.dispatchEvent(new PointerEvent("pointerup", at));
            el.click();
        });
        await page.waitForTimeout(400);
    }
    if (scene.hover) {
        await page.hover(".card .choice");
        await page.waitForTimeout(400);
    }
    // the mouse rests off the cards unless a scene hovers something
    else await page.mouse.move(5, 5);

    if (process.env.PROBE) console.log(await page.evaluate(process.env.PROBE));
    const file = join(out, name + ".png");
    if (scene.show === "art") await saveArt(page, name);
    else await page.screenshot({ path: file, clip: await clipFor(page, scene.show) });
    console.log(file);
    await context.close();
}

/** The part of the screen a scene shows; undefined for the whole screen. */
async function clipFor(page, show) {
    if (show === "page") return undefined;
    return page.evaluate((show) => {
        const pad = 30;
        const boxes = show === "hand" ? [...document.querySelectorAll(".hand .card")] : [document.querySelector(".card.sel"), document.querySelector(".card.sel .choices")];
        const rects = boxes.filter(Boolean).map((e) => e.getBoundingClientRect());
        const x = Math.max(0, Math.min(...rects.map((r) => r.left)) - pad);
        const y = Math.max(0, Math.min(...rects.map((r) => r.top)) - pad);
        const right = Math.min(innerWidth, Math.max(...rects.map((r) => r.right)) + pad);
        const bottom = Math.min(innerHeight, Math.max(...rects.map((r) => r.bottom)) + pad);
        return { x, y, width: right - x, height: bottom - y };
    }, show);
}

/** Writes every baked card picture side by side on one sheet. */
async function saveArt(page, name) {
    const html = await page.evaluate(() => {
        const cells = Object.entries(window.wyrmBoard.art).map(([kind, src]) => `<figure><img src="${src}"><figcaption>${kind}</figcaption></figure>`);
        return `<body style="margin:0;background:#100f0f;color:#cecdc3;font:15px sans-serif;display:grid;grid-template-columns:repeat(4,320px);gap:8px;padding:8px">${cells.join("")}<style>figure{margin:0}img{width:320px;display:block}</style>`;
    });
    await page.setContent(html);
    await page.screenshot({ path: join(out, name + ".png"), fullPage: true });
}

mkdirSync(out, { recursive: true });
const wanted = process.argv.slice(2);
for (const name of wanted) if (!SCENES[name]) throw new Error("no scene " + name + "; scenes: " + Object.keys(SCENES).join(", "));
const { url, close } = await serveWidget();
const browser = await launch();
try {
    for (const name of wanted.length ? wanted : Object.keys(SCENES)) await shoot(browser, name, SCENES[name]);
} finally {
    await browser.close();
    close();
}

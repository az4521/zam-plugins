// Bakes the picture chat apps show for a match link: the same card the widget posts into a
// Matrix room with an invite (drawInviteCard in ui/invite.js), drawn by the built widget.
//
//   pnpm preview:wyrm-hunt
//
// The widget must be built first (pnpm build:wyrm-hunt). The picture goes to online/preview.jpg,
// which the online build serves. Bake it again after the card or the side pictures change.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { launchBrowser } from "../browser.mjs";
import { serveWidget } from "../jig.mjs";

const out = join(dirname(fileURLToPath(import.meta.url)), "preview.jpg");

const { url, close } = await serveWidget();
const browser = await launchBrowser();
try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    // ?perf exposes the board and the card drawing; ?board=3d draws the sides from the models
    await page.goto(url + "?perf&board=3d");
    await page.waitForFunction(() => window.wyrm?.ui.board3d?.cardArt("side0") && window.wyrm.ui.board3d.cardArt("side1"), null, { timeout: 180_000 });
    const dataUrl = await page.evaluate(async () => {
        // 1200 by 630, the size chat apps ask for
        const blob = await window.wyrmInviteCard(1.5);
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(blob);
        });
    });
    const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
    const jpg = await sharp(png).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
    writeFileSync(out, jpg);
    console.log(`preview.jpg: ${(jpg.length / 1024).toFixed(0)} KB`);
} finally {
    await browser.close();
    close();
}

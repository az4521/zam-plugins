// Starts the Chromium that every script here draws and measures with.
//
// By default it draws with a software renderer, which works on any machine and gives the same
// picture on all of them, but needs minutes where a graphics card needs seconds.
// WYRM_GPU=1 draws on the graphics card instead (on Windows, through Direct3D 11).
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const SOFTWARE = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const GRAPHICS_CARD = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"];

/** Whether the scripts draw on the graphics card. */
export const usesGraphicsCard = !!process.env.WYRM_GPU;

/** The newest Chromium that Playwright has installed (any revision works for these pages). */
function chromiumPath() {
    // Off Linux, let Playwright pick its own install for this version
    if (process.platform !== "linux") return undefined;
    // Playwright installs its browsers in PLAYWRIGHT_BROWSERS_PATH when that is set
    const base = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), ".cache", "ms-playwright");
    const dirs = readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    for (const d of dirs) {
        const exe = join(base, d, "chrome-linux64", "chrome");
        if (existsSync(exe)) return exe;
    }
    throw new Error("no Playwright Chromium in " + base);
}

/** Starts Chromium with the renderer the environment asks for, and with `args` on its command line. */
export function launchBrowser(args = []) {
    // the full browser: Playwright's default without a window, the headless shell, has no graphics card
    if (usesGraphicsCard) return chromium.launch({ channel: "chromium", args: [...GRAPHICS_CARD, ...args] });
    return chromium.launch({ executablePath: chromiumPath(), args: [...SOFTWARE, ...args] });
}

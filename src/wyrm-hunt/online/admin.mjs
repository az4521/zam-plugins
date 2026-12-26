// Changes the password for creating online matches, stored as the Worker secret CREATE_PASSWORD.
//
//   pnpm online:wyrm-hunt password        asks for a new password, without showing it
//   pnpm online:wyrm-hunt password off    lets anyone create matches
//
// Running matches and their rematches continue; the change applies to new matches.
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const config = join(dirname(fileURLToPath(import.meta.url)), "wrangler.jsonc");
const [command, value] = process.argv.slice(2);

if (command !== "password") {
    console.error("Usage: pnpm online:wyrm-hunt password [off]");
    process.exit(2);
}
const password = value === "off" ? "off" : await askHidden("New password: ");
if (!password) {
    console.error("No password given; nothing changed.");
    process.exit(1);
}
const result = spawnSync(
    "pnpm",
    ["exec", "wrangler", "secret", "put", "CREATE_PASSWORD", "-c", config],
    { input: password, stdio: ["pipe", "inherit", "inherit"] },
);
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(
    password === "off"
        ? "Anyone can now create matches."
        : "The password is changed.",
);

/** Reads one line from the terminal without echoing it. */
function askHidden(prompt) {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
        console.error(
            "Run this in a terminal, so the password can be typed without showing it.",
        );
        process.exit(1);
    }
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    return new Promise((resolve) => {
        let typed = "";
        const onData = (chunk) => {
            for (const char of chunk) {
                if (char === "\r" || char === "\n") {
                    stdin.setRawMode(false);
                    stdin.pause();
                    stdin.off("data", onData);
                    process.stdout.write("\n");
                    return resolve(typed);
                }
                // Ctrl+C
                if (char === "\u0003") {
                    process.stdout.write("\n");
                    process.exit(130);
                }
                if (char === "\u007f") typed = typed.slice(0, -1);
                else typed += char;
            }
        };
        stdin.on("data", onData);
    });
}

import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: ["src/plugin-i18n/*.test.ts", "src/*/src/**/*.{test,spec}.{js,ts}", "src/wyrm-hunt/**/*.test.js", "scripts/**/*.test.mjs", "src/teto-tts/*.test.mjs", "src/widget-shared/**/*.test.js", "src/apoplectic-avians/*.test.js", "src/project-board/*.test.js"],
        environment: "node",
    },
});

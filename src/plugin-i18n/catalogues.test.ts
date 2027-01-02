import { describe, expect, it } from "vitest";
import {
    LANGUAGES,
    type Message,
    type Messages,
    pluralLanguage,
    translator,
} from "./index";

/** Every plugin's catalogues, wherever they are kept. */
const SOURCES: Record<string, () => Promise<Record<string, unknown>>> = {
    "blue-pings": () => import("../../plugins/com.zam.blue-pings/main.js"),
    dice: () => import("../../plugins/com.zam.dice/main.js"),
    "project-board": () => import("../../plugins/com.zam.project-board/main.js"),
    "emoji-stealer": () => import("../../plugins/com.zam.emoji-stealer/main.js"),
    "member-presence": () =>
        import("../../plugins/org.zam.community.member-presence/main.js"),
    "profile-decorations": () =>
        import("../../plugins/org.zam.community.profile-decorations/main.js"),
    docspreview: () => import("../docspreview/src/strings.js"),
    dpdfnet: () => import("../dpdfnet/src/strings"),
    whisper: () => import("../whisper/src/strings"),
    "video-compressor": () => import("../video-compressor/src/strings"),
    "teto-tts": () => import("../teto-tts/strings.js"),
};

const forms = (m: Message) => (typeof m === "string" ? [m] : Object.values(m));
const names = (text: string) =>
    [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join();

describe.each(Object.keys(SOURCES))("%s", (plugin) => {
    it.each(LANGUAGES.filter((l) => l !== "en"))("%s", async (language) => {
        const { MESSAGES } = (await SOURCES[plugin]()) as {
            MESSAGES: Record<string, Messages>;
        };
        const { en, [language]: own } = MESSAGES;
        expect(Object.keys(own).sort()).toEqual(Object.keys(en).sort());
        const categories = new Intl.PluralRules(
            pluralLanguage(language),
        ).resolvedOptions().pluralCategories;
        for (const [key, message] of Object.entries(en)) {
            const mine = own[key];
            expect(typeof mine, key).toBe(typeof message);
            if (typeof mine !== "string")
                expect(Object.keys(mine), key).toEqual(
                    expect.arrayContaining(categories),
                );
            // "one" may leave the number out ("a minute ago")
            const wanted = names(forms(message).at(-1)!);
            const last = typeof mine === "string" ? mine : mine.other!;
            expect(names(last), key).toBe(wanted);
            for (const text of forms(mine)) {
                expect(text.trim(), key).not.toBe("");
                expect(text, key).not.toContain("\u2014");
            }
        }
    });
});

describe("translator", () => {
    const all = Object.fromEntries(
        LANGUAGES.map((l) => [l, { hi: `${l} {name}`, n: { other: "{count}" } }]),
    ) as any;
    all.ru.n = { one: "{count} a", few: "{count} b", many: "{count} c", other: "{count} d" };
    it("follows Zam's language, and falls back to English", () => {
        expect(translator(all, "pt")("hi", { name: "$&" })).toBe("pt $&");
        expect(translator(all, "de-AT")("hi", { name: "x" })).toBe("de x");
        expect(translator(all, "ko")("hi", { name: "x" })).toBe("en x");
        expect(translator(all, "")("hi", { name: "x" })).toBe("en x");
    });
    it("picks the plural form", () => {
        const t = translator(all, "ru");
        expect([1, 3, 5].map((count) => t("n", { count }))).toEqual([
            "1 a",
            "3 b",
            "5 c",
        ]);
    });
});

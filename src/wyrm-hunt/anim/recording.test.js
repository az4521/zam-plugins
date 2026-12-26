import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fallsHash, sourceHash } from "./source-hash.mjs";

const recordedSource = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")).source;

describe("clips.json", () => {
    it("was recorded from the clips as they are now (if not, run pnpm anim:wyrm-hunt record)", () => {
        expect(recordedSource("./clips.json")).toBe(sourceHash());
    });
});

describe("dwarf-falls.json", () => {
    it("was recorded from the ragdoll and the dwarves as they are now (if not, run pnpm anim:wyrm-hunt falls)", () => {
        expect(recordedSource("./dwarf-falls.json")).toBe(fallsHash());
    });
});

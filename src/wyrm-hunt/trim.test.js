import { describe, expect, it } from "vitest";
import { checkSources, dropDeadBranches, dropShaderFunctions, evaluate, trimBundle, trimChunks, trimShader } from "./trim.mjs";

const KNOWN = new Map([["USE_SHEEN", undefined], ["NUM_SPOT_LIGHTS", 0], ["PCF", 1]]);

describe("trimShader", () => {
    it("drops comments, indentation and empty lines, and keeps each line's text", () => {
        const source = "\n\t// a comment\n\tvec3 a = b; // why\n\n\t\t/* two\n\t\tlines */\n\t#define X( a ) a\n\tfloat c = a.x / 2.0;\n";
        expect(trimShader(source).text).toBe("\nvec3 a = b;\n#define X( a ) a\nfloat c = a.x / 2.0;\n");
    });

    it("says which comment stays open", () => {
        expect(trimShader("a; // see ")).toEqual({ text: "a; ", inside: "//" });
        expect(trimShader("a; // see\nb;").inside).toBe("");
    });

    it("keeps apart what a comment stood between", () => {
        expect(trimShader("int/* of */a;").text).toBe("int a;");
    });
});

describe("evaluate", () => {
    it.each([
        ["defined( USE_SHEEN )", false],
        ["! defined USE_SHEEN", true],
        ["NUM_SPOT_LIGHTS > 0", false],
        ["defined( USE_MAP )", null],
        ["defined( USE_MAP ) && NUM_SPOT_LIGHTS > 0", false],
        ["defined( USE_MAP ) || defined( PCF )", true],
        ["defined( USE_MAP ) || defined( USE_SHEEN )", null],
        ["( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )", false],
        ["( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHTS )", null],
        ["DEPTH_PACKING == 3200", null],
    ])("%s is %s", (condition, answer) => {
        expect(evaluate(condition, KNOWN)).toBe(answer);
    });

    it("refuses what it cannot read", () => {
        expect(() => evaluate("A + 1 > 2", KNOWN)).toThrow("cannot read");
    });
});

describe("dropDeadBranches", () => {
    const drop = (...lines) => dropDeadBranches(lines.join("\n"), KNOWN).split("\n");

    it("leaves out what is never compiled in, and leaves alone what may be", () => {
        expect(drop("a", "#ifdef USE_SHEEN", "b", "#else", "c", "#endif", "#ifdef USE_MAP", "d", "#endif")).toEqual(["a", "c", "#ifdef USE_MAP", "d", "#endif"]);
    });

    it("keeps the other branches of a chain in order", () => {
        expect(drop("#ifdef USE_SHEEN", "a", "#elif defined( USE_MAP )", "b", "#else", "c", "#endif")).toEqual(["#if defined( USE_MAP )", "b", "#else", "c", "#endif"]);
        expect(drop("#ifdef USE_MAP", "a", "#elif defined( PCF )", "b", "#else", "c", "#endif")).toEqual(["#ifdef USE_MAP", "a", "#else", "b", "#endif"]);
    });

    it("drops conditions around nothing, also inside each other", () => {
        expect(drop("a", "#ifdef USE_MAP", "#ifdef FOG", "#ifdef USE_SHEEN", "b", "#endif", "#endif", "#endif", "c")).toEqual(["a", "c"]);
    });

    it("drops what is nested in a dead branch, its #else too", () => {
        expect(drop("#ifdef USE_SHEEN", "#ifdef USE_MAP", "a", "#else", "b", "#endif", "#endif", "c")).toEqual(["c"]);
    });

    it("refuses a shader that defines what counts as never defined", () => {
        expect(() => drop("#define USE_SHEEN")).toThrow("update OFF");
        expect(drop("#ifdef USE_SHEEN", "#define USE_SHEEN 1", "#endif", "a")).toEqual(["a"]);
    });
});

describe("the pieces of shaders", () => {
    it("drops a function with all its braces", () => {
        expect(dropShaderFunctions("float a() {\nif ( x ) {\nreturn 1.0;\n}\nreturn 2.0;\n}\nfloat b() {\nreturn a2();\n}", ["a"])).toBe("float b() {\nreturn a2();\n}");
    });

    it("keeps what the game's shaders include, and an empty piece only where the game puts its own code", () => {
        const chunks = {
            main_frag: "#include <maps>\n#include <sheen>\n#include <normals>\nvoid main() {}",
            maps: "#ifdef USE_MAP\n\tmapped;\n#endif",
            sheen: "#ifdef USE_SHEEN\n\tshiny;\n#endif",
            normals: "#ifdef USE_SHEEN\n\tbent;\n#endif",
            points: "unused;",
            tonemapping_pars_fragment: "vec3 AgXToneMapping( vec3 color ) {\nreturn color;\n}",
        };
        expect(trimChunks(chunks, 'ShaderChunk.main_frag; shader.replace("#include <normals>", ""); "#include <tonemapping_pars_fragment>"')).toEqual({
            main_frag: "#include <maps>\n#include <normals>\nvoid main() {}",
            maps: "#ifdef USE_MAP\nmapped;\n#endif",
            normals: "",
            tonemapping_pars_fragment: "",
        });
    });
});

describe("checkSources", () => {
    it("stops when the game uses what is left out", () => {
        expect(() => checkSources({ "board/a.js": "material.normalMap = picture;" })).toThrow("board/a.js uses normalMap");
        expect(() => checkSources({ "board/a.js": "texture.anisotropy = 2; map.normal = 1;" })).not.toThrow();
    });
});

describe("trimBundle", () => {
    const bundle = (...parts) => `(() => {\n${parts.map(([file, code]) => `  // ${file}\n${code}`).join("\n")}\n})();\n`;
    const three = (path) => `../../node_modules/three/src/${path}`;
    const run = (code) => {
        const logged = [];
        new Function("log", code)((value) => logged.push(value));
        return logged;
    };

    it("drops the methods and functions of the libraries that nothing names, and those that only they use", () => {
        const code = bundle(
            [three("math/Vector.js"), "function helper() { return 1; }\nvar Vector = class { constructor() { this.x = 0; } used() { return 2; } unused() { return this.other() + helper(); } other() { return 3; } fromTools() {} };"],
            ["game.js", "function unusedToo() {}\nlog(new Vector().used());"],
        );
        const trimmed = trimBundle(code, ["fromTools"]);
        expect(trimmed).not.toMatch(/unused\(|other|helper/);
        // the game's own code is the minifier's business
        expect(trimmed).toMatch(/fromTools[^]*unusedToo/);
        expect(run(trimmed)).toEqual([2]);
    });

    it("keeps a setter that an object's key reaches, and a name in a string", () => {
        const code = bundle([three("a.js"), "var A = class { set size(v) { log(v); } take(values) { for (const key in values) this[key] = values[key]; } named() { log(3); } };"], ["game.js", 'new A().take({ size: 2 });\nnew A()["named"]();']);
        expect(run(trimBundle(code, []))).toEqual([2, 3]);
    });

    it("answers what is always no", () => {
        const code = bundle(
            [three("constants.js"), "var BackSide = 1;\nvar OddBlending = 9;"],
            [three("b.js"), "function draw(o) { if (o.isSprite === true || o.isLine) log(1); else if (o.isMesh) log(2); return o.blending === OddBlending ? 5 : o.blending !== BackSide ? 6 : 7; }"],
            ["game.js", "log(draw({ isMesh: true, blending: BackSide }));"],
        );
        const trimmed = trimBundle(code, []);
        // three.js knows a sprite and a line by these, and nothing here makes one
        expect(trimmed).not.toMatch(/isSprite|isLine|=== OddBlending/);
        expect(trimmed).toMatch(/!== BackSide/);
        expect(run(trimmed)).toEqual([2, 7]);
    });

    it("trims the shaders in templates and strings", () => {
        const code = bundle(["game.js", "const size = 3;\nlog(`\n    // paint\n    void main() {\n        gl_FragColor = vec4( ${size}.0 ); // red\n    }`);\nlog('a\\n  b');"]);
        expect(run(trimBundle(code, []))).toEqual(["\nvoid main() {\ngl_FragColor = vec4( 3.0 );\n}", "a\n  b"]);
    });
});

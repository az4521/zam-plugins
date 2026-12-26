// Leaves out of the widget's script what the game never uses of the libraries.
//
// esbuild already drops whatever nobody imports. But three.js is mostly one large renderer, which names every kind of
// light, material and texture there is, and its classes bring all their methods. So:
//
//   1. trimPlugin() has esbuild bundle three.js from its sources, with stand-ins for whole parts (STAND_INS) and with
//      shaders from which everything is gone that only the features in OFF would compile in.
//   2. trimBundle() goes over the finished bundle. It drops the questions whose answer is always no ("is this a
//      sprite?", where nothing makes sprites), the methods and functions that nothing names, and the comments and the
//      indentation of the shaders.
//
// The graphics card gets the same shaders as before. When the game begins to use something that is left out here, the
// build stops and says so (see checkSources), or a stand-in throws.

import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync, transformFromAstSync, traverse, types as t } from "@babel/core";
import * as THREE from "three";
import { packagePath } from "./attribution.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** Where esbuild finds the other files of three.js too. */
const threeFile = createRequire(import.meta.url).resolve("three/src/Three.js");

/* ---- what the game does without ---------------------------------------------------------------------- */

/** Properties of a material that no material here has: the shaders are without what they switch on. */
const OFF_PROPERTIES = `
alphaHash alphaMap alphaTest alphaToCoverage anisotropy anisotropyMap aoMap bumpMap clearcoat clearcoatMap clearcoatNormalMap
clearcoatRoughnessMap diffuseRoughness diffuseRoughnessMap dispersion displacementMap dithering emissiveMap gradientMap
iridescence iridescenceMap iridescenceThicknessMap lightMap matcap metalnessMap normalMap retroreflection retroreflectivity roughnessMap
sheen sheenColorMap sheenRoughnessMap specularColorMap specularIntensityMap specularMap thicknessMap transmission transmissionMap wireframe
`.trim().split(/\s+/);

/** The macros that stand for all this in the shaders. They are never defined, or 0. The only kind of shadow there is, is there wherever a shader asks for it. */
export const OFF = new Map([
    ...`
ALPHA_TO_COVERAGE DECODE_VIDEO_TEXTURE DECODE_VIDEO_TEXTURE_EMISSIVE DITHERING ENVMAP_TYPE_CUBE FOG_EXP2 IOR PHYSICAL SHADOWMAP_TYPE_BASIC
SHADOWMAP_TYPE_VSM USE_ALPHAHASH USE_ALPHAMAP USE_ALPHATEST USE_ANISOTROPY USE_ANISOTROPYMAP USE_AOMAP USE_BATCHING USE_BATCHING_COLOR
USE_BUMPMAP USE_CLEARCOAT USE_CLEARCOATMAP USE_CLEARCOAT_NORMALMAP USE_CLEARCOAT_ROUGHNESSMAP USE_CLIP_DISTANCE USE_DIFFUSE_ROUGHNESS
USE_DIFFUSE_ROUGHNESSMAP USE_DISPERSION USE_DISPLACEMENTMAP USE_EMISSIVEMAP USE_GRADIENTMAP USE_INSTANCING_MORPH USE_IRIDESCENCE
USE_IRIDESCENCEMAP USE_IRIDESCENCE_THICKNESSMAP USE_LIGHTMAP USE_LIGHT_PROBES USE_LOGARITHMIC_DEPTH_BUFFER USE_MATCAP USE_METALNESSMAP
USE_MORPHCOLORS USE_NORMALMAP USE_NORMALMAP_OBJECTSPACE USE_NORMALMAP_TANGENTSPACE USE_PACKED_NORMALMAP USE_POINTS_UV USE_RETROREFLECTION
USE_REVERSED_DEPTH_BUFFER USE_ROUGHNESSMAP USE_SHEEN USE_SHEEN_COLORMAP USE_SHEEN_ROUGHNESSMAP USE_SIZEATTENUATION USE_SPECULAR USE_SPECULARMAP
USE_SPECULAR_COLORMAP USE_SPECULAR_INTENSITYMAP USE_TANGENT USE_THICKNESSMAP USE_TRANSMISSION USE_TRANSMISSIONMAP USE_UV1 USE_UV2 USE_UV3
`.trim().split(/\s+/).map((name) => [name, undefined]),
    ...`
NUM_CLIPPING_PLANES NUM_LIGHT_PROBE_GRIDS NUM_POINT_LIGHT_SHADOWS NUM_RECT_AREA_LIGHTS NUM_SPOT_LIGHTS NUM_SPOT_LIGHT_COORDS NUM_SPOT_LIGHT_MAPS
NUM_SPOT_LIGHT_SHADOWS NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS NUM_SUN_LIGHTS NUM_SUN_LIGHT_SHADOWS UNION_CLIPPING_PLANES
`.trim().split(/\s+/).map((name) => [name, 0]),
    ["SHADOWMAP_TYPE_PCF", 1],
]);

/** The entries of three.js's ShaderLib that no material here has. */
const OFF_SHADERS = ["phong", "toon", "matcap", "points", "dashed", "normal", "sprite", "backgroundCube", "cube", "equirect", "distance", "shadow"];

/** Tones that nothing here asks for. A shader that does is not compiled. */
const OFF_TONES = ["Reinhard", "Cineon", "AgX", "Neutral", "Custom"].map((name) => name + "ToneMapping");

/* ---- shaders ---------------------------------------------------------------------------------------- */

/**
 * The shader `source` without comments, indentation and empty lines. Within a line everything stays as it is, because the
 * game finds pieces of three.js's shaders by their text (see patch() in board/light.js). `inside`
 * is the comment that it leaves open, "//" or "/*", or "".
 */
export function trimShader(source) {
    let text = "";
    let inside = "";
    for (let at = 0; at < source.length; ) {
        if (inside) {
            const end = source.indexOf(inside === "//" ? "\n" : "*/", at);
            if (end < 0) break;
            at = inside === "//" ? end : end + 2;
            // it keeps the words around it apart
            if (inside === "/*") text += " ";
            inside = "";
        } else {
            const start = source.slice(at).search(/\/[/*]/);
            if (start < 0) {
                text += source.slice(at);
                break;
            }
            text += source.slice(at, at + start);
            inside = source.slice(at + start, at + start + 2);
            at += start + 2;
        }
    }
    return { text: text.replace(/[ \t\r]*\n\s*/g, "\n"), inside };
}

/** What the condition of an `#if` comes to if all macros are as `known` says: true, false, or null if other macros count too. */
export function evaluate(condition, known) {
    const words = condition.match(/defined|\w+|&&|\|\||[<>=!]=|[<>!()]/g);
    if (words.join("") !== condition.replace(/\s/g, "")) throw new Error("cannot read the condition " + condition);
    let at = 0;
    const next = () => words[at++];
    const skip = (word) => {
        if (next() !== word) throw new Error("cannot read the condition " + condition);
    };
    const value = () => {
        const word = next();
        if (word === "!") {
            const of = value();
            return of === null ? null : !of;
        }
        if (word === "(") {
            const inner = either();
            skip(")");
            return inner;
        }
        if (word === "defined") {
            const isBare = words[at] !== "(";
            if (!isBare) skip("(");
            const name = next();
            if (!isBare) skip(")");
            return known.has(name) ? known.get(name) !== undefined : null;
        }
        if (/^\d+$/.test(word)) return Number(word);
        return known.has(word) ? (known.get(word) ?? 0) : null;
    };
    const compared = () => {
        const left = value();
        if (!/^([<>]=?|[!=]=)$/.test(words[at])) return left;
        const sign = next();
        const right = value();
        if (left === null || right === null) return null;
        return { "<": left < right, ">": left > right, "<=": left <= right, ">=": left >= right, "==": left === right, "!=": left !== right }[sign];
    };
    const both = () => {
        let all = compared();
        while (words[at] === "&&") {
            next();
            const right = compared();
            all = all === false || all === 0 || right === false || right === 0 ? false : all === null || right === null ? null : true;
        }
        return all;
    };
    const either = () => {
        let any = both();
        while (words[at] === "||") {
            next();
            const right = both();
            any = any || right ? true : any === null || right === null ? null : false;
        }
        return any;
    };
    const result = either();
    if (at !== words.length) throw new Error("cannot read the condition " + condition);
    return result === null ? null : !!result;
}

/** The shader `source` without the parts that are never compiled in when the macros are as `known` says. */
export function dropDeadBranches(source, known) {
    const lines = [];
    /** The #if's around the line: whether one is written, whether its last branch was a sure one, and whether the lines in it count. */
    const around = [];
    const isLive = () => around.every((block) => block.isLive);
    for (const line of source.split("\n")) {
        const [, directive, rest] = line.match(/^\s*#\s*(if|ifdef|ifndef|elif|else|endif|define|undef)\b(.*)/) ?? [];
        if (directive === "define" || directive === "undef") {
            if (isLive() && known.has(rest.trim().split(/\W/)[0])) throw new Error(`a shader defines ${rest.trim()}, which counts as never defined: update OFF in trim.mjs`);
        } else if (directive === "endif") {
            const { isWritten } = around.pop();
            if (isWritten && isLive()) lines.push(line);
            continue;
        } else if (directive) {
            const isFirst = directive.startsWith("if");
            if (isFirst) around.push({ isWritten: false, isSettled: false, isLive: true, hides: !isLive() });
            const block = around.at(-1);
            const condition = rest.replace(/\/\/.*/, "").trim();
            const answer = block.isSettled ? false : directive === "else" ? true : evaluate(directive === "ifdef" ? `defined(${condition})` : directive === "ifndef" ? `!defined(${condition})` : condition, known);
            block.isLive = answer !== false;
            if (answer) block.isSettled = true;
            if (!block.isLive || block.hides) continue;
            if (answer === null) lines.push(block.isWritten || isFirst ? line : "#if " + condition);
            else if (block.isWritten) lines.push("#else");
            if (answer === null) block.isWritten = true;
            continue;
        }
        if (isLive()) lines.push(line);
    }
    if (around.length) throw new Error("a shader has an #if without its #endif");
    let text = lines.join("\n");
    for (let before; before !== text; ) {
        before = text;
        text = text.replace(/^\s*#if.*\n(\s*#endif.*(\n|$))/gm, "").replace(/^\s*#else.*\n(?=\s*#endif)/gm, "");
    }
    return text;
}

/** The shader code `text`, trimmed, without the functions called `names`. */
export function dropShaderFunctions(text, names) {
    for (const name of names) {
        const start = text.search(new RegExp(`^\\w+ ${name}\\(`, "m"));
        if (start < 0) continue;
        let end = text.indexOf("{", start) + 1;
        for (let depth = 1; depth; end++) depth += { "{": 1, "}": -1 }[text[end]] ?? 0;
        text = text.slice(0, start) + text.slice(end).replace(/^\n/, "");
    }
    return text;
}

const INCLUDE = /^[ \t]*#include +<([\w\d./]+)>[ \t]*(?:\n|$)/gm;

/**
 * three.js's pieces of shaders, trimmed: those that a shader of the game can contain, by name. `others` is all other code
 * that may name one: a piece that it includes stays, even if it is empty now, since the game puts its own code there.
 */
export function trimChunks(chunks, others) {
    const trimmed = Object.fromEntries(Object.entries(chunks).map(([name, text]) => [name, trimShader(dropDeadBranches(text, OFF)).text.trim() + "\n"]));
    const named = new Set([...others.matchAll(/#include <(\w+)>|\bShaderChunk(?:\.|\[ ')(\w+)/g)].map(([, included, taken]) => included ?? taken));
    const isGone = (name) => !trimmed[name]?.trim() && !named.has(name);
    const kept = {};
    const keep = (name) => {
        if (name in kept || !(name in trimmed)) return;
        kept[name] = trimmed[name].replace(INCLUDE, (line, included) => (isGone(included) ? "" : line)).replace(/\n$/, "");
        for (const [, included] of trimmed[name].matchAll(INCLUDE)) if (!isGone(included)) keep(included);
    };
    for (const name of Object.keys(trimmed)) if (named.has(name)) keep(name);

    kept.tonemapping_pars_fragment = dropShaderFunctions(kept.tonemapping_pars_fragment, OFF_TONES);
    // and what nothing calls any more
    for (let isChanged = true; isChanged; ) {
        isChanged = false;
        const all = Object.values(kept).join("\n") + others;
        for (const [name, text] of Object.entries(kept)) {
            const uncalled = [...text.matchAll(/^\w+ (\w+)\([^;{]*\{/gm)].map(([, called]) => called).filter((called) => called !== "main" && all.split(new RegExp(`\\b${called}\\b`)).length === 2);
            kept[name] = dropShaderFunctions(text, uncalled);
            if (kept[name] !== text) isChanged = true;
        }
    }
    return kept;
}

/* ---- three.js without the parts that never run -------------------------------------------------------- */

const throws = (what) => `throw new Error("${what}: take its stand-in out of trim.mjs");`;

/** Files of the libraries that others of theirs ask for and the game does not need, and what takes their place. */
const STAND_INS = {
    "three/src/renderers/webxr/WebXRManager.js": `export class WebXRManager {
        enabled = false;
        isPresenting = false;
        addEventListener() {}
        removeEventListener() {}
        setAnimationLoop() {}
        getEnvironmentBlendMode() {}
        dispose() {}
    }`,
    "three/src/renderers/webgl/WebGLUniformsGroups.js": `export function WebGLUniformsGroups() { this.dispose = () => {}; this.update = this.bind = () => { ${throws("groups of uniforms")} }; }`,
    "three/src/renderers/webgl/WebGLOutput.js": `export function WebGLOutput() { ${throws("a renderer with an output buffer")} }`,
    // the only environment is a finished one (see lightFigures in board/light.js), and a background is a flat picture
    "three/src/renderers/webgl/WebGLEnvironments.js": `import { EquirectangularReflectionMapping } from "../../constants.js";
    export function WebGLEnvironments() {
        this.get = (texture, usePMREM) => {
            if (!texture) return null;
            if (texture.isTexture && (usePMREM ? !texture.isPMREMTexture : texture.mapping >= EquirectangularReflectionMapping)) ${throws("an environment that is not made by a PMREMGenerator")}
            return texture;
        };
        this.dispose = () => {};
    }`,
    "three/src/lights/PointLightShadow.js": `export class PointLightShadow { get autoUpdate() { ${throws("the shadow of a point light")} } dispose() {} }`,
    "three/src/math/interpolants/CubicInterpolant.js": `export class CubicInterpolant { constructor() { ${throws("smooth interpolation")} } }`,
    "three/src/math/interpolants/BezierInterpolant.js": `export class BezierInterpolant { constructor() { ${throws("Bezier interpolation")} } }`,
    // three-mesh-bvh changes its prototype
    "three/src/objects/BatchedMesh.js": `export class BatchedMesh { constructor() { ${throws("a BatchedMesh")} } }`,
    "three/src/math/FrustumArray.js": `export class FrustumArray {}`,
    "three/src/renderers/shaders/ShaderLib/vsm.glsl.js": `export const vertex = "", fragment = "";`,
    // its raycast() for everything but meshes with a tree also names Line and Points
    "three-mesh-bvh/src/utils/ExtensionUtilities.js": `import { Mesh } from "three";
    const { raycast } = Mesh.prototype;
    export function acceleratedRaycast(raycaster, intersects) {
        const { boundsTree } = this.geometry;
        if (boundsTree) boundsTree.raycastObject3D(this, raycaster, intersects);
        else raycast.call(this, raycaster, intersects);
    }`,
    // the trees are asked for rays and for the nearest place, not for boxes and other trees
    "three-mesh-bvh/src/math/OrientedBox.js": `export class OrientedBox {}`,
    "three-mesh-bvh/src/math/ExtendedTriangle.js": `import { Triangle } from "three"; export class ExtendedTriangle extends Triangle {}`,
};

/** A pass that postprocessing makes but that never runs here: the bloom has a blur of its own (see BrightBlur in board/post.js), and the tones do not adapt. */
const IDLE_PASS = `class {
    enabled = true;
    fullscreenMaterial = {};
    resolution = { copy() {}, setPreferredSize() {} };
    texture = null;
    initialize() {}
    setSize() {}
    dispose() {}
    render() { ${throws("a pass of postprocessing")} }
}`;

/** The text of a library's file, such as "three/src/math/Color.js". */
const readLibrary = (path) => readFileSync(join(root, "node_modules", path), "utf8");

/**
 * Functions, methods and values in the libraries' files that the game does without, and their new body or value. It is null
 * for one that throws. A method that others of the same name stand in for silently has to be here: trimBundle() goes by names.
 */
const CHANGES = {
    // sigma, the blur of an environment, is 0
    "three/src/extras/PMREMGenerator.js": { _getBlurMaterial: null },
    "three/src/extras/TextureUtils.js": { getByteLength: null },
    "three/src/renderers/webgl/WebGLTextures.js": { uploadCubeTexture: null },
    "three/src/renderers/webgl/WebGLState.js": { reset: null, updateUBOMapping: null, uniformBlockBinding: null },
    // "black" and the like
    "three/src/math/Color.js": { _colorKeywords: "{}", "Color.setColorName": null },
    // copies: the game copies figures (see SkeletonUtils), which share their shapes, and MeshStandardMaterials
    "three/src/core/BufferGeometry.js": { "BufferGeometry.copy": null, "BufferGeometry.setFromPoints": null },
    "three/src/core/InterleavedBuffer.js": { "InterleavedBuffer.clone": null },
    "three/src/core/InterleavedBufferAttribute.js": { "InterleavedBufferAttribute.clone": null },
    "three/src/materials/MeshLambertMaterial.js": { "MeshLambertMaterial.copy": null },
    "three/src/materials/MeshBasicMaterial.js": { "MeshBasicMaterial.copy": null },
    "three/src/materials/MeshDepthMaterial.js": { "MeshDepthMaterial.copy": null },
    "three/src/scenes/Scene.js": { "Scene.copy": null },
    "three/src/objects/InstancedMesh.js": { "InstancedMesh.copy": null },
    "three/src/lights/LightShadow.js": { "LightShadow.copy": null },
    "three/src/cameras/PerspectiveCamera.js": { "PerspectiveCamera.copy": null },
    "three/src/cameras/OrthographicCamera.js": { "OrthographicCamera.copy": null },
    // the clips come ready (see anim/recording.js)
    "three/src/animation/KeyframeTrack.js": { "KeyframeTrack.optimize": null, "KeyframeTrack.trim": null },
    "three/src/animation/AnimationClip.js": { "AnimationClip.parse": null },
    // the board has no keys
    "three/examples/jsm/controls/OrbitControls.js": { "OrbitControls._handleKeyDown": null },
    "postprocessing/build/index.js": {
        ...Object.fromEntries(["KawaseBlurPass", "LuminancePass", "AdaptiveLuminancePass", "CopyPass", "MaskPass", "ClearMaskPass", "OverrideMaterialManager"].map((pass) => [pass, IDLE_PASS])),
        // how the effects mix with the picture: any other way fails when their shader is put together
        blendFunctions: "new Map([[BlendFunction.NORMAL, normal_default], [BlendFunction.SCREEN, screen_default], [BlendFunction.SRC, src_default]])",
        // no effect asks how far away things are
        "EffectComposer.createDepthTexture": null,
        "EffectComposer.blitDepthBuffer": null,
    },
    // no raycaster has `firstHitOnly`
    "three-mesh-bvh/src/core/MeshBVH.js": { "MeshBVH.raycastFirst": null },
};

/** The code of a library's file with CHANGES[path]. */
function changedSource(path) {
    const ast = parseSync(readLibrary(path), PARSING);
    const changes = CHANGES[path];
    const missing = new Set(Object.keys(changes));
    const put = (name, node, key) => {
        if (!missing.delete(name)) return;
        const code = changes[name] ?? `{ ${throws(name)} }`;
        const [first] = parseSync(key === "init" ? `(${code})` : `function changed() ${code}`, PARSING).program.body;
        node[key] = key === "init" ? first.expression : first.body;
    };
    t.traverseFast(ast, (node) => {
        if (t.isFunctionDeclaration(node)) put(node.id.name, node, "body");
        else if (t.isVariableDeclarator(node)) put(node.id.name, node, "init");
        const [name, body] = t.isClassDeclaration(node) ? [node.id.name, node.body.body] : t.isVariableDeclarator(node) && t.isClassExpression(node.init) ? [node.id.name, node.init.body.body] : ["", []];
        for (const method of body) if (t.isClassMethod(method, { kind: "method" })) put(`${name}.${method.key.name}`, method, "body");
    });
    if (missing.size) throw new Error(`a library has changed: update CHANGES in trim.mjs, which finds no ${[...missing]} in ${path}`);
    return generate(ast);
}

/** three.js's ShaderLib without the shaders in OFF_SHADERS. */
function shaderLibSource() {
    const ast = parseSync(readLibrary("three/src/renderers/shaders/ShaderLib.js"), PARSING);
    traverse(ast, {
        VariableDeclarator({ node }) {
            if (node.id.name === "ShaderLib") node.init.properties = node.init.properties.filter(({ key }) => !OFF_SHADERS.includes(key.name));
        },
    });
    return generate(ast);
}

const PARSING = { sourceType: "module", configFile: false, babelrc: false, parserOpts: { errorRecovery: false } };
const generate = (ast) => transformFromAstSync(ast, null, { configFile: false, babelrc: false, comments: true, compact: false }).code;

/** The text of the game's own scripts in `folder` that can be in the widget, by path. */
export function ownScripts(folder) {
    const isOwn = (path) => /\.jsx?$/.test(path) && !/\.test\.js$|^(?:look|design|models|sounds)[\\/]/.test(path);
    return Object.fromEntries(readdirSync(folder, { recursive: true }).filter(isOwn).sort().map((path) => [path, readFileSync(join(folder, path), "utf8")]));
}

/**
 * Stops the build when the game's own code (`files`: its text by path) names something that this file leaves out of
 * three.js without a trace. Whatever a stand-in replaces throws by itself.
 */
export function checkSources(files) {
    // `anisotropy` is a texture's too; a material's needs a MeshPhysicalMaterial
    const words = [...OFF_PROPERTIES.filter((name) => name !== "anisotropy"), "MeshPhysicalMaterial", "logarithmicDepthBuffer", "reversedDepthBuffer", "clippingPlanes", "envMap", "setMorphAt", "FogExp2", "SpotLight", "RectAreaLight", "SunLight", "LightProbe", "LightProbeGrid", "BasicShadowMap", "VSMShadowMap", "Data3DTexture", "VideoTexture", "morphAttributes\\.color", ...OFF_TONES, ...OFF.keys()];
    const word = new RegExp(`\\b(?:${words.join("|")})\\b`);
    for (const [path, text] of Object.entries(files)) {
        const [found] = text.match(word) ?? [];
        if (found) throw new Error(`${path} uses ${found}, which trim.mjs leaves out of three.js: take it off the lists there`);
    }
}

/** The esbuild plugin that bundles three.js from its sources, one copy for the game in `folder` and its libraries, without what the game does not need. */
export function trimPlugin(folder) {
    return {
        name: "trim",
        setup(b) {
            let sources;
            b.onStart(async () => {
                const files = ownScripts(folder);
                checkSources(files);
                const { ShaderChunk } = await import("three/src/renderers/shaders/ShaderChunk.js");
                const shaderLib = shaderLibSource();
                const others = [shaderLib, ...["three/src/extras/PMREMGenerator.js", "three/src/renderers/webgl/WebGLProgram.js", "postprocessing/build/index.js"].map(readLibrary), ...Object.values(files)].join("\n");
                sources = {
                    ...STAND_INS,
                    ...Object.fromEntries(Object.keys(CHANGES).map((path) => [path, changedSource(path)])),
                    "three/src/renderers/shaders/ShaderLib.js": shaderLib,
                    "three/src/renderers/shaders/ShaderChunk.js": `export const ShaderChunk = ${JSON.stringify(trimChunks(ShaderChunk, others), null, 1)};`,
                };
            });
            b.onResolve({ filter: /^three$/ }, () => ({ path: threeFile, sideEffects: false }));
            b.onLoad({ filter: /[\\/]node_modules[\\/](?:three|three-mesh-bvh|postprocessing)[\\/].*\.js$/ }, ({ path }) => {
                const contents = sources[packagePath(path)];
                return contents && { contents, resolveDir: dirname(path) };
            });
        },
    };
}

/* ---- the finished bundle ----------------------------------------------------------------------------- */

const isShader = (text) => /\bgl_(?:Position|FragColor)\b|\bvoid main|#include <|#ifn?def |\b(?:uniform|varying|attribute) (?:\w+ )?\w+ \w+|\bvec[234]\(|\bvec[234] \w+ =/.test(text);

/** Trims the shaders among the strings and templates of `ast`. */
function trimShaders(ast) {
    t.traverseFast(ast, (node) => {
        if (t.isStringLiteral(node) && node.value.includes("\n") && isShader(node.value)) {
            node.value = trimShader(node.value).text;
            delete node.extra;
        } else if (t.isTemplateLiteral(node) && isShader(node.quasis.map((piece) => piece.value.cooked).join("0"))) {
            for (const { value, tail } of node.quasis) {
                const { text, inside } = trimShader(value.cooked);
                // what is put into a comment stays, and would then stand in the open
                if (inside && !tail) throw new Error("a shader has a value inside a comment: " + value.cooked.slice(-80));
                value.cooked = text;
                value.raw = text.replace(/\\|`|\$\{/g, "\\$&");
            }
        }
    });
}

/** Whether leaving out `node` leaves out nothing that happens. */
function isIdle(node) {
    if (t.isMemberExpression(node)) return !node.computed && isIdle(node.object);
    if (t.isUnaryExpression(node, { operator: "!" })) return isIdle(node.argument);
    if (t.isBinaryExpression(node) || t.isLogicalExpression(node)) return isIdle(node.left) && isIdle(node.right);
    return t.isIdentifier(node) || t.isLiteral(node) || t.isThisExpression(node);
}

/** The properties by which three.js tells its classes apart, such as `isSprite`. */
const FLAGS = new Set(Object.keys(THREE).map((name) => "is" + name));

/** The statements of the bundle, with the file each comes from: esbuild names it in a comment before the first. */
function statementsByFile(ast) {
    const { body } = ast.program.body[0].expression.callee.body;
    let file = "";
    return body.map((node) => {
        for (const { value } of node.leadingComments ?? []) if (/^ \S+\.\w+$|^ [\w-]+:/.test(value)) file = value.trim();
        return { node, file };
    });
}

const isLibrary = (file) => /node_modules\/(?:three|postprocessing|three-mesh-bvh)\/(?!.*node_modules)/.test(file);

/** Whether what `parent` has as `key` is written to, deleted or called, not read. */
const isTarget = (parent, key) => (t.isAssignmentExpression(parent) && key === "left") || t.isUpdateExpression(parent) || t.isUnaryExpression(parent, { operator: "delete" }) || (t.isCallExpression(parent) && key === "callee") || (t.isMemberExpression(parent) && key === "object");

/** Calls `visit(node, parent, key)` for every node in `node`, and puts what it returns, if anything, in the node's place. */
function rewrite(node, visit) {
    for (const key of t.VISITOR_KEYS[node.type]) {
        const isList = Array.isArray(node[key]);
        const nodes = isList ? node[key] : [node[key]];
        for (const [i, child] of nodes.entries()) {
            if (!child) continue;
            rewrite(child, visit);
            const changed = visit(child, node, key);
            if (changed && isList) nodes[i] = changed;
            else if (changed) node[key] = changed;
        }
    }
}

/**
 * Answers "is this a ...?" where nothing in the bundle makes one, and "is it set to ...?" where nothing sets it to that. The
 * minifier then drops what hangs on the answer.
 */
function dropIdleQuestions(ast) {
    /** The names of all properties that something sets, and of three.js's constants that are more than compared with. */
    const [made, used] = [new Set(), new Set()];
    const constants = new Set();
    for (const { node, file } of statementsByFile(ast)) if (file.endsWith("/three/src/constants.js") && t.isVariableDeclaration(node)) for (const { id } of node.declarations) constants.add(id.name);
    rewrite(ast.program, (node, parent, key) => {
        if (t.isAssignmentExpression(node) && t.isMemberExpression(node.left)) made.add(node.left.property.name);
        else if (t.isObjectMember(node) || t.isClassMethod(node) || t.isClassProperty(node)) made.add(node.key.name);
        else if (t.isStringLiteral(node)) made.add(node.value);
        else if (t.isIdentifier(node) && constants.has(node.name)) {
            const isCompared = (t.isBinaryExpression(parent) && /^[!=]==?$/.test(parent.operator)) || (t.isSwitchCase(parent) && key === "test") || (t.isObjectProperty(parent) && parent.computed && key === "key");
            const isName = (t.isVariableDeclarator(parent) && key === "id") || (!parent.computed && (key === "property" || key === "key"));
            if (!isCompared && !isName) used.add(node.name);
        }
    });
    const isUnset = (node) => t.isIdentifier(node) && constants.has(node.name) && !used.has(node.name);
    rewrite(ast.program, (node, parent, key) => {
        if (t.isMemberExpression(node) && !node.computed && FLAGS.has(node.property.name) && !made.has(node.property.name) && !isTarget(parent, key)) return t.identifier("undefined");
        if (t.isBinaryExpression(node) && /^[!=]==$/.test(node.operator) && (isUnset(node.right) ? isIdle(node.left) : isUnset(node.left) && isIdle(node.right))) return t.booleanLiteral(node.operator === "!==");
    });
}

/** What JavaScript and the browser call by themselves. */
const CALLED_FROM_OUTSIDE = ["constructor", "toString", "valueOf", "handleEvent", "then", "next", "return", "throw"];

const isFunction = (node) => t.isFunctionExpression(node) || t.isArrowFunctionExpression(node);

/**
 * Drops the functions, classes and methods of the libraries that nothing uses, going by their names: whatever has the name of
 * something that is used stays. `names` are those that count as used from outside the bundle.
 */
function dropUnused(ast, names) {
    /** What can go, each with what it names: { name, isBinding, parent, used, bindings, list, node }. */
    const units = [];
    const { body } = ast.program.body[0].expression.callee.body;
    const everything = { isUsed: true, used: new Set(names), bindings: new Set() };
    const unitOf = (node, list, isLibrary, parent) => {
        const add = (name, isBinding) => {
            const unit = { name, isBinding, parent, list, node, used: new Set(), bindings: new Set(), isUsed: false };
            units.push(unit);
            return unit;
        };
        if (!isLibrary) return null;
        if (t.isClassMethod(node) && !node.computed && node.kind !== "constructor" && t.isIdentifier(node.key)) return add(node.key.name, false);
        if (t.isFunctionDeclaration(node)) return add(node.id.name, true);
        if (t.isVariableDeclaration(node) && node.declarations.length === 1) {
            const [{ id, init }] = node.declarations;
            // these packages say that loading them has no effect, so the value of a name that nobody uses is not missed
            if (t.isIdentifier(id) && (list === body || isFunction(init) || t.isClassExpression(init) || t.isIdentifier(init))) return add(id.name, true);
        }
        if (t.isExpressionStatement(node) && t.isAssignmentExpression(node.expression, { operator: "=" }) && t.isMemberExpression(node.expression.left) && !node.expression.left.computed) {
            const { left, right } = node.expression;
            // this.clear = function () {}
            if (t.isThisExpression(left.object) && isFunction(right)) return add(left.property.name, false);
            if (t.isMemberExpression(left.object) && left.object.property.name === "prototype" && t.isIdentifier(left.object.object)) {
                // _Vector3.prototype.isVector3 = true
                if (isIdle(right)) return add(left.object.object.name, true);
                // PropertyBinding.prototype.BindingType = {}
                return add(left.property.name, false);
            }
        }
        return null;
    };
    const walk = (node, unit, isLibrary) => {
        if (t.isIdentifier(node)) return void unit.bindings.add(node.name);
        if (t.isStringLiteral(node)) {
            if (/^[\w$.]+$/.test(node.value)) for (const word of node.value.split(".")) unit.used.add(word);
            return;
        }
        for (const key of t.VISITOR_KEYS[node.type]) {
            const child = node[key];
            if (!child) continue;
            const isName = (key === "property" || key === "key") && !node.computed;
            if (Array.isArray(child)) {
                for (const each of child) if (each) walk(each, unitOf(each, child, isLibrary, unit) ?? unit, isLibrary);
            } else if (!isName || t.isStringLiteral(child)) walk(child, unit, isLibrary);
            // a method is no use of its own name
            else if (!t.isClassMethod(node) && (unit.isBinding || unit.node?.expression?.left !== node)) unit.used.add(child.name);
        }
    };
    for (const { node, file } of statementsByFile(ast)) walk(node, unitOf(node, body, isLibrary(file), null) ?? everything, isLibrary(file));

    for (let isGrowing = true; isGrowing; ) {
        isGrowing = false;
        for (const unit of units) {
            if (unit.isUsed || (unit.parent && !unit.parent.isUsed) || !(unit.isBinding ? everything.bindings : everything.used).has(unit.name)) continue;
            isGrowing = unit.isUsed = true;
            for (const name of unit.used) everything.used.add(name);
            for (const name of unit.bindings) everything.bindings.add(name);
        }
    }
    const gone = units.filter((unit) => !unit.isUsed && (!unit.parent || unit.parent.isUsed));
    const lists = new Map();
    for (const { list, node } of gone) lists.set(list, (lists.get(list) ?? new Set()).add(node));
    for (const [list, nodes] of lists) {
        // the comment that says where the next statements come from
        for (const [i, node] of list.entries()) if (nodes.has(node) && node.leadingComments && list[i + 1]) (list[i + 1].leadingComments ??= []).unshift(...node.leadingComments);
        list.splice(0, list.length, ...list.filter((node) => !nodes.has(node)));
    }
}

/** The words in the scripts that measure and film the widget: they use the board's three.js from outside. */
export function toolNames(folder) {
    const isTool = (path) => /^(?:look|flat)[\\/].*\.m?js$|^anim[\\/]film-page\.js$|^[\w-]+\.mjs$/.test(path) && !/^trim\.mjs$|\.test\.js$/.test(path);
    const text = readdirSync(folder, { recursive: true }).filter(isTool).map((path) => readFileSync(join(folder, path), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "")).join("\n");
    return new Set(text.match(/[\w$]+/g));
}

/**
 * The bundle `code` without what the game never uses of its libraries. `names` are those that something outside of it uses.
 *
 * @param {string} code esbuild's output, before it is minified
 * @param {Iterable<string>} names
 */
export function trimBundle(code, names) {
    const ast = parseSync(code, { ...PARSING, sourceType: "script" });
    dropIdleQuestions(ast);
    dropUnused(ast, [...names, ...CALLED_FROM_OUTSIDE]);
    trimShaders(ast);
    return generate(ast);
}

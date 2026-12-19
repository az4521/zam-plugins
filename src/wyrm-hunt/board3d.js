// The 3D board of the Wyrm Hunt widget: a hex valley with a dragon and three
// dwarf miniatures. build.mjs bundles this file with three.js and the models
// into the widget as the global WyrmBoard3D.
//
// The widget owns the game. It calls update() with what to show, play() with
// the effects of each move, and hexAt() to turn a click into a hex.
//
// The parts live in board/: geometry.js (hex maths, bone rotations), models.js (model
// loading, materials, dwarf and dragon assembly), fire.js (flame texture and burst), and
// the Board methods by topic in card-art.js, dragon.js, dwarves.js and effects.js.

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Lensflare, LensflareElement } from "three/examples/jsm/objects/Lensflare.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshBVH, acceleratedRaycast } from "three-mesh-bvh";
import { Resolution } from "./board/resolution.js";
import { BlendFunction, BloomEffect, EffectComposer, EffectPass, RenderPass, FXAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from "postprocessing";
import { AREAS } from "./rules.js";
import { SQRT3, BOARD_RADIUS, VALLEY_RADIUS, DRAGON_SIDE, DWARVES_SIDE, hexCentre, hexDistance, hexRound, hexNoise, hexGeometry, AXIS_Y } from "./board/geometry.js";
import { loadModels, floatGeometry, DWARF_HEIGHT, DWARF_ATTACK, DWARF_IDLE } from "./board/models.js";
import { fireTexture, FireBurst } from "./board/fire.js";
import { cardArtMethods } from "./board/card-art.js";
import { dragonMethods, FLIGHT_TIME, glideTime } from "./board/dragon.js";
import { boltMesh, dwarfMethods } from "./board/dwarves.js";
import { effectMethods, sparkPoints } from "./board/effects.js";
import { FALL_TIME, GUARD_COVERED } from "./anim/dragon-clips.js";

// raycasts use a mesh's bounding-volume tree when it has one (the merged valley does)
THREE.Mesh.prototype.raycast = acceleratedRaycast;

/**
 * Three's soft shadows take five filtered samples per pixel from a disk that noise turns at
 * each pixel, with a square root, a sine and a cosine per sample. On a laptop's graphics chip
 * that was a third of the time the scene took to draw. Four filtered samples on a fixed square
 * give the valley's shadows equally soft edges, a few texels wide, without that arithmetic.
 */
function fourSampleShadows(chunk) {
    const disk = /vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;[\s\S]*?\) \* 0\.2;/;
    if (!disk.test(chunk)) throw new Error("three's shadow shader has changed: update fourSampleShadows");
    return chunk.replace(
        disk,
        `vec2 offset = 0.5 * shadowRadius / shadowMapSize;
				shadow = (
					texture( shadowMap, vec3( shadowCoord.xy - offset, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vec2( offset.x, - offset.y ), shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vec2( - offset.x, offset.y ), shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + offset, shadowCoord.z ) )
				) * 0.25;`,
    );
}
THREE.ShaderChunk.shadowmap_pars_fragment = fourSampleShadows(THREE.ShaderChunk.shadowmap_pars_fragment);

// ---- Board -------------------------------------------------------------------------------

// seconds from the start of the Netter's throw until the net settles on the dragon
const NET_FLIGHT = 0.5;
// the dwarves' attacks on the dragon, which wait for its answer before they play out
const DWARF_ATTACKS = new Set(["strike", "crossbow", "rally"]);
// how far two fingers may slide the view from the board's centre, in world units (a hex is about 1.7 across)
const PAN_LIMIT = 2.6;
// how far the picture shifts down, as a share of the screen's height, so the board clears the
// status and hunt timer at the top. A tall screen has more HUD above the board.
const PORTRAIT_SHIFT = 0.07;
const LANDSCAPE_SHIFT = 0.02;
// ms without wheel events that end a touchpad gesture
const WHEEL_GESTURE_GAP = 250;

/**
 * Whether a wheel event looks like a two-finger drag on a touchpad. A mouse wheel turns in
 * notches of about 100 pixels, straight up or down; a touchpad starts a drag in small steps,
 * and sideways too.
 */
function isTouchpadDrag(e) {
    return e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 50);
}

/**
 * Creates the board inside `stage` and resolves once the models are loaded.
 *
 * @param {HTMLElement} stage element to fill; the board adds a canvas and a label layer to it
 * @param {{dwarves: {name: string, letter: string, colour: string}[]}} options
 */
export async function create(stage, options) {
    const m = await loadModels();
    return new Board(stage, options, m);
}

class Board {
    constructor(stage, options, m) {
        this.stage = stage;
        this.options = options;
        this.lastFrame = performance.now();
        this.time = 0;
        this.view = null;
        this.dark = true;

        // antialiasing and tone mapping happen in the post-processing passes
        this.renderer = new THREE.WebGLRenderer({
            antialias: false,
            alpha: false,
            stencil: false,
            powerPreference: "high-performance",
        });
        this.resolution = new Resolution(window.devicePixelRatio);
        this.renderer.setPixelRatio(this.resolution.ratio);
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.canvas = this.renderer.domElement;
        this.canvas.className = "board3d";
        stage.appendChild(this.canvas);
        this.labels = document.createElement("div");
        this.labels.className = "board3d-labels";
        stage.appendChild(this.labels);

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 200);
        this.raycaster = new THREE.Raycaster();
        this.obstacles = [];
        this.addControls();
        this.addLights();
        this.addSky();
        this.addValley(m);
        this.addBoardHexes();
        this.addDragon(m);
        this.addDwarves(m);
        this.fire = new FireBurst(this.scene, fireTexture());
        this.bolts = [];
        this.pops = [];
        this.sparks = [];
        this.setTheme(true);
        // the lobby pictures now; the card pictures one per frame afterwards (see bakeCardArt)
        this.art = {};
        const shots = this.artShots(m);
        for (let i = 0; i < 2; i++) {
            const [kind, url] = shots.next().value;
            this.art[kind] = url;
        }
        this.bakeCardArt(shots);
        this.addPostprocessing();
        this.precompile();
        // only the valley casts sun shadows, and it never moves: draw the shadow map once.
        // The figures stand on their own contact shadows instead.
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = true;

        this.resize();
        this.loop = this.loop.bind(this);
        this.setActive(true);
    }

    /**
     * Runs or stops the render loop. The lobby covers the board, so it stops there: the
     * post-processing would otherwise cost a full frame behind every lobby animation.
     */
    setActive(active) {
        if (active === this.active) return;
        this.active = active;
        if (!active) {
            this.renderer.setAnimationLoop(null);
            return;
        }
        this.lastFrame = performance.now();
        this.renderer.setAnimationLoop(this.loop);
    }

    /** Bloom makes fire and eyes glow, and a vignette pulls the eye to the board. */
    addPostprocessing() {
        const composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType });
        composer.addPass(new RenderPass(this.scene, this.camera));
        // FXAA smooths edges at about a third of SMAA's cost on integrated graphics. It comes
        // first in the one pass that does all effects: a pass of its own would write and read
        // the whole screen once more, which cost a 120 Hz laptop screen a sixth of its frame.
        this.fxaa = new FXAAEffect();
        composer.addPass(
            new EffectPass(
                this.camera,
                this.fxaa,
                new BloomEffect({ intensity: 0.8, luminanceThreshold: 0.75, luminanceSmoothing: 0.25, mipmapBlur: true, levels: 5, resolutionScale: 0.5 }),
                new VignetteEffect({ offset: 0.32, darkness: 0.6 }),
                new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
            ),
        );
        this.composer = composer;
        this.useFxaa();
    }

    /**
     * Compiles the shaders of everything the board may show later, hidden things included (a
     * target ring, a see-through dwarf, the net, sparks, a bolt). Otherwise each would stall
     * the frame it first appears in while the GPU compiles its shader.
     */
    precompile() {
        // sparks and bolts get new materials each time; these copies are never disposed, so
        // their shaders stay compiled between one burst and the next
        const keepers = new THREE.Group();
        keepers.add(sparkPoints(1), sparkPoints(1, { dust: true }), boltMesh());
        keepers.visible = false;
        this.scene.add(keepers);
        // the scene renders into the composer's buffer, which picks the shader variants
        const target = this.renderer.getRenderTarget();
        this.renderer.setRenderTarget(this.composer.inputBuffer);
        const compiled = this.renderer.compileAsync(this.scene, this.camera);
        this.renderer.setRenderTarget(target);
        // A shader's first use asks the GPU for its inputs and waits for the answer, behind
        // everything the frame has drawn so far. Asked now, the wait delays no frame of play.
        compiled.then(() => {
            for (const program of this.renderer.info.programs) {
                program.getUniforms();
                program.getAttributes();
            }
        });
    }

    /** FXAA costs about a fifth of a frame; at 1.75 device pixels per CSS pixel and above the edges are fine enough without it. */
    useFxaa() {
        const blend = this.renderer.getPixelRatio() < 1.75 ? BlendFunction.SRC : BlendFunction.SKIP;
        // each change rebuilds the effects' shader
        if (this.fxaa.blendMode.blendFunction !== blend) this.fxaa.blendMode.blendFunction = blend;
    }

    addLights() {
        this.hemi = new THREE.HemisphereLight("#cfdcff", "#4a3b2a", 1.4);
        this.scene.add(this.hemi);
        // a low evening sun from behind the valley: long shadows, warm rims on the figures
        const sun = new THREE.DirectionalLight("#ffd29a", 3.0);
        sun.position.set(-7, 9, -9);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.camera.left = -10;
        sun.shadow.camera.right = 10;
        sun.shadow.camera.top = 10;
        sun.shadow.camera.bottom = -10;
        sun.shadow.camera.far = 40;
        sun.shadow.bias = -0.0006;
        sun.shadow.normalBias = 0.02;
        sun.shadow.radius = 3;
        this.sun = sun;
        this.scene.add(sun);
        const fill = new THREE.DirectionalLight("#9ec3ff", 0.9);
        fill.position.set(6, 7, 8);
        this.scene.add(fill);
        this.addLensflare(sun.position);
    }

    /** A lens flare where the sun sits in the sky; it shows when the camera looks towards it. */
    addLensflare(sunDir) {
        const glow = (inner, outer, size) => {
            const c = document.createElement("canvas");
            c.width = c.height = size;
            const g = c.getContext("2d");
            const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
            grad.addColorStop(0, inner);
            grad.addColorStop(0.25, outer);
            grad.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = grad;
            g.fillRect(0, 0, size, size);
            const tex = new THREE.CanvasTexture(c);
            tex.colorSpace = THREE.SRGBColorSpace;
            return tex;
        };
        const flare = new Lensflare();
        flare.addElement(new LensflareElement(glow("rgba(255,250,230,1)", "rgba(255,190,110,0.6)", 256), 420, 0, new THREE.Color("#ffd9a0")));
        const ring = glow("rgba(255,220,160,0.35)", "rgba(255,170,90,0.12)", 64);
        flare.addElement(new LensflareElement(ring, 60, 0.6));
        flare.addElement(new LensflareElement(ring, 90, 0.75));
        flare.addElement(new LensflareElement(ring, 140, 0.95));
        const holder = new THREE.Object3D();
        holder.position.copy(sunDir).setY(sunDir.y * 0.35).normalize().multiplyScalar(80);
        holder.add(flare);
        this.scene.add(holder);
    }

    /**
     * The same material with wind: vertices sway more the higher they sit above the tile,
     * so trunks stay put and crowns move. One shared copy per source material.
     */
    swayMaterial(material) {
        this.sways = this.sways || new Map();
        this.windTime = this.windTime || { value: 0 };
        let swaying = this.sways.get(material);
        if (swaying) return swaying;
        swaying = material.clone();
        const weathered = material.onBeforeCompile;
        const time = this.windTime;
        swaying.onBeforeCompile = (shader, renderer) => {
            weathered.call(material, shader, renderer);
            shader.uniforms.uWindTime = time;
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nuniform float uWindTime;\nattribute float aBase;")
                .replace(
                    "#include <begin_vertex>",
                    `#include <begin_vertex>
// the merged trees are in world units; aBase is the height of the tile under each tree
float wHeight = max(0.0, transformed.y - aBase - 0.12);
float wPhase = uWindTime * 1.6 + transformed.x * 0.9 + transformed.z * 0.7;
transformed.x += (sin(wPhase) + 0.4 * sin(wPhase * 2.3)) * 0.06 * wHeight * wHeight;
transformed.z += cos(wPhase * 0.8) * 0.04 * wHeight * wHeight;`,
                );
        };
        swaying.customProgramCacheKey = () => "sway";
        this.sways.set(material, swaying);
        return swaying;
    }

    /**
     * Queues one hexagon pack piece for the valley; tiles are pointy-topped, so they turn
     * 30 degrees. mergeValley() later bakes every queued piece into a few large meshes.
     */
    place(m, name, pos, { scale = 1, turn = 0 } = {}) {
        const piece = m.pieces[name];
        if (!piece) return;
        const obj = piece.clone();
        obj.position.copy(pos);
        obj.rotation.y = Math.PI / 6 + turn;
        obj.scale.setScalar(scale / 1.1547);
        const kind = name.startsWith("tree") ? "sway" : name.startsWith("hex_") ? "ground" : "rock";
        this.pieces.push({ obj, kind });
    }

    /**
     * Bakes the valley into one mesh per kind (ground, rocks and hills, swaying trees), so
     * the hundreds of pieces cost a handful of draw calls. Rocks and trees also get a
     * bounding-volume tree, which keeps the camera's obstacle checks cheap.
     */
    mergeValley() {
        const groups = { ground: [], rock: [], sway: [] };
        let material = null;
        for (const { obj, kind } of this.pieces) {
            obj.updateMatrixWorld(true);
            obj.traverse((o) => {
                if (!o.isMesh) return;
                material = material || o.material;
                const geo = floatGeometry(o.geometry).applyMatrix4(o.matrixWorld);
                // trees sway by their height above the tile they stand on
                if (kind === "sway") geo.setAttribute("aBase", new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(obj.position.y), 1));
                groups[kind].push(geo);
            });
        }
        this.pieces = [];
        for (const [kind, geos] of Object.entries(groups)) {
            if (!geos.length) continue;
            const geo = mergeGeometries(geos);
            const mesh = new THREE.Mesh(geo, kind === "sway" ? this.swayMaterial(material) : material);
            mesh.castShadow = kind !== "ground";
            mesh.receiveShadow = true;
            this.scene.add(mesh);
            if (kind === "ground") continue;
            geo.boundsTree = new MeshBVH(geo);
            this.obstacles.push(mesh);
        }
    }

    /** The grassy valley floor with rocks, trees and a ring of mountains around the board. */
    addValley(m) {
        this.pieces = [];
        // the pond sits well outside the 19 playable hexes, so it never reads as part of the board
        const pond = new Set(["5,-2", "5,-3", "4,-3", "6,-3"]);
        const rocks = [
            "rock_single_A",
            "rock_single_B",
            "rock_single_C",
            "rock_single_D",
            "rock_single_E",
        ];
        const trees = [
            "tree_single_A",
            "tree_single_B",
            "trees_B_small",
            "trees_A_medium",
        ];
        const hills = [
            "hills_A",
            "hills_A_trees",
            "hills_B_trees",
            "hills_C",
            "hills_C_trees",
        ];
        const mountains = [
            "mountain_A",
            "mountain_A_grass",
            "mountain_A_grass_trees",
            "mountain_B",
            "mountain_B_grass_trees",
            "mountain_C",
            "mountain_C_grass",
        ];
        const pick = (list, n) =>
            list[Math.floor(n * list.length) % list.length];
        for (let q = -VALLEY_RADIUS; q <= VALLEY_RADIUS; q++) {
            for (let r = -VALLEY_RADIUS; r <= VALLEY_RADIUS; r++) {
                const d = hexDistance(q, r);
                if (d > VALLEY_RADIUS) continue;
                const at = hexCentre(q, r);
                const n1 = hexNoise(q, r, 1);
                const n2 = hexNoise(q, r, 2);
                const turn = Math.floor(hexNoise(q, r, 3) * 6) * (Math.PI / 3);
                if (d <= BOARD_RADIUS) {
                    this.place(m, "hex_grass", at, { scale: 0.985 });
                    continue;
                }
                // the valley floor rises towards the mountains
                // the valley floor steps down just outside the board, then rises towards the mountains
                at.y = d === 3 ? -0.08 : (d - 3) * 0.12 + n1 * 0.05;
                if (pond.has(q + "," + r)) {
                    this.place(m, "hex_water", at, { turn });
                    continue;
                }
                this.place(m, "hex_grass", at, { turn });
                if (d === 3) {
                    if (n1 < 0.3)
                        this.place(m, pick(rocks, n2), at, {
                            scale: 1.6 + n2,
                            turn,
                        });
                    else if (n1 < 0.45)
                        this.place(m, pick(trees, n2), at, { turn });
                } else if (d === 4) {
                    if (n1 < 0.6)
                        this.place(m, pick(hills, n2), at, {
                            scale: 1.0 + n1 * 0.4,
                            turn,
                        });
                    else this.place(m, pick(trees, n2), at, { turn });
                } else {
                    this.place(m, pick(mountains, n2), at, {
                        scale: 1.1 + (d - 5) * 0.35 + n1 * 0.4,
                        turn,
                    });
                }
            }
        }
        this.mergeValley();
        this.addUnderground();
    }

    /**
     * Dark earth under the tiles, so the gaps between them show soil, not the sky. It reaches
     * just past the outermost ring, whose mountains hide its edge from the camera.
     */
    addUnderground() {
        const ground = new THREE.Mesh(
            new THREE.CircleGeometry((VALLEY_RADIUS + 1) * SQRT3, 48),
            new THREE.MeshBasicMaterial({ color: "#1f2414" }),
        );
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.15;
        this.scene.add(ground);
    }

    /** Dark edges around the playable hexes, and the highlight layer for targets and hover. */
    addBoardHexes() {
        const edge = new THREE.MeshBasicMaterial({
            color: "#1d2a12",
            transparent: true,
            opacity: 0.45,
            depthWrite: false,
        });
        const edgeGeo = hexGeometry(0.985, 0.93);
        const fillGeo = hexGeometry(0.9);
        this.tiles = new Map();
        for (let q = -BOARD_RADIUS; q <= BOARD_RADIUS; q++) {
            for (let r = -BOARD_RADIUS; r <= BOARD_RADIUS; r++) {
                if (hexDistance(q, r) > BOARD_RADIUS) continue;
                const at = hexCentre(q, r);
                const ring = new THREE.Mesh(edgeGeo, edge);
                ring.position.set(at.x, 0.012, at.z);
                ring.renderOrder = 1;
                const fill = new THREE.Mesh(
                    fillGeo,
                    new THREE.MeshBasicMaterial({
                        color: "#7fe0ff",
                        transparent: true,
                        opacity: 0,
                        depthWrite: false,
                    }),
                );
                fill.position.set(at.x, 0.016, at.z);
                fill.renderOrder = 2;
                fill.visible = false;
                this.scene.add(ring, fill);
                this.tiles.set(q + "," + r, { fill, q, r });
            }
        }
        this.addBoardBorder();
    }

    /** A raised stone rim around the playable hexes, so the board's edge is easy to see. */
    addBoardBorder() {
        const centres = [...this.tiles.values()].map((t) => hexCentre(t.q, t.r));
        const isBoard = (p) => centres.some((c) => c.distanceToSquared(p) < 0.01);
        const corner = (c, k) => new THREE.Vector3(c.x + Math.cos((k * Math.PI) / 3), 0, c.z + Math.sin((k * Math.PI) / 3));
        const pieces = [];
        for (const c of centres) {
            for (let k = 0; k < 6; k++) {
                const a = ((k + 0.5) * Math.PI) / 3;
                const across = new THREE.Vector3(c.x + SQRT3 * Math.cos(a), 0, c.z + SQRT3 * Math.sin(a));
                if (isBoard(across)) continue;
                const p0 = corner(c, k);
                const p1 = corner(c, k + 1);
                const len = p0.distanceTo(p1) + 0.07;
                const g = new THREE.BoxGeometry(len, 0.07, 0.07);
                g.rotateY(-Math.atan2(p1.z - p0.z, p1.x - p0.x));
                g.translate((p0.x + p1.x) / 2, 0.03, (p0.z + p1.z) / 2);
                pieces.push(g);
            }
        }
        const rim = new THREE.Mesh(mergeGeometries(pieces), new THREE.MeshStandardMaterial({ color: "#b59a6a", roughness: 0.85 }));
        rim.receiveShadow = true;
        this.scene.add(rim);
    }

    /** An invisible column that makes a figure easy to click. */
    pickProxy(radius, height) {
        const proxy = new THREE.Mesh(
            new THREE.CylinderGeometry(radius, radius, height, 12),
            new THREE.MeshBasicMaterial({ visible: false }),
        );
        proxy.position.y = height / 2;
        proxy.name = "pick";
        return proxy;
    }

    makeLabel(kind, info) {
        const el = document.createElement("div");
        el.className = "board3d-label " + kind;
        if (info) el.style.setProperty("--dwarf", info.colour);
        this.labels.appendChild(el);
        el.hidden = true;
        return el;
    }

    setTheme(dark) {
        this.dark = dark;
        const { top, horizon } = this.sky.material.uniforms;
        top.value.set(dark ? "#1b3152" : "#5b8fc9");
        horizon.value.set(dark ? "#4a6684" : "#c9d6dc");
        // the far valley fades into the sky at the horizon
        this.scene.fog = new THREE.Fog(horizon.value, 16, 34);
        this.fitFog();
        this.hemi.intensity = dark ? 1.3 : 1.8;
    }

    /**
     * A dome around the valley: blue overhead, paler at the horizon, fading to black below
     * it. It moves with the camera, so the camera never reaches its edge.
     */
    addSky() {
        const material = new THREE.ShaderMaterial({
            uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } },
            vertexShader: `
                varying vec3 vDirection;
                void main() {
                    vDirection = position;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: `
                uniform vec3 top;
                uniform vec3 horizon;
                varying vec3 vDirection;
                void main() {
                    float up = normalize(vDirection).y;
                    vec3 above = mix(horizon, top, pow(max(up, 0.0), 0.6));
                    gl_FragColor = vec4(mix(above, vec3(0.0), smoothstep(0.0, 0.3, -up)), 1.0);
                }`,
            side: THREE.BackSide,
            depthWrite: false,
            depthTest: false,
        });
        this.sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), material);
        this.sky.frustumCulled = false;
        // drawn first, behind everything
        this.sky.renderOrder = -1;
        this.sky.onBeforeRender = (renderer, scene, camera) => {
            this.sky.position.copy(camera.position);
            this.sky.updateMatrixWorld();
        };
        this.scene.add(this.sky);
    }

    /**
     * Right-drag (or one finger, or two fingers on a touchpad) turns the camera around the
     * board centre; the wheel (or a pinch) zooms. Two fingers on a touch screen also slide the
     * view across the board, within PAN_LIMIT of its centre, for action at the edge of a phone
     * screen. Left clicks and taps stay free for picking hexes.
     */
    addControls() {
        const c = new OrbitControls(this.camera, this.canvas);
        c.enablePan = true;
        c.screenSpacePanning = false; // slide along the ground, never into it
        c.enableDamping = true;
        c.dampingFactor = 0.3;
        c.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
        c.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
        c.minPolarAngle = 0.12;
        c.maxPolarAngle = 1.2;
        c.target.set(0, 0, 0);
        this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
        c.addEventListener("start", () => (this.cameraMoving = true));
        c.addEventListener("end", () => (this.cameraMoving = false));
        this.controls = c;
        this.addWheel();
    }

    /**
     * The browser reports a mouse wheel, a touchpad's two-finger drag and its pinch all as
     * wheel events. A two-finger drag turns the camera like a right-drag. A pinch zooms as far
     * as the fingers spread or close, at once. The wheel sets a zoom goal, and the camera
     * glides to it over a few frames, like smooth scrolling in a browser. A pinch on a touch
     * screen zooms through the orbit controls.
     */
    addWheel() {
        this.zoomGoal = null;
        // the events of one gesture come less than WHEEL_GESTURE_GAP ms apart; from its first
        // touchpad-like event on, the gesture turns the camera
        let lastWheel = -Infinity;
        let turning = false;
        // capture on the stage runs before the orbit controls' own wheel listener on the canvas
        this.stage.addEventListener(
            "wheel",
            (e) => {
                if (e.target !== this.canvas) return;
                e.preventDefault();
                e.stopPropagation();
                if (e.timeStamp - lastWheel > WHEEL_GESTURE_GAP) turning = false;
                lastWheel = e.timeStamp;
                // a pinch arrives with the Ctrl key set
                turning = !e.ctrlKey && (turning || isTouchpadDrag(e));
                if (turning) {
                    // the fingers scroll the page the opposite way they move; the board turns with them.
                    // The turn waits for the frame's update, as a right-drag's does: the public
                    // rotateLeft() updates at once, and several events in one frame would each
                    // apply the damping again, so the speed would follow the event rate.
                    const turn = (2 * Math.PI) / this.height;
                    this.controls._rotateLeft(-e.deltaX * turn);
                    this.controls._rotateUp(-e.deltaY * turn);
                    return;
                }
                const c = this.controls;
                const current = this.zoomGoal ?? this.camera.position.distanceTo(c.target);
                if (e.ctrlKey) {
                    // a pinch's delta is the change in scale in percent, negative while the
                    // fingers spread: the board grows or shrinks by that much
                    const scale = 1 - e.deltaY / 100;
                    this.zoomGoal = THREE.MathUtils.clamp(current / scale, c.minDistance, c.maxDistance);
                    this.stepZoom(Infinity);
                    return;
                }
                const pixels = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
                this.zoomGoal = THREE.MathUtils.clamp(current * Math.exp(pixels * 0.0012), c.minDistance, c.maxDistance);
            },
            { capture: true, passive: false },
        );
    }

    /** Moves the camera a share of the way to the zoom goal. Returns whether it moved. */
    stepZoom(dt) {
        if (this.zoomGoal === null) return false;
        const c = this.controls;
        const offset = this.camera.position.clone().sub(c.target);
        const distance = offset.length();
        const next = distance + (this.zoomGoal - distance) * (1 - Math.exp(-dt * 14));
        if (Math.abs(this.zoomGoal - next) < 0.002) this.zoomGoal = null;
        this.camera.position.copy(c.target).addScaledVector(offset.normalize(), next);
        return true;
    }

    /** Keeps the point the camera looks at within PAN_LIMIT of the board's centre. */
    limitPan() {
        const target = this.controls.target;
        const offset = Math.hypot(target.x, target.z);
        if (offset <= PAN_LIMIT && target.y === 0) return;
        const back = new THREE.Vector3(target.x, 0, target.z).multiplyScalar(Math.min(1, PAN_LIMIT / offset)).sub(target);
        target.add(back);
        this.camera.position.add(back);
    }

    /** Lifts the camera over any rock, tree or mountain between it and the board centre. */
    keepCameraClear() {
        const target = this.controls.target;
        const sph = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(target));
        const dir = new THREE.Vector3();
        let moved = false;
        for (let step = 0; step < 12 && sph.phi > this.controls.minPolarAngle; step++) {
            dir.setFromSpherical(sph).normalize();
            this.raycaster.set(target, dir);
            this.raycaster.far = sph.radius + 0.3;
            if (!this.raycaster.intersectObjects(this.obstacles, true).length) break;
            sph.phi = Math.max(this.controls.minPolarAngle, sph.phi - 0.06);
            moved = true;
        }
        this.raycaster.far = Infinity;
        if (!moved) return;
        this.camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(sph));
        this.camera.lookAt(target);
    }

    /** Lowers or raises the board's resolution with the frame rate (see board/resolution.js). */
    adjustResolution(ms) {
        // frames are judged at the resolution they were drawn at
        if (!this.nextRatio) this.nextRatio = this.resolution.sample(ms);
        // a change remakes the post-processing buffers, which holds up a frame: it waits
        // until the player stops turning or zooming the camera
        if (!this.nextRatio || this.cameraMoving || this.zoomGoal !== null) return;
        this.renderer.setPixelRatio(this.nextRatio);
        this.nextRatio = null;
        this.resize();
        this.useFxaa();
    }

    resize() {
        const w = this.stage.clientWidth;
        const h = this.stage.clientHeight;
        // kept for every frame and pointer move: reading the sizes there would make the
        // browser lay out the page each time the interface has changed
        this.width = w;
        this.height = h;
        // the canvas fills the stage
        this.rect = this.stage.getBoundingClientRect();
        if (!w || !h) return;
        this.renderer.setSize(w, h, false);
        if (this.composer) this.composer.setSize(w, h, false);
        this.canvas.style.width = w + "px";
        this.canvas.style.height = h + "px";
        const aspect = w / h;
        this.camera.aspect = aspect;
        // the camera turns around the middle hex's centre; the picture shifts instead
        const shift = aspect < 0.8 ? -PORTRAIT_SHIFT : -LANDSCAPE_SHIFT;
        this.camera.setViewOffset(w, h, 0, h * shift, w, h);
        this.camera.updateProjectionMatrix();
        // the first fit keeps the whole board in view; later the player's camera stays put
        const portrait = aspect < 0.8;
        const fitWidth = portrait ? 7.4 : 8.6;
        const fitHeight = 7.8;
        const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
        // a wide screen keeps the status and timer above the board and the hand below it, so it stands farther back
        const margin = portrait ? 1.2 : 1.44;
        const dist = Math.max(fitHeight / 2 / tan, fitWidth / 2 / (tan * aspect)) * margin;
        this.controls.minDistance = dist * 0.4;
        this.controls.maxDistance = dist * 1.35;
        if (this.fitted) return;
        this.fitted = true;
        // a tall screen looks at the board head on
        const tilt = THREE.MathUtils.degToRad(portrait ? 66 : 58);
        this.camera.position.set(0, Math.sin(tilt) * dist, Math.cos(tilt) * dist);
        this.camera.lookAt(this.controls.target);
        this.controls.update();
        this.fitFog();
    }

    /** Fog starts just past the board, wherever the camera is; a tall phone screen sits much farther back. */
    fitFog() {
        // the first resize can come before setTheme creates the fog
        if (!this.scene.fog) return;
        const d = this.camera.position.distanceTo(this.controls.target);
        this.scene.fog.near = d;
        this.scene.fog.far = d + 18;
    }

    /**
     * Shows a game state.
     *
     * @param {{dragon: {pos: number[], netted: boolean, left: number} | null,
     *          dwarves: {pos: number[] | null, hp: number, alive: boolean}[],
     *          targetHexes: number[][], targetDwarves: number[], pickedDwarves?: number[],
     *          reachHexes?: number[][], reachDwarves?: number[],
     *          threats?: {target: number, dmg: number, blocked: boolean}[],
     *          hover: number[] | null}} view
     *   pickedDwarves: dwarves already picked for the play (Rally); their hexes glow steadily
     *   instead of the pulsing ring that marks a dwarf you can pick
     *   reachHexes, reachDwarves: what a hovered card could reach, lit faintly and steadily
     *   threats: the hits of an attack waiting for an answer (target -1 is the dragon), shown
     *   over the figures they would land on
     */
    update(view) {
        const first = !this.view || view.snap;
        const picked = view.pickedDwarves || [];
        const reachDwarves = view.reachDwarves || [];
        const threats = view.threats || [];
        this.view = view;
        const D = this.dragon;
        D.figure.visible = !!view.dragon;
        if (view.dragon) {
            const to = hexCentre(view.dragon.pos[0], view.dragon.pos[1]);
            if (!D.pos || first) {
                this.dragonGrounded();
                D.figure.position.copy(to);
                D.states.send("reset");
            } else if (!D.pos.equals(to)) this.moveDragon(to, D.nextFly);
            D.nextFly = false;
            D.pos = to;
            D.hex = view.dragon.pos.slice();
            if (view.dragon.left <= 0 && !D.fall) D.fall = first ? FALL_TIME : 0.001;
            if (view.dragon.left > 0) D.fall = 0;
            this.fillLabel(D.label, { text: String(view.dragon.left), title: view.dragon.left + " wounds until the dragon falls", threats: threats.filter((t) => t.target === -1) });
        }
        setHidden(D.label, !view.dragon);

        view.dwarves.forEach((v, i) => {
            const d = this.dwarves[i];
            d.figure.visible = !!v.pos;
            // a dead dwarf lies without his name and health over him
            setHidden(d.label, !v.pos || !v.alive);
            this.showPreview(i, v.pos && v.preview);
            if (!v.pos) {
                d.pos = null;
                return;
            }
            const to = hexCentre(v.pos[0], v.pos[1]);
            this.setGhost(d, !!v.ghost);
            if (!d.pos || first || v.ghost) d.figure.position.copy(to);
            else if (!d.pos.equals(to)) {
                d.move = { from: d.figure.position.clone(), to, t: 0 };
                this.playDwarf(i, "Walking_A", { loop: true });
            }
            d.pos = to;
            const info = this.options.dwarves[i];
            this.fillLabel(d.label, { letter: info.letter, text: String(v.hp), title: info.name + ": " + v.hp + " health", threats: threats.filter((t) => t.target === i) });
            if (!v.alive && !d.dead) {
                d.dead = true;
                if (first) {
                    this.holdDeath(i);
                    this.lieDown(i, true);
                }
            }
            if (v.alive && d.dead) {
                d.dead = false;
                this.standUp(d);
                this.playDwarf(i, DWARF_IDLE[i], { loop: true });
            }
            const target = view.targetDwarves.includes(i) && !picked.includes(i);
            d.ring.visible = target || reachDwarves.includes(i);
            d.ringFaint = !target;
        });

        const lit = new Set(view.targetHexes.map((h) => h[0] + "," + h[1]));
        const reach = new Set((view.reachHexes || []).map((h) => h[0] + "," + h[1]));
        const pickedHexes = new Set(picked.map((i) => view.dwarves[i].pos).filter(Boolean).map((p) => p[0] + "," + p[1]));
        const hover = view.hover ? view.hover[0] + "," + view.hover[1] : null;
        for (const [key, tile] of this.tiles) {
            tile.target = lit.has(key);
            tile.reach = reach.has(key);
            tile.picked = pickedHexes.has(key);
            tile.hover = key === hover;
            tile.fill.visible = tile.target || tile.reach || tile.picked || tile.hover;
        }
    }

    /**
     * Writes a figure's label: the dwarf's letter, the health or wounds left, and a damage chip
     * per incoming hit (red, or struck through once blocked). The board updates on every hover,
     * so a label is only rewritten when its content changes: each rewrite restyles the page.
     */
    fillLabel(label, { letter, text, title, threats }) {
        const key = JSON.stringify([letter, text, title, threats]);
        if (label.dataset.key === key) return;
        label.dataset.key = key;
        label.replaceChildren();
        if (letter) {
            const name = document.createElement("b");
            name.textContent = letter;
            label.append(name);
        }
        const value = document.createElement("span");
        value.textContent = text;
        label.append(value);
        for (const h of threats) {
            const chip = document.createElement("span");
            chip.className = "threat" + (h.blocked ? " blocked" : "");
            chip.textContent = "-" + h.dmg;
            label.append(chip);
        }
        label.title = title;
    }

    /**
     * Animates the effects of a move. `winner` is the side that just won, if any. The
     * dragon's own move starts at once (see update); while the dragon is in the air, the
     * rest waits until it has landed, so it never bites, guards or takes a blow in flight.
     * `onStart` runs when the rest starts, so the move's sounds play with it.
     */
    play(fx, winner, reason, onStart) {
        const list = fx || [];
        const move = list.find((f) => f.t === "dragon");
        if (move) this.dragon.nextFly = !!move.fly;
        const start = () => {
            onStart();
            this.playEffects(list, winner, reason);
        };
        if (!this.dragonAfterLanding(start)) start();
    }

    /** Animates the effects of a move with the dragon on the ground (see play). */
    playEffects(list, winner, reason) {
        // A bite or fire plays out once its outcome is known. When the defender may still
        // block, the outcome arrives with their answer, so the dragon rears up (or draws its
        // breath) and waits.
        const attack = list.find((f) => f.t === "attack");
        const fire = list.find((f) => f.t === "fire");
        if (attack) this.pendingAttack = fire ? { ...attack, dir: fire.dir } : attack;
        const handled = new Set(fire ? [fire] : []);
        const pa = this.pendingAttack;
        const outcomes = pa ? list.filter((f) => (f.t === "hit" || f.t === "block") && pa.targets.includes(f.target)) : [];
        let delay = 0;
        if (pa && pa.k === "bite") {
            const target = pa.targets[0];
            const outcome = outcomes[0];
            if (outcome) {
                delay = this.resolveBite(target, outcome.t === "block", outcome.dmg);
                handled.add(outcome);
                this.pendingAttack = null;
            } else if (attack) this.dragonRear(target);
        } else if (pa && pa.k === "fire") {
            // fire with nobody in its line has nothing to wait for
            if (outcomes.length || !pa.targets.length) {
                delay = this.resolveFire(pa.dir, outcomes);
                for (const f of outcomes) handled.add(f);
                this.pendingAttack = null;
            } else if (attack) this.dragonInhale(pa.dir);
        } else if (pa && DWARF_ATTACKS.has(pa.k)) {
            // the dwarves strike or shoot once the dragon has answered: it guards, or takes wounds
            const guarded = list.some((f) => f.t === "block" && f.target === -1);
            if (guarded || list.some((f) => f.t === "wound")) {
                delay = this.dwarvesStrike(pa, !attack, guarded);
                this.pendingAttack = null;
            } else if (attack) this.dwarvesReady(pa);
        } else if (pa && list.some((f) => f.t === "hit" || f.t === "block" || f.t === "wound")) this.pendingAttack = null;
        let wounds = 0;
        for (const f of list) {
            if (handled.has(f)) continue;
            if (f.t === "dragon" || f.t === "attack") continue;
            else if (f.t === "net") {
                // the Netter throws once the dragon has landed, and the net settles on it
                // NET_FLIGHT seconds into the throw (see animateDragon)
                const wait = this.dragonLandsIn();
                this.dragon.netAt = this.time + wait + NET_FLIGHT;
                this.later(wait, () => {
                    this.faceDragon(2, true);
                    this.playDwarf(2, "Throw", { then: DWARF_IDLE[2] });
                });
            } else if (f.t === "hit")
                this.later(delay, () => {
                    this.knockBack(f.target);
                    this.playDwarf(f.target, "Hit_A", { then: DWARF_IDLE[f.target] });
                    this.popText(this.dwarves[f.target].figure, DWARF_HEIGHT + 0.3, "-" + f.dmg, "hurt");
                });
            else if (f.t === "dead")
                this.later(delay + 0.3, () => {
                    this.playDwarf(f.target, "Death_A", { hold: true });
                    this.lieDown(f.target);
                });
            else if (f.t === "block" && f.target >= 0)
                this.later(delay, () => {
                    this.blockDwarf(f.target);
                    this.popText(this.dwarves[f.target].figure, DWARF_HEIGHT + 0.3, "Blocked", "blocked");
                });
            else if (f.t === "block") {
                // the dragon's wings are closed (GUARD_COVERED into its guard) when the blow lands
                this.later(Math.max(0, delay - GUARD_COVERED), () => this.dragonGuard(this.attackerPosition(pa)));
                this.later(delay, () => this.popText(this.dragon.figure, 1.7, "Guarded", "blocked"));
            }
            else if (f.t === "wound") {
                // several wounds from one hit rise one after another
                const n = wounds++;
                this.later(delay + n * 0.18, () => {
                    this.dragonFlinch(1);
                    this.popText(this.dragon.figure, 1.7, "-1 " + AREAS[f.area].name, "hurt");
                });
            }
            else if (f.t === "free" || f.t === "fury") this.dragonRoar();
        }
        if (winner === DWARVES_SIDE) this.later(1.6, () => this.celebrate());
        if (winner === DRAGON_SIDE)
            // the dragon roars once its last attack has played out (a bite's throw, the fire's last flame)
            this.later(Math.max(1.0, delay + 0.5), () => {
                const roar = this.dragonRoar();
                // with every card spent, the hunt is over: the dragon leaves the valley once its roar dies away
                if (reason === "time") this.later(roar, () => this.dragonLeave());
            });
    }

    /** The dwarves of `attack` turn to the dragon and get ready while it decides whether to guard; the Archer takes aim. */
    dwarvesReady(attack) {
        for (const i of attack.by) {
            this.faceDragon(i, true);
            if (attack.k === "crossbow") this.playDwarf(i, "2H_Ranged_Aiming", { hold: true });
            else this.playDwarf(i, "2H_Melee_Idle", { loop: true });
        }
    }

    /**
     * The dwarves of `attack` strike, or the Archer shoots. `aimed` says they got ready while
     * the dragon decided, so the Archer shoots at once; `guarded` says the dragon guards. Returns
     * the seconds until the blow lands.
     */
    dwarvesStrike(attack, aimed, guarded) {
        for (const i of attack.by) {
            this.faceDragon(i, true);
            if (attack.k !== "crossbow") {
                this.playDwarf(i, DWARF_ATTACK[i], { then: DWARF_IDLE[i] });
                // he steps in to the dragon as he swings, so the blow reaches it
                this.lungeDwarf(i, 0.5, 0.45);
            } else if (aimed) {
                this.playDwarf(i, "2H_Ranged_Shoot", { then: DWARF_IDLE[i] });
                this.shootBolt(i, 0.1, guarded);
            } else {
                // the Archer raises the crossbow to aim before the shot
                this.playDwarf(i, "2H_Ranged_Aiming", { then: "2H_Ranged_Shoot" });
                this.shootBolt(i, 0.55, guarded);
            }
        }
        // a bolt flies for 0.3 s after it leaves the crossbow
        return attack.k === "crossbow" && !aimed ? 0.85 : 0.45;
    }

    /** Seconds until the dragon finishes the glide or flight it is on, 0 when it stands still. */
    dragonLandsIn() {
        const mv = this.dragon.move;
        if (!mv) return 0;
        const length = mv.fly ? FLIGHT_TIME : glideTime(mv.from.distanceTo(mv.to));
        return Math.max(0, 1 - mv.t) * length;
    }

    /** Where an attack on the dragon came from: the middle of the attacking dwarves. */
    attackerPosition(attack) {
        const by = attack && attack.by.length ? attack.by : this.dwarves.map((d, i) => i).filter((i) => !this.dwarves[i].dead);
        const at = new THREE.Vector3();
        for (const i of by) at.add(this.dwarves[i].figure.position);
        return at.divideScalar(Math.max(1, by.length));
    }

    /** Puts the figures back after an ending scene, before another game is shown. */
    resetEnding() {
        const D = this.dragon;
        if (D && D.exit) {
            D.figure.position.copy(D.exit.from);
            D.exit = null;
        }
        if (D) D.states.send("reset");
        for (const d of this.dwarves) {
            if (d.meet && d.pos) d.figure.position.copy(d.pos);
            d.meet = null;
            d.highFive = null;
            d.root.position.x = d.root.position.z = 0;
        }
    }

    later(seconds, fn) {
        setTimeout(fn, seconds * 1000);
    }

    /**
     * The board hex under a pointer, or null. A figure stands in front of the hexes behind
     * it, so the ground decides when it shows a target hex (a tall dragon would otherwise
     * hide the hexes behind it). A target dwarf still wins over the ground behind it.
     */
    hexAt(clientX, clientY) {
        const rect = this.rect;
        const ndc = new THREE.Vector2(
            ((clientX - rect.left) / rect.width) * 2 - 1,
            -((clientY - rect.top) / rect.height) * 2 + 1,
        );
        this.raycaster.setFromCamera(ndc, this.camera);
        const figures = [
            this.dragon.figure,
            ...this.dwarves.map((d) => d.figure),
        ].filter((f) => f.visible);
        const proxies = figures.map((f) => f.getObjectByName("pick"));
        const hit = this.raycaster.intersectObjects(proxies, false)[0];
        const figureHex = hit ? this.hexOf(hit.object.parent.position) : null;
        const ground = new THREE.Vector3();
        const groundHex = this.raycaster.ray.intersectPlane(new THREE.Plane(AXIS_Y, 0), ground) ? this.hexOf(ground) : null;
        if (!figureHex) return groundHex;
        const view = this.view;
        const targetDwarf = view && this.dwarves.some((d, i) => d.figure === hit.object.parent && view.targetDwarves.includes(i));
        const groundIsTarget = view && groundHex && view.targetHexes.some((h) => h[0] === groundHex[0] && h[1] === groundHex[1]);
        return groundIsTarget && !targetDwarf ? groundHex : figureHex;
    }

    /** The board hex at a point on the ground, or null off the board. */
    hexOf(point) {
        const q = point.x / 1.5;
        const r = point.z / SQRT3 - q / 2;
        const h = hexRound(q, r);
        return hexDistance(h[0], h[1]) <= BOARD_RADIUS ? h : null;
    }

    loop() {
        const now = performance.now();
        // card pictures bake between the first frames: only the frames after them show the board's own cost
        if (this.artDone) this.adjustResolution(now - this.lastFrame);
        const dt = Math.min((now - this.lastFrame) / 1000, 0.1);
        this.lastFrame = now;
        this.time += dt;
        if (!this.width) return;
        const zoomed = this.stepZoom(dt);
        if (this.controls.update(dt) || zoomed) {
            this.limitPan();
            this.keepCameraClear();
            this.fitFog();
        }
        this.animateDragon(dt);
        this.animateDwarves(dt);
        this.animateHexes();
        this.fire.tick(dt);
        this.animateBolts(dt);
        this.animateSparks(dt);
        if (this.windTime) this.windTime.value = this.time;
        this.composer.render(dt);
        this.placeLabels();
    }

    animateHexes() {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
        for (const tile of this.tiles.values()) {
            if (!tile.fill.visible) continue;
            // a picked dwarf's hex: a steady gold glow
            if (tile.picked) {
                tile.fill.material.color.set("#ffc94a");
                tile.fill.material.opacity = 0.55;
                continue;
            }
            const steady = !tile.target && !tile.hover && tile.reach;
            tile.fill.material.color.set(
                tile.target || steady ? (this.dark ? "#7fe0ff" : "#2a7fd0") : "#ffffff",
            );
            if (steady) tile.fill.material.opacity = 0.16;
            else tile.fill.material.opacity = tile.target ? 0.28 + 0.22 * pulse + (tile.hover ? 0.2 : 0) : 0.22;
        }
        for (const d of this.dwarves) {
            if (!d.ring.visible) continue;
            // a dwarf a hovered card could reach: a faint, still ring
            d.ring.material.opacity = d.ringFaint ? 0.35 : 0.55 + 0.45 * pulse;
            d.ring.scale.setScalar(d.ringFaint ? 1 : 1 + 0.06 * pulse);
        }
    }

    placeLabels() {
        const w = this.width;
        const h = this.height;
        const at = new THREE.Vector3();
        const base = new THREE.Vector3();
        // a label sits straight above its figure on screen: across from the figure's base, up
        // at `height`. Seen from above at an angle, the point `height` above the base drifts
        // outward from the screen's centre, the more the higher it is.
        const put = (label, figure, height) => {
            if (label.hidden) return;
            base.copy(figure.position).project(this.camera);
            at.copy(figure.position);
            at.y += height;
            at.project(this.camera);
            const transform = `translate(${(((base.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - at.y) / 2) * h).toFixed(1)}px) translate(-50%, -100%)`;
            // a still camera and figure leave the label where it is, and the page unstyled
            if (label.placedAt === transform) return;
            label.placedAt = transform;
            label.style.transform = transform;
        };
        put(this.dragon.label, this.dragon.figure, 2.3);
        for (const p of this.pops) put(p.el, p.figure, p.height);
        this.dwarves.forEach((d) =>
            put(d.label, d.figure, DWARF_HEIGHT + 0.25),
        );
        if (this.hint && this.hint.at) put(this.hint.el, { position: this.hint.at }, DWARF_HEIGHT + 0.75);
    }

    /**
     * Shows a bobbing arrow with a word over hex `at` (e.g. "Pick up" over a placed dwarf),
     * or hides it when `at` is null.
     */
    showHint(at, text) {
        if (!this.hint) {
            const el = document.createElement("div");
            el.className = "board-hint";
            el.hidden = true;
            this.labels.appendChild(el);
            this.hint = { el, at: null };
        }
        this.hint.at = at ? hexCentre(at[0], at[1]) : null;
        setHidden(this.hint.el, !at);
        if (at && this.hint.el.textContent !== text) this.hint.el.textContent = text;
    }
}

/** Shows or hides an element, touching the DOM only when that changes. */
function setHidden(el, hidden) {
    if (el.hidden !== hidden) el.hidden = hidden;
}

// The Board methods are split by topic into the board/ modules and copied onto the class.
Object.assign(Board.prototype, cardArtMethods, dragonMethods, dwarfMethods, effectMethods);

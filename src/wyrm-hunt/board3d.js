// The 3D board of the Wyrm Hunt widget: a hex valley with a dragon and three
// dwarf miniatures. build.mjs bundles this file with three.js and the models
// into the widget as the global WyrmBoard3D.
//
// The widget owns the game. It calls play() with the effects of each move, update() with what
// to show after it, and hexAt() to turn a click into a hex. When the figures play what is up to
// the scene director (ui/scenes.js), which the flat board shares.
//
// The parts live in board/: geometry.js (hex maths, bone rotations), layout.js (fitting the board
// to the screen), models.js (model loading, materials, dwarf and dragon assembly), crew.js and
// bases.js (which draw the figures in few draws), fire.js (the jet of fire), palette.js (the
// shared colours), and the Board methods by topic in camera.js,
// light.js, post.js (the effects over the whole picture), valley.js (painted by valley-material.js), weather.js, hexes.js, play.js, card-art.js, dragon.js, dwarves.js (with
// wounds.js, how the hurt ones look) and effects.js.

import * as THREE from "three";
import { acceleratedRaycast } from "three-mesh-bvh";
import { Resolution, firstRatio } from "./board/resolution.js";
import { Pacer, figureStep, idle } from "./board/pacing.js";
import { Bases } from "./board/bases.js";
import { hexCentre } from "./board/geometry.js";
import { loadModels, DWARF_HEIGHT } from "./board/models.js";
import { FireJet } from "./board/fire.js";
import { cameraMethods } from "./board/camera.js";
import { cardArtMethods } from "./board/card-art.js";
import { dragonMethods } from "./board/dragon.js";
import { dwarfMethods } from "./board/dwarves.js";
import { effectMethods } from "./board/effects.js";
import { AIMED_AT, hexMethods, targetRing } from "./board/hexes.js";
import { fillLabel, makeLabel, noteNeighbours, pickedPlaces, setHidden, tagHeightOn, tagTransform } from "./board/labels.js";
import { lightMethods } from "./board/light.js";
import { playMethods } from "./board/play.js";
import { postMethods } from "./board/post.js";
import { markStart } from "./board/start-marks.js";
import { OVER_HEX, TapAnswer } from "./board/tap-answer.js";
import { valleyMethods } from "./board/valley.js";
import { weatherMethods } from "./board/weather.js";
import { storeGet, storeSet } from "./ui/dom.js";
import { DRAGON, createScenes } from "./ui/scenes.js";

// raycasts use a mesh's bounding-volume tree when it has one (the ground and the cliffs do)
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

// scratch points for placing labels, which happens every frame
const LABEL_BASE = new THREE.Vector3();
const LABEL_AT = new THREE.Vector3();
/** How high over their hexes the tags of the figures are held, in units. */
const DRAGON_TAG_HEIGHT = 2.3;
const DWARF_TAG_HEIGHT = DWARF_HEIGHT + 0.25;
/** The way over the ground that goes right on the screen. */
const TO_THE_RIGHT = { x: 1, z: 0 };

/** Where the resolution to start at the next time is kept. In the Zam app a widget can keep nothing, and starts anew each time. */
const SHARPNESS_KEY = "wyrmhunt.sharpness";

/** WebGL implementations that run on the processor: Chrome's, Mesa's and Windows'. They draw this board at a few frames a second. */
const EMULATED_GPU = /swiftshader|llvmpipe|softpipe|basic render/i;

/**
 * A canvas with a WebGL 2 context on a graphics card, or null when this browser gives none. Some devices refuse the
 * fast GPU but still offer another one. With `allowEmulated`, WebGL that runs on the processor counts too.
 * The board draws with this context: a phone takes a tenth of a second to make another.
 */
function openContext(allowEmulated) {
    for (const powerPreference of ["high-performance", "default"]) {
        const canvas = document.createElement("canvas");
        // the rest is as three.js would ask for it. Antialiasing happens in the post-processing passes
        const context = canvas.getContext("webgl2", { alpha: true, antialias: false, powerPreference });
        if (!context) continue;
        const info = context.getExtension("WEBGL_debug_renderer_info");
        const name = String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER));
        if (allowEmulated || !EMULATED_GPU.test(name)) return { canvas, context };
        // browsers allow few contexts at a time: give this one back
        context.getExtension("WEBGL_lose_context")?.loseContext();
        return null;
    }
    return null;
}

/**
 * Creates the board inside `stage` and resolves once the models are loaded. Rejects before it
 * loads anything when the browser has no WebGL 2 on a graphics card; the flat board
 * (board2d.js) takes over then.
 *
 * @param {HTMLElement} stage element to fill; the board adds a canvas and a label layer to it
 * @param {object} options
 * @param {{name: string, letter: string, colour: string}[]} options.dwarves
 * @param {() => void} [options.onArt] called when some of the pictures have changed, to sharper ones (see board/card-art.js)
 * @param {(name: string, volume: number) => void} [options.onCue] called when a sound should play: a blow landing, a roar, a stomp
 * @param {() => void} [options.onResult] called when the last scene of a game is over, or the board shows a game that is over already
 * @param {(panned: boolean) => void} [options.onPan] called when the player slides the view off the board's centre, and when it is back
 * @param {(loaded: number, total: number) => void} [options.onModel] called after each loaded model
 * @param {() => Promise<void>} [options.beforeBuild] awaited between loading the models and building the board
 * @param {boolean} [options.allowEmulated] whether WebGL that runs on the processor will do, as for tests; then faulty shaders are reported too
 */
export async function create(stage, options) {
    markStart("lobby built");
    let drawing = openContext(options.allowEmulated);
    if (!drawing) throw new Error("no WebGL 2 on a graphics card");
    markStart("graphics card checked");
    const m = await loadModels(options.onModel);
    markStart("models loaded");
    await options.beforeBuild?.();
    markStart("last step painted");
    // a phone can take it away while the models load, when the player looks at another app
    if (drawing.context.isContextLost()) drawing = openContext(options.allowEmulated);
    if (!drawing) throw new Error("no WebGL 2 on a graphics card");
    return new Board(stage, { ...options, drawing }, m);
}

class Board {
    constructor(stage, options, m) {
        this.stage = stage;
        this.options = options;
        this.lastFrame = this.lastTick = performance.now();
        this.time = 0;
        this.view = null;
        this.scenes = createScenes(this, options.onResult);
        this.pacer = new Pacer();
        this.lastIdle = 0;
        // where the last fit put the camera; a camera found elsewhere is the player's
        this.fittedAt = null;
        // whether the view is sliding back to the board's centre, and whether it is away from it
        this.recentring = false;
        this.panned = false;

        // whether every shader is there
        this.isCompiled = false;
        this.renderer = new THREE.WebGLRenderer(options.drawing);
        // nothing of the page shows through the board
        this.renderer.setClearAlpha(1);
        // asking each shader whether it has errors makes the page wait for the graphics card
        this.renderer.debug.checkShaderErrors = !!options.allowEmulated;
        this.isPhone = !!window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;
        this.nextStart = Number(storeGet(SHARPNESS_KEY)) || 0;
        this.resolution = new Resolution(window.devicePixelRatio, firstRatio(this.nextStart, this.isPhone));
        this.renderer.setPixelRatio(this.resolution.ratio);
        // the post-processing passes do that
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.canvas = this.renderer.domElement;
        this.canvas.className = "board3d";
        stage.appendChild(this.canvas);
        this.labels = document.createElement("div");
        this.labels.className = "board3d-labels";
        stage.appendChild(this.labels);
        this.tapAnswer = new TapAnswer(this.labels);

        this.scene = new THREE.Scene();
        // or three.js would work out the place of everything in it anew for each picture, moved or not
        this.scene.matrixAutoUpdate = false;
        this.camera = new THREE.PerspectiveCamera(32, 1, 0.5, 200);
        this.raycaster = new THREE.Raycaster();
        this.obstacles = [];
        this.addPostprocessing();
        markStart("renderer");
        this.addControls();
        this.addLights();
        this.addWind();
        this.addSky();
        markStart("light and sky");
        // what the first frame shows asks for its shaders as soon as it stands: the graphics card makes them meanwhile.
        // Until paintValley() nothing may ask the card a question, whose answer would wait for all of them
        this.addValley(m);
        this.addBoardHexes();
        this.requestShaders();
        this.requestEffectShaders();
        markStart("valley and hexes");
        this.bases = new Bases();
        this.addDragon(m);
        // just outside his base
        this.dragon.ring = targetRing(0.83, 0.93, AIMED_AT);
        this.dragon.figure.add(this.dragon.ring);
        this.addDwarves(m);
        this.scene.add(this.bases);
        markStart("figures");
        this.addWeather();
        this.fire = new FireJet();
        this.scene.add(this.fire.mesh);
        this.bolts = [];
        this.addEffects();
        this.setTheme(true);
        for (const part of [this.weather.dust, this.weather.embers]) this.requestShaders(part);
        markStart("weather and effects");
        this.addCardArt(m);
        this.paintValley();
        markStart("ground painted");
        // only the valley casts sun shadows, and it never moves: draw the shadow map once.
        // The figures stand on their own contact shadows instead.
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = true;

        this.resize();
        this.loop = this.loop.bind(this);
        this.setActive(true);
        // asked for after the loop's own, so it comes when that has drawn
        const firstFrame = new Promise(requestAnimationFrame);
        firstFrame.then(() => markStart("first frame"));
        this.figureSteps = this.prepareFigures();
        this.compiled = firstFrame.then(() => this.finishShaders());
        this.sharpenLobby();
        // what the graphics card had drawn for itself is gone with a context that was lost
        this.canvas.addEventListener("webglcontextrestored", () => {
            this.paintValley();
            this.lightFigures();
            this.renderer.shadowMap.needsUpdate = true;
            this.cameraChanged = true;
        });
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
            // the last picture stays behind the lobby: not one in the middle of a flash
            if (this.weather.uniforms.lightning.value.z) {
                this.weather.lightning.hush();
                this.animateWeather(0);
                this.animateLight();
                this.composer.render(0);
            }
            // the game is closed: nothing of it plays out later
            this.resetEnding();
            this.sharpenLobby();
            return;
        }
        this.lastFrame = this.lastTick = performance.now();
        this.cameraChanged = true;
        this.renderer.setAnimationLoop(this.loop);
    }

    /** Asks the graphics card for the shaders of `what`, a part of the scene, with all that is hidden in it. The page does not wait for them. */
    requestShaders(what = this.scene) {
        // the scene renders into the composer's buffer, which picks the shader variants
        const target = this.renderer.getRenderTarget();
        this.renderer.setRenderTarget(this.composer.inputBuffer);
        const compiled = this.renderer.compileAsync(what, this.camera, this.scene);
        this.renderer.setRenderTarget(target);
        return compiled;
    }

    /**
     * What only a game shows is left out of the board's start, since the lobby comes first: the figures' own light, and the shaders of
     * the figures and of everything that is hidden so far (a target ring, a see-through dwarf, the net, sparks). A
     * generator, so that the page can go on between its steps (see finishShaders), or a game that opens first can take them all at once (see mark).
     */
    *prepareFigures() {
        this.lightFigures();
        yield;
        this.requestShaders(this.dragon.figure);
        yield;
        this.requestShaders(this.crew);
        yield;
        this.requestShaders();
    }

    /** Has the rest of the shaders made while nobody waits for them. Otherwise each would stall the frame it first appears in. */
    async finishShaders() {
        await idle();
        while (!this.figureSteps.next().done) await idle();
        // A shader's first use asks the GPU for its inputs and waits for the answer, behind
        // everything it still has to do. Asked now, one by one once the shaders are made, that delays no frame of play.
        const askForInputs = async () => {
            await this.graphicsDone();
            for (const program of [...this.renderer.info.programs]) {
                // in a game the frames keep it busy, and the answer would come behind all of them
                if (this.active) await this.graphicsDone();
                const from = performance.now();
                program.getUniforms();
                program.getAttributes();
                if (performance.now() - from > 1) await idle();
            }
        };
        await askForInputs();
        this.isCompiled = true;
        markStart("shaders compiled");
        // late in a game the Warden may need another one, with holes in it
        const { crew } = this;
        const { material } = crew;
        crew.material = crew.materials.tattered;
        this.requestShaders(crew);
        crew.material = material;
        await askForInputs();
    }

    /** Resolves once the graphics card has done all that was asked of it so far. */
    async graphicsDone() {
        const gl = this.renderer.getContext();
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        // It only looks: with no time to wait the page is not held up. Firefox never answers getSyncParameter() here. A lost context has no fences
        do await new Promise((resolve) => setTimeout(resolve, 5));
        while (fence && gl.clientWaitSync(fence, gl.SYNC_FLUSH_COMMANDS_BIT, 0) === gl.TIMEOUT_EXPIRED);
        gl.deleteSync(fence);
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
        return makeLabel(this.labels, kind, info);
    }

    /** Lowers or raises the board's resolution with the frame rate (see board/resolution.js). */
    adjustResolution(ms, isMoved, isCapped) {
        // frames are judged at the resolution they were drawn at
        if (!this.nextRatio) this.nextRatio = this.resolution.sample(ms, isMoved, isCapped);
        const { next } = this.resolution;
        if (next !== null && next !== this.nextStart) {
            this.nextStart = next;
            storeSet(SHARPNESS_KEY, String(next));
        }
        // a change remakes the post-processing buffers, which holds up a frame: unless the board is far too
        // slow it waits until the player stops turning or zooming the camera
        if (!this.nextRatio || (!this.resolution.isUrgent && (this.cameraMoving || this.zoomGoal !== null))) return;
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
        // a new size clears the canvas: the next refresh must draw
        this.cameraChanged = true;
        this.fitCamera();
    }

    /**
     * Shows a game state.
     *
     * @param {{dragon: {pos: number[], netted: boolean, left: number, wounds: number[]} | null,
     *          dwarves: {pos: number[] | null, hp: number, alive: boolean}[],
     *          targetHexes: number[][], targetDwarves: number[], pickedDwarves?: number[], pickableHexes?: number[][],
     *          reachHexes?: number[][], reachDwarves?: number[],
     *          aimedHexes?: number[][], dragonRing?: "target" | "still" | null,
     *          threats?: {target: number, dmg: number, blocked: boolean}[],
     *          hover: number[] | null, tide?: number, progress?: number,
     *          attack?: {k: string, by: number[], targets: number[], dir?: number} | null, over?: boolean, placing?: boolean, snap?: boolean}} view
     *   attack: the one that waits for its answer (as the rules' "attack" effect; `dir` for fire)
     *   over: whether the game is over
     *   placing: whether the dwarves are still being placed: they stand wherever the player tries them
     *   snap: whether this is another game than before
     *   dragon: `left` is how many more wounds it can take, `wounds` how many it has in each of the AREAS
     *   pickedDwarves: dwarves already picked for the play (Rally, or who is about to move); their hexes glow steadily
     *   instead of the pulsing ring that marks a dwarf you can pick
     *   pickableHexes: every hex that takes a tap, whether it glows or not
     *   reachHexes, reachDwarves: what a hovered card could reach, or a picked one with either of its options, lit faintly and steadily
     *   aimedHexes: the hexes that go with the one under the pointer: the line of a fire
     *   dragonRing: whether the play is aimed at the dragon: "target" if a tap on it does something, "still" if not.
     *   It has the blue of a target hex, since a golden ring marks a dwarf to tap
     *   threats: the hits of an attack waiting for an answer (target -1 is the dragon), shown
     *   over the figures they would land on
     *   tide, progress: who is winning and how far the game has come (see board/tide.js), which the
     *   world around the board shows
     */
    update(view) {
        this.scenes.show(view);
    }

    /**
     * Plays a move: its effects `fx`, and the side it wins the game for (`winner`), if any, and why. The
     * update() with the view after it comes next. `onStart(true)` runs when its scene starts; the true says
     * that the board plays the sounds of the blows itself, as they land (see cue).
     */
    play(fx, winner, reason, onStart) {
        this.scenes.play({ fx: fx || [], winner, reason, onStart });
    }

    /** Whether the moves so far have played out. A dragon that waits for the answer to its attack counts as done. */
    hasPlayedOut() {
        return this.scenes.hasPlayedOut;
    }

    /** Whether figure `who` is on its way, striking, reeling or down in the mud. */
    isMoving(who) {
        return who === DRAGON ? !!this.dragon.move : this.isDwarfAway(who);
    }

    /** Shows figure `who` as it is in `cast` (see ui/scenes.js), at once. */
    stand(who, cast) {
        if (who === DRAGON) this.standDragon(cast);
        else this.standDwarf(who, cast.dwarves[who]);
    }

    /** What shows at once, whatever still plays: the hexes, the rings and tags, and how the game stands. */
    mark(view) {
        // a game can open before its moves are there: then the world has nothing to turn from
        this.followGame(view.tide, view.progress, view.snap || !this.view?.dragon || !view.dragon);
        const picked = view.pickedDwarves || [];
        const reachDwarves = view.reachDwarves || [];
        const threats = view.threats || [];
        const hover = new Set([view.hover, ...(view.aimedHexes || [])].map(String));
        this.view = view;
        const D = this.dragon;
        if (view.dragon) {
            // a game that opens right away does not wait for idle moments
            while (!this.figureSteps.next().done);
            fillLabel(D.label, { text: String(view.dragon.left), title: view.dragon.left + " wounds until the dragon falls", threats: threats.filter((t) => t.target === DRAGON) });
        }
        setHidden(D.label, !view.dragon);
        D.ring.visible = !!view.dragonRing;
        D.ringFaint = view.dragonRing === "still";
        this.hasLookedAround = false;

        view.dwarves.forEach((v, i) => {
            const d = this.dwarves[i];
            // a dead dwarf lies without his name and health over him
            setHidden(d.label, !v.pos || !v.alive);
            this.showPreview(i, v.pos && v.preview);
            if (!v.pos) return;
            this.setLeaving(d, !!v.leaves);
            if (!v.leaves) this.setGhost(d, !!v.ghost);
            const info = this.options.dwarves[i];
            fillLabel(d.label, { letter: info.letter, text: String(v.hp), title: info.name + ": " + v.hp + " health", threats: threats.filter((t) => t.target === i) });
            const target = view.targetDwarves.includes(i) && !picked.includes(i);
            d.ring.visible = target || reachDwarves.includes(i);
            d.ringFaint = !target;
            // over the glow of a hex under the pointer
            d.ringFull = hover.has(String(v.pos));
        });

        const lit = new Set(view.targetHexes.map((h) => h[0] + "," + h[1]));
        const reach = new Set((view.reachHexes || []).map((h) => h[0] + "," + h[1]));
        const pickedHexes = new Set(pickedPlaces(view).map(String));
        for (const [key, tile] of this.tiles) {
            tile.target = lit.has(key);
            tile.reach = reach.has(key);
            tile.picked = pickedHexes.has(key);
            tile.hover = hover.has(key);
        }
    }

    /** Answers a tap on `hex` ([q, r]) that does nothing: `tag` over it says why, and if it `isWrong` the hex turns red. Null takes the last answer away. */
    answer(hex, tag, isWrong) {
        this.hexes.material.uniforms.wrongs.value.fill(0);
        if (!hex) return this.tapAnswer.clear();
        this.tapAnswer.show(hex, hexCentre(...hex), tag, isWrong, tagHeightOn(this.view, hex, DRAGON_TAG_HEIGHT, DWARF_TAG_HEIGHT));
        this.placeAnswer();
    }

    /** Forgets the game, so the next update() shows its game as it stands. */
    resetEnding() {
        this.answer(null);
        this.view = null;
        this.scenes.reset();
    }

    /** Drops everything that moves, flies or shows for a moment: poses, bursts, what the board was about to do. */
    reset() {
        this.clearEffects();
        this.shake = null;
        this.fire.stop();
        for (const b of this.bolts) this.scene.remove(b.holder);
        this.bolts = [];
        this.resetDragon();
        this.resetDwarves();
    }

    /** Runs `fn` after `seconds` of the board's clock, which stops while the board does. A jump to another position drops whatever is still due. */
    later(seconds, fn) {
        this.scenes.later(seconds, fn);
    }

    /**
     * Whether anything moves beyond idle motion (breathing, wind, pulsing hexes): those draw
     * at the screen's full rate (see board/pacing.js).
     */
    isAnimating() {
        return this.scenes.isBusy || this.tapAnswer.glow > 0 || !!this.shake || this.particles.count > 0 || this.bolts.length > 0 || this.fire.t >= 0 || this.isDragonAnimating() || this.areDwarvesAnimating();
    }

    /** One screen refresh: moves the camera, then draws a frame unless only idle motion shows and it can wait. */
    loop(now) {
        const gap = Math.max(0, now - this.lastTick);
        this.lastTick = now;
        this.pacer.sample(gap);
        if (!this.width) return;
        // the camera is stepped at every refresh, so input shows on the very next one
        const cameraStep = Math.min(gap / 1000, 0.1);
        const zoomed = this.stepZoom(cameraStep);
        const recentred = this.stepRecentre(cameraStep);
        this.controls.update();
        const moved = this.cameraChanged || zoomed || recentred;
        const full = moved || this.cameraMoving || this.isAnimating();
        if (!full && this.pacer.waits(now - this.lastFrame)) return;
        const isPlayerMoving = moved && this.cameraMoving;
        // what it leaves out here, the next picture catches up with
        if (this.resolution.peek(gap, isPlayerMoving)) return;
        this.cameraChanged = false;
        // the first frames wait for shaders: only those after them show the board's own cost
        if (this.isCompiled) this.adjustResolution(gap, isPlayerMoving, !full && this.pacer.divisor > 1);
        if (moved) {
            this.limitPan();
            this.reportPan();
            this.keepCameraClear();
            this.fitFog();
        }
        const dt = THREE.MathUtils.clamp((now - this.lastFrame) / 1000, 0, 0.1);
        this.lastFrame = now;
        // idle figures keep to the idle rate even in frames drawn for the camera or another figure
        const idleDue = !this.pacer.waits(now - this.lastIdle);
        if (idleDue) this.lastIdle = now;
        // the figures hurry while a move waits for them; the hexes and the weather do not
        this.scenes.advance(dt, (seconds) => this.playOn(seconds, idleDue));
        this.animateHexes(dt);
        // the light follows how the weather shows the game
        this.animateWeather(dt);
        this.animateLight();
        this.animateParticles(dt);
        const shake = this.stepShake(dt);
        if (shake) this.camera.position.add(shake);
        this.composer.render(dt);
        this.placeLabels();
        if (shake) this.camera.position.sub(shake);
    }

    /** Moves the board's clock on by `dt` seconds, and with it all that the figures do. */
    playOn(dt, idleDue) {
        this.time += dt;
        this.scenes.run();
        const dragonStep = figureStep(this.dragon, this.isDragonAnimating(), idleDue, dt);
        if (dragonStep) this.animateDragon(dragonStep);
        this.animateDwarves(dt, idleDue);
        this.fire.tick(dt);
        this.animateBolts(dt);
    }

    /** Notes who stands beside whom, for the tags, once the figures have got there. */
    lookAround() {
        const { view, dragon, dwarves } = this;
        if (this.hasLookedAround || !view || !this.scenes.hasPlayedOut) return;
        this.hasLookedAround = true;
        noteNeighbours([{ label: dragon.label, hex: view.dragon?.pos, isTall: true }, ...view.dwarves.map((v, i) => ({ label: dwarves[i].label, hex: v.alive ? v.pos : null }))]);
    }

    placeLabels() {
        this.lookAround();
        this.placeLabel(this.dragon.label, this.dragon.figure.position, DRAGON_TAG_HEIGHT);
        for (const p of this.pops) this.placeLabel(p.el, p.figure.position, p.height, true);
        for (const d of this.dwarves) this.placeLabel(d.label, (d.leaves ? d.preview : d).figure.position, DWARF_TAG_HEIGHT);
        if (this.hint && this.hint.at) this.placeLabel(this.hint.el, this.hint.at, DWARF_HEIGHT + 0.75, true);
        if (this.tapAnswer.el) this.placeAnswer();
    }

    /** Holds the answer to a tap at its hex. */
    placeAnswer() {
        const { tapAnswer, camera, width, height } = this;
        const downAt = (up) => {
            const at = LABEL_AT.copy(tapAnswer.at);
            at.y += up;
            return ((1 - at.project(camera).y) / 2) * height;
        };
        const foot = downAt(0);
        const x = ((LABEL_AT.x + 1) / 2) * width;
        tapAnswer.place({ x, foot, rise: foot - downAt(OVER_HEX), tagRise: foot - downAt(tapAnswer.tagHeight) }, this.areas);
    }

    /**
     * Puts a label straight above its figure on screen: across from the figure's base (at
     * `position`), up at `height`. Seen from above at an angle, the point `height` above the
     * base drifts outward from the screen's centre, the more the higher it is.
     */
    placeLabel(label, position, height, staysOver = false) {
        if (label.hidden) return;
        const base = LABEL_BASE.copy(position).project(this.camera);
        const at = LABEL_AT.copy(position);
        at.y += height;
        at.project(this.camera);
        const down = (y) => ((1 - y) / 2) * this.height;
        const x = ((base.x + 1) / 2) * this.width;
        // the camera never tips over to a side, so its own right is level
        const { elements } = this.camera.matrixWorld;
        TO_THE_RIGHT.x = elements[0];
        TO_THE_RIGHT.z = elements[2];
        const transform = tagTransform(label, { x, y: down(at.y), foot: down(base.y), top: this.areas.board.top, middle: this.width / 2, staysOver, right: TO_THE_RIGHT });
        // a still camera and figure leave the label where it is, and the page unstyled
        if (label.placedAt === transform) return;
        label.placedAt = transform;
        label.style.transform = transform;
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

// The Board methods are split by topic into the board/ modules and copied onto the class.
Object.assign(Board.prototype, cameraMethods, lightMethods, postMethods, weatherMethods, valleyMethods, hexMethods, playMethods, cardArtMethods, dragonMethods, dwarfMethods, effectMethods);

// Board methods for the light of the valley: sky, sun, mist, the figures' own light and the glow of fire
// (mixed into Board.prototype by board3d.js). The colours are in palette.js.

import * as THREE from "three";
import { ShaderChunk, ShaderLib } from "three";
import { FIRE, LIGHTNING, MOODS, SKYLIGHT, SUN, SUNLESS, SUNRISE, SUN_AT } from "./palette.js";
import { LAND, NOISE, WIND, worldUniforms } from "./weather-parts.js";
import { STORM } from "./weather-storm.js";

/** The direction the sunlight comes from. */
const SUNWARD = new THREE.Vector3(...SUN_AT).normalize();

/** How far from the board's middle its outermost corners are. */
const BOARD_EDGE = Math.sqrt(19);
/** Where the mist begins, past the last corner of the board, and how much farther out it has its full strength. */
const MIST_FROM = BOARD_EDGE + 0.15;
const MIST_WIDTH = 3;

/** How bright the fire's light is, and how far it reaches, in units of the board. */
const FIRE_STRENGTH = 34;
const FIRE_REACH = 7;
/** How high above the ground the fire's light is at least: high enough to fall on the heads and backs that the player sees from above. */
const FIRE_HEIGHT = 1.3;
/** How much of the figures' own light the fire outshines, so that they take its colour. */
const FIRE_GLARE = 0.4;

/** The settings of the mist, which every material reads: `amount` from 0 to 1, how much of it has `lifted`, and the weather's clock. */
const mist = { amount: 1, lifted: 0, time: 0 };
/** How much of the mist lifts when the clouds break. */
const LIFTS = 0.5;
/** And how much on the morning after the dwarves' victory. */
const LIFTS_AT_DAWN = 0.75;
/** The sun's own colour, and that of the morning. */
const SUN_COLOURS = [new THREE.Color(SUN), new THREE.Color(SUNRISE)];
/** What the storm leaves of the light of sky and mist. */
const SUNLESS_SKY = new THREE.Color().setRGB(...SUNLESS);
const GLOOM = new THREE.Color();
/** How much more of their own light the figures get from the brightest lightning. For the eyes' sake their brightness may change by a tenth at most. */
const LIGHTNING_ON_FIGURES = 0.08;
/** How much more light the figures get while the world around them burns or lies in the sun, so that they stay the clearest thing on the board. */
const LEAD_LIGHT = 0.12;
/** And how much more again on the morning after the dwarves' victory, when the board lies in warmer light too. */
const DAWN_LIGHT = 0.07;
/**
 * And how much more where the board is small on the screen: a figure of a few pixels blurs into the dark ground around it. Between so
 * many CSS pixels for a unit of the board, as the dust goes by (see makeDust). Not the dragon, who stays as dark as he is.
 */
const SMALL_LIGHT = 0.09;
const SMALL_UNIT = [46, 72];

/** Replaces `find` in three's piece of shader `name`. */
function patch(name, find, replacement) {
    if (!ShaderChunk[name].includes(find)) throw new Error("three's shaders have changed: update what light.js does to " + name);
    ShaderChunk[name] = ShaderChunk[name].replace(find, replacement);
}

/**
 * Three's fog knows only the distance from the camera, so it would also cover the far half of the
 * board. Here it counts only outside the board, and a thin layer of mist that drifts low over the
 * ground joins it there. Nothing on a playable hex is ever in the fog, from wherever the camera looks. How the
 * mist drifts is worked out at the corners of the meshes: its waves are longer than any of their edges.
 */
function mistInsteadOfFog() {
    const shared = `varying float vFogDepth;
varying vec3 vFogAt;
varying float vMistDrift;
struct Mist { float amount; float lifted; float time; };
uniform Mist mist;`;
    patch("fog_pars_vertex", "varying float vFogDepth;", shared);
    patch("fog_pars_fragment", "varying float vFogDepth;", shared);
    // the camera only turns and moves, so its transposed rotation leads back to the world
    patch(
        "fog_vertex",
        "vFogDepth = - mvPosition.z;",
        `vFogDepth = - mvPosition.z;
	vFogAt = transpose( mat3( viewMatrix ) ) * mvPosition.xyz + cameraPosition;
	vec2 mistAt = vFogAt.xz * 0.55 + vec2( mist.time * - 0.05, mist.time * - 0.02 );
	vMistDrift = 0.72 + 0.28 * sin( mistAt.x + 1.7 * sin( mistAt.y * 0.8 ) ) * sin( mistAt.y * 1.3 - mistAt.x * 0.4 );`,
    );
    patch(
        "fog_fragment",
        "gl_FragColor.rgb = mix(",
        `float mistOut = smoothstep( 0.0, 1.0, ( length( vFogAt.xz ) - ${MIST_FROM.toFixed(3)} ) / ${MIST_WIDTH.toFixed(1)} );
	if ( mistOut > 0.0 ) mistOut *= mist.amount * ( 1.0 - mist.lifted ) * max( fogFactor, 0.62 * vMistDrift * exp( - 0.9 * max( vFogAt.y, 0.0 ) ) );
	fogFactor = mistOut;
	gl_FragColor.rgb = mix(`,
    );
    // an object is shared, not copied, so one change reaches every material
    for (const { uniforms } of Object.values(ShaderLib)) if (uniforms.fogColor) uniforms.mist = { value: mist };
}
mistInsteadOfFog();

// How a flat face lies comes from differences too small for short numbers (see SHORT_NUMBERS in weather-parts.js).
patch("normal_fragment_begin", "vec3 fdx =", "highp vec3 fdx =");
patch("normal_fragment_begin", "vec3 fdy =", "highp vec3 fdy =");

// The one light for whatever burns is there all the time, and nearly always dark (see addLights): then nothing works out how it falls.
patch("lights_fragment_begin", "pointLight = pointLights[ i ];", "pointLight = pointLights[ i ];\n\t\tif ( pointLight.color.r > 0.0 ) {");
patch(
    "lights_fragment_begin",
    `RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
`,
    `RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}
`,
);

// Whoever knows that no shadow falls on a place says so with SHADOWED, and saves the look at the shadow map.
patch(
    "lights_fragment_begin",
    "directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;",
    `#ifndef SHADOWED
			#define SHADOWED true
		#endif
		if ( directLight.visible && receiveShadow && SHADOWED ) directLight.color *= getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] );`,
);

// The figures' own light is the scene's environment (see lightFigures). Three.js gives that to Lambert
// materials too; without it the valley, which has only those, stays as dark as its weather, and costs less.
ShaderLib.lambert.fragmentShader = "#undef USE_ENVMAP\n" + ShaderLib.lambert.fragmentShader;

/**
 * In the place of the figures' own light until lightFigures(). Nothing reads it: the valley's shaders leave the environment out.
 * But three.js tells shaders apart by its size, and would make them anew if a real one took the place of none.
 */
const ENVIRONMENT_SIZE = 256;
const NO_ENVIRONMENT = Object.assign(new THREE.CubeTexture(), {
    isPMREMTexture: true,
    // as the generator in lightFigures() makes them
    mipmaps: [1, 2, 4, 8, 16, 32].map((part) => ({ width: ENVIRONMENT_SIZE / part, height: ENVIRONMENT_SIZE / part })),
});

export const lightMethods = {
    addLights() {
        this.hemi = new THREE.HemisphereLight();
        // weak, but the only light that casts shadows: long ones, soft at the edges
        const sun = new THREE.DirectionalLight(SUN);
        sun.position.fromArray(SUN_AT);
        sun.castShadow = true;
        // a coarse map: each of its texels blurs the edges
        sun.shadow.mapSize.set(1024, 1024);
        sun.shadow.camera.left = -11;
        sun.shadow.camera.right = 11;
        sun.shadow.camera.top = 10;
        sun.shadow.camera.bottom = -10;
        sun.shadow.camera.far = 40;
        sun.shadow.bias = -0.0008;
        sun.shadow.normalBias = 0.04;
        sun.shadow.radius = 4;
        this.sun = sun;
        this.fill = new THREE.DirectionalLight(SKYLIGHT);
        this.fill.position.set(6, 7, 8);
        // one light for whatever burns. It is dark while nothing does, not hidden: another number of
        // lights would make three.js compile every material again.
        this.fireLight = new THREE.PointLight(FIRE, 0, FIRE_REACH);
        this.scene.add(this.hemi, sun, this.fill, this.fireLight);
        this.mist = mist;
        this.scene.environment = NO_ENVIRONMENT;
    },

    /**
     * A light on the figures alone, from the front and above, where the player looks from: the sun
     * stands behind them, and without it their faces are dark. The pale light behind them draws
     * their outline. They take it from the scene's environment, which Lambert materials do not see:
     * whatever belongs to the valley has one of those. It holds up the page for a moment, so it comes after the first frame.
     */
    lightFigures() {
        const sky = new THREE.Mesh(
            new THREE.SphereGeometry(10, 32, 16),
            new THREE.ShaderMaterial({
                side: THREE.BackSide,
                uniforms: { rim: { value: new THREE.Color(SKYLIGHT) }, sunward: { value: SUNWARD } },
                vertexShader: "varying vec3 vDirection; void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
                fragmentShader: `
uniform vec3 rim;
uniform vec3 sunward;
varying vec3 vDirection;
void main() {
    vec3 to = normalize(vDirection);
    float facing = max(0.0, dot(to, normalize(vec3(-0.35, 0.75, 1.0))));
    float behind = max(0.0, dot(to, sunward));
    vec3 light = mix(vec3(0.10, 0.12, 0.16), vec3(2.5, 2.2, 1.75), facing * facing) + rim * 2.4 * pow(behind, 6.0);
    gl_FragColor = vec4(light, 1.0);
}`,
            }),
        );
        const room = new THREE.Scene();
        room.add(sky);
        const generator = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = generator.fromScene(room, 0, 0.1, 100, { size: ENVIRONMENT_SIZE }).texture;
        generator.dispose();
        sky.geometry.dispose();
        sky.material.dispose();
    },

    /**
     * A dome around the valley: heavy grey overhead, paler at the horizon and palest where the sun
     * hides behind the clouds, fading to black below it. As the storm gathers, banks of dark cloud
     * drive over it, which lightning lights from within. It moves with the camera, so the camera
     * never reaches its edge.
     */
    addSky() {
        const material = new THREE.ShaderMaterial({
            uniforms: {
                top: { value: new THREE.Color() },
                horizon: { value: new THREE.Color() },
                sunward: { value: SUNWARD },
                flashlight: { value: new THREE.Color(LIGHTNING) },
                ...worldUniforms(this.weather.uniforms),
            },
            vertexShader: `
                varying vec3 vDirection;
                void main() {
                    vDirection = position;
                    // at the far plane, so it passes only where nothing stands before it
                    gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
                }`,
            fragmentShader: `
                uniform vec3 top;
                uniform vec3 horizon;
                uniform vec3 sunward;
                uniform vec3 flashlight;
                varying vec3 vDirection;
                ${WIND}${LAND}${STORM}${NOISE}
                void main() {
                    vec3 to = normalize(vDirection);
                    vec3 above = mix(horizon, top, pow(max(to.y, 0.0), 0.6));
                    above += horizon * 0.5 * pow(max(dot(to, sunward), 0.0), 8.0);
                    if (gloom > 0.0) {
                        vec2 over = to.xz / (max(to.y, 0.0) + 0.22) * 1.6 - downwind * 0.12 * windTime;
                        float banks = smoothstep(0.25, 0.75, 0.6 * noise(over) + 0.28 * noise(over * 2.3 + 7.0) + 0.12 * noise(over * 5.1 + 3.0));
                        above *= 1.0 - 0.6 * gloom * banks;
                        float near = max(0.0, dot(to, normalize(vec3(lightning.x, 0.16, lightning.y))));
                        above = outshone(above, lightning.z);
                        above += flashlight * lightning.z * (0.08 + 0.55 * pow(near, 7.0)) * (0.35 + 0.65 * (1.0 - banks));
                    }
                    gl_FragColor = vec4(mix(above, vec3(0.0), smoothstep(0.0, 0.3, -to.y)), 1.0);
                }`,
            side: THREE.BackSide,
            depthWrite: false,
        });
        this.sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), material);
        this.sky.frustumCulled = false;
        // drawn after the valley, so only the pixels that show sky are shaded
        this.sky.renderOrder = 2;
        this.sky.onBeforeRender = (renderer, scene, camera) => {
            this.sky.position.copy(camera.position);
            this.sky.updateMatrixWorld();
        };
        this.scene.add(this.sky);
        // how near and far it reaches depends on the camera (see fitFog)
        this.scene.fog = new THREE.Fog(0);
    },

    setTheme(dark) {
        const mood = MOODS[dark ? "dark" : "light"];
        const { top, horizon } = this.sky.material.uniforms;
        // what changes with who is ahead: [the colour, as it is while nobody is, when the world burns, when the clouds break, and on the morning after].
        // The last one lights the board, too: the storm leaves it alone.
        this.moods = [[top.value, "zenith"], [horizon.value, "horizon"], [this.scene.fog.color, "mist"], [this.hemi.color, "sky"]].map(([colour, name]) => [
            colour,
            ...[mood, mood.burning, mood.clearing, mood.dawn].map((m) => new THREE.Color(m[name])),
        ]);
        this.sunMoods = [mood, mood.burning, mood.clearing, mood.dawn].map((m) => m.sun);
        this.hemi.groundColor.set(mood.ground);
        this.hemi.intensity = mood.ambient;
        this.fill.intensity = mood.fill;
        this.figureLight = mood.dwarves;
        this.weather.darkest = mood.gloom;
        // Dark red is a dark colour: the dragon needs more of the figures' light than the dwarves to stand
        // out from the ground. Its material cannot hold this light, since the card pictures use it too.
        this.dragon.model.traverse((o) => {
            if (!o.isMesh) return;
            const { dwarves, dragon } = mood;
            let before = dwarves;
            o.onBeforeRender = () => {
                before = this.scene.environmentIntensity;
                this.scene.environmentIntensity = (before * dragon) / dwarves / this.smallLight;
            };
            o.onAfterRender = () => (this.scene.environmentIntensity = before);
        });
        this.animateLight();
    },

    /** Colours sky, mist and light as the game stands, lets the mist drift, and lights the ground and the figures around the dragon's fire while it burns. */
    animateLight() {
        const { burning, clearing, dawn, gloom, lightning } = this.weather.uniforms;
        for (const [colour, calm, burnt, clear, morning] of this.moods) {
            colour.copy(calm).lerp(burnt, burning.value).lerp(clear, clearing.value).lerp(morning, dawn.value);
            if (colour !== this.hemi.color) colour.multiply(GLOOM.setRGB(1, 1, 1).lerp(SUNLESS_SKY, gloom.value));
        }
        const [sun, burntSun, clearSun, morningSun] = this.sunMoods;
        this.sun.intensity = THREE.MathUtils.lerp(sun + (burntSun - sun) * burning.value + (clearSun - sun) * clearing.value, morningSun, dawn.value);
        this.sun.color.lerpColors(...SUN_COLOURS, dawn.value);
        this.mist.lifted = THREE.MathUtils.lerp(LIFTS * clearing.value, LIFTS_AT_DAWN, dawn.value);
        this.mist.time = this.weather.time;
        const { position } = this.fireLight;
        const glow = this.fire.glow(position);
        position.y = Math.max(position.y, FIRE_HEIGHT);
        this.fireLight.intensity = FIRE_STRENGTH * glow;
        // around them it is brighter then
        const lead = 1 + LEAD_LIGHT * Math.max(burning.value, clearing.value) + DAWN_LIGHT * dawn.value;
        const unit = (0.5 * this.height * this.camera.projectionMatrix.elements[5]) / this.camera.position.distanceTo(this.controls.target);
        this.smallLight = 1 + SMALL_LIGHT * (1 - THREE.MathUtils.smoothstep(unit, ...SMALL_UNIT));
        this.scene.environmentIntensity = this.figureLight * lead * this.smallLight * (1 - FIRE_GLARE * glow) * (1 + LIGHTNING_ON_FIGURES * lightning.value.z);
    },
};

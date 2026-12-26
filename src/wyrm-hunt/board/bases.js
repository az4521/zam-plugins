// The round bases the figures stand on, with their coloured rims, and the soft shadows under them. All of
// them are two draws, however many figures there are.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SUN_AT } from "./palette.js";

/** How high a base stands. */
const HEIGHT = 0.09;
const STONE = "#26221f";
/** The band round it: where it begins and ends, and how much of the picture it is wide at least, in drawn pixels. Any thinner and it breaks into dashes. */
const BAND = [0.0425, 0.0775];
const BAND_PIXELS = 1.5;
/** How much longer than wide a figure's shadow is, in the low sun, and how far it reaches out from under the base. */
const SHADOW_STRETCH = 1.35;
const SHADOW_WIDTH = 1.7;
/** How high above the ground the shadow lies. */
const SHADOW_AT = 0.006;

/** The base of one figure: a place in the figure that can move, hide and fade (`fade`, 0 to 1). `Bases` draws it. */
class Stand extends THREE.Object3D {
    constructor(radius, rim) {
        super();
        this.radius = radius;
        this.rim = new THREE.Color(rim);
        this.fade = 1;
    }

    /** Whether it shows in `scene`: it and all it belongs to are visible there. */
    isShownIn(scene) {
        let part = this;
        for (; part && part !== scene; part = part.parent) if (!part.visible) return false;
        return part === scene;
    }
}

/**
 * Draws every base in the scene that it is added to. `most` is how many can show at once: the dragon's, the
 * dwarves' and those of their previews.
 */
export class Bases extends THREE.Object3D {
    constructor(most = 7) {
        super();
        this.stands = [];
        this.shown = [];
        // where each shown base stands and how large it is, and the colour of its rim with how far it has faded
        this.places = new THREE.InstancedBufferAttribute(new Float32Array(most * 16), 16).setUsage(THREE.DynamicDrawUsage);
        this.looks = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
        this.shadows = this.drawAll(shadowGeometry(), shadowMaterial());
        this.shadows.name = "contact-shadow";
        this.shadows.renderOrder = 1;
        // how large a drawn pixel is, one unit away from the camera
        const pixel = { value: 0 };
        this.stones = this.drawAll(stoneGeometry(), stoneMaterial(pixel));
        this.stones.receiveShadow = true;
        this.stones.onBeforeRender = (renderer, scene, camera) => {
            const { height } = renderer.getRenderTarget() || renderer.domElement;
            pixel.value = 2 / (camera.projectionMatrix.elements[5] * height);
        };
        this.add(this.shadows, this.stones);
        // only the bases in it move
        for (const o of [this, ...this.children]) o.matrixAutoUpdate = false;
    }

    drawAll(geometry, material) {
        geometry.setAttribute("look", this.looks);
        const mesh = new THREE.InstancedMesh(geometry, material, 0);
        mesh.instanceMatrix = this.places;
        mesh.frustumCulled = false;
        return mesh;
    }

    /** A base for one more figure, to be added to it. It stays level, and its shadow falls away from the sun. */
    stand(radius, rim) {
        const stand = new Stand(radius, rim);
        this.stands.push(stand);
        return stand;
    }

    /** Before each picture: the bases go where their figures are. */
    updateMatrixWorld(force) {
        let count = 0;
        let isWhole = true;
        for (const stand of this.stands) {
            if (!stand.isShownIn(this.parent)) continue;
            this.place(count++, stand);
            if (stand.fade < 1) isWhole = false;
        }
        for (const mesh of this.children) {
            mesh.count = count;
            // nothing to draw needs no shader yet either
            mesh.visible = count > 0;
        }
        // One that has faded shows what lies under it, its shadow too, so it comes after that. Whole ones
        // come before the ground, which then need not be painted under them.
        this.stones.material.transparent = !isWhole;
        this.stones.renderOrder = isWhole ? 0 : 2;
        super.updateMatrixWorld(force);
    }

    /** Draws `stand` as the `n`-th base. */
    place(n, stand) {
        const { places, looks } = this;
        // a figure that rests stays where it is until it is due, and its base with it
        if (!stand.parent.resting) stand.updateWorldMatrix(true, false);
        const world = stand.matrixWorld.elements;
        const { array } = places;
        const at = n * 16;
        const isMoved = array[at + 12] !== Math.fround(world[12]) || array[at + 13] !== Math.fround(world[13]) || array[at + 14] !== Math.fround(world[14]);
        const isOther = this.shown[n] !== stand;
        if (isMoved || isOther) {
            array.set([stand.radius, 0, 0, 0, 0, 1, 0, 0, 0, 0, stand.radius, 0, world[12], world[13], world[14], 1], at);
            places.needsUpdate = true;
        }
        if (isOther || looks.array[n * 4 + 3] !== Math.fround(stand.fade)) {
            looks.setXYZW(n, stand.rim.r, stand.rim.g, stand.rim.b, stand.fade);
            looks.needsUpdate = true;
        }
        this.shown[n] = stand;
    }
}

/* ---- how they look: for a base with a radius of 1 --------------------------------------------------- */

/** A stone disk and the band round it. `band` is 1 on the band. */
function stoneGeometry() {
    const part = (geometry, y, band) => {
        geometry.deleteAttribute("uv");
        const { count } = geometry.attributes.position;
        return geometry.translate(0, y, 0).setAttribute("band", new THREE.BufferAttribute(new Float32Array(count).fill(band), 1));
    };
    return mergeGeometries([
        part(new THREE.CylinderGeometry(1, 1.06, HEIGHT, 40), HEIGHT / 2, 0),
        part(new THREE.CylinderGeometry(1.065, 1.075, BAND[1] - BAND[0], 40, 1, true), (BAND[0] + BAND[1]) / 2, 1),
    ]);
}

/** Hands `look` (see Bases) on to the fragment shader. */
function passLook(shader) {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 look;\nvarying vec4 vLook;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLook = look;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vLook;");
}

/** On a small board drawn with few pixels the band's lower edge reaches further out: from above it is seen more of then. Behind the base it stays hidden. */
const WIDEN_BAND = /* glsl */ `
if ( band > 0.5 && position.y < 0.06 ) {
	vec4 middle = modelViewMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 );
	float high = dot( normalize( ( modelViewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), normalize( - middle.xyz ) );
	float seen = ${(BAND[1] - BAND[0]).toFixed(4)} * sqrt( max( 0.0, 1.0 - high * high ) );
	float wider = max( 0.0, - ${BAND_PIXELS.toFixed(1)} * pixel * middle.z - seen ) / max( high, 0.3 );
	vec2 toViewer = cameraPosition.xz - ( modelMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 ) ).xz;
	wider *= smoothstep( - 0.35, 0.1, dot( normalize( toViewer + 1e-4 ), normalize( position.xz ) ) );
	transformed.xz *= 1.0 + wider / ( 1.075 * length( instanceMatrix[ 0 ].xyz ) );
}`;

/** Dull stone. The band glows a little in its colour. `pixel` is the uniform with the size of a drawn pixel. */
function stoneMaterial(pixel) {
    const material = new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.85, metalness: 0.2 });
    material.onBeforeCompile = (shader) => {
        passLook(shader);
        shader.uniforms.pixel = pixel;
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float pixel;\nattribute float band;\nvarying float vBand;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvBand = band;" + WIDEN_BAND);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying float vBand;")
            .replace("#include <color_fragment>", "diffuseColor.rgb = mix(diffuseColor.rgb, vLook.rgb, vBand);")
            .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, 0.4, vBand);")
            .replace("#include <metalnessmap_fragment>", "float metalnessFactor = metalness * (1.0 - vBand);")
            .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += 0.25 * vBand * vLook.rgb;")
            // here, because three.js leaves out the opacity of a material that is not transparent when it is compiled
            .replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a = vLook.a;");
    };
    return material;
}

/** A soft dark patch that grounds a figure, drawn out away from the sun; it stands in for a cast shadow. */
function shadowGeometry() {
    // across the ground, away from the sun; the plane's own up points away from the camera, along -Z
    const away = new THREE.Vector2(-SUN_AT[0], SUN_AT[2]).normalize().multiplyScalar(SHADOW_WIDTH * (SHADOW_STRETCH - 1));
    return new THREE.PlaneGeometry(SHADOW_WIDTH * 2 * SHADOW_STRETCH, SHADOW_WIDTH * 2)
        .rotateZ(away.angle())
        .translate(away.x, away.y, 0)
        .rotateX(-Math.PI / 2)
        .translate(0, SHADOW_AT, 0);
}

function shadowMaterial() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 8, 32, 32, 32);
    grad.addColorStop(0, "rgba(0,0,0,0.6)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
    material.onBeforeCompile = (shader) => {
        passLook(shader);
        shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "diffuseColor.a *= vLook.a;");
    };
    return material;
}

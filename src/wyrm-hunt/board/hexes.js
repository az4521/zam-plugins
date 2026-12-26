// Board methods for the playable hexes: drawing and lighting them, and finding the one under a pointer
// (mixed into Board.prototype by board3d.js).

import * as THREE from "three";
import { lessMotion } from "../motion.js";
import { AXIS_Y, BOARD_RADIUS, hexCentre, hexDistance, hexRound, SQRT3 } from "./geometry.js";
import { tappedHex } from "./tapped-hex.js";

/** How far the middle of a hex is from its edges. */
const APOTHEM = SQRT3 / 2;
/** How far from the edge a hex without a glow is painted: as far as its line shows. */
const LINE_REACH = 0.08;
/** Seconds in which a glow comes up or dies down to about a third of the way. */
const FADE = 0.05;

/** The worn line around every hex, and the colours the hexes glow in. */
const COLOURS = {
    lineColour: "#b9ab8d",
    reachColour: "#2f8fc4",
    targetColour: "#5fb6d6",
    hoverColour: "#ece4d4",
    pickedColour: "#e8a02c",
    wrongColour: "#d9261c",
};

const HEX_VERTEX = /* glsl */ `
/** The middle of the hex, its number, and the number of the one across the edge, its own at the edge of the board. */
attribute vec4 hex;
/** 0 on the edge of the hex and 1 on the inside. */
attribute float inside;
/** Which side of the line between two hexes this one is on, 1 or -1; 0 at the edge of the board. */
attribute float side;
uniform vec4 glows[ HEXES ];
uniform float wrongs[ HEXES ];
varying vec4 vGlow;
varying float vWrong;
varying vec2 vAt;
varying float vIn;
varying float vSide;
varying float vLit;
void main() {
	int here = int( hex.z + 0.5 );
	int next = int( hex.w + 0.5 );
	vGlow = glows[ here ];
	vWrong = wrongs[ here ];
	float lit = dot( vGlow, vec4( 1.0 ) ) + vWrong;
	vLit = min( 1.0, max( lit, dot( glows[ next ], vec4( 1.0 ) ) + wrongs[ next ] ) );
	// only a hex that glows is painted up to its middle
	float reach = inside * ( lit > 0.0 ? ${APOTHEM.toFixed(5)} : ${LINE_REACH.toFixed(2)} );
	vAt = mix( position.xz, hex.xy, reach / ${APOTHEM.toFixed(5)} );
	vIn = reach;
	vSide = side;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( vAt.x, position.y, vAt.y, 1.0 );
}`;

const HEX_FRAGMENT = /* glsl */ `
uniform vec3 lineColour;
uniform vec3 reachColour;
uniform vec3 targetColour;
uniform vec3 hoverColour;
uniform vec3 pickedColour;
uniform vec3 wrongColour;
uniform float pulse;
/** How much the hex glows as one within reach, a target, one under the pointer, and a picked one. */
varying vec4 vGlow;
/** How red it is, as the answer to a tap that does nothing. */
varying float vWrong;
varying vec2 vAt;
/** How far the place is from the nearest edge of its hex. */
varying float vIn;
varying float vSide;
/** How much the hex or the one across the edge glows. */
varying float vLit;

float chance( vec2 cell ) {
	uvec2 v = uvec2( ivec2( cell ) + 4096 ) * uvec2( 1664525u, 1013904223u );
	v.x ^= v.y >> 11u;
	v.x *= 2654435769u;
	return float( v.x ^ ( v.x >> 15u ) ) / 4294967295.0;
}
float noise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = p - i;
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( chance( i ), chance( i + vec2( 1, 0 ) ), f.x ), mix( chance( i + vec2( 0, 1 ) ), chance( i + vec2( 1, 1 ) ), f.x ), f.y );
}

vec3 light = vec3( 0.0 );
float cover = 0.0;
/** Lays a colour over what is there; \`dense\` says how much of what lies under it is hidden, the rest shines through. */
void lay( vec3 colour, float amount, float dense ) {
	float left = 1.0 - min( 1.0, amount * dense );
	light = light * left + colour * amount;
	cover = 1.0 - ( 1.0 - cover ) * left;
}
/** A line along the edge, \`width\` to each side of where \`off\` is 0. */
float line( float off, float width, float pixel ) {
	return 1.0 - smoothstep( width - 0.6 * pixel, width + 0.6 * pixel, off );
}
/** Light that is brightest at the edge of the hex and gone \`depth\` further in. */
float glow( float depth ) {
	return pow( max( 0.0, 1.0 - vIn / depth ), 1.5 );
}

void main() {
	float pixel = fwidth( vIn );
	bool outer = vSide == 0.0;

	// the resting line looks trodden into the ground: it wanders, thins and fades from place to place. On the
	// screen it is a quarter to a third as strong as its colour, which takes much less than that in light.
	float wander = 0.018 * ( noise( vAt * 2.6 + 9.0 ) - 0.5 );
	float off = abs( outer ? vIn - 0.016 + wander : vIn + wander * vSide );
	// how worn the ground is shows only in the line and in a glow: anywhere else nobody asks
	bool isWorn = vLit > 0.0 || off < 0.0222 + 0.6 * ( pixel + 0.008 );
	float wear = isWorn ? noise( vAt * 4.7 ) : 0.0;
	float grit = isWorn ? noise( vAt * 31.0 ) : 0.0;
	float width = ( outer ? 0.017 : 0.013 ) * ( 0.7 + 0.6 * wear );
	float rest = line( off, width, pixel + 0.008 ) * ( outer ? 0.21 : 0.145 ) * ( 0.4 + 0.75 * wear ) * ( 0.7 + 0.6 * grit );
	float near = max( 0.0, 1.0 - vIn / ${LINE_REACH.toFixed(2)} );
	rest += 0.025 * near * near;
	// it gives way to a glow on either side of it
	lay( lineColour, rest * ( 1.0 - vLit ), 1.0 );

	// the glows lie on uneven ground
	float uneven = 0.72 + 0.3 * wear + 0.26 * grit;
	float reached = vGlow.x;
	float aimed = vGlow.y * vGlow.z;
	float target = vGlow.y - aimed;
	float hover = vGlow.z - aimed;
	float picked = vGlow.w;

	lay( reachColour, reached * uneven * ( 0.4 * line( vIn, 0.017, pixel ) + 0.23 * glow( 0.3 ) ), 0.8 );
	// a target breathes: its light swells from the edge towards the middle and draws back
	lay( targetColour, target * uneven * ( 0.46 * line( vIn, 0.026, pixel ) + 0.68 * glow( 0.3 + 0.12 * pulse ) ), 0.5 );
	// under the pointer it holds still and fills, but for the ground in the middle
	lay( targetColour, aimed * uneven * ( 0.7 * line( vIn, 0.05, pixel ) + 1.75 * glow( 0.62 ) ), 0.5 );
	lay( hoverColour, hover * uneven * ( 0.36 * line( vIn, 0.024, pixel ) + 0.2 * glow( 0.32 ) ), 0.4 );
	// a picked hex has a second, thin line inside the first
	float lines = 0.5 * line( vIn, 0.042, pixel ) + 0.5 * line( abs( vIn - 0.14 ), 0.01, pixel + 0.006 );
	lay( pickedColour, picked * uneven * ( 1.15 * lines + 1.3 * glow( 0.46 ) ), 0.7 );
	// red lies over all of it, up to the middle
	lay( wrongColour, vWrong * uneven * ( 1.1 * line( vIn, 0.05, pixel ) + 1.1 * glow( 0.8 ) + 0.12 ), 0.8 );

	gl_FragColor = vec4( light, cover );
}`;

/** The colour of the ring around a dwarf whom the player can pick, and of the one around the dragon when a play is aimed at him: that of a target hex. */
const TO_PICK = "#ffd36e";
export const AIMED_AT = "#74cfee";

/** The ring on the ground around a figure, from `inner` to `outer`. */
export function targetRing(inner, outer, colour = TO_PICK) {
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(inner, outer, 48),
        // a flat ring needs no pass for each of its sides
        new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    ring.visible = false;
    return ring;
}

export const hexMethods = {
    /** Marks the playable hexes on the ground with one mesh: a worn line round each, a little stronger at the board's edge, and their glows. */
    addBoardHexes() {
        this.tiles = new Map();
        for (let q = -BOARD_RADIUS; q <= BOARD_RADIUS; q++) {
            for (let r = -BOARD_RADIUS; r <= BOARD_RADIUS; r++) {
                // what the player can do with it (see update in board3d.js), and how much of each glow it shows
                if (hexDistance(q, r) <= BOARD_RADIUS) this.tiles.set(q + "," + r, { q, r, number: this.tiles.size, glow: new THREE.Vector4() });
            }
        }
        const tiles = [...this.tiles.values()];
        const colours = Object.fromEntries(Object.entries(COLOURS).map(([name, colour]) => [name, { value: new THREE.Color(colour) }]));
        const material = new THREE.ShaderMaterial({
            defines: { HEXES: tiles.length },
            uniforms: { ...colours, pulse: { value: 0 }, glows: { value: tiles.map((t) => t.glow) }, wrongs: { value: new Float32Array(tiles.length) } },
            vertexShader: HEX_VERTEX,
            fragmentShader: HEX_FRAGMENT,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false,
        });
        this.hexes = new THREE.Mesh(hexBands(tiles), material);
        // before everything else that is see-through but the dust: under the figures' shadows and rings
        this.hexes.renderOrder = -1;
        // it lies still in the middle of the scene
        this.hexes.matrixAutoUpdate = false;
        this.scene.add(this.hexes);
        // the board's own clock runs faster while a move waits (see ui/scenes.js), and the targets must not
        this.pulseTime = 0;
    },

    animateHexes(dt) {
        this.pulseTime += dt;
        // for less motion a target holds still at its brightest
        const pulse = lessMotion() ? 1 : 0.5 + 0.5 * Math.sin(this.pulseTime * 4);
        this.hexes.material.uniforms.pulse.value = pulse;
        const step = 1 - Math.exp(-dt / FADE);
        for (const { reach, target, hover, picked, glow } of this.tiles.values()) {
            // a picked dwarf's hex shows only that, and one within reach only when it is nothing else
            const isTarget = target && !picked;
            const isHover = hover && !picked;
            glow.x = fade(glow.x, reach && !picked && !target && !hover, step);
            glow.y = fade(glow.y, isTarget, step);
            glow.z = fade(glow.z, isHover, step);
            glow.w = fade(glow.w, picked, step);
        }
        for (const d of this.dwarves) animateRing(d, 0.35, 0.06, pulse);
        animateRing(this.dragon, 0.6, 0.04, pulse);

        const { tapAnswer } = this;
        if (!tapAnswer.el) return;
        const { number } = this.tiles.get(tapAnswer.hex + "");
        tapAnswer.step(dt);
        this.hexes.material.uniforms.wrongs.value[number] = tapAnswer.glow;
    },

    /** The board hex that a pointer means, or null (see tappedHex). */
    hexAt(clientX, clientY) {
        const rect = this.rect;
        const ndc = new THREE.Vector2(
            ((clientX - rect.left) / rect.width) * 2 - 1,
            -((clientY - rect.top) / rect.height) * 2 + 1,
        );
        this.raycaster.setFromCamera(ndc, this.camera);
        const standing = [this.dragon.figure, ...this.dwarves.map((d) => d.figure)];
        const proxies = standing.filter((f) => f.visible).map((f) => f.getObjectByName("pick"));
        const figures = this.raycaster.intersectObjects(proxies, false).map(({ object: { parent } }) => ({ number: standing.indexOf(parent) - 1, hex: this.hexOf(parent.position) }));
        const ground = new THREE.Vector3();
        const groundHex = this.raycaster.ray.intersectPlane(new THREE.Plane(AXIS_Y, 0), ground) ? this.hexOf(ground) : null;
        return tappedHex(this.view, figures, groundHex);
    },

    /** Where the centre of hex (q, r) shows on screen, in client coordinates. */
    screenOf(q, r) {
        const at = hexCentre(q, r).project(this.camera);
        return [this.rect.left + ((at.x + 1) / 2) * this.rect.width, this.rect.top + ((1 - at.y) / 2) * this.rect.height];
    },

    /** The board hex at a point on the ground, or null off the board. */
    hexOf(point) {
        const q = point.x / 1.5;
        const r = point.z / SQRT3 - q / 2;
        const h = hexRound(q, r);
        return hexDistance(h[0], h[1]) <= BOARD_RADIUS ? h : null;
    },
};

/** The ring of a figure swells with the `pulse` by the share `swell`; with `ringFaint` it is still, and as strong as `faint`. With `ringFull` it never fades. */
function animateRing({ ring, ringFaint, ringFull }, faint, swell, pulse) {
    if (!ring.visible) return;
    ring.material.opacity = ringFaint ? faint : ringFull ? 1 : 0.55 + 0.45 * pulse;
    ring.scale.setScalar(ringFaint ? 1 : 1 + swell * pulse);
}

/** `value` moved the share `step` of the way to 1 or 0; it arrives once it is close. */
function fade(value, on, step) {
    const goal = on ? 1 : 0;
    const next = value + (goal - value) * step;
    return Math.abs(goal - next) < 0.01 ? goal : next;
}

/** The ground along the six edges of every hex of `tiles`, just above it: four corners per edge, which the shader moves inwards. */
function hexBands(tiles) {
    const position = [];
    const hex = [];
    const inside = [];
    const side = [];
    const index = [];
    const numbers = new Map(tiles.map((t, number) => [t.q + "," + t.r, number]));
    // the neighbour across the edge from corner k to corner k + 1
    const across = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
    tiles.forEach(({ q, r }, number) => {
        const { x, z } = hexCentre(q, r);
        across.forEach(([dq, dr], k) => {
            const next = numbers.get(q + dq + "," + (r + dr));
            const first = inside.length;
            for (const at of [0, 1]) {
                for (const corner of [k, k + 1]) {
                    const angle = (corner * Math.PI) / 3;
                    position.push(x + Math.cos(angle), 0.012, z + Math.sin(angle));
                    hex.push(x, z, number, next ?? number);
                    inside.push(at);
                    side.push(next === undefined ? 0 : k < 3 ? 1 : -1);
                }
            }
            index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
        });
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("hex", new THREE.Float32BufferAttribute(hex, 4));
    geometry.setAttribute("inside", new THREE.Float32BufferAttribute(inside, 1));
    geometry.setAttribute("side", new THREE.Float32BufferAttribute(side, 1));
    geometry.setIndex(index);
    return geometry;
}

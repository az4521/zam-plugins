// Board methods for the camera: turning, zooming and sliding it, and fitting the board to the screen
// (mixed into Board.prototype by board3d.js).

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { areasNow } from "./areas-page.js";
import { fitBoard } from "./layout.js";

// how far two fingers may slide the view from the board's centre, in world units (a hex is about 1.7 across)
const PAN_LIMIT = 2.6;
// a slide shorter than this, in world units, does not count as moved: a pinch always slides a little
const PAN_NOTICED = 0.25;
// how far the camera keeps from the rock and the trees: more than the corners of what it sees first (see the camera's `near`)
const CAMERA_ROOM = 0.7;
// The heights that hold the camera up are kept on a grid with cells this wide, out to GRID_REACH from the
// board's centre; farther out nothing is high enough to meet it
const GRID_CELL = 0.25;
const GRID_REACH = 20;
// how fast the heights fall away from what stands there, per unit: what makes the camera rise over a rock
// gradually instead of at its edge
const SLOPE = 1;
// how much less room the line of sight needs per unit away from the camera, down to merely not passing through rock
const ROOM_FADE = 0.5;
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

export const cameraMethods = {
    /**
     * Right-drag (or one finger, or two fingers on a touchpad) turns the camera around the
     * board centre; the wheel (or a pinch) zooms. Two fingers on a touch screen also slide the
     * view across the board, within PAN_LIMIT of its centre, for action at the edge of a phone
     * screen; so does a right-drag with Shift held. Left clicks and taps stay free for picking hexes.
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
        c.addEventListener("start", () => {
            this.cameraMoving = true;
            // the player's own drag takes over from a slide back to the middle
            this.recentring = false;
        });
        c.addEventListener("end", () => (this.cameraMoving = false));
        // the orbit controls also move the camera from their own input events, between frames
        c.addEventListener("change", () => (this.cameraChanged = true));
        this.controls = c;
        this.addWheel();
    },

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
    },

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
    },

    /** Keeps the point the camera looks at within PAN_LIMIT of the board's centre. */
    limitPan() {
        const target = this.controls.target;
        const offset = Math.hypot(target.x, target.z);
        if (offset <= PAN_LIMIT && target.y === 0) return;
        const back = new THREE.Vector3(target.x, 0, target.z).multiplyScalar(Math.min(1, PAN_LIMIT / offset)).sub(target);
        target.add(back);
        this.camera.position.add(back);
    },

    /** Slides the view back to the board's centre, from the same angle and as close as before. */
    recentre() {
        this.recentring = true;
        // what is left of the player's slide (see dampingFactor) would push the view off again
        this.controls._panOffset.set(0, 0, 0);
    },

    /** Moves the view a share of the way back to the board's centre. Returns whether it moved. */
    stepRecentre(dt) {
        if (!this.recentring) return false;
        const target = this.controls.target;
        const step = target.clone().multiplyScalar(-(1 - Math.exp(-dt * 10)));
        if (target.length() < 0.01) {
            step.copy(target).negate();
            this.recentring = false;
        }
        target.add(step);
        this.camera.position.add(step);
        return true;
    },

    /** Tells the interface when the view leaves the board's centre and when it is back. */
    reportPan() {
        const panned = this.controls.target.length() > PAN_NOTICED;
        if (panned === this.panned) return;
        this.panned = panned;
        this.options.onPan?.(panned);
    },

    /**
     * Lifts the camera until no rock stands between it and the point it looks at, and neither rock nor a tree
     * right beside it. The lowest such tilt changes gradually as the view turns, zooms or slides, so the camera
     * glides over the rock and rests against it while the player keeps dragging.
     */
    keepCameraClear() {
        const target = this.controls.target;
        const sph = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(target));
        // the land never moves. The obstacles' shapes are in world units (see addValley)
        this.clearance ??= clearanceOf(this.land.cliffs.geometry, this.obstacles.map((mesh) => mesh.geometry));
        if (this.clearance(target, sph.theta, sph.phi, sph.radius)) return;
        let clear = this.controls.minPolarAngle;
        let blocked = sph.phi;
        while (blocked - clear > 1e-4) {
            const phi = (clear + blocked) / 2;
            if (this.clearance(target, sph.theta, phi, sph.radius)) clear = phi;
            else blocked = phi;
        }
        sph.phi = clear;
        this.camera.position.setFromSpherical(sph).add(target);
        this.camera.lookAt(target);
    },

    /** Fits the whole board between the interface's parts, in the middle of the screen. A camera the player has moved stays put. */
    fitCamera() {
        const { width: w, height: h } = this;
        this.camera.aspect = w / h;
        const { shape, areas } = areasNow(w, h);
        this.areas = areas;
        // a tall screen looks at the board head on
        const tilt = THREE.MathUtils.degToRad(shape === "tall" ? 66 : 58);
        const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
        const distanceFor = (unit) => h / 2 / tan / unit;
        const fit = fitBoard(areas, (x, z, unit) => projectGround(x, z, tilt, distanceFor(unit), unit));
        const dist = distanceFor(fit.unit);

        // the camera turns around the middle hex's centre; the picture shifts up or down instead
        this.camera.setViewOffset(w, h, 0, h / 2 - fit.y, w, h);
        this.camera.updateProjectionMatrix();
        this.controls.minDistance = dist * 0.4;
        this.controls.maxDistance = dist * 1.35;

        // a camera the player has moved stays put
        const moved = this.fittedAt && (this.camera.position.distanceToSquared(this.fittedAt) > 1e-4 || this.controls.target.lengthSq() > 1e-4);
        if (moved) return;

        this.zoomGoal = null;
        this.camera.position.set(0, Math.sin(tilt) * dist, Math.cos(tilt) * dist);
        this.camera.lookAt(this.controls.target);
        this.controls.update();
        this.keepCameraClear();
        this.fittedAt = this.camera.position.clone();
        this.fitFog();
    },

    /**
     * The far valley fades with its distance from the board, wherever the camera is; a tall phone screen
     * sits much farther back. The board itself never does (see mistInsteadOfFog in light.js).
     */
    fitFog() {
        const d = this.camera.position.distanceTo(this.controls.target);
        this.scene.fog.near = d;
        this.scene.fog.far = d + 18;
    },
};

/**
 * Whether a camera at `radius` from `target`, turned by `theta` and tilted to `phi`, is clear: the line to
 * the target passes over the `cliffs`, and the camera keeps its room from the `obstacles`. The camera looks
 * past the twigs of a tree. The answer comes from heights spread out around what stands there, so that the
 * lowest clear tilt has no jumps.
 */
function clearanceOf(cliffs, obstacles) {
    // the line of sight only has to stay above the rock, the camera itself has to keep its room
    const sight = heights([cliffs], 2 * GRID_CELL, 0);
    const room = heights(obstacles, CAMERA_ROOM + GRID_CELL, CAMERA_ROOM);
    return (target, theta, phi, radius) => {
        const [sin, cos] = [Math.sin(theta), Math.cos(theta)];
        // how far out and up the line runs for each unit of its length
        const [out, up] = [Math.sin(phi), Math.cos(phi)];
        const end = radius * out;
        for (let step = 1, r = 0; r < end; step++) {
            r = Math.min(step * GRID_CELL, end);
            const [x, z] = [target.x + r * sin, target.z + r * cos];
            const needed = Math.max(sight(x, z), room(x, z) - ROOM_FADE * (radius - r / out));
            if (needed > target.y + (r * up) / out) return false;
        }
        return true;
    };
}

/**
 * How high `geometries` stand, as a function of (x, z): at each place the highest of them within `around`,
 * with `above` added, and farther away falling by SLOPE for each unit.
 */
function heights(geometries, around, above) {
    const size = Math.round((2 * GRID_REACH) / GRID_CELL) + 1;
    const nothing = -100;
    const top = new Float32Array(size * size).fill(nothing);
    const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const [a, b, c] = corners;
    for (const { attributes, index } of geometries) {
        for (let t = 0; t < index.count; t += 3) {
            corners.forEach((corner, i) => corner.fromBufferAttribute(attributes.position, index.getX(t + i)));
            // points of the triangle no farther apart than a cell
            const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / GRID_CELL) || 1;
            for (let i = 0; i <= n; i++)
                for (let j = 0; j <= n - i; j++) {
                    const [u, v] = [i / n, j / n];
                    const column = Math.round((a.x + (b.x - a.x) * u + (c.x - a.x) * v + GRID_REACH) / GRID_CELL);
                    const row = Math.round((a.z + (b.z - a.z) * u + (c.z - a.z) * v + GRID_REACH) / GRID_CELL);
                    if (column < 0 || row < 0 || column >= size || row >= size) continue;
                    const cell = row * size + column;
                    top[cell] = Math.max(top[cell], a.y + (b.y - a.y) * u + (c.y - a.y) * v + above);
                }
        }
    }
    // spread to all within `around`
    const near = [];
    const cells = Math.ceil(around / GRID_CELL);
    for (let dz = -cells; dz <= cells; dz++) for (let dx = -cells; dx <= cells; dx++) if (Math.hypot(dx, dz) * GRID_CELL <= around) near.push([dx, dz]);
    const spread = new Float32Array(size * size).fill(nothing);
    for (let row = 0; row < size; row++)
        for (let column = 0; column < size; column++) {
            const height = top[row * size + column];
            if (height === nothing) continue;
            for (const [dx, dz] of near) {
                const [x, z] = [column + dx, row + dz];
                if (x >= 0 && z >= 0 && x < size && z < size) spread[z * size + x] = Math.max(spread[z * size + x], height);
            }
        }
    // and from there down the slope: one sweep from each of two opposite corners carries it everywhere
    for (const way of [1, -1]) {
        const behind = [[-way, 0], [-way, -way], [0, -way], [way, -way]];
        for (let i = 0; i < size * size; i++) {
            const cell = way === 1 ? i : size * size - 1 - i;
            const [column, row] = [cell % size, Math.floor(cell / size)];
            for (const [dx, dz] of behind) {
                const [x, z] = [column + dx, row + dz];
                if (x < 0 || z < 0 || x >= size || z >= size) continue;
                spread[cell] = Math.max(spread[cell], spread[z * size + x] - SLOPE * GRID_CELL * Math.hypot(dx, dz));
            }
        }
    }
    return (x, z) => {
        const [column, row] = [(x + GRID_REACH) / GRID_CELL, (z + GRID_REACH) / GRID_CELL];
        const [i, k] = [Math.floor(column), Math.floor(row)];
        if (i < 0 || k < 0 || i >= size - 1 || k >= size - 1) return nothing;
        const [u, v] = [column - i, row - k];
        const cell = k * size + i;
        return (spread[cell] * (1 - u) + spread[cell + 1] * u) * (1 - v) + (spread[cell + size] * (1 - u) + spread[cell + size + 1] * u) * v;
    };
}

/**
 * Where the point (x, z) of the ground shows, in pixels from the middle hex, with the camera
 * `dist` from that hex and `tilt` up from the ground. `unit` is the pixels per unit at the middle hex.
 */
export function projectGround(x, z, tilt, dist, unit) {
    const scale = (unit * dist) / (dist - z * Math.cos(tilt));
    return { x: x * scale, y: z * Math.sin(tilt) * scale };
}

// The dragon's fire: the flame texture and the FireBurst particle effect.

import * as THREE from "three";

let flameTexture = null;

/** The glow of one flame or spark, made once and shared by the fire and every spark burst. */
export function fireTexture() {
    if (flameTexture) return flameTexture;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,220,1)");
    grad.addColorStop(0.3, "rgba(255,190,60,0.9)");
    grad.addColorStop(0.7, "rgba(230,70,20,0.35)");
    grad.addColorStop(1, "rgba(120,20,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    flameTexture = new THREE.CanvasTexture(c);
    flameTexture.colorSpace = THREE.SRGBColorSpace;
    return flameTexture;
}

/**
 * How each dwarf in a line of fire meets the flames, nearest the dragon first. `blocked[i]`
 * says whether the i-th dwarf in the line blocks. A dwarf who blocks with someone behind him
 * ducks, and the fire passes over his head on to them; the last dwarf in the line turns the
 * fire aside to both sides when he blocks. A dwarf who does not block is hit, and the fire
 * goes on through him. A ducking dwarf throws himself flat on his stomach, and the fire passes
 * over him.
 *
 * @param {boolean[]} blocked
 * @returns {("hit" | "duck" | "deflect")[]}
 */
export function fireReactions(blocked) {
    return blocked.map((b, i) => (!b ? "hit" : i < blocked.length - 1 ? "duck" : "deflect"));
}

/** How near the mouth a guard's face must be (metres along the ground) for the flame to strike it square and splash, instead of parting around the dwarf as it comes. */
const CLOSE_GUARD = 1.0;
/** How far the splash off a close guard carries at most (metres), and how far the flame would have run on by the time it has died out. */
const SPLASH_REACH = 1.1;
const SPLASH_END = 2.6;

/**
 * A short burst of fire particles from the dragon's mouth towards `to`. Each particle leaves
 * from wherever the mouth is when it is emitted, so the stream stays attached to the head as
 * it moves. Particles start small and white-hot and grow, redden and fade as they travel.
 * Fire passes straight over a dwarf lying flat; at a dwarf who turns it aside it parts and
 * flows on in two streams on either side of him. A guard held up right in front of the mouth
 * takes the flame square on its face instead: it splashes off it to both sides, wide of the
 * line and a little up, slows, spreads and dies out within SPLASH_REACH, and nothing goes on
 * past him.
 */
export class FireBurst {
    constructor(scene, texture) {
        this.count = 280;
        this.geo = new THREE.BufferGeometry();
        this.pos = new Float32Array(this.count * 3);
        this.colour = new Float32Array(this.count * 3);
        this.size = new Float32Array(this.count);
        this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
        this.geo.setAttribute("color", new THREE.BufferAttribute(this.colour, 3));
        this.geo.setAttribute("particleSize", new THREE.BufferAttribute(this.size, 1));
        const material = new THREE.PointsMaterial({
            map: texture,
            size: 0.8,
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        // each particle has its own size: PointsMaterial has one size for all of them
        material.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader
                .replace("void main() {", "attribute float particleSize;\nvoid main() {")
                .replace("gl_PointSize = size;", "gl_PointSize = size * particleSize;");
        };
        this.points = new THREE.Points(this.geo, material);
        this.points.frustumCulled = false;
        this.points.visible = false;
        scene.add(this.points);
        this.seeds = Array.from({ length: this.count }, () => [Math.random(), Math.random() - 0.5, Math.random() - 0.5]);
        // where each particle left the mouth, and its age on the last frame (a smaller age means it was emitted again)
        this.origins = new Float32Array(this.count * 3);
        this.lastAge = new Float32Array(this.count);
        this.t = -1;
    }

    /**
     * Starts a burst. `mouth` returns where the mouth is now; `blockers` are the dwarves in the
     * way, as { pos, duck, reach } (duck: lying flat under it; reach: how far in front of him
     * his guard's face is). With `via` the burst runs first to that point (where it strikes a
     * dwarf right in front of the dragon: his guard's face, or his body) and on from there to `to`.
     */
    start(mouth, to, blockers = [], via = null) {
        this.mouth = mouth;
        const from = mouth();
        this.dir = to.clone().sub(from);
        let len = this.dir.length();
        const along = this.dir.clone().setY(0).normalize();
        const side = new THREE.Vector3(-along.z, 0, along.x);
        // `at(h)`: where along the burst (0 at the mouth, 1 at its end) it passes h metres from the mouth along the ground
        let at = (h) => h / len;
        this.legs = null;
        if (via) {
            const first = via.clone().sub(from);
            const rest = to.clone().sub(via);
            this.legs = { first: first.clone().normalize(), rest: rest.clone().normalize(), length: first.length() };
            len = first.length() + rest.length();
            const viaH = first.clone().setY(0).dot(along);
            const restH = Math.max(0.1, Math.hypot(this.legs.rest.x, this.legs.rest.z));
            at = (h) => (h <= viaH ? (h / viaH) * this.legs.length : this.legs.length + (h - viaH) / restH) / len;
        }
        // where along the burst each blocker stands and his guard's face is, and how far to its side
        this.blockers = blockers.map((b) => {
            const rel = b.pos.clone().sub(from).setY(0);
            const h = rel.dot(along);
            const face = h - (b.reach || 0);
            return { at: at(h), face: at(face), close: !b.duck && !!b.reach && face < CLOSE_GUARD, off: rel.dot(side), duck: b.duck };
        });
        this.flat = along;
        this.len = len;
        this.lastAge.fill(2);
        this.t = 0;
        this.points.visible = true;
    }

    tick(dt) {
        if (this.t < 0) return;
        this.t += dt;
        const life = 1.3;
        if (this.t > life) {
            this.t = -1;
            this.points.visible = false;
            return;
        }
        const mouth = this.mouth();
        const side = new THREE.Vector3(-this.dir.z, 0, this.dir.x).normalize();
        const p = new THREE.Vector3();
        for (let i = 0; i < this.count; i++) {
            const [phase, sx, sy] = this.seeds[i];
            // particles leave the mouth one after another and spread as they travel
            const age = (this.t * 1.6 - phase * 0.9 + 1) % 1;
            const alive = this.t * 1.6 > phase * 0.9 && this.t < life - 0.15 * (1 - age);
            if (!alive) {
                this.hide(i);
                continue;
            }
            if (age < this.lastAge[i]) mouth.toArray(this.origins, i * 3);
            this.lastAge[i] = age;

            const spread = age * 0.9;
            const along = age * 1.05;
            let lateral = sx * spread;
            let rise = 0;
            // a guard right in front of the mouth that the particle has reached, and how far past its face it would have run
            let splash = null;
            for (const b of this.blockers) {
                // the flame goes straight over a dwarf lying flat
                if (b.duck) continue;
                if (b.close) {
                    // nothing gets past a guard this close
                    const past = (along - b.face) * this.len;
                    if (past > 0) splash = { b, past };
                    break;
                }
                // from just in front of the dwarf, the flame is pushed out to his sides
                const past = along - (b.at - 0.07);
                if (past <= 0) continue;
                const part = Math.min(1, past / 0.07);
                const clear = (0.42 + Math.max(0, along - b.at) * this.len * 0.35) * part;
                const rel = lateral - b.off;
                const dir = rel === 0 ? Math.sign(sx) || 1 : Math.sign(rel);
                if (Math.abs(rel) < clear) lateral = b.off + dir * clear;
                rise += 0.25 * part;
            }
            p.fromArray(this.origins, i * 3);
            const travel = splash ? splash.b.face : along;
            if (this.legs) {
                const s = travel * this.len;
                p.addScaledVector(this.legs.first, Math.min(s, this.legs.length)).addScaledVector(this.legs.rest, Math.max(0, s - this.legs.length));
            } else p.addScaledVector(this.dir, travel);
            if (splash) {
                this.splash(i, p, side, splash.past, age);
                continue;
            }
            p.addScaledVector(side, lateral);
            p.y += sy * spread * 0.6 - age * 0.25 + rise;
            p.toArray(this.pos, i * 3);
            this.paint(i, age);
        }
        this.geo.attributes.position.needsUpdate = true;
        this.geo.attributes.color.needsUpdate = true;
        this.geo.attributes.particleSize.needsUpdate = true;
        this.points.material.opacity = Math.min(1, (life - this.t) * 3);
    }

    /**
     * Particle i splashing off a close guard's face at `face`, `past` metres on from it: it flies
     * off to its own side (by the sign of its seed), 60 to 72 degrees wide of the line and 5 to
     * 20 degrees up, slowing and sinking a little as it goes, and grows, reddens and fades out
     * by SPLASH_END.
     */
    splash(i, face, side, past, age) {
        const fade = 1 - Math.min(1, Math.max(0, (past - 0.6) / (SPLASH_END - 0.6)));
        if (fade <= 0) {
            this.hide(i);
            return;
        }
        const [, sx, sy] = this.seeds[i];
        const wide = 1.05 + 0.2 * (sy + 0.5);
        const up = 0.08 + 0.55 * Math.abs(sx);
        const reach = SPLASH_REACH * (1 - Math.exp(-past / 0.7));
        const out = new THREE.Vector3().addScaledVector(this.flat, Math.cos(wide)).addScaledVector(side, Math.sign(sx) * Math.sin(wide));
        face.addScaledVector(out, reach * Math.cos(up));
        face.y += reach * Math.sin(up) - 0.2 * (reach / SPLASH_REACH) ** 2;
        face.toArray(this.pos, i * 3);
        this.paint(i, age);
        this.size[i] *= 0.4 + 0.3 * fade;
        for (let k = 0; k < 3; k++) this.colour[i * 3 + k] *= fade;
    }

    /** A particle's size and colour at `age`: a small white-hot tongue at the mouth, then a wide orange flame that reddens and dims. */
    paint(i, age) {
        this.size[i] = 0.25 + 1.25 * Math.min(1, age * 2.5);
        const hot = Math.max(0, 1 - age * 3.5);
        const fade = 1 - Math.max(0, age - 0.55) / 0.45;
        this.colour[i * 3] = fade;
        this.colour[i * 3 + 1] = (0.45 + 0.5 * hot) * fade * (1 - age * 0.4);
        this.colour[i * 3 + 2] = (0.12 + 0.6 * hot) * fade;
    }

    hide(i) {
        this.pos[i * 3 + 1] = -50;
        this.size[i] = 0;
    }
}

// Apoplectic Avians physics. No DOM, no Math.random, no Date: deterministic.
// Events from takeEvents() are {t, name, ...fields}: name is the event kind
// (launch, hit, crack, break, catdown, points, ability, explode, poof, next, won, lost).
// View objects in sim.bodies use x,y = body origin (box/circle: centre, tri: centroid);
// tri views also expose verts in world coordinates.
import { World, Vec2, Box, Circle, Polygon } from "planck";

export const SLING = { x: 4.5, y: 2.6 };
export const MAX_PULL = 2.2;
export const DT = 1 / 60;
export const LAUNCH_K = 7.7;

const GRAVITY = 10;
const VEL_ITER = 8;
const POS_ITER = 4;
const QUIET_V = 0.3;
const QUIET_TIME = 0.5;
const REST_V = 0.25;
const REST_TIME = 1.5;
const SLOW_V = 1; // a bird that has hit something and rolls slower than this for SLOW_TIME is done
const SLOW_TIME = 0.6;
const BIRD_LIFE = 4; // and no bird outlives its first impact by more than this
const MAX_FLIGHT = 9;
const WIN_DELAY = 1;
const SAFE_TIME = 1;
const MIN_DV = 0.5;
const CAT_THR = 2.5;
const CAT_DMG_K = 10;
// A bird's own hit on a fat cat goes by how fast they met, so its weight does not shield it.
const BIRD_CAT_THR = 4;
const BIRD_CAT_K = 10;
const BLAST_DV = 9;
const BLAST_DMG = 110;
const BLAST_R = 3.2;
const TNT_R = 3;
const EGG_R = 2.4;
const EGG_ARM = 0.25;
const PUFFIN_FUSE = 1;
const TIT_SPREAD = 12;
const SWIFT_MUL = 1.9;
const BIRD_BONUS = 10000;
const WORLD_MIN_X = -3;
const WORLD_MAX_X = 40;
const WORLD_MIN_Y = -5;
export const VIEW_W = 32; // metres shown while aiming, from x = 0: a cat whose middle leaves this is out

export const BIRDS = {
    robin: { name: "Basil", r: 0.42, density: 1.6, color: "#c8402d", ability: "No ability. Heavy all rounder." },
    tit: { name: "Pips", r: 0.32, density: 1.4, color: "#3d7fd1", ability: "Splits into three, fanned about 12 degrees." },
    swift: { name: "Dash", r: 0.38, density: 1.5, color: "#2b2d3a", ability: "Speed x1.9 along its heading. Strong against wood." },
    puffin: { name: "Boomer", r: 0.5, density: 1.5, color: "#f2efe6", ability: "Explodes (radius 3.2). Also explodes 1 s after its first impact. Strong on stone." },
    goose: { name: "Gran", r: 0.62, density: 1.5, color: "#fbfbf6", ability: "Drops an egg bomb straight down (radius 2.4) and hops upward." },
};

export const MATERIALS = {
    straw: { hp: 14, density: 0.25, friction: 0.5, restitution: 0.1, thr: 1.2, k: 6, points: 200 },
    wood: { hp: 25, density: 0.7, friction: 0.5, restitution: 0.1, thr: 1.5, k: 6, points: 350 },
    ice: { hp: 26, density: 0.6, friction: 0.2, restitution: 0.05, thr: 0.8, k: 6, points: 450 },
    stone: { hp: 40, density: 2.4, friction: 0.6, restitution: 0.05, thr: 1.5, k: 24, points: 700 },
    tnt: { hp: 8, density: 1, friction: 0.5, restitution: 0.1, thr: 1, k: 6, points: 300 },
};

export const CAT_TYPES = {
    kitten: { r: 0.4, hp: 15, points: 3000 },
    tabby: { r: 0.55, hp: 25, points: 5000 },
    fatcat: { r: 0.75, hp: 45, points: 8000 },
};

// Per-bird damage multipliers against a material.
const BIRD_MUL = { tit: { ice: 1.8 }, swift: { wood: 1.8 }, puffin: { stone: 1.8 } };

function clampPull(dx, dy) {
    const m = Math.hypot(dx, dy);
    if (m > MAX_PULL) return { dx: (dx * MAX_PULL) / m, dy: (dy * MAX_PULL) / m };
    return { dx, dy };
}

export function predict(dx, dy, n) {
    const p = clampPull(dx, dy);
    const px0 = SLING.x + p.dx;
    const py0 = SLING.y + p.dy;
    let vx = -p.dx * LAUNCH_K;
    let vy = -p.dy * LAUNCH_K;
    const path = [{ x: px0, y: py0 }];
    let x = px0;
    let y = py0;
    // Same semi-implicit Euler as planck: v += g*dt, then x += v*dt.
    const steps = Math.ceil((n * 0.08) / DT) + 2;
    for (let k = 1; k <= steps; k++) {
        vy -= GRAVITY * DT;
        x += vx * DT;
        y += vy * DT;
        path.push({ x, y });
    }
    const out = [];
    for (let j = 1; j <= n; j++) {
        const s = (j * 0.08) / DT;
        const k0 = Math.floor(s);
        const f = s - k0;
        const a = path[k0];
        const b = path[k0 + 1];
        out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    }
    return out;
}

export function createSim(level) {
    const world = new World({ gravity: Vec2(0, -GRAVITY) });
    const recs = new Map();
    const events = [];
    const blasts = [];
    const hitSeen = new Set();
    const queue = level.birds.slice();
    const stars = level.stars || [1, 2, 3];
    let nextId = 1;
    let time = 0;
    let phase = "aim";
    let score = 0;
    let flightT = 0;
    let quietT = 0;
    let winT = 0;
    let activeBird = null;
    let lostT = 0;
    const freshContacts = new Set();

    const ev = (name, fields) => events.push({ t: time, name, ...fields });

    // Static ground and ledges.
    const ground = world.createBody({ position: Vec2(20, -1) });
    ground.createFixture(Box(30, 1), { friction: 0.7 });
    for (const [x, y, w, h] of level.ground || []) {
        const ledge = world.createBody({ position: Vec2(x, y) });
        ledge.createFixture(Box(w / 2, h / 2), { friction: 0.6 });
        const rec = { id: nextId++, kind: "block", type: "stone", static: true, shape: "box", w, h, r: 0, hp: 1e9, maxHp: 1e9, body: ledge, dead: false };
        ledge.setUserData(rec);
        recs.set(rec.id, rec);
    }

    function addRec(rec, body) {
        rec.body = body;
        body.setUserData(rec);
        recs.set(rec.id, rec);
        return rec;
    }

    for (const [material, shape, x, y, w, h, angleDeg = 0] of level.blocks) {
        const mat = MATERIALS[material];
        if (!mat) throw new Error("unknown material " + material);
        const angle = (angleDeg * Math.PI) / 180;
        const id = nextId++;
        const rec = { id, kind: "block", type: material, static: false, shape, w, h, r: 0, hp: mat.hp, maxHp: mat.hp, dead: false, c1: false, c2: false };
        let body;
        if (shape === "box") {
            body = world.createBody({ type: "dynamic", position: Vec2(x, y), angle, angularDamping: 0.2 });
            body.createFixture(Box(w / 2, h / 2), { density: mat.density, friction: mat.friction, restitution: mat.restitution });
            rec.w = w;
            rec.h = h;
        } else if (shape === "circle") {
            body = world.createBody({ type: "dynamic", position: Vec2(x, y), angle, angularDamping: 0.2 });
            body.createFixture(Circle(w / 2), { density: mat.density, friction: mat.friction, restitution: mat.restitution });
            rec.r = w / 2;
            rec.shape = "circle";
        } else if (shape === "tri") {
            // Centroid-based vertices: base w at y=-h/3 below the centroid, apex at 2h/3 above.
            const cx = x;
            const cy = y - h / 6;
            const local = [
                { x: -w / 2, y: -h / 3 },
                { x: w / 2, y: -h / 3 },
                { x: 0, y: (2 * h) / 3 },
            ];
            body = world.createBody({ type: "dynamic", position: Vec2(cx, cy), angle, angularDamping: 0.2 });
            body.createFixture(Polygon(local.map((p) => Vec2(p.x, p.y))), { density: mat.density, friction: mat.friction, restitution: mat.restitution });
            rec.localVerts = local;
            rec.w = w;
            rec.h = h;
        } else {
            throw new Error("unknown shape " + shape);
        }
        addRec(rec, body);
    }

    for (const [type, x, y] of level.cats) {
        const ct = CAT_TYPES[type];
        if (!ct) throw new Error("unknown cat " + type);
        const body = world.createBody({ type: "dynamic", position: Vec2(x, y), angularDamping: 0.3 });
        body.createFixture(Circle(ct.r), { density: 1, friction: 0.5, restitution: 0.1 });
        const id = nextId++;
        addRec({ id, kind: "cat", type, shape: "circle", w: 0, h: 0, r: ct.r, hp: ct.hp, maxHp: ct.hp, dead: false }, body);
    }

    function makeBird(type, px, py, vx, vy, launched) {
        const b = BIRDS[type];
        const body = world.createBody({ type: "dynamic", position: Vec2(px, py), linearVelocity: Vec2(vx, vy), bullet: true, angularDamping: 0.3 });
        body.createFixture(Circle(b.r), { density: b.density, friction: 0.6, restitution: 0.2 });
        const id = nextId++;
        return addRec({ id, kind: "bird", type, shape: "circle", w: 0, h: 0, r: b.r, hp: 1, maxHp: 1, dead: false, launched, impacted: false, abilityUsed: false, restT: 0, slowT: 0, impactT: 0, fuse: null }, body);
    }

    function makeEgg(px, py, vx, vy) {
        const body = world.createBody({ type: "dynamic", position: Vec2(px, py), linearVelocity: Vec2(vx, vy), bullet: true });
        body.createFixture(Circle(0.2), { density: 2, friction: 0.5, restitution: 0.1 });
        const id = nextId++;
        return addRec({ id, kind: "egg", type: "egg", shape: "circle", w: 0, h: 0, r: 0.2, hp: 1, maxHp: 1, dead: false, born: time, touched: false }, body);
    }

    function destroy(rec) {
        if (rec.dead) return;
        rec.dead = true;
        recs.delete(rec.id);
        world.destroyBody(rec.body);
        if (activeBird === rec) activeBird = null;
    }

    function kill(rec) {
        if (rec.kind === "bird") ev("poof", { id: rec.id, type: rec.type, x: rec.body.getPosition().x, y: rec.body.getPosition().y });
        destroy(rec);
    }

    function checkCracks(rec) {
        const f = rec.hp / rec.maxHp;
        const p = rec.body.getPosition();
        if (!rec.c1 && f <= 0.5) {
            rec.c1 = true;
            ev("crack", { id: rec.id, type: rec.type, x: p.x, y: p.y });
        }
        if (!rec.c2 && f <= 0.25) {
            rec.c2 = true;
            ev("crack", { id: rec.id, type: rec.type, x: p.x, y: p.y });
        }
    }

    function blastAt(x, y, r, src) {
        blasts.push({ x, y, r, src });
    }

    function applyBlast(x, y, r, src) {
        ev("explode", { x, y, r });
        for (const rec of [...recs.values()]) {
            if (rec === src || rec.dead || rec.static) continue;
            const p = rec.body.getPosition();
            const dx = p.x - x;
            const dy = p.y - y;
            const d = Math.hypot(dx, dy);
            if (d >= r) continue;
            const f = 1 - d / r;
            const ux = d > 1e-6 ? dx / d : 0;
            const uy = d > 1e-6 ? dy / d : 1;
            const m = rec.body.getMass();
            rec.body.setAwake(true);
            rec.body.applyLinearImpulse(Vec2(ux * BLAST_DV * f * m, uy * BLAST_DV * f * m), p, true);
            if (rec.kind === "block" || rec.kind === "cat") {
                rec.hp -= BLAST_DMG * f;
                if (rec.kind === "block") checkCracks(rec);
            }
        }
    }

    function breakBlock(rec) {
        const mat = MATERIALS[rec.type];
        const p = rec.body.getPosition();
        const angle = rec.body.getAngle();
        const v = rec.body.getLinearVelocity();
        score += mat.points;
        ev("break", { id: rec.id, kind: "block", type: rec.type, w: rec.w, h: rec.h, r: rec.r, angle, vx: v.x, vy: v.y, x: p.x, y: p.y });
        ev("points", { points: mat.points, x: p.x, y: p.y });
        destroy(rec);
        if (rec.type === "tnt") blastAt(p.x, p.y, TNT_R, null);
    }

    function catDown(rec) {
        const p = rec.body.getPosition();
        const points = CAT_TYPES[rec.type].points;
        score += points;
        ev("catdown", { id: rec.id, points, x: p.x, y: p.y });
        ev("points", { points, x: p.x, y: p.y });
        destroy(rec);
    }

    function resolveDeaths() {
        for (let guard = 0; guard < 40; guard++) {
            let changed = false;
            for (const rec of [...recs.values()]) {
                if (rec.dead) continue;
                if (rec.kind === "block" && !rec.static && rec.hp <= 0) {
                    breakBlock(rec);
                    changed = true;
                } else if (rec.kind === "cat" && rec.hp <= 0) {
                    catDown(rec);
                    changed = true;
                }
            }
            while (blasts.length) {
                const b = blasts.shift();
                if (b.src && !b.src.dead) {
                    // bird or egg source: remove it
                    if (b.src.kind === "bird") kill(b.src);
                    else destroy(b.src);
                }
                applyBlast(b.x, b.y, b.r, b.src);
                changed = true;
            }
            if (!changed) break;
        }
    }

    function outOfWorld(p) {
        return p.x < WORLD_MIN_X || p.x > WORLD_MAX_X || p.y < WORLD_MIN_Y;
    }

    function catsAlive() {
        let n = 0;
        for (const rec of recs.values()) if (rec.kind === "cat" && !rec.dead) n++;
        return n;
    }

    function birdsAlive() {
        let n = 0;
        for (const rec of recs.values()) if (rec.kind === "bird" && !rec.dead) n++;
        return n;
    }

    function settle() {
        // the turn is over: no bird stays behind for the next one
        for (const rec of [...recs.values()]) if (rec.kind === "bird" && (queue.length > 0 || rec.fuse === null)) kill(rec);
        activeBird = null;
        if (queue.length === 0) {
            // last bird: wait for falling blocks, eggs and lit fuses before "lost"
            phase = "settling";
            quietT = 0;
            lostT = 0;
        } else {
            phase = "aim";
            ev("next", { type: queue[0] });
        }
    }

    // Post-solve: damage from normal impulses.
    world.on("post-solve", (contact, impulse) => {
        // damage only from impacts: the first solve after a contact begins (resting load does not hurt)
        const fresh = freshContacts.delete(contact);
        if (!fresh || time < SAFE_TIME) return;
        const n = contact.getManifold().pointCount;
        const normals = impulse.normalImpulses;
        let J = 0;
        for (let i = 0; i < n; i++) J += normals[i];
        if (J <= 0) return;
        const ba = contact.getFixtureA().getBody();
        const bb = contact.getFixtureB().getBody();
        applyHit(ba.getUserData(), ba, J, bb.getUserData(), bb);
        applyHit(bb.getUserData(), bb, J, ba.getUserData(), ba);
    });

    function applyHit(rec, body, J, other, otherBody) {
        if (!rec || rec.dead || rec.static || rec.kind === "egg") return;
        if (!body.isDynamic()) return;
        const m = body.getMass();
        if (m <= 0) return;
        const dv = J / m;
        if (dv < MIN_DV) return;
        const p = body.getPosition();
        if (!hitSeen.has(rec.id)) {
            hitSeen.add(rec.id);
            ev("hit", { kind: rec.kind, type: rec.type, power: Math.min(1, dv / 14), x: p.x, y: p.y });
        }
        if (rec.kind === "bird") return;
        let thr;
        let k;
        if (rec.kind === "cat") {
            thr = CAT_THR;
            k = CAT_DMG_K;
        } else {
            thr = MATERIALS[rec.type].thr;
            k = MATERIALS[rec.type].k;
        }
        if (rec.type === "fatcat" && other && other.kind === "bird") {
            const closing = J / m + J / otherBody.getMass();
            rec.hp -= Math.max(0, (dv - thr) * k, (closing - BIRD_CAT_THR) * BIRD_CAT_K);
            return;
        }
        if (dv <= thr) return;
        let mul = 1;
        if (other && other.kind === "bird" && BIRD_MUL[other.type] && BIRD_MUL[other.type][rec.type]) mul = BIRD_MUL[other.type][rec.type];
        rec.hp -= (dv - thr) * k * mul;
        if (rec.kind === "block") checkCracks(rec);
    }

    // Still on the way from the pull to the sling. A bird pulled far down starts against the ground,
    // which is not a hit: it would use up the ability (or light the puffin's fuse) on every high lob.
    function onSling(rec) {
        if (!rec.from) return false;
        const p = rec.body.getPosition();
        return Math.hypot(p.x - rec.from.x, p.y - rec.from.y) < rec.from.pull;
    }

    world.on("begin-contact", (contact) => {
        freshContacts.add(contact);
        const ra = contact.getFixtureA().getBody().getUserData();
        const rb = contact.getFixtureB().getBody().getUserData();
        for (const r of [ra, rb]) {
            if (!r || r.dead) continue;
            const other = r === ra ? rb : ra;
            if (r.kind === "bird" && !r.impacted && !(onSling(r) && (!other || other.static))) {
                r.impacted = true;
                if (r.type === "puffin") r.fuse = PUFFIN_FUSE;
            }
            if (r.kind === "egg") r.touched = true;
        }
    });

    function stepOnce() {
        hitSeen.clear();
        world.step(DT, VEL_ITER, POS_ITER);
        time += DT;

        const flying = phase === "flying";
        let anyFast = false;
        for (const rec of [...recs.values()]) {
            if (rec.dead) continue;
            const p = rec.body.getPosition();
            // An egg that lands before it is armed goes off as soon as it is: it may never touch anything new.
            if (rec.kind === "egg" && rec.touched && time - rec.born >= EGG_ARM) blastAt(p.x, p.y, EGG_R, rec);
            if (rec.kind === "bird" && rec.fuse !== null) {
                rec.fuse -= DT;
                if (rec.fuse <= 0) {
                    rec.fuse = null;
                    blastAt(p.x, p.y, BLAST_R, rec);
                }
            }
            if (rec.kind === "bird") {
                const v = rec.body.getLinearVelocity();
                if (Math.hypot(v.x, v.y) < REST_V) {
                    rec.restT += DT;
                    if (rec.restT >= REST_TIME) {
                        kill(rec);
                        continue;
                    }
                } else {
                    rec.restT = 0;
                }
                // a lit fuse always gets to go off
                if (rec.impacted && rec.fuse === null) {
                    rec.impactT += DT;
                    rec.slowT = Math.hypot(v.x, v.y) < SLOW_V ? rec.slowT + DT : 0;
                    if (rec.slowT >= SLOW_TIME || rec.impactT >= BIRD_LIFE) {
                        kill(rec);
                        continue;
                    }
                }
            }
            if (outOfWorld(p) || (rec.kind === "cat" && (p.x < 0 || p.x > VIEW_W))) {
                if (rec.kind === "cat") catDown(rec);
                else if (rec.kind === "bird") kill(rec);
                else destroy(rec);
                continue;
            }
            if (!rec.body.isDynamic()) continue;
            const v = rec.body.getLinearVelocity();
            if (Math.hypot(v.x, v.y) > QUIET_V) anyFast = true;
        }
        resolveDeaths();

        if (flying) {
            flightT += DT;
            quietT = anyFast ? 0 : quietT + DT;
            const launchedAsleep = activeBird && !activeBird.dead && !activeBird.body.isAwake();
            // After the last bird, a loss waits for falling blocks, eggs and lit fuses: they can still get a cat.
            let pending = queue.length === 0 && quietT < QUIET_TIME;
            for (const rec of recs.values()) if ((rec.kind === "egg" && queue.length === 0) || (rec.kind === "bird" && rec.fuse !== null)) pending = true;
            const done = flightT >= MAX_FLIGHT || (!pending && (birdsAlive() === 0 || quietT >= QUIET_TIME || launchedAsleep));
            if (done) {
                if (catsAlive() > 0) settle();
            }
        }

        if (phase === "settling") {
            let busy = false;
            for (const rec of recs.values()) {
                if (rec.dead) continue;
                if (rec.kind === "egg") busy = true;
                if (rec.kind === "bird" && rec.fuse !== null) busy = true;
                if (rec.body.isDynamic()) {
                    const v = rec.body.getLinearVelocity();
                    if (Math.hypot(v.x, v.y) > QUIET_V) busy = true;
                }
            }
            quietT = busy ? 0 : quietT + DT;
            lostT += DT;
            if (catsAlive() > 0 && (quietT >= QUIET_TIME || lostT >= MAX_FLIGHT)) {
                phase = "lost";
                ev("lost", {});
            }
        }

        if ((phase === "aim" || phase === "flying" || phase === "settling") && catsAlive() === 0) {
            winT += DT;
            if (winT >= WIN_DELAY) {
                phase = "won";
                score += BIRD_BONUS * queue.length;
                const got = stars.filter((s) => score >= s).length;
                ev("won", { score, stars: Math.min(3, got), birdsLeft: queue.length });
            }
        }
    }

    const sim = {
        step() {
            stepOnce();
        },
        launch(dx, dy) {
            if (phase !== "aim" || queue.length === 0) return false;
            const p = clampPull(dx, dy);
            if (Math.hypot(p.dx, p.dy) < 1e-6) return false;
            const type = queue.shift();
            const bird = makeBird(type, SLING.x + p.dx, SLING.y + p.dy, -p.dx * LAUNCH_K, -p.dy * LAUNCH_K, true);
            bird.from = { x: SLING.x + p.dx, y: SLING.y + p.dy, pull: Math.hypot(p.dx, p.dy) };
            activeBird = bird;
            phase = "flying";
            flightT = 0;
            quietT = 0;
            ev("launch", { type });
            return true;
        },
        ability() {
            if (phase !== "flying" || !activeBird || activeBird.dead) return false;
            const b = activeBird;
            // the puffin can still be set off by hand after it lands, before its fuse runs out
            if (b.abilityUsed || (b.impacted && b.type !== "puffin")) return false;
            const p = b.body.getPosition();
            const v = b.body.getLinearVelocity();
            if (b.type === "tit") {
                const speed = Math.hypot(v.x, v.y);
                const a0 = Math.atan2(v.y, v.x);
                b.abilityUsed = true;
                kill(b);
                for (const deg of [-TIT_SPREAD, 0, TIT_SPREAD]) {
                    const a = a0 + (deg * Math.PI) / 180;
                    const c = makeBird("tit", p.x, p.y, speed * Math.cos(a), speed * Math.sin(a), true);
                    c.abilityUsed = true;
                }
                activeBird = null;
                ev("ability", { type: "tit", x: p.x, y: p.y });
                return true;
            }
            if (b.type === "swift") {
                b.abilityUsed = true;
                b.body.setLinearVelocity(Vec2(v.x * SWIFT_MUL, v.y * SWIFT_MUL));
                ev("ability", { type: "swift", x: p.x, y: p.y });
                return true;
            }
            if (b.type === "puffin") {
                b.abilityUsed = true;
                activeBird = null;
                blastAt(p.x, p.y, BLAST_R, b);
                ev("ability", { type: "puffin", x: p.x, y: p.y });
                resolveDeaths();
                return true;
            }
            if (b.type === "goose") {
                b.abilityUsed = true;
                makeEgg(p.x, Math.max(p.y - 0.85, 0.2), 0, -1); // never inside the ground
                b.body.setLinearVelocity(Vec2(v.x, Math.max(v.y, 0) + 6));
                ev("ability", { type: "goose", x: p.x, y: p.y });
                return true;
            }
            // robin: no ability
            return false;
        },
        predict(dx, dy, n) {
            return predict(dx, dy, n);
        },
        get phase() {
            return phase;
        },
        get queue() {
            return queue.slice();
        },
        get score() {
            return score;
        },
        get time() {
            return time;
        },
        get bodies() {
            const out = [];
            for (const rec of recs.values()) {
                if (rec.dead) continue;
                const p = rec.body.getPosition();
                const view = {
                    id: rec.id,
                    kind: rec.kind,
                    type: rec.type,
                    x: p.x,
                    y: p.y,
                    angle: rec.body.getAngle(),
                    shape: rec.shape,
                    w: rec.w,
                    h: rec.h,
                    r: rec.r,
                    hp: Math.max(0, rec.hp),
                    maxHp: rec.maxHp,
                    launched: rec.kind === "bird" ? !!rec.launched : false,
                };
                if (rec.localVerts) {
                    const c = Math.cos(view.angle);
                    const s = Math.sin(view.angle);
                    view.verts = rec.localVerts.map((q) => ({ x: p.x + q.x * c - q.y * s, y: p.y + q.x * s + q.y * c }));
                }
                out.push(view);
            }
            return out;
        },
        takeEvents() {
            return events.splice(0, events.length);
        },
    };
    return sim;
}

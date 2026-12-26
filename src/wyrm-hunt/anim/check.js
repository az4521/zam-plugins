// Checks a baked clip for the faults that make an animation look wrong, frame by frame:
//
//   clipping   a part of the body passing into another (a wing through the chest)
//   ground     the body sinking below the ground it started on
//   sliding    a planted foot or wrist claw drifting
//   jerks      a joint changing speed abruptly
//
// Clipping uses a capsule around each bone, fitted to the vertices that bone moves most in
// the rest pose, and tests every vertex against the capsules of bones far from its own in
// the skeleton. Contacts that already exist in the rest pose (the model's own folds) are
// subtracted, so only what the animation adds is reported.
import * as THREE from "three";
import { ExtendedTriangle, MeshBVH } from "three-mesh-bvh";
import { strongestBone } from "../board/geometry.js";
import { FPS } from "./bake.js";

/** How far from its centre the dragon may reach before it pokes into the next hex (the hex's inner radius). */
const HEX_REACH = Math.sqrt(3) / 2;
/** The body part a bone belongs to, for grouping the report. */
function regionOf(name) {
    if (/^(Arm|Forearm|Finger|Claw|Elbow|Shoulder|Bone002)/.test(name)) return "wing" + (/R(\d|$)/.test(name) ? "R" : "L");
    if (/^(Thigh|Shin|Foot)/.test(name)) return "leg" + name.slice(-1);
    if (name.startsWith("Tail")) return "tail";
    if (/^(Spine00[5-9]|SkullControl)$/.test(name)) return "neck";
    if (/^(Head|Horn|Cheek|Jaw)/.test(name)) return "head";
    return "body";
}

/** The skeleton's bones with their depth and parent, for distances in the hierarchy. */
function hierarchy(bones) {
    const depth = new Map();
    const up = (b) => (b.parent && b.parent.isBone ? b.parent : null);
    for (const b of bones) {
        let d = 0;
        for (let p = up(b); p; p = up(p)) d++;
        depth.set(b, d);
    }
    return (x, y) => {
        let a = x;
        let b = y;
        let n = 0;
        while (a !== b) {
            if (depth.get(a) >= depth.get(b)) a = up(a);
            else b = up(b);
            n++;
            if (!a || !b) return 99;
        }
        return n;
    };
}

// scratch vectors, reused on every call so checking a clip allocates nothing per vertex
const segment = new THREE.Vector3();
const fromStart = new THREE.Vector3();

/** The distance from point `p` to the segment from `a` to `b`. */
function segmentDistance(p, a, b) {
    segment.subVectors(b, a);
    fromStart.subVectors(p, a);

    // how far along the segment the closest point lies, from 0 (at a) to 1 (at b)
    const lengthSq = segment.lengthSq();
    const along = lengthSq ? THREE.MathUtils.clamp(fromStart.dot(segment) / lengthSq, 0, 1) : 0;

    // what is left of fromStart after removing the part along the segment
    return fromStart.addScaledVector(segment, -along).length();
}

/** Every skinned vertex of the dragon, with the bone that moves it most. */
function vertices(dragon) {
    const out = [];
    dragon.root.traverse((mesh) => {
        if (!mesh.isSkinnedMesh) return;
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++) out.push({ mesh, i, bone: strongestBone(mesh, i), point: new THREE.Vector3() });
    });
    return out;
}

/** Moves each vertex's `point` to where the current pose puts it, in world space. */
function updateVertices(verts) {
    for (const vertex of verts) {
        vertex.mesh.getVertexPosition(vertex.i, vertex.point);
        vertex.point.applyMatrix4(vertex.mesh.matrixWorld);
    }
}

/** The first child bone, which a bone's capsule reaches to. */
const childOf = (bone) => bone.children.find((c) => c.isBone);

/**
 * Checks `clip` played on `dragon` through `mixer`. Returns the faults found, each with the
 * time it is worst at, sorted worst first. `from` and `to` limit the check to a part of the clip.
 * `layer(t)` poses something on top of it at time `t` (a blow's reaction, say) and returns a
 * function that takes it off again.
 */
export function checkClip(dragon, mixer, clip, { from = 0, to = clip.duration, layer = null } = {}) {
    const bones = Object.values(dragon.bones);
    const hops = hierarchy(bones);
    const verts = vertices(dragon);

    // the rest pose: capsules, the lowest point and the contacts the model has anyway
    mixer.stopAllAction();
    dragon.model.updateMatrixWorld(true);
    updateVertices(verts);
    const capsules = [];
    for (const bone of bones) {
        const child = childOf(bone);
        const mine = verts.filter((v) => v.bone === bone);
        if (!child || mine.length < 6) continue;
        const a = bone.getWorldPosition(new THREE.Vector3());
        const b = child.getWorldPosition(new THREE.Vector3());
        const dists = mine.map((v) => segmentDistance(v.point, a, b)).sort((x, y) => x - y);
        // an inner core: half the typical distance to the surface, so touching skin is not a fault
        capsules.push({ bone, child, r: dists[Math.floor(dists.length / 2)] * 0.5 });
    }
    const pairs = [];
    for (const c of capsules) {
        const far = new Set(bones.filter((bone) => hops(bone, c.bone) > 3 && regionOf(bone.name) !== regionOf(c.bone.name)));
        for (const v of verts) if (far.has(v.bone)) pairs.push({ v, c, key: regionOf(v.bone.name) + " into " + c.bone.name });
    }
    const frame = () => {
        const a = new Map();
        const ends = new Map(capsules.map((c) => [c, [c.bone.getWorldPosition(new THREE.Vector3()), c.child.getWorldPosition(new THREE.Vector3())]]));
        for (const { v, c, key } of pairs) {
            const [x, y] = ends.get(c);
            const depth = c.r - segmentDistance(v.point, x, y);
            if (depth <= 0) continue;
            if (!a.has(key) || a.get(key) < depth) a.set(key, depth);
        }
        return a;
    };
    const restContacts = frame();
    let restLow = Infinity;
    for (const v of verts) restLow = Math.min(restLow, v.point.y);
    // thin parts (the wing membranes) pass through each other without any capsule noticing:
    // test their surfaces for crossing. The rest pose is no baseline here: its raised wings
    // already cross each other behind the back.
    const surfaces = regionSurfaces(verts, sameRegion);
    const panels = regionSurfaces(verts, wingPanel);
    // a wing's skin already meets itself at the wrist, where every finger starts: triangles
    // crossing there in the rest pose are not faults
    const restCross = new Map();
    for (const panel of panels.values()) updateSurface(panel);
    for (const [a, b] of WING_SELF_PAIRS) {
        if (!panels.has(a) || !panels.has(b)) continue;
        const panelA = panels.get(a);
        const panelB = panels.get(b);
        if (surfacesCross(panelA, panelB)) restCross.set(a + "|" + b, crossingBones(panelA, panelB).ids);
    }
    const surfacePairs = [...SURFACE_PAIRS.map(([a, b]) => [surfaces, a, b]), ...WING_SELF_PAIRS.map(([a, b]) => [panels, a, b])];
    /** The surface pairs that cross in the current pose. */
    const crossings = () => {
        for (const surface of surfaces.values()) updateSurface(surface);
        for (const panel of panels.values()) updateSurface(panel);
        return surfacePairs.filter(([set, a, b]) => {
            if (!set.has(a) || !set.has(b)) return false;
            return surfacesCross(set.get(a), set.get(b));
        });
    };
    const crossTime = new Map(); // fault -> { value: seconds crossed, t: first time }

    const action = mixer.clipAction(clip);
    // a one-shot clip holds its last frame at its end, instead of wrapping round to its start
    if (!clip.userData.loop) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
    }
    action.play();
    const frames = Math.round(Math.min(to, clip.duration) * FPS);
    const planted = ["FootL", "FootR", "ClawL", "ClawR"].map((n) => dragon.bones[n]);
    // each foot's track on the ground: the clip's travel speed carries the body forward, so a
    // foot on the ground should move back by as much as the body moves on
    const tracks = planted.map(() => []);
    const held = clip.userData.loop && !clip.userData.speed;
    const worst = new Map(); // fault -> { value, t }
    const note = (key, value, t) => {
        if (!worst.has(key) || worst.get(key).value < value) worst.set(key, { value, t });
    };
    const prevQ = new Map();
    const prevW = new Map();
    for (let f = Math.round(from * FPS); f <= frames; f++) {
        const t = f / FPS;
        mixer.setTime(t);
        const takeOff = layer?.(t);
        dragon.model.updateMatrixWorld(true);
        updateVertices(verts);
        for (const [set, a, b] of crossings()) {
            const found = crossingBones(set.get(a), set.get(b), restCross.get(a + "|" + b));
            if (!found.hits) continue;
            const key = "clipping: " + a + " through " + b + " (seconds)";
            const c = crossTime.get(key) || { value: 0, t, hits: 0, where: "" };
            c.value += 1 / FPS;
            if (found.hits > c.hits) Object.assign(c, { t, hits: found.hits, where: found.where });
            crossTime.set(key, c);
        }
        for (const [key, depth] of frame()) {
            const extra = depth - (restContacts.get(key) || 0);
            if (extra > 0.01) note("clipping: " + key, extra, t);
        }
        // a clip in the air has no ground to sink into and no planted feet
        if (!clip.userData.airborne) {
            for (const v of verts) {
                const at = v.point;
                const sink = restLow - at.y;
                if (sink > 0.01) note("ground: " + regionOf(v.bone.name) + " (" + v.bone.name + ") below the base", sink, t);
                // a pose held in place (a loop that goes nowhere: idle, rear) should keep to the
                // dragon's hex, about 0.87 to its sides; strikes and steps may reach out
                const out = Math.hypot(at.x, at.z) - HEX_REACH;
                if (held && out > 0) note("outside the hex: " + regionOf(v.bone.name) + " (" + v.bone.name + ")", out, t);
            }
            planted.forEach((bone, i) => {
                const at = bone.getWorldPosition(new THREE.Vector3());
                at.z += clip.userData.speed * t;
                tracks[i].push({ at, t });
            });
        }
        for (const bone of bones) {
            const wq = bone.getWorldQuaternion(new THREE.Quaternion());
            if (prevQ.has(bone)) {
                const w = prevQ.get(bone).angleTo(wq) * FPS;
                if (prevW.has(bone)) {
                    const accel = Math.abs(w - prevW.get(bone)) * FPS;
                    if (accel > 80) note("jerk: " + bone.name, accel, t);
                }
                prevW.set(bone, w);
            }
            prevQ.set(bone, wq);
        }
        takeOff?.();
    }
    // a foot is on the ground while it is within 1.5 cm of its lowest point; within one such
    // contact it must not move along the ground (moving up or down is not sliding)
    planted.forEach((bone, i) => {
        const low = Math.min(...tracks[i].map((s) => s.at.y));
        let anchor = null;
        for (const s of tracks[i]) {
            if (s.at.y > low + 0.015) {
                anchor = null;
                continue;
            }
            if (!anchor) anchor = s.at;
            const drift = Math.hypot(s.at.x - anchor.x, s.at.z - anchor.z);
            if (drift > 0.01) note("sliding: " + bone.name, drift, s.t);
        }
    });
    mixer.stopAllAction();
    for (const [key, c] of crossTime) worst.set(key, c);
    return [...worst.entries()]
        .map(([fault, { value, t, where }]) => ({ fault: where ? fault + " at " + where : fault, value: +value.toFixed(3), t: +t.toFixed(2) }))
        .sort((x, y) => y.value - x.value);
}

/** Pairs of body parts whose surfaces must never cross. */
const SURFACE_PAIRS = [
    ["wingL", "wingR"],
    ["head", "neck"],
    ["wingL", "head"],
    ["wingR", "head"],
    ["wingL", "neck"],
    ["wingR", "neck"],
    ["wingL", "legL"],
    ["wingR", "legR"],
    ["wingL", "tail"],
    ["wingR", "tail"],
    ["tail", "legL"],
    ["tail", "legR"],
    ["tail", "body"],
];

/** A triangle's body part when all its corners belong to it (else null): the surfaces tested against each other in SURFACE_PAIRS. */
function sameRegion(tri) {
    const region = regionOf(tri[0].bone.name);
    return tri.every((v) => regionOf(v.bone.name) === region) ? region : null;
}

/**
 * The parts of a wing: the upper arm, the forearm, the four fingers and the inner edge that
 * runs to the body. Skin joins them where their bones meet, so two triangles moved by the
 * same part are neighbours in the skin; triangles that share no part must never cross.
 */
const WING_PARTS = [
    ["arm", /^(Arm|Shoulder)/],
    ["fore", /^(Forearm|Claw|Bone002)/],
    ["f1", /^Finger1/],
    ["f2", /^Finger2/],
    ["f3", /^Finger3/],
    ["f4", /^Finger4/],
    ["edge", /^Elbow/],
];
const wingPart = (name) => WING_PARTS.findIndex(([, re]) => re.test(name));

/** A wing triangle's panel, named by the first wing part among its corners (e.g. "wingR f2"), or null for the rest of the body. */
function wingPanel(tri) {
    const region = sameRegion(tri);
    if (!region || !region.startsWith("wing")) return null;
    const first = Math.min(...tri.map((v) => wingPart(v.bone.name)));
    return first < 0 ? null : region + " " + WING_PARTS[first][0];
}

/** The wing parts that move a triangle's corners, as bits (see WING_PARTS). */
function partsOf(tri) {
    return tri.reduce((bits, v) => (wingPart(v.bone.name) >= 0 ? bits | (1 << wingPart(v.bone.name)) : bits), 0);
}

/** Every pair of panels of one wing, for a wing folding through itself (crossingBones leaves out triangles that share a part). */
const WING_SELF_PAIRS = ["wingL", "wingR"].flatMap((wing) => WING_PARTS.flatMap(([a], i) => WING_PARTS.slice(i + 1).map(([b]) => [wing + " " + a, wing + " " + b])));

/** Triangles grouped into surfaces by `keyOf(tri)` (null leaves a triangle out), each as a geometry that surfacesCross keeps up to date. */
function regionSurfaces(verts, keyOf) {
    const byMesh = new Map();
    for (const v of verts) {
        if (!byMesh.has(v.mesh)) byMesh.set(v.mesh, []);
        byMesh.get(v.mesh)[v.i] = v;
    }
    const tris = new Map();
    for (const [mesh, list] of byMesh) {
        const index = mesh.geometry.index;
        for (let k = 0; k < index.count; k += 3) {
            const tri = [list[index.getX(k)], list[index.getX(k + 1)], list[index.getX(k + 2)]];
            const region = keyOf(tri);
            if (!region) continue;
            if (!tris.has(region)) tris.set(region, []);
            tris.get(region).push(tri);
        }
    }
    const out = new Map();
    for (const [region, list] of tris) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(list.length * 9), 3));
        out.set(region, { tris: list, geometry });
    }
    return out;
}

const identity = new THREE.Matrix4();

/**
 * Copies the current pose into a surface's triangles, then refits its bounding box and BVH.
 * The bounding box must be fresh: MeshBVH.intersectsGeometry reuses whatever box the other
 * geometry already has, and a box left over from an earlier pose hides crossings.
 */
function updateSurface(surface) {
    const position = surface.geometry.attributes.position;
    surface.tris.forEach((tri, k) => {
        tri.forEach((vertex, corner) => position.setXYZ(k * 3 + corner, vertex.point.x, vertex.point.y, vertex.point.z));
    });

    surface.geometry.computeBoundingBox();
    if (surface.bvh) surface.bvh.refit();
    else surface.bvh = new MeshBVH(surface.geometry);
}

/** Whether two surfaces cross in the current pose (both updated by updateSurface). */
function surfacesCross(a, b) {
    if (!a.geometry.boundingBox.intersectsBox(b.geometry.boundingBox)) return false;
    return b.bvh.intersectsGeometry(a.geometry, identity);
}

/**
 * Where two surfaces cross (positions already updated by updateSurface): the number of
 * crossing triangle pairs, the bones that move the crossing triangles most often, and the
 * pairs themselves (`ids`, as "a:b" triangle numbers). Pairs in `skip` are left out, and so
 * are triangles moved by a common wing part (neighbours in a wing's skin, see WING_PARTS).
 */
function crossingBones(a, b, skip = null) {
    const bvh = b.bvh;
    const pos = a.geometry.attributes.position;
    const tri = new ExtendedTriangle();
    const box = new THREE.Box3();
    const counts = new Map();
    const ids = new Set();
    a.parts ??= a.tris.map(partsOf);
    b.parts ??= b.tris.map(partsOf);
    for (let k = 0; k < a.tris.length; k++) {
        tri.a.fromBufferAttribute(pos, k * 3);
        tri.b.fromBufferAttribute(pos, k * 3 + 1);
        tri.c.fromBufferAttribute(pos, k * 3 + 2);
        tri.needsUpdate = true;
        box.setFromPoints([tri.a, tri.b, tri.c]);
        bvh.shapecast({
            intersectsBounds: (bounds) => bounds.intersectsBox(box),
            intersectsTriangle: (other, index) => {
                if (!other.intersectsTriangle(tri)) return false;
                // the BVH reorders its index; each triangle's first corner gives its original slot
                const first = b.geometry.index ? b.geometry.index.getX(index * 3) : index * 3;
                const j = Math.floor(first / 3);
                const id = k + ":" + j;
                if (a.parts[k] & b.parts[j]) return false;
                if (skip && skip.has(id)) return false;
                ids.add(id);
                const name = a.tris[k][0].bone.name + " x " + b.tris[j][0].bone.name;
                counts.set(name, (counts.get(name) || 0) + 1);
                return false;
            },
        });
    }
    const where = [...counts.entries()]
        .sort((x, y) => y[1] - x[1])
        .slice(0, 3)
        .map(([n]) => n)
        .join(", ");
    return { hits: ids.size, where, ids };
}

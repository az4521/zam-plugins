// Tells whether clips.json (see recording.js) and dwarf-falls.json (see falls.js) still match the code and the models they were made from.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const DWARVES = ["../models/dwarf-archer.glb", "../models/dwarf-netter.glb", "../models/dwarf-warden.glb"];
const CLIP_SOURCES = ["bake.js", "contact.js", "dragon-clips.js", "grip.js", "landings.js", "recording.js", "reload.js", "rig.js", "strikes.js", "../models/dragon.glb", ...DWARVES];
const FALL_SOURCES = ["dwarf-clips.js", "falls.js", "grip.js", "ragdoll.js", "recording.js", "../board/dwarf-model.js", "../board/geometry.js", "../board/models.js", ...DWARVES];

const read = (file) => readFileSync(new URL(file, import.meta.url));
/** How the Archer holds his crossbow in the clips: the ragdoll takes from all the clips how far an elbow bends. */
const recordedGrip = () => JSON.stringify(JSON.parse(read("clips.json")).grip);

function hashOf(files, more = "") {
    const hash = createHash("sha256");
    for (const file of files) hash.update(read(file));
    hash.update(more);
    return hash.digest("hex").slice(0, 16);
}

/** A hash of everything the recorded clips are made from. */
export const sourceHash = () => hashOf(CLIP_SOURCES);

/** A hash of everything the dwarves' recorded deaths are made from, but for the page that runs the ragdoll (fallSheet in harness.js). */
export const fallsHash = () => hashOf(FALL_SOURCES, recordedGrip());

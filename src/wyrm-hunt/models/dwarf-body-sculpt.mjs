// Sculpts a dwarf:
//
//   node src/wyrm-hunt/models/dwarf-body-sculpt.mjs <name> [file.glb]
//
// <name> is the last part of a file next to this one: "warden" sculpts dwarf-warden.mjs and writes
// dwarf-warden.glb, or the file named after it. It fails when he breaks a rule every dwarf keeps.
import { writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

const here = dirname(fileURLToPath(import.meta.url));
const [name, target] = process.argv.slice(2);
if (!name) throw new Error("name a dwarf: archer, warden, netter or body-plain");
const file = target ? resolve(target) : join(here, `dwarf-${name}.glb`);

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const { default: build } = await import(pathToFileURL(join(here, `dwarf-${name}.mjs`)).href);
const dwarf = build();
const faults = dwarf.faults();
if (faults.length) throw new Error(`dwarf-${name}.mjs: ${faults.join("; ")}`);
const bytes = await dwarf.toGlb();
writeFileSync(file, bytes);
const weapons = Object.entries(dwarf.weapons).map(([weapon, w]) => `, ${weapon} ${w.triangles}`);
console.log(`${basename(file)}: ${dwarf.triangles} triangles${weapons.join("")}, ${dwarf.vertices.length} vertices, ${(bytes.length / 1024).toFixed(0)} KB`);

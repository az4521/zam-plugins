// What a screen check found wrong (see reach.mjs and taps.mjs), as a list that compares with another build's.
//
// A fault is
//   at       where: the board, the size, the side and the moment
//   what     what is wrong
//   detail   the numbers, to print
//   amount   how bad it is, as a share: how much is covered, or how much of a finger's width is missing. None for
//            what is either wrong or not
//   kind     the line it is printed on together with others of its kind (none: with those of the same `what`)
//   isBroken nothing could be measured, or the page threw an error
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** How many places of a fault are printed; the file has them all. */
const MOST_PLACES = 3;
/** A known fault counts again when its amount has grown by more than this. */
const WORSE = 0.05;
const keyOf = ({ at, what }) => `${at}: ${what}`;

/** The faults an earlier run of the check `name` left in the folder `base`, for reportFaults; null without a folder. */
export function faultsIn(base, name) {
    if (!base) return null;
    const file = join(base, name + ".json");
    if (!existsSync(file)) throw new Error(`there is no ${file}: run look.mjs ${name} on the build to compare with first, with that folder as OUT`);
    return new Map(JSON.parse(readFileSync(file)).faults.map((fault) => [keyOf(fault), fault]));
}

/**
 * Saves the `found` numbers and the faults of a check as `<name>.json` in the folder `out`, prints the faults and
 * has the script fail when there are any. With `known` (see faultsIn), only faults count that are not among them or
 * have grown worse, and those that kept something from being measured.
 */
export function reportFaults(out, name, { found, faults }, known) {
    // the screens are measured side by side: their order says nothing
    const sorted = Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1)));
    const file = join(out, name + ".json");
    writeFileSync(file, JSON.stringify({ faults, found: sorted }, null, 1) + "\n");
    console.log(file);

    const isKnown = (fault) => {
        const before = known?.get(keyOf(fault));
        return !!before && !fault.isBroken && (fault.amount ?? 0) <= (before.amount ?? 0) + WORSE;
    };
    const describe = (fault) => {
        const before = known?.get(keyOf(fault));
        return fault.detail + (before?.detail && !fault.isBroken ? `, before: ${before.detail}` : "");
    };
    const counting = faults.filter((fault) => !isKnown(fault));
    for (const [line, all] of Map.groupBy(counting, ({ kind, what }) => kind || what)) {
        const places = all.slice(0, MOST_PLACES).map((fault) => fault.at + (fault.what === line ? "" : `, ${fault.what}`) + (fault.detail ? ` (${describe(fault)})` : ""));
        console.log(`FAIL  ${line}: ${places.join("; ")}${all.length > MOST_PLACES ? `; and ${all.length - MOST_PLACES} more` : ""}`);
    }
    console.log(`${name}: ${counting.length ? `${counting.length} ${known ? "new or worse " : ""}faults` : "passed"}${known ? `, ${faults.length - counting.length} known ones` : ""}`);
    if (counting.length) process.exitCode = 1;
}

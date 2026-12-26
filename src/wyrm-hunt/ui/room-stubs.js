// Stand-ins that let ui/room.js be imported in node: import this before it. The browser's
// window and document get just what the modules touch on import, and the modules that draw
// the interface are replaced.
import { vi } from "vitest";

vi.stubGlobal("window", { parent: null, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } });
window.parent = window;
vi.stubGlobal("document", { getElementById: () => null, documentElement: { dataset: {} } });
vi.stubGlobal("location", { search: "" });

vi.mock("./sync.js", () => ({ reloadRoom: () => Promise.resolve() }));
vi.mock("./members.js", () => ({ nameOf: (userId) => userId }));

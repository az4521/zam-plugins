// Entry of the online build: the game with online matches. The hooks go in before game.js
// runs, so the interface finds them when it first renders; the widget and --web builds start
// from game.js and leave all of this out.
import "./install.js";
import "../game.js";
import { start } from "./client.js";

start();

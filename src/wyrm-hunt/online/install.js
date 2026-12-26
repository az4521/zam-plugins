// Hands the interface what it needs for online matches (see `ui.online` in ui/state.js).
import {
    LobbyNotice,
    LobbyPanel,
    MatchOverlay,
    Rematch,
} from "../view/Online.jsx";
import { ui } from "../ui/state.js";
import { play, resign } from "./client.js";

ui.online = { play, resign, LobbyPanel, LobbyNotice, MatchOverlay, Rematch };

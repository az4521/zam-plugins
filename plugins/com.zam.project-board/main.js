// Zam plugin: Project Board Commands (com.zam.project-board)
//
// Adds cards to the room's project board from chat: /issue, /bug and /feature, and an
// "Add to project board" action on a message. The board is the Project Board widget
// (widgets/com.zam.project-board); this plugin writes the events that widget reads. The event
// format is documented in src/project-board/README.md. src/project-board/plugin.test.js feeds this
// file's ops through core.js validateOp and fold, so the two cannot drift apart.
//
// Written purely against the `zam` host API, like com.zam.dice: no app imports, no DOM.
// Metadata and the settings schema live in manifest.json; the schema is repeated here so the
// plugin can seed its own defaults.

const SETTINGS = [
    {
        key: "announce",
        type: "toggle",
        label: "Post a notice when a card is added",
        default: false,
        description: "Posts a short notice in the room when a card is added from chat.",
    },
];

const OP_TYPE = "moe.crafty.project_board";
const PING_TYPE = "moe.crafty.project_board.ping";
const COLUMN = "backlog";
const MAX_TITLE = 200;
const MAX_DESC = 4000;
const MAX_LABELS = 8;
const MAX_LABEL = 24;
const TYPE_FOR = { issue: "task", bug: "bug", feature: "feature" };
const MESSAGE_TYPES = ["m.text", "m.notice", "m.emote"];

// Text the user sees. Zam picks the language from <html lang>.
export const MESSAGES = {
    en: {
        "command.issue.description": "Add a task to the project board, e.g. /issue Fix the login page",
        "command.bug.description": "Add a bug to the project board, e.g. /bug Crash on startup",
        "command.feature.description": "Add a feature to the project board, e.g. /feature Dark mode",
        "usage": "Usage: /{command} title. Put a description on the lines below. #label, !high and !low are optional.",
        "action.label": "Add to project board",
        "added": "Added to the board: {title}",
        "failed.noRoom": "The room's create event is not loaded, so the card was not added. Try again.",
        "failed.send": "Could not add the card to the board. Try again.",
        "announce": "Added to the project board: {title}",
        "source": "From {sender}: {link}",
        "untitled": "Message from {sender}",
    },
    aii: {
        // Needs a native Assyrian Neo-Aramaic translation; English until then.
        "command.issue.description": "Add a task to the project board, e.g. /issue Fix the login page",
        "command.bug.description": "Add a bug to the project board, e.g. /bug Crash on startup",
        "command.feature.description": "Add a feature to the project board, e.g. /feature Dark mode",
        "usage": "Usage: /{command} title. Put a description on the lines below. #label, !high and !low are optional.",
        "action.label": "Add to project board",
        "added": "Added to the board: {title}",
        "failed.noRoom": "The room's create event is not loaded, so the card was not added. Try again.",
        "failed.send": "Could not add the card to the board. Try again.",
        "announce": "Added to the project board: {title}",
        "source": "From {sender}: {link}",
        "untitled": "Message from {sender}",
    },
    de: {
        "command.issue.description": "Aufgabe zur Projekt-Pinnwand hinzufügen, z. B. /issue Login-Seite reparieren",
        "command.bug.description": "Fehler zur Projekt-Pinnwand hinzufügen, z. B. /bug Absturz beim Start",
        "command.feature.description": "Funktion zur Projekt-Pinnwand hinzufügen, z. B. /feature Dunkler Modus",
        "usage": "Verwendung: /{command} Titel. Eine Beschreibung kann in den folgenden Zeilen stehen. #Label, !high und !low sind optional.",
        "action.label": "Zur Projekt-Pinnwand hinzufügen",
        "added": "Zur Pinnwand hinzugefügt: {title}",
        "failed.noRoom": "Das Erstellungsereignis des Raums ist nicht geladen, daher wurde die Karte nicht hinzugefügt. Versuche es erneut.",
        "failed.send": "Die Karte konnte nicht zur Pinnwand hinzugefügt werden. Versuche es erneut.",
        "announce": "Zur Projekt-Pinnwand hinzugefügt: {title}",
        "source": "Von {sender}: {link}",
        "untitled": "Nachricht von {sender}",
    },
    es: {
        "command.issue.description": "Añade una tarea al tablero del proyecto, p. ej. /issue Arreglar la página de inicio",
        "command.bug.description": "Añade un error al tablero del proyecto, p. ej. /bug Se cierra al iniciar",
        "command.feature.description": "Añade una función al tablero del proyecto, p. ej. /feature Modo oscuro",
        "usage": "Uso: /{command} título. Puedes escribir una descripción en las líneas siguientes. #etiqueta, !high y !low son opcionales.",
        "action.label": "Añadir al tablero del proyecto",
        "added": "Añadido al tablero: {title}",
        "failed.noRoom": "No se ha cargado el evento de creación de la sala, así que la tarjeta no se añadió. Inténtalo de nuevo.",
        "failed.send": "No se pudo añadir la tarjeta al tablero. Inténtalo de nuevo.",
        "announce": "Añadido al tablero del proyecto: {title}",
        "source": "De {sender}: {link}",
        "untitled": "Mensaje de {sender}",
    },
    fr: {
        "command.issue.description": "Ajoute une tâche au tableau du projet, par ex. /issue Corriger la page de connexion",
        "command.bug.description": "Ajoute un bogue au tableau du projet, par ex. /bug Plantage au démarrage",
        "command.feature.description": "Ajoute une fonctionnalité au tableau du projet, par ex. /feature Mode sombre",
        "usage": "Utilisation : /{command} titre. Ajoutez une description sur les lignes suivantes. #étiquette, !high et !low sont facultatifs.",
        "action.label": "Ajouter au tableau du projet",
        "added": "Ajouté au tableau : {title}",
        "failed.noRoom": "L'événement de création du salon n'est pas chargé, la carte n'a donc pas été ajoutée. Réessayez.",
        "failed.send": "Impossible d'ajouter la carte au tableau. Réessayez.",
        "announce": "Ajouté au tableau du projet : {title}",
        "source": "De {sender} : {link}",
        "untitled": "Message de {sender}",
    },
    ja: {
        "command.issue.description": "プロジェクトボードにタスクを追加します。例: /issue ログイン画面を直す",
        "command.bug.description": "プロジェクトボードにバグを追加します。例: /bug 起動時にクラッシュする",
        "command.feature.description": "プロジェクトボードに機能を追加します。例: /feature ダークモード",
        "usage": "使い方: /{command} タイトル。2行目以降に説明を書けます。#ラベル、!high、!low は省略できます。",
        "action.label": "プロジェクトボードに追加",
        "added": "ボードに追加しました: {title}",
        "failed.noRoom": "ルームの作成イベントが読み込まれていないため、カードを追加しませんでした。もう一度試してください。",
        "failed.send": "カードをボードに追加できませんでした。もう一度試してください。",
        "announce": "プロジェクトボードに追加しました: {title}",
        "source": "送信者: {sender} {link}",
        "untitled": "{sender} のメッセージ",
    },
    pt: {
        "command.issue.description": "Adiciona uma tarefa ao quadro do projeto, ex.: /issue Corrigir a página de login",
        "command.bug.description": "Adiciona um bug ao quadro do projeto, ex.: /bug Trava ao abrir",
        "command.feature.description": "Adiciona uma funcionalidade ao quadro do projeto, ex.: /feature Modo escuro",
        "usage": "Uso: /{command} título. Escreva uma descrição nas linhas seguintes. #etiqueta, !high e !low são opcionais.",
        "action.label": "Adicionar ao quadro do projeto",
        "added": "Adicionado ao quadro: {title}",
        "failed.noRoom": "O evento de criação da sala não está carregado, então o cartão não foi adicionado. Tente de novo.",
        "failed.send": "Não foi possível adicionar o cartão ao quadro. Tente de novo.",
        "announce": "Adicionado ao quadro do projeto: {title}",
        "source": "De {sender}: {link}",
        "untitled": "Mensagem de {sender}",
    },
    ru: {
        "command.issue.description": "Добавить задачу на доску проекта, например: /issue Исправить экран входа",
        "command.bug.description": "Добавить ошибку на доску проекта, например: /bug Падает при запуске",
        "command.feature.description": "Добавить функцию на доску проекта, например: /feature Тёмная тема",
        "usage": "Использование: /{command} заголовок. Описание можно написать на следующих строках. #метка, !high и !low необязательны.",
        "action.label": "Добавить на доску проекта",
        "added": "Добавлено на доску: {title}",
        "failed.noRoom": "Событие создания комнаты не загружено, поэтому карточка не добавлена. Попробуйте снова.",
        "failed.send": "Не удалось добавить карточку на доску. Попробуйте снова.",
        "announce": "Добавлено на доску проекта: {title}",
        "source": "От {sender}: {link}",
        "untitled": "Сообщение от {sender}",
    },
    uk: {
        "command.issue.description": "Додати завдання на дошку проєкту, наприклад: /issue Виправити екран входу",
        "command.bug.description": "Додати помилку на дошку проєкту, наприклад: /bug Вилітає під час запуску",
        "command.feature.description": "Додати функцію на дошку проєкту, наприклад: /feature Темна тема",
        "usage": "Використання: /{command} заголовок. Опис можна написати в наступних рядках. #мітка, !high і !low необов'язкові.",
        "action.label": "Додати на дошку проєкту",
        "added": "Додано на дошку: {title}",
        "failed.noRoom": "Подію створення кімнати не завантажено, тож картку не додано. Спробуйте знову.",
        "failed.send": "Не вдалося додати картку на дошку. Спробуйте знову.",
        "announce": "Додано на дошку проєкту: {title}",
        "source": "Від {sender}: {link}",
        "untitled": "Повідомлення від {sender}",
    },
    zh: {
        "command.issue.description": "向项目看板添加任务，例如 /issue 修复登录页面",
        "command.bug.description": "向项目看板添加缺陷，例如 /bug 启动时崩溃",
        "command.feature.description": "向项目看板添加功能，例如 /feature 深色模式",
        "usage": "用法：/{command} 标题。描述可写在后面几行。#标签、!high、!low 可选。",
        "action.label": "添加到项目看板",
        "added": "已添加到看板：{title}",
        "failed.noRoom": "尚未加载房间的创建事件，因此没有添加卡片。请重试。",
        "failed.send": "无法将卡片添加到看板，请重试。",
        "announce": "已添加到项目看板：{title}",
        "source": "来自 {sender}：{link}",
        "untitled": "来自 {sender} 的消息",
    },
};

// Plain-JS copy of translator() in src/plugin-i18n/index.ts; keep in step.
function translator(catalogues, tag = globalThis.document?.documentElement.lang ?? "") {
    const base = tag.toLowerCase().split("-")[0];
    const language = Object.hasOwn(catalogues, base) ? base : "en";
    const plurals = new Intl.PluralRules(language === "aii" ? "en" : language);
    return (key, params = {}) => {
        const message = catalogues[language][key] ?? catalogues.en[key];
        const text =
            typeof message === "string"
                ? message
                : (message[plurals.select(Number(params.count))] ?? message.other ?? "");
        return text.replace(/\{(\w+)\}/g, (whole, name) =>
            name in params ? String(params[name]) : whole,
        );
    };
}
const t = translator(MESSAGES);

// ---- pure helpers (exported for plugin.test.js) ----

/**
 * The card from a command's text. The first non-blank line is the title; the lines after it are the
 * description. "#word" tokens in that line become labels (up to 8, each up to 24 characters), and
 * "!high" or "!low" sets the priority; both are removed from the title. "#123" stays in the title.
 * Returns null when nothing is left for a title.
 */
export function parseCardText(text) {
    const lines = String(text ?? "")
        .replace(/\r\n?/g, "\n")
        .split("\n");
    let i = 0;
    while (i < lines.length && lines[i].trim() === "") i++;
    if (i >= lines.length) return null;
    const words = [];
    const labels = [];
    let prio = "normal";
    for (const word of lines[i].trim().split(/\s+/)) {
        const lower = word.toLowerCase();
        if (lower === "!high" || lower === "!low") {
            prio = lower.slice(1);
            continue;
        }
        const label = word.slice(1);
        if (
            /^#[^\s#]+$/.test(word) &&
            !/^#\d+$/.test(word) &&
            label.length <= MAX_LABEL &&
            labels.length < MAX_LABELS
        ) {
            if (labels.indexOf(label) === -1) labels.push(label);
            continue;
        }
        words.push(word);
    }
    const title = words.join(" ").slice(0, MAX_TITLE).trim();
    if (!title) return null;
    const desc = lines
        .slice(i + 1)
        .join("\n")
        .trim()
        .slice(0, MAX_DESC);
    return { title, desc, labels, prio };
}

/** The body without a reply fallback (the "> quoted" lines and the blank line after them), when the message is a reply. */
export function stripReplyFallback(body, content) {
    const text = String(body ?? "").replace(/\r\n?/g, "\n");
    const rel = content && content["m.relates_to"];
    if (!rel || !rel["m.in_reply_to"]) return text;
    const lines = text.split("\n");
    let i = 0;
    while (i < lines.length && lines[i].startsWith(">")) i++;
    if (i > 0 && lines[i] === "") i++;
    return lines.slice(i).join("\n");
}

/** The title and description of a card made from a message: the first line, then the full text and a source line. */
export function messageCard(text, suffix, untitled) {
    const lines = String(text ?? "").split("\n");
    const first = lines.find((l) => l.trim() !== "") ?? "";
    const title = (first.trim() || untitled).slice(0, MAX_TITLE);
    const room = Math.max(0, MAX_DESC - suffix.length - 2);
    const body = String(text ?? "")
        .trim()
        .slice(0, room);
    return { title, desc: body ? body + "\n\n" + suffix : suffix };
}

/** The content of one card op, as core.js validateOp reads it. No rank: the board places the card last. */
export function buildCardContent(card) {
    return {
        v: 1,
        kind: "card",
        id: card.id,
        set: {
            title: card.title,
            desc: card.desc,
            col: COLUMN,
            type: card.type,
            prio: card.prio,
            labels: card.labels.slice(0, MAX_LABELS),
            assignee: "",
        },
        "m.relates_to": { rel_type: OP_TYPE, event_id: card.eventId },
    };
}

function randomId() {
    const a = new Uint8Array(12);
    if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

// The room's m.room.create event id, from the loaded state, else from the server. The board reads
// its relations from this event, so an unrelated id would lose the card: null means do not send.
export async function createEventId(zam, roomId) {
    const client = zam.unsafe.getClient();
    if (!client) return null;
    try {
        const room = client.getRoom ? client.getRoom(roomId) : null;
        if (room) {
            const state = room.getLiveTimeline().getState("f") || room.currentState;
            const ev = state ? state.getStateEvents("m.room.create", "") : null;
            const id = ev && typeof ev.getId === "function" ? ev.getId() : null;
            if (id) return id;
        }
    } catch (_) {
        /* fall through to the server */
    }
    try {
        const events = client.roomState ? await client.roomState(roomId) : [];
        for (const ev of Array.isArray(events) ? events : []) {
            const type = ev.type ?? (typeof ev.getType === "function" ? ev.getType() : "");
            const id = ev.event_id ?? (typeof ev.getId === "function" ? ev.getId() : null);
            if (type === "m.room.create" && typeof id === "string" && id) return id;
        }
    } catch (_) {
        /* no create event */
    }
    return null;
}

/** Adds one card to the room's board. Throws with a user-facing reason when nothing was added. */
async function addCard(zam, roomId, fields) {
    const eventId = await createEventId(zam, roomId);
    if (!eventId) throw new Error(t("failed.noRoom"));
    const id = randomId();
    const content = buildCardContent({ id, eventId, ...fields });
    try {
        await zam.matrix.sendEvent(roomId, OP_TYPE, content);
    } catch (_) {
        throw new Error(t("failed.send"));
    }
    // Open boards catch up at once. The card counts as added even if only the ping fails.
    try {
        await zam.matrix.sendEvent(roomId, PING_TYPE, { v: 1 });
    } catch (_) {
        /* boards still catch up on their own */
    }
    return id;
}

async function confirm(zam, roomId, title) {
    zam.ui.notify({ body: t("added", { title }) });
    if (zam.settings.get("announce", false) === true) {
        try {
            await zam.matrix.sendMessage(roomId, { msgtype: "m.notice", body: t("announce", { title }) });
        } catch (_) {
            /* the card is on the board either way */
        }
    }
}

export function onload(zam) {
    zam.settings.define(SETTINGS);

    for (const name of Object.keys(TYPE_FOR)) {
        zam.commands.register({
            name,
            description: t("command." + name + ".description"),
            argKind: "text",
            async run({ roomId, arg }) {
                const parsed = parseCardText(arg);
                if (!parsed) {
                    // Nothing to add: a local hint, and nothing is sent.
                    zam.ui.notify({ body: t("usage", { command: name }) });
                    return;
                }
                // A failure throws, so Zam keeps the typed command in the composer and shows the reason.
                await addCard(zam, roomId, { ...parsed, type: TYPE_FOR[name], prio: parsed.prio });
                await confirm(zam, roomId, parsed.title);
            },
        });
    }

    zam.messages.addAction({
        id: "add-to-project-board",
        label: t("action.label"),
        when: ({ msgtype }) => MESSAGE_TYPES.indexOf(msgtype) !== -1,
        async onSelect({ roomId, eventId }) {
            const ev = zam.matrix.getEvent(roomId, eventId);
            if (!ev) {
                zam.ui.notify({ body: t("failed.send") });
                return;
            }
            const content = ev.content || {};
            const body = typeof content.body === "string" ? content.body : "";
            const link = "https://matrix.to/#/" + roomId + "/" + eventId;
            const suffix = t("source", { sender: ev.sender, link });
            const text = stripReplyFallback(body, content);
            const card = messageCard(text, suffix, t("untitled", { sender: ev.sender }));
            try {
                await addCard(zam, roomId, { title: card.title, desc: card.desc, labels: [], prio: "normal", type: "task" });
            } catch (err) {
                zam.ui.notify({ body: err.message });
                return;
            }
            await confirm(zam, roomId, card.title);
        },
    });
}

export function onunload() {}

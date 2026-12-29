/** Opens and saves the document in the editor's page, for the plugin. */
import { installServerlessImagePipeline } from "../vendor/guards/image-pipeline";
import { installLongActionLeakGuard } from "../vendor/guards/long-action";
import { installFontLoadAcceleration } from "../vendor/guards/font-loading";
import { installFetchFontsGuard } from "../vendor/guards/fetch-fonts";
import { installX2tWorkerProxy } from "../vendor/guards/x2t-worker";
import { installSeriesSettingsGuard } from "../vendor/guards/series-settings";
import { installStdevaGuard } from "../vendor/guards/stdeva";
import { installHintFallbackGuard } from "../vendor/guards/hint-fallback";
import { installBadImageUrlGuard } from "../vendor/guards/bad-image-url";
import { installCommentSelectionGuard } from "../vendor/guards/comment-selection";
const w = window as any,
    fs = w.__zamfs,
    { post, blobUrl, pathOf, RealWorker } = fs;
const X2T = "sdkjs/common/wasm/x2t/";
const FORMAT: Record<string, number> = {
    docx: 65,
    odt: 67,
    rtf: 68,
    pptx: 129,
    odp: 131,
    xlsx: 257,
    ods: 259,
    pdf: 513,
};

// The converter's worker: blob: workers cannot find files by path, so it is given their addresses.
class X2tWorker {
    onmessage: any = null;
    onerror: any = null;
    real: any = null;
    dead = false;
    queue: any[] = [];
    constructor() {
        (async () => {
            const [helper, script, wasm] = await Promise.all(
                ["x2t_helper.js", "x2t.js", "x2t.wasm.br"].map((f) =>
                    blobUrl(X2T + f),
                ),
            );
            const src = `importScripts(${JSON.stringify(helper)});const c=AscCommon.x2t;c.SCRIPT_PATH=${JSON.stringify(script)};c.WASM_PATH=${JSON.stringify(wasm)};
onmessage=async e=>{const{id,op,payload:p,fonts}=e.data;try{c.setFontSources(fonts||[]);const r=await(op==="convertToBin"?c.convertToBin(p.data,p.fileName,p.fileExt):c.convertFromBin(p.request));postMessage({id,ok:true,result:r})}catch(x){postMessage({id,ok:false,error:String(x&&x.message||x)})}}`;
            if (this.dead) return;
            this.real = new RealWorker(
                URL.createObjectURL(
                    new Blob([src], { type: "text/javascript" }),
                ),
            );
            this.real.onmessage = (e: any) => this.onmessage?.(e);
            this.real.onerror = (e: any) => this.onerror?.(e);
            for (const m of this.queue) this.real.postMessage(m);
        })().catch((e) => this.onerror?.({ message: String(e) }));
    }
    async postMessage(m: any) {
        const fonts = await Promise.all(
            (m.fonts || []).map(async (f: any) =>
                f.bytes
                    ? f
                    : {
                          ...f,
                          url: await blobUrl("fonts/" + f.url.split("/").pop()),
                      },
            ),
        );
        m = { ...m, fonts: fonts.filter((f: any) => f.url) };
        this.real ? this.real.postMessage(m) : this.queue.push(m);
    }
    terminate() {
        this.dead = true;
        this.real?.terminate();
    }
}
w.Worker = function (u: any, o: any) {
    if (String(u).includes("x2t.worker")) return new X2tWorker();
    // Spell checking is off, and its dictionaries are not shipped.
    if (/spell\.js/.test(String(u)))
        return Object.assign(new EventTarget(), {
            postMessage() {},
            terminate() {},
        });
    return new RealWorker(u, o);
};

let saving = false;
function installSave() {
    const api = w.Asc?.editor,
        x2t = w.AscCommon?.x2t;
    if (!api?.asc_Save || !x2t?.downloadFile || !w.Asc.asc_CDownloadOptions)
        return false;
    if (w.__zamSave) return true;
    // There is no server to save to: Save asks the plugin, which asks the user.
    api.autoSaveGap = api.autoSaveGapFast = api.autoSaveGapRealTime = 0;
    api.asc_setAutoSaveGap = function () {
        this.autoSaveGap = 0;
    };
    const save = api.asc_Save;
    api.asc_Save = function (auto: any, undo: any) {
        if (auto) return save.call(this, auto, undo);
        post({ type: "save-requested" });
        return true;
    };
    const convert = x2t.convertFromBin;
    x2t.convertFromBin = function (request: any) {
        return convert.call(this, request).catch((e: any) => {
            saving = false;
            post({ type: "save-error", text: String(e?.message || e) });
            throw e;
        });
    };
    x2t.downloadFile = (data: any, name: string) => {
        const b =
            data instanceof ArrayBuffer
                ? data.slice(0)
                : new Uint8Array(data).slice().buffer;
        if (saving) {
            saving = false;
            post({ type: "saved", name, data: b }, [b]);
        }
    };
    return (w.__zamSave = true);
}
w.__zamEditorHook = () => {
    fs.listen();
    const t = setInterval(() => {
        let all = true;
        for (const g of [
            installServerlessImagePipeline,
            installLongActionLeakGuard,
            installFontLoadAcceleration,
            installFetchFontsGuard,
            installX2tWorkerProxy,
            installSave,
        ])
            try {
                if (!(g as any)(window)) all = false;
            } catch {
                all = false;
            }
        for (const g of [
            installSeriesSettingsGuard,
            installStdevaGuard,
            installHintFallbackGuard,
            installBadImageUrlGuard,
            installCommentSelectionGuard,
        ])
            try {
                (g as any)(window);
            } catch {}
        if (all) {
            clearInterval(t);
            w.__zamReady = true;
        }
    }, 50);
};
const tell = (command: string, data: any) =>
    window.dispatchEvent(
        new MessageEvent("message", {
            data:
                command === "openDocumentFromBinary"
                    ? { command, data }
                    : JSON.stringify({ command, data }),
            origin: location.origin,
        }),
    );
/** On a phone: no rulers, slide list or notes, and the page as wide as the screen. */
function fitPhone() {
    const t = setInterval(() => {
        const api = w.Asc?.editor;
        if (!api?.isDocumentLoadComplete) return;
        clearInterval(t);
        for (const [name, ...args] of [
            ["asc_SetViewRulers", false],
            ["ShowThumbnails", false],
            ["asc_ShowNotes", false],
            ["zoomFitToWidth"],
        ])
            try {
                api[name as string]?.(...args);
            } catch {}
    }, 200);
}
w.__zamOn = async (d: any) => {
    if (d.type === "open") {
        const pdf = d.fileType === "pdf";
        tell("init", { config: { ...d.config, canRequestClose: false } });
        tell("openDocument", {
            doc: {
                title: d.name,
                url: URL.createObjectURL(new Blob([d.data])),
                fileType: d.fileType,
                key: "doc" + Date.now(),
                permissions: {
                    edit: !d.readonly,
                    download: true,
                    print: false,
                    chat: false,
                    protect: false,
                },
                ...(pdf ? { isForm: false, localOpenFromBinary: true } : {}),
            },
        });
        if (pdf) tell("openDocumentFromBinary", d.data);
        if (d.small) fitPhone();
    } else if (d.type === "save") {
        const api = w.Asc.editor;
        try {
            for (
                let i = 0;
                i < 50 &&
                (!w.__zamReady ||
                    !api.isDocumentLoadComplete ||
                    api.isLongAction?.());
                i++
            )
                await new Promise((r) => setTimeout(r, 200));
            saving = true;
            api.asc_DownloadAs(
                new w.Asc.asc_CDownloadOptions(FORMAT[d.fileType]),
            );
        } catch (e) {
            saving = false;
            post({ type: "save-error", text: String(e) });
        }
    }
};

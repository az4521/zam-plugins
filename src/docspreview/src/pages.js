// Splits flowing content into pages. Measured at real size (no zoom).
const MAX_SHEETS = 500;

/** Splits a paragraph at the page end; returns the rest, or null if impossible. */
function splitText(el, limit) {
    const doc = el.ownerDocument;
    const walker = doc.createTreeWalker(el, 4);
    const nodes = [];
    let total = 0;
    for (let n; (n = walker.nextNode()); ) {
        nodes.push([n, total]);
        total += n.length;
    }
    if (total < 80 || el.querySelector("img,table")) return null;
    const range = doc.createRange();
    const at = (k) => {
        const [node, start] = nodes.findLast(([, s]) => s <= k);
        return [node, k - start];
    };
    let lo = 0, hi = total;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        range.setStart(el, 0);
        range.setEnd(...at(mid));
        if (range.getBoundingClientRect().bottom <= limit) lo = mid;
        else hi = mid - 1;
    }
    const space = el.textContent.lastIndexOf(" ", lo);
    if (space < 20) return null;
    range.setStart(...at(space + 1));
    range.setEnd(el, el.childNodes.length);
    const rest = el.cloneNode(false);
    rest.append(range.extractContents());
    rest.style.textIndent = "0";
    rest.style.marginTop = "0";
    if (doc.defaultView.getComputedStyle(el).textAlign === "justify") el.style.textAlignLast = "justify";
    return rest;
}

/** Moves the rows that do not fit into another table. */
function splitTable(table, limit) {
    const rows = [...table.rows];
    const first = rows.findIndex((r) => r.getBoundingClientRect().bottom > limit);
    if (first < 1) return null;
    const rest = table.cloneNode(false);
    const body = rest.createTBody();
    body.append(...rows.slice(first));
    return rest;
}

/**
 * `items`: nodes to place. `newPage()` creates a page and returns {body, limit()}.
 * An <hr> forces a page break.
 */
export function flow(items, newPage, max = MAX_SHEETS) {
    const queue = [...items];
    let page = newPage(), count = 1;
    const next = () => {
        page = newPage();
        count++;
    };
    while (queue.length && count <= max) {
        const el = queue.shift();
        if (el.nodeName === "HR") {
            el.remove();
            if (page.body.childElementCount && count < MAX_SHEETS) next();
            continue;
        }
        page.body.append(el);
        if (el.nodeType !== 1 || count >= MAX_SHEETS) continue;
        const limit = page.limit();
        if (el.getBoundingClientRect().bottom <= limit + 1) continue;
        const table = el.nodeName === "TABLE" ? el : el.firstElementChild?.nodeName === "TABLE" && el.childElementCount === 1 ? el.firstElementChild : null;
        const rest = table ? splitTable(table, limit) : splitText(el, limit);
        if (rest) {
            queue.unshift(rest);
            next();
        } else if (page.body.childElementCount > 1) {
            el.remove();
            next();
            queue.unshift(el);
        } // if it is alone on the page (huge image), the page grows
    }
}

/** Turns a flowing container into `width` x `height` px pages. */
/** With `max`, only about that many pages are laid out; `out.more` says so. */
export async function sheetsOf(source, { width, height, padding }, max) {
    await Promise.all([...source.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
    const out = document.createElement("div");
    const lab = document.createElement("div");
    lab.style.cssText = `position:fixed;left:-20000px;top:0;visibility:hidden;width:${width}px`;
    lab.append(out);
    document.body.append(lab);
    try {
        const style = source.style.cssText;
        flow([...source.childNodes], () => {
            const page = document.createElement("div");
            page.className = "vp-page";
            page.style.cssText = style;
            Object.assign(page.style, { boxSizing: "border-box", width: width + "px", maxWidth: "none", minHeight: height + "px", margin: "0 0 14px", padding, background: "#fff", overflow: "hidden" });
            out.append(page);
            return { body: page, limit: () => page.getBoundingClientRect().top + height - parseFloat(page.style.paddingBottom) };
        }, max || undefined);
        if (max && out.children.length > max) {
            while (out.children.length > max) out.lastChild.remove();
            out.more = true;
        }
    } finally {
        lab.remove();
    }
    return out;
}

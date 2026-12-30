import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const NODE = "OpalFruitModularPromptConstruction";
const CONFIG = ["library", "category", "subcategory", "wildcard_collection",
    "preset_collection", "preset_id"];
const DATA_MODES = ["wildcard", "preset"];
const COLLECTION = { wildcard: "wildcard_collection", preset: "preset_collection" };
const DOWNSTREAM = {
    library: CONFIG.slice(1),
    category: CONFIG.slice(2),
    subcategory: CONFIG.slice(3),
    preset_collection: ["preset_id"],
};

function install(node) {
    const widgets = Object.fromEntries((node.widgets ?? []).map(w => [w.name, w]));
    if (!widgets.mode || node.__opalfruitMpcInstalled) return;
    node.__opalfruitMpcInstalled = true;
    const value = name => widgets[name].value;
    const mode = () => value("mode");
    const fileMode = () => DATA_MODES.includes(mode());
    let requestId = 0;
    let restoring = false;
    let last = Object.fromEntries(CONFIG.map(name => [name, value(name)]));

    // Keep IDs as widget values; display names are presentation only. The
    // invalid current value stays visible and serializable until corrected.
    function setChoices(name, choices, labels = new Map()) {
        const widget = widgets[name];
        const current = widget.value;
        const valid = new Set(choices);
        const stale = current !== "" && !valid.has(current);
        widget.options.values = ["", ...choices.filter(v => v !== "")];
        if (stale) widget.options.values.push(current);
        widget.options.getOptionLabel = id => {
            if (!id) return "(select)";
            if (!valid.has(id)) return `⚠ Missing: ${id}`;
            return labels.get(id) ?? id;
        };
        return stale;
    }

    const refreshButton = node.addWidget("button", "Refresh", null,
        () => void refresh(), { serialize: false });
    refreshButton.serialize = false;
    // A non-persisted, non-executing status widget; label is also visible
    // in canvas implementations which do not render a disabled text value.
    const status = node.addWidget("text", "Library status", "", () => {},
        { serialize: false });
    status.serialize = false;
    status.disabled = true;

    function showStatus(message) {
        status.value = message;
        status.label = message || "Library status";
        status.hidden = !fileMode() || !message;
    }

    function layout() {
        widgets.manual_text.hidden = mode() !== "text";
        for (const name of CONFIG) {
            widgets[name].hidden = !fileMode() ||
                (name === "wildcard_collection" && mode() !== "wildcard") ||
                (["preset_collection", "preset_id"].includes(name) && mode() !== "preset");
        }
        refreshButton.hidden = !fileMode();
        status.hidden = !fileMode() || !status.value;
        node.setDirtyCanvas(true, true);
        // Preserve manually chosen node dimensions; only expand if needed.
        const size = node.computeSize();
        if (size[1] > node.size[1]) node.setSize([node.size[0], size[1]]);
    }

    async function refresh() {
        const id = ++requestId;
        layout();
        if (!fileMode()) return;
        const selectedMode = mode();
        const collectionWidget = COLLECTION[selectedMode];
        const query = new URLSearchParams({
            mode: selectedMode, library: value("library"),
            category: value("category"), subcategory: value("subcategory"),
            collection: value(collectionWidget),
        });
        showStatus("Loading library…");
        try {
            const response = await api.fetchApi(`/opalfruit/mpc/discover?${query}`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (id !== requestId) return;
            const stale = [
                setChoices("library", data.libraries),
                setChoices("category", data.categories),
                setChoices("subcategory", data.subcategories),
                setChoices(collectionWidget, data.collections),
            ];
            if (selectedMode === "preset") {
                stale.push(setChoices("preset_id", data.presets.map(p => p.id),
                    new Map(data.presets.map(p => [p.id, p.name]))));
            }
            showStatus(data.error || (stale.some(Boolean) ? "Missing or invalid selection" :
                !data.libraries.length ? "No libraries found" :
                value("subcategory") && !data.collections.length ? "No collections found" : ""));
        } catch (error) {
            if (id !== requestId) return;
            showStatus(`Library refresh failed: ${error.message}`);
        }
        layout();
    }

    for (const name of ["mode", ...CONFIG]) {
        const widget = widgets[name];
        const original = widget.callback;
        widget.callback = function (...args) {
            const result = original?.apply(this, args);
            if (restoring) return result;
            if (name !== "mode" && last[name] !== value(name)) {
                for (const dependent of DOWNSTREAM[name] ?? []) {
                    widgets[dependent].value = "";
                    widgets[dependent].options.values = [""];
                }
            }
            last = Object.fromEntries(CONFIG.map(key => [key, value(key)]));
            void refresh();
            return result;
        };
    }

    // The host's native INT widget is a JavaScript Number. Do not silently
    // queue rounded literals. Linked INTs are resolved by Python and retain
    // the full uint64 contract; the direct API may send exact decimal strings.
    const seed = widgets.seed_in;
    const oldSerialize = seed.serializeValue;
    seed.serializeValue = async function (...args) {
        const linked = node.inputs?.some(input => input.name === "seed_in" && input.link != null);
        const v = oldSerialize ? await oldSerialize.apply(this, args) : this.value;
        if (!linked && !Number.isSafeInteger(v)) {
            throw new Error("MPC seed widget cannot represent this integer exactly. Use a linked INT or an exact API seed.");
        }
        return v;
    };

    const oldConfigure = node.onConfigure;
    node.onConfigure = function (...args) {
        restoring = true;
        try {
            return oldConfigure?.apply(this, args);
        } finally {
            restoring = false;
            last = Object.fromEntries(CONFIG.map(key => [key, value(key)]));
            void refresh();
        }
    };
    // Configuration restore runs synchronously after node creation; defer
    // the initial refresh so it sees the restored selection, not defaults.
    queueMicrotask(() => {
        last = Object.fromEntries(CONFIG.map(key => [key, value(key)]));
        void refresh();
    });
}

app.registerExtension({
    name: "OpalFruit.ModularPromptConstruction",
    beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== NODE) return;
        const old = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function (...args) {
            const result = old?.apply(this, args);
            install(this);
            return result;
        };
    },
});

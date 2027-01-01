import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const NODE = "OpalFruitModularPromptConstruction";
const CONFIG = ["library", "category", "subcategory", "wildcard_collection",
    "preset_collection", "preset_id"];
const MODES = ["off", "text", "wildcard", "preset"];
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
    const value = name => widgets[name].value ?? "";
    const mode = () => value("mode");
    const fileMode = () => DATA_MODES.includes(mode());
    let requestId = 0;
    let restoring = false;
    let last = Object.fromEntries(CONFIG.map(name => [name, value(name)]));

    // Keep the native combo as the single serialized mode value. The
    // segmented DOM control is presentation only and never queues a value.
    widgets.mode.hidden = true;
    const row = document.createElement("div");
    Object.assign(row.style, {
        display: "flex", gap: "3px", width: "100%", height: "100%",
        alignItems: "stretch", boxSizing: "border-box",
    });
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "MPC mode");
    const buttons = MODES.map(choice => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = choice[0].toUpperCase() + choice.slice(1);
        Object.assign(button.style, {
            flex: "1 1 0", minWidth: "0", padding: "0 2px",
            fontSize: "11px", borderRadius: "4px", cursor: "pointer",
            border: "1px solid var(--border-color, #666)",
            color: "var(--input-text, #ddd)",
        });
        button.addEventListener("click", event => {
            event.stopPropagation();
            const previous = mode();
            if (previous === choice) return;
            if (typeof widgets.mode.setValue === "function") {
                widgets.mode.setValue(choice, { node });
            } else {
                widgets.mode.value = choice;
                widgets.mode.callback?.(choice);
                node.onWidgetChanged?.("mode", choice, previous, widgets.mode);
                node.graph?.incrementVersion();
            }
        });
        row.append(button);
        return button;
    });
    const modeButtons = node.addDOMWidget("MPC mode buttons", "mpc-mode-buttons", row, {
        serialize: false, hideOnZoom: false, margin: 4,
        getMinHeight: () => 28, getMaxHeight: () => 28,
    });
    modeButtons.serialize = false;
    // Position the mode row before mode-dependent controls. It is excluded
    // from both named and positional workflow values.
    const buttonIndex = node.widgets.findIndex(w => w.name === modeButtons.name);
    const modeIndex = node.widgets.findIndex(w => w.name === "mode");
    if (buttonIndex > modeIndex + 1) {
        const ordered = [...node.widgets];
        const [buttonWidget] = ordered.splice(buttonIndex, 1);
        ordered.splice(modeIndex + 1, 0, buttonWidget);
        node.widgets = ordered;
    }

    function syncButtons() {
        buttons.forEach((button, index) => {
            const selected = MODES[index] === mode();
            button.setAttribute("aria-pressed", String(selected));
            button.style.background = selected
                ? "var(--primary-color, #416d93)" : "var(--comfy-input-bg, #292929)";
            button.style.color = selected ? "#fff" : "var(--input-text, #ddd)";
        });
    }

    // Keep IDs as widget values; display names are presentation only. The
    // invalid current value stays visible and serializable until corrected.
    function setChoices(name, choices, labels = new Map()) {
        const widget = widgets[name];
        const current = value(name);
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

    let previousMode;
    function layout() {
        syncButtons();
        widgets.manual_text.hidden = mode() !== "text";
        widgets.embellishment.hidden = mode() !== "preset";
        for (const name of CONFIG) {
            widgets[name].hidden = !fileMode() ||
                (name === "wildcard_collection" && mode() !== "wildcard") ||
                (["preset_collection", "preset_id"].includes(name) && mode() !== "preset");
        }
        refreshButton.hidden = !fileMode();
        status.hidden = !fileMode() || !status.value;
        node.setDirtyCanvas(true, true);
        // Collapse the previous mode's space when switching modes. Preserve
        // user resizing within the same mode, expanding for status if needed.
        const size = node.computeSize();
        if (previousMode !== mode() || size[1] > node.size[1])
            node.setSize([node.size[0], size[1]]);
        previousMode = mode();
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
            // Select the only real collection for a valid, fully selected
            // hierarchy. A missing value can also be null/undefined on
            // restored native combo widgets; never replace a saved stale ID.
            if (!data.error && value("library") && value("category") &&
                value("subcategory") && !stale.slice(0, 3).some(Boolean) &&
                value(collectionWidget) === "" && data.collections.length === 1) {
                const onlyCollection = data.collections[0];
                const widget = widgets[collectionWidget];
                const previous = widget.value;
                // Treat this as inventory completion, not a manual change
                // to a previously selected collection. Retain restored IDs.
                last[collectionWidget] = onlyCollection;
                if (typeof widget.setValue === "function") {
                    widget.setValue(onlyCollection, { node });
                } else {
                    widget.value = onlyCollection;
                    widget.callback?.(onlyCollection);
                    node.onWidgetChanged?.(collectionWidget, onlyCollection, previous, widget);
                    node.graph?.incrementVersion?.();
                }
                if (value(collectionWidget) !== onlyCollection) {
                    showStatus("Unable to select collection automatically; select it manually.");
                    layout();
                    return;
                }
                // The normal callback starts discovery synchronously. Only
                // start another request if the host did not invoke it.
                if (id === requestId) void refresh();
                return;
            }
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


import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Exercise the actual extension with the target API surface mocked.
// This deliberately does not claim real ComfyUI/LiteGraph integration.
let extension;
let handler;
globalThis.mpcTestApp = { registerExtension: value => { extension = value; } };
globalThis.mpcTestApi = { fetchApi: url => handler(new URL(url, "http://localhost")) };
// Redirect only the two host imports. Load the real file so V8 measures
// the production module (the older data-URL approach was excluded).
const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
        if (context.parentURL?.endsWith("/web/mpc.js")) {
            if (specifier === "../../scripts/app.js")
                return { url: "data:text/javascript,export const app=globalThis.mpcTestApp", shortCircuit: true };
            if (specifier === "../../scripts/api.js")
                return { url: "data:text/javascript,export const api=globalThis.mpcTestApi", shortCircuit: true };
        }
        return nextResolve(specifier, context);
    },
});
try {
    await import("../web/mpc.js");
} finally {
    hooks.deregister();
}

const initial = {
    mode: "off", manual_text: "", library: "default",
    category: "", subcategory: "", wildcard_collection: "", preset_collection: "", preset_id: "",
    embellishment: "",
};
class FakeElement {
    constructor() { this.style = {}; this.children = []; this.attributes = {}; this.listeners = {}; }
    setAttribute(name, value) { this.attributes[name] = value; }
    append(element) { this.children.push(element); }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    click() { this.listeners.click({ stopPropagation() {} }); }
}
globalThis.document = { createElement: () => new FakeElement() };
class FakeNode {
    constructor() {
        this.widgets = Object.entries(initial).map(([name, value]) =>
            ({ name, value, options: {}, callback() {} }));
        this.size = [300, 150];
        this.inputs = [{ name: "prompt_in", type: "STRING" }, { name: "seed_in", type: "INT" }];
        this.graph = { incrementVersion: () => { this.version = (this.version ?? 0) + 1; } };
    }
    addWidget(type, name, value, callback, options) {
        const w = { type, name, value, callback, options };
        this.widgets.push(w);
        return w;
    }
    addDOMWidget(name, type, element, options) {
        const w = { name, type, element, options };
        this.widgets.push(w);
        return w;
    }
    setDirtyCanvas() {}
    computeSize() {
        return [300, 40 + this.widgets.filter(w => !w.hidden)
            .reduce((height, w) => height + (w.options.getMinHeight?.() ?? (["manual_text", "embellishment"].includes(w.name) ? 100 : 20)), 0)];
    }
    setSize(size) { this.size = size; }
    onConfigure(values) {
        for (const [name, value] of Object.entries(values)) this.w(name).value = value;
    }
    // Mirrors v1.62.3 LGraphNode.serializeWidgetValues / onSerialize:
    // both positional and named values are copied before the hook, independently
    // of the API widget serializer. Graph persistence invokes this synchronously.
    serialize() {
        const persisted = this.widgets.filter(w => w.serialize !== false);
        const data = {
            widgets_values: persisted.map(w => w.value ?? null),
            widgets_values_named: Object.fromEntries(persisted.map(w => [w.name, w.value ?? null])),
        };
        this.onSerialize?.(data);
        return data;
    }
    w(name) { return this.widgets.find(w => w.name === name); }
    change(name, value) {
        const w = this.w(name);
        w.value = value;
        w.callback(value);
    }
}
extension.beforeRegisterNodeDef(FakeNode, { name: "OpalFruitModularPromptConstruction" });
const tick = () => new Promise(resolve => setImmediate(resolve));
const response = data => ({ ok: true, json: async () => data });
const data = (mode, rename = "Golden Hour") => ({
    libraries: ["default", "other"],
    categories: ["lighting"],
    subcategories: ["natural"],
    collections: [mode === "wildcard" ? "daylight.txt" : "daylight.yaml"],
    presets: mode === "preset" ? [{ id: "golden-hour", name: rename }] : [],
    error: "",
});
function createNode() {
    const node = new FakeNode();
    node.onNodeCreated();
    return node;
}

test("mode visibility, cascades, separate collections, and refresh", async () => {
    let calls = 0;
    handler = async url => {
        calls++;
        return response(data(url.searchParams.get("mode")));
    };
    const node = createNode();
    await tick();
    assert.equal(calls, 0);
    assert.equal(node.w("manual_text").hidden, true);
    node.change("mode", "text");
    node.change("manual_text", "keep me");
    assert.equal(node.w("manual_text").hidden, false);
    node.change("mode", "wildcard");
    await tick();
    node.change("category", "lighting");
    node.change("subcategory", "natural");
    node.change("wildcard_collection", "daylight.txt");
    await tick();
    assert.equal(node.w("preset_collection").hidden, true);
    node.change("mode", "preset");
    node.change("preset_collection", "daylight.yaml");
    node.change("preset_id", "golden-hour");
    await tick();
    assert.equal(node.w("preset_id").options.getOptionLabel("golden-hour"), "Golden Hour");
    node.change("mode", "wildcard");
    assert.equal(node.w("wildcard_collection").value, "daylight.txt");
    assert.equal(node.w("preset_id").value, "golden-hour");
    node.change("mode", "preset");
    assert.equal(node.w("preset_collection").value, "daylight.yaml");
    assert.equal(node.w("manual_text").value, "keep me");
    await tick();
    const before = calls;
    node.w("Refresh").callback();
    await tick();
    assert.equal(calls, before + 1);
    node.change("library", "other");
    for (const name of ["category", "subcategory", "wildcard_collection", "preset_collection", "preset_id"])
        assert.equal(node.w(name).value, "");
    assert.equal(node.w("Refresh").serialize, false);
    assert.equal(node.w("Library status").options.serialize, false);
});

test("embellishment is preset-only, independent, retained and persisted", async () => {
    let calls = 0;
    handler = async url => {
        calls++;
        const inventory = data(url.searchParams.get("mode"));
        if (url.searchParams.get("mode") === "preset")
            inventory.presets.push({ id: "overcast", name: "Overcast" });
        return response(inventory);
    };
    const node = createNode();
    await tick();
    assert.equal(node.w("embellishment").value, "");
    assert.equal(node.w("embellishment").hidden, true);
    const offHeight = node.size[1];
    node.change("mode", "preset");
    node.change("category", "lighting");
    node.change("subcategory", "natural");
    node.change("preset_collection", "daylight.yaml");
    node.change("preset_id", "golden-hour");
    await tick();
    assert.equal(node.w("embellishment").hidden, false);
    assert.ok(node.size[1] > offHeight);
    const before = calls;
    node.change("embellishment", "Soft halo\n  Rim light");
    await tick();
    assert.equal(calls, before);
    assert.equal(node.w("preset_id").value, "golden-hour");
    node.change("preset_id", "overcast");
    await tick();
    node.w("Refresh").callback();
    await tick();
    assert.equal(node.w("embellishment").value, "Soft halo\n  Rim light");
    for (const mode of ["text", "wildcard", "off"]) {
        node.change("mode", mode);
        await tick();
        assert.equal(node.w("embellishment").hidden, true);
        assert.equal(node.w("embellishment").value, "Soft halo\n  Rim light");
    }
    assert.equal(node.size[1], offHeight);
    node.change("mode", "preset");
    await tick();
    assert.equal(node.w("preset_id").value, "overcast");
    assert.equal(node.w("embellishment").hidden, false);
    const saved = node.serialize();
    assert.equal(saved.widgets_values.at(-1), "Soft halo\n  Rim light");
    assert.equal(saved.widgets_values_named.embellishment, "Soft halo\n  Rim light");
    const restored = createNode();
    restored.onConfigure(saved.widgets_values_named);
    await tick();
    assert.equal(restored.w("embellishment").value, "Soft halo\n  Rim light");
    assert.equal(restored.w("embellishment").hidden, false);
    assert.equal(restored.w("preset_id").value, "overcast");
    // v0.2.0 positional workflow values retain their order; absent tail defaults.
    const legacy = createNode();
    const oldValues = saved.widgets_values.slice(0, -1);
    const legacyNames = ["mode", "manual_text", "library", "category", "subcategory",
        "wildcard_collection", "preset_collection", "preset_id"];
    assert.deepEqual(oldValues, legacyNames.map(name => saved.widgets_values_named[name]));
    legacy.onConfigure(Object.fromEntries(legacyNames.map((name, index) => [name, oldValues[index]])));
    await tick();
    assert.equal(legacy.w("embellishment").value, "");
    assert.equal(legacy.w("embellishment").hidden, false);
    assert.equal(legacy.w("preset_id").value, "overcast");
    node.change("library", "other");
    assert.equal(node.w("preset_id").value, "");
    assert.equal(node.w("embellishment").value, "Soft halo\n  Rim light");
    await tick();
});

test("restore preserves invalid ID and refresh updates renamed display label", async () => {
    let missing = true;
    handler = async () => response({ ...data("preset", "Renamed"), presets: missing ? [] : [
        { id: "golden-hour", name: "Renamed" },
    ] });
    const node = createNode();
    node.onConfigure({ mode: "preset", category: "lighting", subcategory: "natural",
        preset_collection: "daylight.yaml", preset_id: "golden-hour",
        wildcard_collection: "daylight.txt" });
    await tick();
    assert.equal(node.w("preset_id").value, "golden-hour");
    assert.match(node.w("preset_id").options.getOptionLabel("golden-hour"), /Missing/);
    assert.match(node.w("Library status").value, /Missing/);
    missing = false;
    node.w("Refresh").callback();
    await tick();
    assert.equal(node.w("preset_id").value, "golden-hour");
    assert.equal(node.w("preset_id").options.getOptionLabel("golden-hour"), "Renamed");
    assert.equal(node.w("wildcard_collection").value, "daylight.txt");
    assert.equal(node.w("Library status").hidden, true);
});

test("out-of-order responses cannot overwrite latest choices", async () => {
    const pending = [];
    handler = url => new Promise(resolve => pending.push([url, resolve]));
    const node = createNode();
    await tick();
    node.change("mode", "wildcard");
    node.change("mode", "preset");
    assert.equal(pending.length, 2);
    pending[1][1](response(data("preset")));
    await tick();
    pending[0][1](response({ ...data("wildcard"), libraries: ["stale"] }));
    await tick();
    assert.deepEqual(node.w("library").options.values, ["", "default", "other"]);
    handler = async () => ({ ok: false, status: 503 });
    node.w("Refresh").callback();
    await tick();
    assert.match(node.w("Library status").value, /503/);
    node.change("mode", "off");
    assert.equal(node.w("Library status").hidden, true);
});

test("socket-only inputs, mode buttons, compact layout and persistence", async () => {
    handler = async url => response(data(url.searchParams.get("mode")));
    const node = createNode();
    await tick();
    assert.deepEqual(node.inputs.map(i => [i.name, i.type]), [["prompt_in", "STRING"], ["seed_in", "INT"]]);
    assert.equal(node.w("prompt_in"), undefined);
    assert.equal(node.w("seed_in"), undefined);
    assert.equal(node.w("mode").hidden, true);
    const row = node.w("MPC mode buttons");
    assert.equal(row.options.serialize, false);
    assert.equal(row.serialize, false);
    assert.equal(row.options.getMinHeight(), 28);
    assert.equal(row.options.getMaxHeight(), 28);
    assert.equal(node.widgets.indexOf(row), node.widgets.indexOf(node.w("mode")) + 1);
    const buttons = row.element.children;
    assert.deepEqual(buttons.map(b => b.textContent), ["Off", "Text", "Wildcard", "Preset"]);
    const pressed = () => buttons.map(b => b.attributes["aria-pressed"]);
    assert.deepEqual(pressed(), ["true", "false", "false", "false"]);
    const compactHeight = node.size[1];
    buttons[0].click();
    assert.equal(node.version, undefined);
    buttons[1].click();
    assert.equal(node.version, 1);
    assert.equal(node.w("mode").value, "text");
    assert.deepEqual(pressed(), ["false", "true", "false", "false"]);
    assert.ok(node.size[1] > compactHeight);
    node.change("manual_text", "retained text");
    buttons[0].click();
    assert.equal(node.size[1], compactHeight);
    buttons[2].click();
    await tick();
    assert.equal(node.w("wildcard_collection").hidden, false);
    buttons[3].click();
    await tick();
    assert.deepEqual(pressed(), ["false", "false", "false", "true"]);
    const saved = node.serialize();
    assert.equal(saved.widgets_values[0], "preset");
    assert.equal(saved.widgets_values_named.mode, "preset");
    assert.equal(saved.widgets_values_named.manual_text, "retained text");
    assert.equal(Object.hasOwn(saved.widgets_values_named, "MPC mode buttons"), false);
    assert.equal(Object.hasOwn(saved.widgets_values_named, "seed_in"), false);
    assert.equal(Object.hasOwn(saved.widgets_values_named, "prompt_in"), false);
    const restored = createNode();
    restored.onConfigure(saved.widgets_values_named);
    await tick();
    assert.equal(restored.w("MPC mode buttons").element.children[3].attributes["aria-pressed"], "true");
    assert.equal(restored.w("manual_text").value, "retained text");
});

test("native mode widget setValue is used when available", async () => {
    const node = new FakeNode();
    const mode = node.w("mode");
    let called = 0;
    mode.setValue = (value, options) => {
        assert.equal(options.node, node);
        called++;
        node.change("mode", value);
    };
    node.onNodeCreated();
    await tick();
    node.w("MPC mode buttons").element.children[1].click();
    assert.equal(called, 1);
    assert.equal(mode.value, "text");
    assert.equal(node.w("manual_text").hidden, false);
    await tick();
});

test("empty inventories, endpoint errors and fallbacks retain current values", async () => {
    const node = createNode();
    handler = async () => response({ ...data("preset"), libraries: [], error: "Missing root" });
    node.onConfigure({ mode: "preset", library: "", category: "", subcategory: "", preset_id: "" });
    await tick();
    assert.equal(node.w("Library status").value, "Missing root");
    assert.equal(node.w("library").options.getOptionLabel(""), "(select)");
    handler = async () => response({ ...data("preset"), libraries: [] });
    node.w("Refresh").callback();
    await tick();
    assert.equal(node.w("Library status").value, "No libraries found");
    handler = async () => response({ ...data("preset"), collections: [], presets: [] });
    node.onConfigure({ library: "default", category: "lighting", subcategory: "natural" });
    await tick();
    assert.equal(node.w("Library status").value, "No collections found");
    handler = async () => { throw new Error("offline"); };
    node.w("Refresh").callback();
    await tick();
    assert.match(node.w("Library status").value, /offline/);
    handler = async () => response({ ...data("preset"), presets: [{ id: "golden-hour" }] });
    node.w("Refresh").callback();
    await tick();
    assert.equal(node.w("preset_id").options.getOptionLabel("golden-hour"), "golden-hour");
});

test("standalone instances remain isolated and stale failed requests are ignored", async () => {
    const pending = [];
    handler = url => new Promise((resolve, reject) => pending.push({ url, resolve, reject }));
    const first = createNode(), second = createNode();
    await tick();
    first.change("mode", "wildcard");
    second.change("mode", "preset");
    first.change("mode", "off");
    pending[1].resolve(response(data("preset")));
    pending[0].reject(new Error("stale failure"));
    await tick();
    assert.equal(first.w("Library status").hidden, true);
    assert.equal(second.w("Library status").hidden, true); // default library is valid; no selection required
    assert.deepEqual(second.w("preset_collection").options.values, ["", "daylight.yaml"]);
    assert.equal(first.w("preset_collection").value, "");
    assert.equal(second.w("mode").value, "preset");
});

test("unrelated node definition and repeated installation are unchanged", async () => {
    class Unrelated {}
    extension.beforeRegisterNodeDef(Unrelated, { name: "SomethingElse" });
    assert.equal(Unrelated.prototype.onNodeCreated, undefined);
    const node = createNode();
    const count = node.widgets.length;
    node.onNodeCreated();
    assert.equal(node.widgets.length, count);
    await tick();
});

test("incomplete nodes are ignored", async () => {
    const incomplete = new FakeNode();
    incomplete.widgets = incomplete.widgets.filter(w => w.name !== "mode");
    incomplete.onNodeCreated();
    assert.equal(incomplete.w("Refresh"), undefined);
    await tick();
});


test("sole collection auto-selects through native setter, fetches presets and persists", async () => {
    const requests = [];
    handler = async url => {
        requests.push(url.searchParams.get("collection"));
        const inventory = data(url.searchParams.get("mode"));
        if (url.searchParams.get("subcategory") !== "natural") {
            inventory.collections = [];
        }
        if (url.searchParams.get("collection") !== "daylight.yaml") {
            inventory.presets = [];
        }
        return response(inventory);
    };
    const node = new FakeNode();
    const collection = node.w("preset_collection");
    let setterCalls = 0;
    collection.setValue = (value, { node: owner }) => {
        assert.equal(owner, node);
        setterCalls++;
        const previous = collection.value;
        collection.value = value;
        collection.callback(value, undefined, node);
        node.onWidgetChanged?.(collection.name, value, previous, collection);
        node.graph.incrementVersion();
    };
    node.onNodeCreated();
    await tick();
    node.change("mode", "preset");
    node.change("category", "lighting");
    node.change("subcategory", "natural");
    // Native/legacy workflow representations can also represent no selection
    // with null rather than the schema's empty string.
    collection.value = null;
    await tick();
    assert.equal(setterCalls, 1);
    assert.equal(collection.value, "daylight.yaml");
    assert.equal(requests.at(-1), "daylight.yaml");
    assert.equal(node.w("preset_id").options.getOptionLabel("golden-hour"), "Golden Hour");
    assert.equal(node.serialize().widgets_values_named.preset_collection, "daylight.yaml");
    node.change("preset_id", "golden-hour");
    await tick();
    node.w("Refresh").callback();
    await tick();
    assert.equal(setterCalls, 1);
    assert.equal(node.w("preset_id").value, "golden-hour");
});

test("sole collection fallback, absent hierarchy, multiple choices and stale selections", async () => {
    let collections = ["daylight.yaml"];
    handler = async url => response({
        ...data(url.searchParams.get("mode")),
        collections: url.searchParams.get("subcategory") === "natural" ? collections : [],
    });
    const node = createNode();
    await tick();
    node.change("mode", "preset");
    await tick();
    assert.equal(node.w("preset_collection").value, "");
    node.change("category", "lighting");
    node.change("subcategory", "natural");
    await tick();
    assert.equal(node.w("preset_collection").value, "daylight.yaml");
    collections = ["daylight.txt", "studio.txt"];
    node.change("mode", "wildcard");
    await tick();
    assert.equal(node.w("wildcard_collection").value, "");
    collections = ["daylight.txt"];
    node.w("Refresh").callback();
    await tick();
    assert.equal(node.w("wildcard_collection").value, "daylight.txt");
    collections = ["new.yaml"];
    node.change("mode", "preset");
    await tick();
    assert.equal(node.w("preset_collection").value, "daylight.yaml");
    assert.match(node.w("Library status").value, /Missing/);
});

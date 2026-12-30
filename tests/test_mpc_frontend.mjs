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
    prompt_in: "", seed_in: 0, mode: "off", manual_text: "", library: "default",
    category: "", subcategory: "", wildcard_collection: "", preset_collection: "", preset_id: "",
};
class FakeNode {
    constructor() {
        this.widgets = Object.entries(initial).map(([name, value]) =>
            ({ name, value, options: {}, callback() {} }));
        this.size = [300, 150];
        this.inputs = [];
    }
    addWidget(type, name, value, callback, options) {
        const w = { type, name, value, callback, options };
        this.widgets.push(w);
        return w;
    }
    setDirtyCanvas() {}
    computeSize() { return [300, 200]; }
    setSize(size) { this.size = size; }
    onConfigure(values) {
        for (const [name, value] of Object.entries(values)) this.w(name).value = value;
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

test("unsafe direct seed rejected, linked seed bypasses widget guard", async () => {
    const node = createNode();
    const seed = node.w("seed_in");
    seed.value = Number.MAX_SAFE_INTEGER;
    assert.equal(await seed.serializeValue(), Number.MAX_SAFE_INTEGER);
    for (const unsafe of [2 ** 53, 2 ** 53 + 1]) {
        seed.value = unsafe;
        await assert.rejects(seed.serializeValue(), /cannot represent/);
    }
    node.inputs = [{ name: "seed_in", link: 42 }];
    assert.equal(await seed.serializeValue(), 2 ** 53);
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

// These are source-shaped reproductions, NOT a live ComfyUI test.
// Keep them visible as known failures until the host feasibility gate is met.
test("H-01 promoted host mode should drive the per-instance discovery", {
    todo: "Known failure: v1.62.3 host promotion does not write through to the interior"
}, async () => {
    let calls = 0;
    handler = async () => { calls++; return response(data("wildcard")); };
    const inner = createNode();
    await tick();
    // promotedInputWidget.ts:82–94 writes host store only.
    const host = { mode: "off" };
    host.mode = "wildcard";
    await tick();
    assert.equal(calls, 1, `host=${host.mode}, inner=${inner.w("mode").value}, hidden=${inner.w("library").hidden}`);
});

test("H-02 promoted unsafe literal should be rejected at effective queue boundary", {
    todo: "Known failure: executionUtil resolves promoted host literal after inner serializer"
}, async () => {
    const inner = createNode();
    inner.inputs = [{ name: "seed_in", link: 42 }];
    const hostValue = Number("9007199254740993");
    async function serializeEffectiveSeed() {
        await inner.w("seed_in").serializeValue();
        // ExecutableNodeDTO._hostWidgetInput + executionUtil resolved input override.
        return hostValue;
    }
    await assert.rejects(serializeEffectiveSeed, /cannot represent/);
});

test("seed guard preserves an original widget serializer and ignores incomplete nodes", async () => {
    const incomplete = new FakeNode();
    incomplete.widgets = incomplete.widgets.filter(w => w.name !== "mode");
    incomplete.onNodeCreated();
    assert.equal(incomplete.w("Refresh"), undefined);
    const node = new FakeNode();
    node.w("seed_in").serializeValue = async () => 42;
    delete node.inputs;
    node.onNodeCreated();
    assert.equal(await node.w("seed_in").serializeValue(), 42);
    await tick();
});

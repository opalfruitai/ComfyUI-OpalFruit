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

// v1.62.3 executionUtil graphToPrompt saves the workflow first, then
// invokes the widget serializer with the ExecutableNodeDTO, then overrides
// inputs with resolved values/links. This is a source-shaped boundary model,
// not a claimed live ComfyUI session.
async function queueSeed(node, resolved) {
    const workflow = node.serialize();
    const dto = {
        inputs: node.inputs.map(input => ({ name: input.name, linkId: input.link })),
        resolveInput: () => resolved,
    };
    const literal = await node.w("seed_in").serializeValue(dto, 1);
    const effective = resolved
        ? resolved.widgetInfo ? resolved.widgetInfo.value : [resolved.origin_id, resolved.origin_slot]
        : literal;
    return { workflow, seed: effective };
}

test("standalone save/reload and effective queue preserve safe seed and reject rounded literals", async () => {
    const node = createNode();
    const seed = node.w("seed_in");
    seed.value = Number.MAX_SAFE_INTEGER;
    const result = await queueSeed(node);
    const saved = JSON.parse(JSON.stringify(result.workflow));
    assert.equal(saved.widgets_values[1], Number.MAX_SAFE_INTEGER);
    assert.equal(saved.widgets_values_named.seed_in, Number.MAX_SAFE_INTEGER);
    assert.equal(result.seed, Number.MAX_SAFE_INTEGER);
    const restored = createNode();
    restored.onConfigure(saved.widgets_values_named);
    assert.equal((await queueSeed(restored)).seed, Number.MAX_SAFE_INTEGER);
    // Above the safe integer boundary the native Number may already have rounded.
    assert.equal(Number("9007199254740993"), 2 ** 53);
    for (const unsafe of [2 ** 53, Number("9007199254740993"), -1, 1.5, NaN, Infinity, "5"]) {
        seed.value = unsafe;
        assert.throws(() => node.serialize(), /MPC seed widget/);
        await assert.rejects(queueSeed(node), /MPC seed widget/);
        await assert.rejects(seed.serializeValue(), /MPC seed widget/);
    }
    seed.value = 0;
    assert.equal((await queueSeed(node)).seed, 0); // correction is recoverable
    await tick();
});

test("genuine backend link keeps exact server INT path, unresolved virtual link does not bypass guard", async () => {
    const node = createNode();
    const seed = node.w("seed_in");
    node.inputs = [{ name: "seed_in", link: 42 }];
    const link = { origin_id: "17", origin_slot: 1 };
    seed.value = 0;
    assert.deepEqual((await queueSeed(node, link)).seed, ["17", 1]);
    assert.equal(node.serialize().widgets_values_named.seed_in, 0);
    // An invalid dormant literal is still persisted by the host even when linked.
    seed.value = 2 ** 53;
    assert.throws(() => node.serialize(), /MPC seed widget/);
    await assert.rejects(queueSeed(node, link), /MPC seed widget/);
    // Exercise the API serializer itself independent of graph-save preflight.
    await assert.rejects(seed.serializeValue({ inputs: [{ name: "seed_in", linkId: 42 }],
        resolveInput: () => undefined }, 1), /MPC seed widget/);
    await assert.rejects(seed.serializeValue(), /MPC seed widget/);
    seed.value = 0;
    // A resolved literal must itself be checked, even though a link exists.
    await assert.rejects(queueSeed(node, { widgetInfo: { value: 2 ** 53 } }), /MPC seed widget/);
    assert.equal((await queueSeed(node, { widgetInfo: { value: 42 } })).seed, 42);
    seed.serialize = false;
    seed.value = 2 ** 53;
    assert.deepEqual((await queueSeed(node, link)).seed, ["17", 1]);
    await assert.rejects(queueSeed(node), /MPC seed widget/);
    await tick();
});

test("workflow serialization checks both persisted representations after existing hook", async () => {
    for (const field of ["widgets_values", "widgets_values_named"]) {
        const node = new FakeNode();
        node.onSerialize = function (data) {
            assert.equal(this, node);
            data.properties = { existing: true };
            if (field === "widgets_values") data.widgets_values[1] = 2 ** 53;
            else data.widgets_values_named.seed_in = 2 ** 53;
        };
        node.onNodeCreated();
        assert.throws(() => node.serialize(), /MPC seed widget/);
    }
    const node = new FakeNode();
    node.onSerialize = data => { data.properties = { existing: true }; };
    node.onNodeCreated();
    assert.deepEqual(node.serialize().properties, { existing: true });
    // Non-persisted linked widget has no dormant literal to validate.
    node.w("seed_in").serialize = false;
    node.w("seed_in").value = 2 ** 53;
    assert.equal(Object.hasOwn(node.serialize().widgets_values_named, "seed_in"), false);
    // Compatibility with serialized records that contain just one form.
    const legacy = createNode();
    assert.throws(() => legacy.onSerialize({ widgets_values: ["", 2 ** 53] }), /MPC seed widget/);
    assert.throws(() => legacy.onSerialize({ widgets_values_named: { seed_in: 2 ** 53 } }), /MPC seed widget/);
    assert.doesNotThrow(() => legacy.onSerialize({}));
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
    const unsafe = new FakeNode();
    unsafe.w("seed_in").serializeValue = async () => 2 ** 53;
    unsafe.onNodeCreated();
    await assert.rejects(queueSeed(unsafe), /MPC seed widget/);
    await tick();
});

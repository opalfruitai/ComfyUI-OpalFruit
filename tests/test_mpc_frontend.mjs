import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

// Exercise the actual extension with the target API surface mocked.
// This deliberately does not claim real ComfyUI/LiteGraph integration.
let extension;
let handler;
globalThis.mpcTestApp = { registerExtension: value => { extension = value; } };
globalThis.mpcTestApi = { fetchApi: url => handler(new URL(url, "http://localhost")) };
const source = (await readFile(new URL("../web/mpc.js", import.meta.url), "utf8"))
    .replace('import { app } from "../../scripts/app.js";', "const app = globalThis.mpcTestApp;")
    .replace('import { api } from "../../scripts/api.js";', "const api = globalThis.mpcTestApi;");
await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));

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
    seed.value = 2 ** 53;
    await assert.rejects(seed.serializeValue(), /cannot represent/);
    node.inputs = [{ name: "seed_in", link: 42 }];
    assert.equal(await seed.serializeValue(), 2 ** 53);
});

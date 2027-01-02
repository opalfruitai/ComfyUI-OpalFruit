# ComfyUI-OpalFruit

A small, community-maintained collection of reusable **ComfyUI custom nodes** for everyday tasks. It adds a handful of ready-made boxes to ComfyUI's "Add node" menu, each doing one job, so you can build workflows without writing code.

No models, no GPU code, and no external controller are required. It works with any ComfyUI that has the native Start Loop / End Loop nodes.

**What is a custom node?** A custom node is a small Python add-in that lives in ComfyUI's `custom_nodes` folder. ComfyUI reads it on startup and shows its boxes in the UI. This directory is exactly that add-in: drop it there, install its two small dependencies, and restart ComfyUI.

## Nodes included

| Search in the UI for | What it does, in one sentence | Category |
| --- | --- | --- |
| YAML Expression Loader | Reads a YAML file of named prompts and hands each one to a loop, plus a seed | `OpalFruit/YAML` |
| YAML Expression Extractor | Takes one item from that list and splits it into the `expression` and `prompt` strings your generation nodes consume | `OpalFruit/YAML` |
| Image Contact Sheet | Stitches every image in a folder into a single labelled grid PNG, handy as a "look at all my results" page | `OpalFruit/Image` |
| Modular Prompt Construction (OpalFruit) | Appends one optional prompt paragraph from text, a seeded wildcard or a named preset | `OpalFruit/Prompt` |
| MPC Stack Builder (OpalFruit) | Combines multiple independent selections from one creative department into a single prompt paragraph | `OpalFruit/Prompt` |
| Danbooru Tag Cleaner | Extracts tags from noisy model output | `OpalFruit/Tagging` |
| Danbooru Tag Merger | Merges WD14 and Qwen tags, removing exact duplicates | `OpalFruit/Tagging` |
| Danbooru Tag Batcher | Splits tags into three ordered classification batches | `OpalFruit/Tagging` |
| Illustrious Tag Formatter | Formats classified tags into an Illustrious prompt | `OpalFruit/Tagging` |

The two YAML nodes work together as a prompt loop. The Image Contact Sheet is completely independent — you can use it on its own or at the end of any workflow.

## Nodes: Danbooru / Illustrious prompt tools

These four nodes were migrated from [ComfyUI-Prompt-Tools](https://github.com/opalfruitai/ComfyUI-Prompt-Tools), source commit `bda4f76f72a73f15eaa74665415f8b33047be8d7`. Their serialized node IDs, input/output contracts and processing behaviour are unchanged. The menu category is now `OpalFruit/Tagging` (formerly `image/tagging`), so all four nodes are discoverable under OpalFruit. They are independent of MPC and need no additional dependencies.

- **Danbooru Tag Cleaner** (`DanbooruTagCleaner`): takes `raw_text` and returns `cleaned_tags` and `audit`. Extracts tag lists from typical Qwen wrappers and binds quoted content to supported text-bearing tags. It does not semantically validate tags.
- **Danbooru Tag Merger** (`DanbooruTagMerger`): takes `wd_tags` and `qwen_tags` and returns `merged_tags` and `audit`. Keeps WD14 tags first and removes exact case-insensitive duplicates, preserving first occurrence and order.
- **Danbooru Tag Batcher** (`DanbooruTagBatcher`): takes `tags` and `batch_size` (default 20, range 1–30). Returns three ordered batches and an audit; overflow is reported in the audit, not returned as a fourth batch.
- **Illustrious Tag Formatter** (`IllustriousTagFormatter`): takes classified `tag | CATEGORY` lines (optionally separated by `<<<BATCH>>>`) and returns `prompt` and `audit`. Uses the existing category order, quality header and underscore-to-space formatting; reports UNKNOWN, REMOVE and malformed entries.

### Migrating an existing installation

1. Stop ComfyUI and update the existing `ComfyUI-OpalFruit` checkout to a revision containing the migration.
2. Move the old `ComfyUI-Prompt-Tools` directory **outside** all configured custom-node search paths, retaining a backup. Do not leave both packs active: they register identical node IDs.
3. Restart ComfyUI and load an existing tag-processing workflow. The saved node types and connections should resolve without replacing nodes. Queue a representative workflow and compare prompt and audit outputs.
4. Keep the backup until validated. For rollback, stop ComfyUI, restore the prior OpalFruit revision and restore the original Prompt Tools directory before restarting.

The migrated nodes remain MIT-licensed; see [original licence](LICENSES/MIT-Prompt-Tools.txt). The original repository remains available until operational validation and retirement.

## Node: MPC Stack Builder (OpalFruit)

Use one Stack Builder for each creative department that needs multiple independent contributions within a single paragraph (for example, Movement, Gesture and Expression within Action). Unlike chaining several Prompt Builder nodes, a stack reserves one fixed 100-seed department block. Each entry has a persistent offset (0–99), so adding, removing or reordering other entries does not shift its wildcard selection seed. The department always advances the downstream seed by 100, including when disabled.

Select a shared library and category, then add subcategory/collection entries. Each subcategory collection can appear only once in a stack. Choose **Off**, **Wildcard** or **Preset** independently for each entry; Wildcard selects within its explicitly assigned TXT collection, while Preset selects by stable YAML ID. Stack Builder entries always identify a specific collection—there is no cross-collection random pool in this node. Optional department-level Embellishment is appended after the assembled contributions. The node produces one paragraph, separated from the incoming prompt by the usual MPC paragraph boundary.

Use the original Modular Prompt Construction node when you want a single contribution or its free-text mode. In its Wildcard mode, leaving the collection selector empty samples from all TXT collections in the selected subcategory; explicitly selecting a collection restricts the pool to that file. A sole available collection is selected automatically.

## Installation in ComfyUI Desktop

1. Open ComfyUI Desktop's **Custom Nodes** folder. On Desktop this is usually under *Open Folder → Custom Nodes* (wording varies by version), or the `custom_nodes` directory in your configured ComfyUI base directory. Do **not** put this into Desktop's application resources.
2. Clone this repository into that folder as `ComfyUI-OpalFruit`, or extract its archive there so that `__init__.py` sits directly inside the package directory.
3. Using a terminal that points at **Desktop's Python environment**, run:

   ```sh
   python -m pip install -r /absolute/path/to/ComfyUI/custom_nodes/ComfyUI-OpalFruit/requirements.txt
   ```

4. Restart ComfyUI Desktop and search the UI for "YAML Expression Loader", "YAML Expression Extractor", "Image Contact Sheet", or "Modular Prompt Construction (OpalFruit)".

**Requirements:** Python 3.11+, PyYAML 6.0.3+, Pillow 10.0.0+. ComfyUI itself is the host (it ships the node plumbing); you only install the two Python packages above. The engine tests need no ComfyUI at all; the V3 node unit tests run against a small stand-in when the host is absent, while the separate integration check needs the host's own `comfy_api` — see [Tests](#tests). The contact sheet's `image_directory` input takes a plain path: a relative value is resolved against ComfyUI's configured output directory (and is kept inside it), while an absolute path — including one with `~` — is used as-is, even when it points outside that directory. The YAML Expression Loader instead uses a dropdown that selects from the configured `input/yaml/` directory — see [Catalogue file selection](#catalogue-file-selection) below.

## Node: Modular Prompt Construction (OpalFruit)

MPC builds a prompt by chaining small modules, each with the same `prompt_in` / `seed_in` inputs and `prompt_out` / `seed_out` outputs. Use seven standalone instances directly on the workflow canvas for subject, wardrobe, action, environment, composition, lighting and aesthetic, in that order. Both inputs are connection sockets only; connect an external STRING (empty if desired) and INT seed source to the first node. Each node exposes its own four mode buttons and only the controls relevant to the active mode. No subgraph or widget promotion is required. No final assembler or external node pack is required.

### Modes

- **off**: passes the prompt through unchanged.
- **text**: appends manual text, if nonempty.
- **wildcard**: selects one TXT entry using the incoming seed.
- **preset**: selects an explicit YAML entry by its stable ID (the dropdown shows its display name), optionally adding runtime Embellishment.

Every successful node advances the incoming seed by 100, wrapping modulo 2⁶⁴, even in off mode. A contribution is stripped at its edges and separated from a nonempty incoming prompt with two newlines. An empty contribution preserves the incoming prompt exactly. The node does not inject LoRA triggers or alter the sampler seed.

### Preset Embellishment

In Preset mode, use the optional **Embellishment** multiline field beneath the preset selector to add details to any selected preset. The field starts empty; an empty value or one containing only whitespace and boundary marks (`.`, `!`, `?`, `…`, `,`, `;`, `:`) leaves the previous preset output exactly unchanged, even for mixed runs such as `.;.`. It is saved per node and retained when changing presets, selectors, modes or refreshing the library. Clear it to return to the unmodified preset. It is hidden and ignored in all other modes.

Example: choose **Golden Hour** (from the lighting fixture), then enter:

```text
  A gentle golden rim light
Soft haze in the distance!!
```

Without embellishment:

```text
Warm, low-angle sunlight with soft elongated shadows.
```

With embellishment:

```text
Warm, low-angle sunlight with soft elongated shadows. A gentle golden rim light. Soft haze in the distance!
```

Each nonblank detail line is trimmed, internal whitespace collapsed, and treated as a sentence. Boundary punctuation is cleaned: repeated marks reduce to the last sentence mark (or last separator), trailing comma/semicolon/colon becomes a period in place (also before closing quotes/brackets, e.g. `(Soft light;)` → `(Soft light.)`), and missing terminal punctuation gets a period. Existing sentence punctuation (including before closing quotes/brackets) is retained. Join with a single space. This is not a grammar checker: spelling, case, ordinary internal punctuation, and unpunctuated prose within a line are not rewritten. If the original preset lacks terminal punctuation, a period and space are inserted before embellishment; a preset ending in a continuation comma/colon/semicolon gets a space only. No library text is changed. The result stays within the same paragraph; seed advancement and selection are unchanged.

Old v0.2.0 API prompts can omit the optional field; old widget positions are unchanged and the new field defaults to empty. Save/reload on the real host still requires acceptance. The input has dynamic prompt expansion disabled.

### Library layout

Create `of-prompt-library` under ComfyUI's configured **user directory** (the value returned by `folder_paths.get_user_directory()`). For example:

```text
of-prompt-library/
  default/
    lighting/
      natural/
        daylight.txt
        daylight.yaml
```

The repository's `assets/of-prompt-library/` contains a small development fixture. Copy it to the configured user directory if you want to try the example; it is never a runtime fallback. The node only reads the user library and does not create or update it. Additional namespaces have no inheritance or fallback behaviour.

TXT files are UTF-8 (optional BOM), one contribution per line. Empty lines and full-line comments starting with `#` after whitespace are ignored. Inline `#`, internal whitespace, entry order and duplicates are preserved.

```text
# Lighting
Warm, low-angle sunlight with soft elongated shadows.
Soft, diffused daylight beneath an overcast sky.
```

YAML files are UTF-8 (optional BOM), a nonempty list of entries with exactly three nonempty string fields. IDs must be unique lowercase kebab-case; names must be unique in the collection. Multiline prompts are allowed.

```yaml
- id: golden-hour
  name: Golden Hour
  prompt: Warm, low-angle sunlight with soft elongated shadows.
- id: overcast
  name: Overcast
  prompt: Soft, diffused daylight beneath an overcast sky.
```

Choose wildcard or preset, then library, category, subcategory and collection; in preset mode choose the preset. The node retains the independent TXT/YAML selections when switching modes and clears dependent selections when changing their parent. Refresh re-reads the inventory without replacing a stale choice. The backend rejects missing selections and malformed files when the active node is queued. No recursive/nested collections or symlinks are supported. Discovery excludes dot-prefixed names and files/directories with the native Windows hidden attribute. File-backed output is invalidated when the active collection bytes change.

### Seed precision and host validation

The backend supports the full unsigned 64-bit range (0 through 2⁶⁴−1). MPC has no numeric seed widget; an external seed source provides the INT input. Native browser numeric widgets use JavaScript Numbers, so use a safe literal of **0 through 9,007,199,254,740,991** (2⁵³−1) in such sources. For larger values, use an exact backend INT source or a decimal-string seed in a direct API prompt; MPC cannot recover precision lost by an upstream widget. Genuine links between MPC nodes preserve Python's integer arithmetic.

For workflows created with the earlier pre-release MPC schema (which had prompt and seed widgets), add fresh MPC instances and reconnect the inputs; automatic migration of old widget records is not guaranteed. The backend/API semantics are unchanged. The socket-only inputs and mode buttons require live-host acceptance on the target ComfyUI v0.50.0 / pinned frontend v1.62.3. See [lighting diagnostic](docs/engineering/OPA-31/lighting-diagnostic.md) and [implementation report](docs/engineering/OPA-31/implementation-report.md).

## Node: YAML Expression Loader

**In plain language.** You prepare a text file listing several prompts. This box reads that file and gives you one *list* (every prompt) and one *number* (the seed). Feed the list into a ComfyUI Start Loop and the loop runs your generation/save body once per line. Wire the seed to your generation nodes so every run is reproducible.

**Example catalogue.** Save the file below as `expressions.yaml` in the `yaml` subdirectory of ComfyUI's configured input directory (`input/yaml/`):

```yaml
seed: 12345
expressions:
  - expression: happy
    prompt: "A happy portrait, soft lighting"
  - expression: thoughtful
    prompt: "A thoughtful portrait, soft lighting"
```

### Catalogue file selection

The loader's `yaml_path` input is a native ComfyUI file dropdown. It lists every `.yaml`/`.yml` file (extensions matched case-insensitively) **directly** in that directory, in alphabetical order; subdirectories and other file types are excluded. If `input/yaml/` does not exist yet or is empty, the dropdown is simply empty — there is no error to deal with.

- **Where the directory lives.** It is `input/yaml/` under whatever folder your ComfyUI installation uses for input (on Desktop this is the configured ComfyUI input directory; on a server it is the folder the backend was started with, or the default). The node finds it through ComfyUI's own folder API at runtime, so it works with any configured layout and no extra setting exists.
- **Refresh.** The list is rebuilt whenever the node schema is refreshed. Dropping a new catalogue into `input/yaml/` and using ComfyUI's standard refresh (Ctrl+R / refresh) makes it appear in the dropdown. Deleting or renaming one removes it from the list; an old selection then raises a clear error when you queue, pointing at the missing file.
- **Workflows store relative filenames.** Selecting `ava.yaml` saves `ava.yaml` — not the full path — in the workflow. That is what makes the same workflow load identically in **ComfyUI Desktop, a local web browser, and a remote web browser**: the browser only picks a name from the dropdown; all directory discovery, file resolution and YAML loading happen on the ComfyUI backend. No browser ever sees or touches a filesystem path.
- **Migration from older workflows.** Pre-change workflows stored an absolute path in `yaml_path`. To migrate one: move the catalogue file into `input/yaml/`, reselect it in the dropdown, and save the workflow. The loader now accepts only plain filenames inside that directory: absolute paths, `..` traversal, and symbolic links that resolve outside `input/yaml/` are all rejected with a clear error rather than following the path.

**Intended wiring (a text view of the UI):**

```text
YAML Expression Loader.expressions --> Start Loop (List mode)
YAML Expression Loader.seed        --> generation nodes (seed input)

Start Loop current item            --> YAML Expression Extractor
YAML Expression Extractor.expression --> (label / filename / tag node)
YAML Expression Extractor.prompt   --> generation / save nodes

loop body result                   --> End Loop
```

**How it works / rules.**

- Parsing is *safe* YAML, so a catalogue file can never execute arbitrary code.
- The file must be a top-level mapping with an integer `seed` (non-negative; booleans and floats like `1.5` are rejected) and a non-empty `expressions` list.
- Every entry needs string `expression` and `prompt` fields that are non-empty and not whitespace-only.
- Expression names must be unique, compared case-insensitively (`happy`, `Happy`, `HAPPY` all collide).
- Quote values that YAML would otherwise read as numbers or booleans.
- File contents are hashed for caching, so editing the file forces a fresh read even if the file timestamp is unchanged.
- The selected file is validated before loading: it must be a plain filename directly in `input/yaml/`; absolute paths, `..` traversal, and symlinks that resolve outside that directory raise a clear error instead of following the path.
- The box declares list output for `expressions` and scalar output for `seed` (`OUTPUT_IS_LIST = (True, False)`). Do **not** wrap the returned list in another list or enable `INPUT_IS_LIST` on the extractor — the list is already shaped correctly for the loop.

## Node: YAML Expression Extractor

**In plain language.** Inside the loop, this box receives *one* entry (a single dictionary) from the list and hands out two plain strings: the `expression` name and the `prompt` text. Those two strings are what the rest of your loop body connects to.

**Example wiring (one iteration of the loop):**

```text
Start Loop current item --> YAML Expression Extractor
        +-- expression --> (e.g. a filename / label node)
        +-- prompt       --> (e.g. a prompt / generation node)
```

It accepts exactly one entry of the form `{"expression": "happy", "prompt": "A happy portrait"}`, validates the same `expression`/`prompt` contract as the loader, and returns the two strings. It does **not** read the whole list.

## Node: Image Contact Sheet

**In plain language.** Point it at a folder of images (usually the ones a generation loop just saved) and it makes a single PNG: your images in neat square tiles, sorted by filename, with a small caption under each (the filename without its trailing ComfyUI counter, e.g. `happy_00001.png` shows as `happy`). Use it as a final "gallery" node so you can see everything at a glance. It is unrelated to the YAML nodes above and can be used completely on its own.

**Inputs (defaults in parentheses):**

| Input | Default | What it does |
| --- | --- | --- |
| `image_directory` | (empty) | Folder containing the source images. A relative path resolves against the configured output directory; an absolute path (or a `~` path) is used as-is, even when it points outside that directory. |
| `filename_pattern` | (`*.png`) | Filename glob selecting which files to include, in that one folder only (not recursive). |
| `columns` | (`4`) | Number of square tiles across, at least 1. |
| `thumbnail_width` | (`256`) | Width **and** height, in pixels, of each image area. |
| `show_labels` | (`true`) | Add a 24-pixel caption strip under each image. |
| `background_colour` | (`#808080`) | Opaque Pillow colour name or hex for empty cells. |
| `output_filename` | (`contact-sheet.png`) | Plain PNG filename written into `image_directory`. |
| `trigger` | (unconnected) | Optional any-type dependency hook — connect `End Loop`'s `outputs` to run the sheet after a loop. The value it carries is ignored. |

> **Path resolution.** A relative `image_directory` is resolved against ComfyUI's *configured output directory* at run time (the host's `folder_paths.get_output_directory()`), never against the process cwd. `..` traversal and a symbolic link that points outside that output root are rejected with a clear error, as are Windows root-/drive-relative paths (`\subdir`, `/subdir`, `C:subdir`). This is a path-resolution safeguard, **not** a filesystem sandbox: explicit absolute paths (including those outside the output directory, and `~`) remain fully supported and are used as-is.

**Example 1 — a one-off sheet (no loop).**

1. Add an **Image Contact Sheet** node.
2. Set `image_directory` to the folder that holds your saved PNGs.
3. (Optional) set `filename_pattern` to `*.png` (the default) or a narrower pattern.
4. Generate. You get a single RGB PNG grid saved as `contact-sheet.png` inside that folder.

**Example 2 — a sheet after a generation loop.**

Use the `trigger` socket so the sheet runs only *after* the loop has written its images (see [Running the sheet after a loop](#running-the-sheet-after-a-loop)).

**How the sheet is laid out.**

- Images are sorted by filename and fitted into square areas **without distortion or upscaling** (large images are scaled down to fit; small images are centred, not enlarged).
- Each image is alpha-composited over the background so transparency shows correctly; cells with no image stay background-coloured.
- The output is an RGB PNG. Size is `columns × thumbnail_width` wide by `ceil(image_count / columns) × (thumbnail_width + 24)` tall when labels are on.
- Captions are centred under each image inside their own 24-pixel strip. A caption wider than its tile is pinned to the tile's left edge and clipped to the tile, so it never bleeds into a neighbour.
- Captions strip ComfyUI's trailing counter: `happy_00001_.png` or `happy_00001.png` becomes `happy`.
- The sheet file is excluded from discovery and overwritten on each run. Other older sheet files matching your glob are treated as normal source images — use a dedicated folder or a narrower pattern if that matters.
- An empty match, or an unreadable image, raises a clear error instead of silently skipping files.
- Source images are **never** modified. Output paths that are symlinks, or that hard-link back to a source, are rejected.
- Because the node always re-reads its directory, it runs again on every queued run and ComfyUI's cache does not hide directory changes.

## Running the sheet after a loop

The contact sheet only looks at its `image_directory`; that connection alone does **not** tell ComfyUI to run it after a loop. To run the sheet once a Start/End Loop has finished, connect the loop's result into the sheet's optional `trigger` socket:

```text
Start Loop --> (loop body: generate + save images) --> End Loop
                                                     |
                                                     v
                                              Image Contact Sheet.trigger
```

That link creates an execution dependency, so ComfyUI runs the sheet after the End Loop output is ready. The `trigger` carries whatever the loop returns, but the sheet **never reads it** — the sheet is driven entirely by the directory, so whatever value the loop has is irrelevant to the pixels. Left unconnected, the node behaves exactly as in the one-off example above.

> **Note on your version.** Start/End Loop and how they validate cross-loop connections are features of your installed ComfyUI/Desktop, not of this add-in. The wiring above is the intended and supported use of the socket, but if you are on an early or heavily modified build, verify in the UI that the sheet is scheduled after the loop. This package ships **no** loop extension and does **not** modify ComfyUI.

## Compatibility notes

- The nodes are complete, self-contained implementations of the data contract described above.
- They have been exercised in ComfyUI Desktop (the YAML loader driving native Start/End Loop iteration; the contact sheet generating a multi-image grid from transparent PNGs). Start/End Loop behaviour, list routing and execution ordering are properties of the ComfyUI host, not of this add-in.
- Unit tests verify the Python schema and behaviour, not the host's loop scheduler.

## Tests

Run from the repository root, in an environment with `requirements.txt` installed:

```sh
python -m unittest discover -s tests -v
```

This is the CI command (Python 3.13). It runs with **zero skips** even when ComfyUI itself is not installed.

- **Engine tests** (YAML loading/extracting, and the image-contact-sheet layout, labelling, and validation) are fully self-contained — they use only the project's declared dependencies (PyYAML, Pillow) and need **neither ComfyUI nor a GPU**.
- **V3 node tests** (`test_image_contact_sheet.ContactSheetNodeTests` and `test_yaml_expressions.test_package_registration`) exercise the wrapper's schema, output-node flag, fingerprint, trigger, and registration contracts. They import ComfyUI's `comfy_api`; because that is supplied by the host and is not a project dependency, the tests install a minimal stand-in (`tests/comfyio_stub.py`) when the host is absent, so they always run. With a ComfyUI root on the path the stand-in is bypassed and the real `comfy_api` is used instead.

For validation against a **real ComfyUI installation** (the host's own `ComfyNode` and `NodeOutput`, rather than the stand-in), run the separate integration check *standalone*, from the project root, with the host on the path:

```sh
python -m unittest discover -s tests -p "comfy_integration_check*.py" -v
```

`comfy_integration_check.py` is deliberately named so it does **not** match the default `test*.py` discovery pattern, keeping it out of the CI run above; it skips (rather than fails) if the host is not importable, which is acceptable outside CI.

All tests use temporary files and clean up after themselves.

## Licence and attribution

Copyright 2026 OpalFruit contributors. Licensed under [Apache 2.0](LICENSE), except the migrated Prompt Tools module under [MIT](LICENSES/MIT-Prompt-Tools.txt), copyright (c) 2026 castleofbones. Maintained by OpalFruit; community contributions are welcome. ComfyUI is a separate project; PyYAML and Pillow retain their respective licences.

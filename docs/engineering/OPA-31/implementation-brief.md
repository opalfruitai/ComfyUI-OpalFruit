# OPA-31 — Modular Prompt Construction node

## Authorised scope

Issue: https://linear.app/opalfruitai/issue/OPA-31
Branch: `feature/opa-31-mpc-node`
Contract approved: 2026-12-30 (standalone workflow scope clarified and approved on 2026-12-30)
Architecture: https://github.com/opalfruitai/knowledge/blob/81067ce2869a0fd2eb5183a270832f78e2c1aec2/projects/comfyui-opalfruit/ComfyUI-OpalFruit%20%E2%80%94%20Modular%20Prompt%20Construction%20Architecture.md
Original approved implementation brief: `fd67b8b07c9b732665bd9f26957420ee66d53a88` (superseded only on subgraph scope).

Implement one generic self-contained read-only MPC node, with independently testable Python processing and frontend configuration. Seven instances compose subject, wardrobe, action, environment, composition, lighting and aesthetic in that order, connected directly on the main workflow canvas by STRING and INT. Each node exposes its own controls. The dedicated node supersedes the earlier per-paragraph subgraph concept; no parent subgraph, promoted widgets, shared per-definition state, final assembler or orchestration layer is required. No third-party runtime nodes or core modifications. Preserve existing nodes and consumers. OPA-30 remains Done; OPA-11 is not a dependency.

## Public interface

Display name: Modular Prompt Construction (OpalFruit). Category: OpalFruit/Prompt.

- prompt_in: STRING, required connection socket only; start the chain with an external STRING source (which may be empty).
- seed_in: INT, required connection socket only; start the chain with an external INT seed source.
- prompt_out: STRING.
- seed_out: INT.
- Mode: off (default), text, wildcard, preset, shown as four mutually exclusive buttons in one row. The native combo is hidden but remains the serialized mode value. Collapse unused vertical space on mode changes.
- Manual text: empty by default, visible only in text mode.
- Library: default namespace initially; category, subcategory, collection and preset initially unselected.
- Library/category/subcategory/collection visible in wildcard and preset modes; preset selector only in preset mode.
- Hidden widgets retain configuration; share hierarchy selections between modes but retain separate TXT and YAML collection selections. Changing a parent clears dependent selections in both modes as applicable.
- Fixed paragraph separator and seed reservation, not configurable.

Off contributes nothing; text contributes manual text; wildcard selects one seeded TXT entry; preset selects one YAML entry by stable ID. Only active source is validated/read. Backend owns execution semantics; frontend owns presentation/configuration.

## Library discovery

Runtime root: Path(folder_paths.get_user_directory()) / "of-prompt-library". Current startup script configures D:\comfyui-user\user, so runtime root is D:\comfyui-user\user\of-prompt-library. No environment variable, startup change, manifest, hardcoded taxonomy or production dependency. Discover library/category/subcategory/collection dynamically; one subcategory per node. Seven primary categories and 68 agreed subcategories are documented in the architecture. Namespace default has no special inheritance, merging or fallback semantics.

Layout: of-prompt-library/default/lighting/natural/daylight.txt or daylight.yaml. Development fixtures are in assets/of-prompt-library/default/lighting/natural/ (fixture PR #6). Production distribution is separately owned by opalfruitai/prompts; do not modify it.

Sort directories and collections alphabetically; preserve authored entry order. Filter extensions by mode. Discover on creation/load, hierarchy selection change, mode change and explicit Refresh. No background watcher. Missing root: informative message; no collections: empty selector. Stale file or ID: mark invalid, no silent substitution; renamed display name with same ID retains selection. Persist configuration in workflow; verify independent standalone widgets, cascading changes, and save/reload across distinct node instances on the main canvas. Off/text remain usable without library.

## Determinism and seeds

Use local random.Random(seed_in).randrange(len(entries)) for wildcard selection; do not modify global RNG. Preset selection is explicit, not random. Same seed and unchanged ordered collection reproduce selection within the supported RNG implementation; changes to collection order/content can change selection.

Native KSampler and KSamplerAdvanced declare unsigned 64-bit seed bounds in ComfyUI v0.50.0 nodes.py lines 1612 and 1641: https://github.com/Comfy-Org/ComfyUI/blob/v0.50.0/nodes.py#L1612

Reject seeds outside 0..2**64-1. Every successful mode advances seed_out = (seed_in + 100) % (2**64). Reserve offsets 0..99; MVP uses offset 0 only. Off preserves downstream seed allocation; inserting/removing nodes shifts downstream seeds. Sampler seed independent. Wraparound is an MPC decision. MPC has no native seed widget following the approved socket-only UX correction. Verify that no dormant seed widget is persisted or queued. Preserve genuine linked INT and decimal-string API paths for the full unsigned 64-bit backend range. External seed-source widgets remain subject to their own JavaScript precision limits; use an exact backend source or decimal-string API value above 2**53-1. Do not claim full serialization support until verified.

## Collection parsing

Both formats UTF-8 with optional BOM. TXT: one complete contribution per line, strip surrounding whitespace, ignore blank lines and lines whose first non-whitespace character is #; no inline comment interpretation. Preserve internal whitespace, order and duplicates (implicit weighting). Reject empty usable collection.

YAML: nonempty root list; each entry has exactly id, name, prompt, all nonempty strings. Unique lowercase kebab-case IDs and unique display names within collection; duplicate prompt content permitted. Preserve order; support multiline prompts. Use PyYAML safe loading with duplicate mapping-key detection and schema validation. Reject unknown fields and entire malformed collections. No expansion, substitutions, nested entries or cross-file references.

## Concatenation

```python
def append_paragraph(prompt_in: str, contribution: str) -> str:
    contribution = contribution.strip()
    if not contribution:
        return prompt_in
    if not prompt_in.strip():
        return contribution
    return prompt_in.rstrip() + "\n\n" + contribution
```

Off and empty contribution return incoming prompt unchanged. Preserve internal formatting; do not rewrite grammar, punctuation, capitalisation or prompt syntax. No LoRA trigger injection in MPC.

## Filesystem safety and errors

Read-only. Reject absolute selections, traversal, symlinks and nested collections; exclude hidden files/directories from discovery. Use resolved pathlib containment checks and reject symlinks during execution too. Only .txt wildcard and .yaml preset. No fallback to fixtures. Validate active mode only. Missing active selection/file, invalid encoding/schema, duplicate IDs/names, stale preset ID and invalid seed produce actionable errors identifying relevant collection and problem. No silent correction or partial execution. Empty manual text is valid.

## Execution caching

Use ComfyUI execution caching. Off/text depend on relevant inputs; file-backed modes additionally fingerprint active file bytes using SHA-256. Detect edits, replacement and deletion; avoid stale cached output on errors. No persistent collection cache, watcher, background index or separate prompt cache. Verify supported change-detection API against target version.

## Implementation and automated acceptance

Inspect repository conventions, current registration, tests and CI before editing. Verify ComfyUI v0.50.0 and actual frontend API/version. Keep Python logic host-independent where practical; test using isolated temporary runtime roots populated from repository fixtures, not production content. Cover discovery/order/extensions/missing directories; TXT encoding/comments/whitespace/duplicates/empty; YAML schema/IDs/names/duplicate keys/malformed data; explicit selection and deterministic RNG isolation; all modes, seed bounds/wraparound and downstream isolation; concatenation and multiline text; containment/traversal/symlinks; no file access in off/text; cache edits/replacement/deletion; registration and defaults. Preserve existing test suite. Coverage minimum 90%, target 95%. Run existing CI/test commands and report actual results.

## Manual integration acceptance

First validate one lighting instance without GPU/model loading: registration/defaults, cascading choices, retained mode selections, refresh/stale choices, save/reload, independent configuration of two standalone nodes, seed precision/serialization, cache invalidation after external edits and meaningful errors. Then configure seven MPC instances directly on the main workflow canvas and validate ordering/formatting, independent seed reservations, mixed modes, existing LoRA trigger injection and successful Krea 2 generation. Record actual host/frontend versions and results. Frontend API and exact 64-bit linked/API serialization remain open validation tasks; do not silently narrow seed contract.

## Deferred scope

External importers/plugins, production content distribution, image metadata persistence, model filtering, wildcard expansion and collection inheritance. No separate list selector requirement. Parent subgraphs and widget promotion are outside OPA-31 scope; no compatibility guarantee is made for them.

## Delivery

Work on named feature branch; use descriptive Conventional Commits referencing OPA-31. Add README usage and docs/engineering/OPA-31/implementation-report.md with actual changes, SHAs, test results, decisions and limitations. Submit PR for independent review; no merge or release without approval. Mark Done only after validation. This brief records approved design, not completed implementation.

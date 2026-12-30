# OPA-31 — MPC implementation report

Date: 2026-12-30  
Issue: https://linear.app/opalfruitai/issue/OPA-31  
Branch: `feature/opa-31-mpc-node`  
Approved brief commit: `fd67b8b07c9b732665bd9f26957420ee66d53a88`  
Implementation commit: `3557cd6c7f112304f316703dff60559e7e84f6f6`

## Delivery status

Implementation and isolated automated tests complete; independent review and real ComfyUI acceptance remain outstanding. No merge or release. Existing YAML and contact-sheet processing implementations and development fixture contents are unchanged.

## Changes

- `nodes/modular_prompt.py`: one generic V1 node, host-independent parsing/discovery/concatenation/selection, dynamic runtime root, read-only path resolution, exact uint64 Python arithmetic, SHA-256 active-file fingerprint, and discovery endpoint.
- `web/mpc.js`: ComfyUI extension using native combo widgets, hidden mode-specific widgets, independent TXT/YAML choices, cascading reset, refresh, missing-selection labels, preset ID-to-name mapping and asynchronous-response ordering. Non-executing refresh/status widgets are excluded from persistence and prompt serialization.
- `__init__.py`: fourth node registered under `OpalFruitModularPromptConstruction`, display name Modular Prompt Construction (OpalFruit), category OpalFruit/Prompt; frontend directory registered. Route registration is idempotent per server instance.
- `tests/test_modular_prompt.py`: 14 new Python tests using isolated copies of the shipped lighting files, including mocked route registration. Existing registration tests updated for the additional node without changing the three existing mappings.
- `tests/test_mpc_frontend.mjs`: four tests of the actual extension against a minimal mocked host API. Node.js tests added to CI; no frontend dependencies.
- README usage, packaging inclusion for the frontend asset and this report.

## Design and source verification

The repository branch tree was inspected (no repository AGENTS.md present). ComfyUI v0.50.0 is the agreed target; its [requirements.txt](https://github.com/Comfy-Org/ComfyUI/blob/v0.50.0/requirements.txt) pins frontend package 1.62.3. Source inspected:

- [ComfyUI execution.py](https://github.com/Comfy-Org/ComfyUI/blob/v0.50.0/execution.py): V1 `IS_CHANGED`, constants-only fingerprint evaluation (linked values may be None), static combo validation bypass for specifically named `VALIDATE_INPUTS` arguments, native INT conversion. The node validates actual active selections during execution rather than validating dynamic dropdown values against static placeholders. Unknown or unresolved modes and failed fingerprints force reevaluation.
- [Frontend ComboWidget.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/widgets/ComboWidget.ts): dynamic `options.values` and `options.getOptionLabel`.
- [Frontend BaseWidget.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/widgets/BaseWidget.ts): `widget.hidden` visibility.
- [Frontend LGraphNode.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/LGraphNode.ts): widget values restored before `onConfigure`; workflow persistence honors `widget.serialize`.
- [Frontend executionUtil.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/utils/executionUtil.ts): API prompt widget serialization honors `options.serialize`, `serializeValue`, and resolved input links.

The implementation uses relative collection filenames including extension. Extension matching is case-insensitive; hidden dot-prefixed names, symlinks (including internal links), junctions where supported, path separators, colon and Windows trailing dot/space aliases are rejected. Path resolution is based on the configured user directory, not bundled assets. The containment checks are for normal local library use; they are not an OS-level security boundary against a process concurrently replacing filesystem paths.

The native UI INT widget uses a JS Number. The Python contract remains unsigned 64-bit; the frontend includes a serialization guard for unsafe unlinked widget numbers and recommends an exact linked INT or API decimal string. It does not introduce a separate seed widget or silently reduce the backend bound. The browser may round input before serialization, so the guard rejects unsafe represented values rather than guaranteeing precise entry or workflow round-tripping. Promoted subgraph widgets may use different serialization paths and need acceptance testing. ComfyUI converts API INT values before the node receives them, so the node cannot reject original fractional values that the host has already coerced; direct Python calls reject non-integers.

## Actual automated results

Environment: Linux, Python 3.13 available, Node.js v24.24.0; PyYAML 6.0.2, Pillow 11.1.0 already installed. The repository requires PyYAML >=6.0.3, so GitHub CI remains necessary to confirm the declared dependency version. The remote tree was assembled from the exact tested file contents; Git blob hashes matched the local files for all ten changed implementation files.

| Command | Result |
| --- | --- |
| Baseline: `python -m unittest discover -s tests -q` | 47 run, 46 passed, 1 Windows-only skip |
| `python3.13 -m unittest discover -s tests -v` | 61 run, 60 passed, 1 existing Windows-only skip; no failures/errors |
| `node --input-type=module --check < web/mpc.js` | Passed |
| `node --test tests/test_mpc_frontend.mjs` | 4 passed, 0 failed/skipped |
| `python3.13 tests/comfy_integration_check.py` | 6 skipped; real ComfyUI host unavailable |

Coverage: the standard-library `trace.Trace(count=1, trace=0)` executed the Python discovery suite. Intersecting recorded line numbers for `nodes/modular_prompt.py` with positive executable line numbers from `trace._find_executable_linenos` gave **217/219 = 99.09%** executable-line coverage. Uncovered lines: 45 (defensive containment rejection after path checks), 260 (re-raise unrelated missing dependency). This is a line-trace estimate, not coverage.py or branch coverage. The coverage.py package was unavailable and a pip installation attempt found no compatible distribution via the available package index. No numerical frontend coverage claim is made.

The tests cover discovery, parser validation, all modes, seed wrap/large seeds, deterministic RNG isolation, seven-stage accumulation, read-only active-source handling, path rejection, cache edits/replacement/deletion, route and node registration, and frontend mode/selection restoration, stale IDs, renames, refresh races, and seed guard behaviour. Mocked frontend tests are not a substitute for testing the real widget implementation.

## Outstanding manual acceptance

On the user's ComfyUI 0.50.0 installation, record the actual frontend version (the pinned version is not proof of the deployed version).

1. Copy the supplied fixture to the configured user directory's `of-prompt-library`; restart and confirm registration.
2. Without GPU/model loading, test each mode, cascade, separate mode selections, refresh, stale file/ID, renamed display name, save/reload, missing root, malformed file and off/text without the library. Confirm both canvas and Vue widget behaviour if used.
3. Promote widgets to a parent subgraph; check callbacks, visibility, selection persistence, and refresh from that parent.
4. Verify real API queue execution, cache invalidation after external edits and deletion, linked exact seed values above 2⁵³, native UI seed guard, and actual workflow serialization. Record any native host limitations; do not claim full uint64 frontend serialization.
5. Chain seven instances in the agreed order; verify mixed modes, formatting, reservations and existing downstream LoRA trigger injection, then generate using Krea 2.

Independent code review and CI are pending. OPA-31 is not Done.

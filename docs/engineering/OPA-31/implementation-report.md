# OPA-31 — MPC implementation report

Date: 2026-12-30  
Issue: https://linear.app/opalfruitai/issue/OPA-31  
Branch: `feature/opa-31-mpc-node`  
Approved brief commit: `fd67b8b07c9b732665bd9f26957420ee66d53a88`  
Implementation commit: `3557cd6c7f112304f316703dff60559e7e84f6f6`

## Delivery status

**Scope correction:** the user approved seven standalone MPC nodes directly on the main workflow canvas on 2026-12-30. The historical promoted-subgraph findings and earlier remediation evidence below are retained for traceability, but only the revised standalone scope is authoritative. See the latest scope correction section at the end of this report.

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

## Original manual acceptance (historical; superseded below)

On the user's ComfyUI 0.50.0 installation, record the actual frontend version (the pinned version is not proof of the deployed version).

1. Copy the supplied fixture to the configured user directory's `of-prompt-library`; restart and confirm registration.
2. Without GPU/model loading, test each mode, cascade, separate mode selections, refresh, stale file/ID, renamed display name, save/reload, missing root, malformed file and off/text without the library. Confirm both canvas and Vue widget behaviour if used.
3. Promote widgets to a parent subgraph; check callbacks, visibility, selection persistence, and refresh from that parent.
4. Verify real API queue execution, cache invalidation after external edits and deletion, linked exact seed values above 2⁵³, native UI seed guard, and actual workflow serialization. Record any native host limitations; do not claim full uint64 frontend serialization.
5. Chain seven instances in the agreed order; verify mixed modes, formatting, reservations and existing downstream LoRA trigger injection, then generate using Krea 2.

Independent code review and CI are pending. OPA-31 is not Done.

## Remediation execution — 2026-12-30

This section supersedes the earlier delivery status and historical coverage figures. Remediation brief: `99c5c4ee0aa94f1aeee8b98907acc27904753933`. Original reviewed implementation HEAD: `bd5da0764601cccafbeafbe8ca57779df594db30`. Remediation code, tests, CI and diagnostic workflow commit: `efd48302cf50b4377da47b685e465d0fc2e94bfc`. PR #7 stays open, OPA-31 stays In Progress. **Partial remediation; frontend feasibility gate blocked, no approval or closure claimed.**

| Finding | Status and evidence |
| --- | --- |
| H-01 | Blocked on real-host feasibility. Pinned frontend `promotedInputWidget.ts:82–94` and `adoptPromotedWidgetValue.ts:7–11` explicitly keep host state separate; changing parent mode does not trigger MPC's inner callback. Source-shaped reproduction: host wildcard, inner off, library hidden, 0 requests. Two diagnostic workflows and manual procedure supplied; no speculative shared-state or private-API workaround adopted. |
| H-02 | Open. `ExecutableNodeDTO.ts:179–190,240–246,277–286` resolves promoted host literals; `executionUtil.ts:132–165` overrides the inner serialized value; `LGraphNode.ts:259–273` saves raw widget values. Source-shaped reproduction confirms no rejection of rounded promoted literal. Direct serializer boundary tests cover 2^53−1, 2^53, 2^53+1; existing Python tests cover exact uint64 and wrap. Real queue, save/reload and exact API/linked paths remain unverified. Public seed range unchanged. |
| M-01 | Implemented, pending independent review. Before fix, 500 nested sequence delimiters raised bare RecursionError under PyYAML 6.0.3. Explicitly convert to collection-named ValueError with flat-schema advice; regression covers active preset execution, discovery error and subsequent restored valid file. No arbitrary nesting cap introduced. |
| L-01 | Implemented, pending independent review and native Windows run. Discovery now checks `stat.FILE_ATTRIBUTE_HIDDEN` when the stat result exposes native attributes, after existing component/link checks; disappearing child skipped. Linux mocked attribute test and existing dot-hidden/non-Windows tests pass. Native Windows attrib +h test included and Windows CI job added; not run locally. README clarifies discovery semantics; execution containment unchanged. |
| M-02 | Partially implemented. Native V8 instrumentation loads the actual unmodified JS module; host imports alone are mocked by Node registerHooks. Additional direct tests cover empty/error states, independent instances, stale failed responses, serializer delegation and unsafe boundary cases. Both H findings deliberately reproduce as TODO failures; they are not acceptance tests or resolved regressions. CI enforces separate 90% statement/line and branch minimums. |

### Host gate and diagnostics

No runnable real ComfyUI host was available in the Linux workspace (no host installation or importable comfy_api; six existing integration checks skipped). Official target source inspected, including [native PreviewAny](https://github.com/Comfy-Org/ComfyUI/blob/v0.50.0/comfy_extras/nodes_preview_any.py), frontend [promoted combo example](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/browser_tests/assets/subgraphs/subgraph-dynamic-combo-promoted-child.json) and [promoted INT example](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/browser_tests/assets/subgraphs/subgraph-promoted-int-text-with-primitives.json). The actual deployed frontend version is not verified. [Lighting diagnostic procedure](lighting-diagnostic.md), [direct workflow](lighting-direct-diagnostic.json) and [two-instance promoted workflow](lighting-promoted-diagnostic.json) are prepared; local JSON and link-reference checks passed but import, slot metadata and promotion behaviour are not verified. The procedure includes a manual reconstruction fallback and exact decimal-string API diagnostic. No GPU/model needed. H-01 and H-02 remain blocking; no production frontend changes were made in this pass. Do not infer that a passing mocked suite or CI establishes live acceptance.

### Actual remediation results

Linux Python 3.12.16, PyYAML 6.0.3, Pillow 13.0.0, Node v24.24.0, coverage.py 7.18.1. Declared runtime dependencies satisfied. Python coverage dependency is CI/test-only, not a runtime requirement.

| Command | Observed result |
| --- | --- |
| `python -m unittest discover -s tests -v` | 64 run, 62 passed, 2 Windows-only skips, 0 failures/errors |
| `python -m coverage run --branch --include='*/nodes/modular_prompt.py' -m unittest discover -s tests -q` | Same 64/62/2; no failures/errors |
| `python -m coverage report -m` and `python -m coverage json` | MPC statements 201/205 = **98.05%**; branches 85/88 = **96.59%** (combined 97.61%). Missing lines 46, 64–66, 270; missing branch arcs 45→46, 200→202, 269→270. |
| `node --input-type=module --check < web/mpc.js` | Passed |
| `node --test --experimental-test-coverage --test-coverage-include='web/mpc.js' --test-coverage-lines=90 --test-coverage-branches=90 tests/test_mpc_frontend.mjs` | 10 tests, 8 passed, 2 intentional TODO failures (H-01/H-02), 0 ordinary failures/skips; lines **100%**, branches **96.30%**, functions **96.15%**. Both minimum and target met for measured module, but known promotion defects remain. |
| `python -m unittest discover -s tests -p 'comfy_integration_check*.py' -v` | Six skipped: real host absent |
| `python -m pip wheel --no-deps --no-build-isolation -w /tmp/opa31-wheel .` | Built wheel; verified packaged nodes/modular_prompt.py and web/mpc.js; existing setuptools namespace warning for web persists |
| Offline workflow checks | Both JSON files parsed; top-level and nested link references consistent; two host instances reference the same definition. No live import claim. |

Existing node registration and regression tests pass as part of the full suite; the previous nodes, frontend implementation, runtime library and fixture files were unchanged. No new runtime dependency, no change to public MPC contract or production content.

### Original remaining acceptance gates (historical; superseded below)

- Native Windows CI and updated Linux CI results must be checked for the pushed revision. 
- Run the lighting host procedure, establish the supported per-instance configuration mechanism and effective seed serialization guard, remediate H-01/H-02, turn the reproduction tests into passing regressions, and obtain independent re-review of all findings.
- Only after review passes, move OPA-31 to Validation. Complete actual lighting reference, seven-module positive prompt and Krea 2 generation tests, recording real versions and evidence. No merge/release or issue closure in this pass.

### Remote CI verification

[CI run 15](https://github.com/opalfruitai/ComfyUI-OpalFruit/actions/runs/52795419236) completed successfully against `6cb7aaadae9aae9c11c38ee7aabea2ff7ca889c0`. Both Linux Python/Node coverage gates and the Windows MPC filesystem job passed. Windows log explicitly shows `test_native_windows_hidden_attributes ... ok`, with all 17 MPC tests run; declared dependencies resolved to PyYAML 6.0.5 and Pillow 13.0.0. Linux log confirms 64 tests (2 Windows-only skips), 98.05% statement / 96.59% branch coverage, JavaScript 100% line / 96.30% branch and 2 intentional TODO reproductions. This verifies native Windows hidden discovery and the measured coverage gates, not live ComfyUI feasibility or independent finding closure. All five review threads remain open; H-01/H-02 still block acceptance.

## Approved scope correction — 2026-12-30

The dedicated MPC node replaces the earlier per-paragraph subgraph approach. Seven MPC instances are linked directly on the workflow canvas in the agreed paragraph order, with independent node configuration. No parent subgraph, promoted widgets, shared definition state or extra assembler is required.

Architecture decision: https://github.com/opalfruitai/knowledge/blob/81067ce2869a0fd2eb5183a270832f78e2c1aec2/projects/comfyui-opalfruit/ComfyUI-OpalFruit%20%E2%80%94%20Modular%20Prompt%20Construction%20Architecture.md. The updated implementation and remediation briefs supersede the earlier promoted-widget requirements. Historical source evidence, coverage, CI and reproduction results above remain unchanged.

| Finding | Current disposition |
| --- | --- |
| H-01 | Outside revised scope; original promoted callback defect not claimed fixed. No subgraph feasibility gate. |
| H-02 | Open for standalone unsafe numeric literals at raw workflow save/reload and effective queue boundaries, including exact backend links/API. The promoted-literal reproduction is outside scope. |
| M-01 | Implemented, pending independent review. |
| L-01 | Implemented; native Windows test passed in CI, pending independent review. |
| M-02 | Coverage targets met in prior run; reassess standalone effective boundary regressions and retire promotion-only TODO reproductions from active tests in the next remediation pass. Re-run tests and coverage. |

Next: remediate standalone seed precision while retaining the uint64 backend range, run automated regression and coverage checks, independently re-review the applicable findings, then validate one direct lighting instance plus independent configuration of two direct instances, seven directly chained nodes, LoRA injection and Krea 2 generation. See [updated standalone lighting diagnostic](lighting-diagnostic.md). The previous [promoted diagnostic](https://github.com/opalfruitai/ComfyUI-OpalFruit/blob/efd48302cf50b4377da47b685e465d0fc2e94bfc/docs/engineering/OPA-31/lighting-promoted-diagnostic.json) is a historical artifact, not a recommended workflow or acceptance requirement. No production code/tests changed or new tests run as part of this documentation-only correction. PR #7 remains open and OPA-31 remains In Progress; no merge, release or closure.

## Standalone remediation execution — 2026-12-30

Authoritative corrected scope commit: `44f58a047f2107fe2ec2366228119aac5cc9e8e3`. Standalone fix/test/usage commit: `036f6aba04bab06112dd5a9cb605e313235c0abb`. Seven directly chained nodes; no parent subgraph requirement. PR #7 remains open and OPA-31 In Progress. This section supersedes the open remediation action list above; no independent approval or operational acceptance is claimed.

### H-02 implementation and upstream evidence

- [LGraphNode.ts v1.62.3, 259–273 and 1456–1527](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/LGraphNode.ts#L259-L273) copies raw widget values into positional and named records, separately from the API serializer. It invokes node `onSerialize` after collecting these values. [extensionPersistence.ts:287–325](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/extensionPersistence.ts#L287-L325) invokes the hook without swallowing exceptions and retains canonical fields. [graphSerializer.ts:169–193,247–305](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/core/graph/serialization/graphSerializer.ts#L169-L193) uses the node serializer for normal graph persistence and stored-state adapters.
- [changeTracker.ts:508–513,609–646](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/scripts/changeTracker.ts#L508-L513) captures graph serialization when preparing active workflow Save and other state snapshots. [workflowService.ts:507–521,712–748](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/platform/workflow/core/services/workflowService.ts#L507-L521) exports via graphToPrompt and calls prepareForSave before saving an active persisted workflow. [executionUtil.ts:75–165](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/utils/executionUtil.ts#L75-L165) applies virtual nodes, serializes the workflow, invokes widget.serializeValue with the executable DTO, and then resolves input links/literals. [ExecutableNodeDTO.ts:200–275,302–380](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/subgraph/ExecutableNodeDTO.ts#L200-L275) distinguishes unresolved/virtual links and genuine backend connection endpoints; a raw input link ID is insufficient. [queue submission:502–519](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/platform/queue/submission/queueSubmission.ts#L502-L519) propagates prompt-build failure instead of submitting it.
- Native [NumberWidget.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/widgets/NumberWidget.ts) / [BaseWidget.ts:836–858](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/widgets/BaseWidget.ts#L836-L858) use JS Numbers; the Vue numeric widget [WidgetInputNumberInput.vue](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/renderer/extensions/vueNodes/widgets/components/WidgetInputNumberInput.vue) likewise accepts numbers. A number at or above 2^53 may represent a previously rounded value, even if the represented integer itself is exactly representable. Reject rather than clamp, round or pretend to reconstruct the original decimal.
- `web/mpc.js`: MPC-local synchronous `onSerialize` hook preserves prior hook, checks both actual named and positional persisted seed values, and throws an actionable error for non-safe/nonnegative integers. It also rejects unsafe persisted dormant fallback values on linked nodes; correct the fallback before linking. Non-persisted widget values do not block genuine links. The API serializer delegates any existing serializer, resolves the effective input from the passed DTO, validates actual literal values and does not treat an unresolved/raw link as exemption. Genuine backend links retain their exact Python integer semantics. No core patch/global hook, change to native widget schema/range, change to backend, or extra dependency.
- [ComfyUI execution.py:1116–1118](https://github.com/Comfy-Org/ComfyUI/blob/v0.50.0/execution.py#L1116-L1118) performs `int(val)` on INT literals; exact API decimal strings are converted by the host before the MPC node. Backend regression models that specific conversion and chains exact Python output integers, asserting 9007199254740991 → 9007199254741091 → 9007199254741191; 9007199254740993 → 9007199254741093 → 9007199254741193; and uint64 max → 99 → 199. This is not a live API request.
- Deliberate UX choice within existing contract: block serialization of invalid persisted numeric literals instead of silently replacing them. Because change tracking and load activation also serialize graphs, invalid seeds may interrupt those operations until corrected; an already invalid saved workflow may require repairing both seed records in a **copy** of its JSON. Actual error presentation and correction/recovery on the deployed frontend are unverified and explicitly required in the [lighting diagnostic](lighting-diagnostic.md). External non-MPC widgets retain their own host precision limitations. No live-host success claim.

### Finding dispositions

| Finding | Remediation status |
| --- | --- |
| H-01 | Out of approved scope; promoted callback defect not claimed fixed. Historical review and artifact retained. |
| H-02 | Standalone fix implemented and source-shaped regressions pass; independent review and actual live save/queue/recovery/linked/API acceptance pending. Promoted-widget reproduction outside scope. |
| M-01 | Prior explicit RecursionError remediation preserved, full suite passes. Independent review pending. |
| L-01 | Prior native hidden attribute remediation preserved, Windows CI run 15 passed native test; rerun CI on current head. Independent review pending. |
| M-02 | Removed the two promotion-only TODO reproducers (history retained); three new standalone regression test groups cover workflow save/reload, queue, resolved/unresolved links, saved named and positional records, previous hooks, unsafe dormant fallback and correction. Added exact converted-seed/backend chain regression. Both separate 90% MUST and 95% SHOULD coverage gates met locally; no TODOs. Pending independent review. |

### Actual tests and coverage

Local Linux Python 3.12.16, PyYAML 6.0.3, Pillow 13.0.0, coverage.py 7.18.1, Node v24.24.0. Existing branch code matched verified remote blob SHAs before editing. The three new frontend boundary regression groups were run against the original extension before applying the fix: **7 passed, 3 failed**, each failing on missing expected workflow serialization rejection. After the fix and additional edge cases:

| Command | Result |
| --- | --- |
| `python -m unittest discover -s tests -v` | 65 run, 63 passed, 2 Windows-only skips, zero failures/errors |
| `python -m coverage run --branch --include='*/nodes/modular_prompt.py' -m unittest discover -s tests -q` | 65 run, 63 passed, 2 Windows-only skips |
| `python -m coverage report -m`, `python -m coverage json` | MPC statements 201/205 = **98.05%**, branches 85/88 = **96.59%**, combined 97.61%; missing lines 46, 64–66,270; missing arcs 45→46, 200→202, 269→270. Separate threshold check passed. |
| `node --input-type=module --check < web/mpc.js` | Passed |
| `node --test tests/test_mpc_frontend.mjs` | 10 passed, 0 failed/skipped/TODO |
| `node --test --experimental-test-coverage --test-coverage-include='web/mpc.js' --test-coverage-lines=90 --test-coverage-branches=90 tests/test_mpc_frontend.mjs` | 10 passed, **100% lines, 97.00% branches, 96.67% functions** of actual production JS with mocked host imports only |
| `python -m unittest discover -s tests -p 'comfy_integration_check*.py' -v` | 6 skipped (real ComfyUI host absent) |
| `python -m pip wheel --no-deps --no-build-isolation -w /tmp/opa31-standalone-wheel .` | Built successfully; verified web/mpc.js and nodes/modular_prompt.py present; existing setuptools namespace warning persists. |

No existing node mappings, backend processing, fixture contents, production library or CI configuration changed. Native Windows CI and full Linux CI are required on the pushed revision. The independent re-review should verify H-02, M-01, L-01 and M-02 against the updated scope; H-01 remains a documented out-of-scope disposition. Keep the issue In Progress until re-review passes, then perform direct lighting and two independent node checks, seven-node canvas composition, LoRA integration and Krea 2 generation before merge/release/Done. Actual target installation/frontend versions and six real-host checks remain outstanding.

### Standalone remote CI verification

[CI run 18](https://github.com/opalfruitai/ComfyUI-OpalFruit/actions/runs/52798739360) completed successfully on `0d3e339d589cb460429e164450594ee46c3dc6de`. Verified job logs: Linux Python 65 run, 63 passed, 2 Windows-only skips; Python statement/branch gates 98.05%/96.59%; JavaScript 10 passed, 0 failed, 0 TODO, line/branch/functions 100%/97.00%/96.67%. Windows MPC job ran 18 tests, all passed, including native `attrib +h` hidden-attribute verification and exact large seed chain. Both jobs used declared runtime dependencies PyYAML 6.0.5 and Pillow 13.0.0. This is CI evidence, not live ComfyUI frontend/API evidence. Independent re-review requested, no review thread resolved by author.

## User acceptance feedback — socket-only inputs and mode buttons (2026-12-30)

The user verified the previous revision in their ComfyUI session: Off passes the prompt through and advances each chained seed by 100 (100000 → 100100 → 100200); the 4×4 Text/Off matrix, Preset and Wildcard modes work. A fixed wildcard seed selects the same entry, while changing the external seed permits a new selection. These are user-reported live observations, not tests independently executed here.

Two UX corrections were requested: `prompt_in` and `seed_in` must be connection sockets only, and mode must be a row of four mutually exclusive buttons instead of a native combo. This revision changes the input schema to `forceInput: True`, leaving backend execution, exact uint64 arithmetic, mode names, library handling and existing nodes unchanged. The first MPC needs two upstream sources, even in Off mode. The button row is non-persisted and non-executing; the hidden native mode widget remains the single serialized mode value. Changing modes collapses unused vertical space; manual resizing within the same mode is retained unless expansion is needed. No runtime dependencies added.

Pinned frontend evidence: [litegraphService.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/services/litegraphService.ts#L367-L494) adds an input socket and skips widget construction for `forceInput`; [domWidget.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/scripts/domWidget.ts#L141-L283) supports DOM widgets with fixed minimum/maximum height; [BaseWidget.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/widgets/BaseWidget.ts#L836-L858) handles value changes and graph version updates; [widgetsView.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/node/widgetsView.ts#L191-L250) supports ordering through the widgets setter. The direct diagnostic now uses genuine native PrimitiveString and PrimitiveInt sources ([ComfyUI v0.50.0 nodes_primitive.py](https://github.com/Comfy-Org/ComfyUI/blob/v0.50.0/comfy_extras/nodes_primitive.py)).

The prior MPC-local seed widget guard and its widget-only tests are retired because the revised schema creates no seed widget at all. Exact backend/API and linked-seed regressions remain; external seed widgets retain their own JavaScript precision limits. No unsafe external literal is claimed to be recoverable or validated by MPC before upstream conversion. Earlier implementation and review evidence remains historical. Automatic migration of pre-release MPC workflow records is not promised; use freshly created nodes and connect external sources if old records retain widget metadata.

### Actual tests for UX revision

Linux Python 3.12.16, PyYAML 6.0.3, Pillow 13.0.0, Node.js v24.24.0, coverage.py 7.18.1.

| Check | Result |
| --- | --- |
| Python unit suite with branch coverage | 65 run, 63 passed, 2 Windows-only skips, no failures/errors |
| MPC Python coverage | 201/205 statements (98.05%), 85/88 branches (96.59%) |
| JavaScript syntax | Passed |
| Frontend tests with V8 coverage | 9 passed, no failures/skips/TODO; 100% lines, 95.60% branches, 96.88% functions |
| Real-host integration checks | 6 skipped; real host not available |
| Direct diagnostic JSON | Statically checked; actual import still pending |

New frontend regressions verify socket-only shape, all four buttons, exclusive selection, callback and graph-change propagation, collapse/expand, native mode persistence, no duplicate UI widget or input literal serialization, and mode/configuration restoration. Existing discovery/cascading/error/instance-isolation tests remain green. Both minimum (90%) and target (95%) coverage gates pass.

Live acceptance of the **new** socket and button rendering, workflow save/reload, exact API/link checks, seven-node composition and Krea 2 generation remains outstanding. No merge/release or closure. Obtain independent review of the UX revision before final acceptance.

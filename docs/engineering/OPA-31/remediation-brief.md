# OPA-31 — Remediation brief

Date: 2026-12-30
Issue: https://linear.app/opalfruitai/issue/OPA-31
PR: https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7
Branch: feature/opa-31-mpc-node
Reviewed HEAD: bd5da0764601cccafbeafbe8ca57779df594db30
Review: https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7#pullrequestreview-6563337134

## Authorised scope

Address the applicable findings on the existing branch and PR. User-approved scope clarification (2026-12-30): seven standalone instances directly on the canvas, each with its own controls. The earlier per-paragraph subgraph concept was superseded by the dedicated node. H-01 is outside scope; H-02 is retained only for standalone seed precision and genuine linked/API paths. Keep the original review and diagnostic evidence as history; no finding is claimed technically fixed solely by a scope change. The original remediation brief is preserved at commit `99c5c4ee0aa94f1aeee8b98907acc27904753933`. The [approved implementation brief](implementation-brief.md) remains authoritative. Preserve the generic MPC architecture, public interface, runtime library, deterministic seed reservation, existing nodes and fixtures. No core patches, third-party runtime nodes, unrelated refactoring, new issue/PR, merge or release. Verify remote HEAD, repository instructions and review threads before editing. The review verdict is REQUEST CHANGES, published as a COMMENT because the connected author account cannot formally request changes on its own PR.

## Phase 1 — Standalone frontend and seed precision

Target ComfyUI v0.50.0 and pinned frontend v1.62.3; verify deployed versions separately. Validate actual direct node widget, workflow serialization and effective queue behaviour. No parent subgraph feasibility gate. If a real host is unavailable, record remaining operational validation limitations and prepare a reproducible standalone diagnostic; continue focused source-based remediation and automated testing without claiming live acceptance.

### H-01 — Promoted configuration callbacks (outside revised scope)

[Original finding](https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7#discussion_r5100525421), web/mpc.js:112–128. The original review correctly identified a problem in the out-of-scope promoted-widget configuration. No parent widget promotion is required. Do not implement a workaround, mutate shared subgraph definitions, or make promoted-widget compatibility an acceptance gate. Preserve the original finding and diagnostic as historical evidence. Standalone mode visibility, discovery, cascading invalidation, independent TXT/YAML selections, refresh, stable IDs, stale choices, save/reload, async ordering and endpoint failures remain required across independent direct nodes.

### H-02 — Standalone seed precision (open)

[Original finding](https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7#discussion_r5100525429), web/mpc.js:133–142. The original promoted literal bypass reproduction is out of scope, but native direct INT inputs and raw workflow save can still silently round or persist unsafe numbers; direct queue guard alone is insufficient.

- [ ] Establish actual standalone effective queue and workflow save/reload boundaries from upstream source; distinguish genuine linked INTs from direct widget literals.
- [ ] Preserve exact seeds or reject unsafe native widget literals explicitly before silent persistence/queueing; document supported exact input paths. Do not narrow the backend uint64 range or modify core.
- [ ] Test direct widget values at 2**53-1, 2**53 and 2**53+1, genuine linked exact integers, API decimal-string uint64 maximum, modulo wraparound and fixed +100 reservation.
- [ ] Verify actual standalone workflow save/reload and API prompt payload; acknowledge native host coercion limitations and do not claim exact UI entry where unsupported. Seek agreement before changing the approved public interface.

## Phase 2 — Remaining findings and regression coverage

### M-01 — Malformed YAML error handling

[Finding](https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7#discussion_r5100525440), nodes/modular_prompt.py:130.

- [ ] Reproduce using a YAML prompt value with 500 nested sequences (opening brackets, x, closing brackets).
- [ ] Convert RecursionError into an actionable collection-specific validation error; consider a simple nesting bound only if justified.
- [ ] Test malformed nesting and subsequent valid collection use; preserve strict schema, safe loading and existing valid multiline behaviour.

### L-01 — Windows hidden attributes

[Finding](https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7#discussion_r5100525447), nodes/modular_prompt.py:54–66.

- [ ] Honour native hidden attributes where available, in addition to dot-prefixed names, without weakening containment or link rejection.
- [ ] Test hidden directories and collections, visible siblings and non-Windows behaviour. On Windows use attrib +h on temporary fixtures; disclose if native test cannot run.
- [ ] Align README with actual behaviour.

### M-02 — Frontend coverage and test fidelity

[Finding](https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7#discussion_r5100525450), tests/test_mpc_frontend.mjs:150.

- [ ] Retire the two out-of-scope promotion-only TODO reproducers from the active test suite during remediation (their prior evidence remains in Git history and report). Add standalone H-02 regression tests reproducing the effective workflow-save/queue defect before the fix and passing after it; distinguish direct literals from genuine backend links.
- [ ] Cover negative paths, missing selections, endpoint failures, refresh races and instance isolation.
- [ ] Measure actual implementation modules (not excluded data URLs); minimum 90%, target 95%, statement/line and branch coverage reported separately. Use coverage.py for Python and native Node instrumentation or equivalent for JS; enforce minimum in CI where practical. Do not substitute trace estimates for certified branch coverage.
- [ ] Run full existing Python and JS suites, syntax check, packaging and real-host integration checks where available. Preserve existing mappings and behaviour.

## Baseline evidence

Review HEAD CI passed. Independent Python 3.12 and 3.13 each ran 61 tests (60 passed, one Windows-only skip); four JS tests passed. Six real-host checks skipped. Python executable-line trace 99.09%, conditional-bytecode outcome estimate 92.76% (not coverage.py branch coverage). JS lines 100%, branches 84.29%, functions 96.15%. These are historical review results, not remediation results.

## Phase 3 — Delivery and acceptance gates

- [ ] Commit focused changes with Conventional Commit messages referencing OPA-31. Update implementation-report.md with finding-by-finding remediation, SHAs, actual test commands/results, coverage, decisions and limitations.
- [ ] Push to existing PR #7, confirm CI, reply to each original finding with evidence and request focused independent re-review of applicable findings and confirm the H-01 disposition without claiming it fixed. Do not self-certify closure.
- [ ] Keep OPA-31 In Progress until review passes; then move to Validation.
- [ ] Complete live lighting reference acceptance without GPU/model loading, including two independent standalone nodes, save/reload, exact seed paths, refresh/stale/error handling and external file cache invalidation.
- [ ] Complete seven-module positive prompt chain directly on the main workflow canvas, mixed modes, ordering, seed isolation, existing LoRA injection and Krea 2 generation.
- [ ] Record actual host/frontend versions and acceptance evidence. Merge/release only with approval; mark Done only after validation.

Scope correction only: M-01 and L-01 were implemented in the earlier remediation and Windows CI passed; M-02 coverage gates passed but the suite must be reassessed for the corrected scope. No additional production fixes or acceptance results are claimed here. The next engineering action is standalone H-02 remediation, M-02 reassessment and independent re-review. Actual standalone and seven-node live acceptance remains required before merge/release.

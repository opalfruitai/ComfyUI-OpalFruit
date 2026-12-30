# OPA-31 — Remediation brief

Date: 2026-12-30
Issue: https://linear.app/opalfruitai/issue/OPA-31
PR: https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7
Branch: feature/opa-31-mpc-node
Reviewed HEAD: bd5da0764601cccafbeafbe8ca57779df594db30
Review: https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7#pullrequestreview-6563337134

## Authorised scope

Address all five review findings on the existing branch and PR. The [approved implementation brief](implementation-brief.md) remains authoritative. Preserve the generic MPC architecture, public interface, runtime library, deterministic seed reservation, existing nodes and fixtures. No core patches, third-party runtime nodes, unrelated refactoring, new issue/PR, merge or release. Verify remote HEAD, repository instructions and review threads before editing. The review verdict is REQUEST CHANGES, published as a COMMENT because the connected author account cannot formally request changes on its own PR.

## Phase 1 — Frontend feasibility and remediation

Target ComfyUI v0.50.0 and pinned frontend v1.62.3; verify the deployed version separately. Inspect upstream promotedInputWidget.ts, adoptPromotedWidgetValue.ts, ExecutableNodeDTO.ts, executionUtil.ts and LGraphNode.ts. Establish a minimal lighting-node proof in a real compatible host before adopting a substantial workaround. If a real host is unavailable, record the blocker and prepare a reproducible diagnostic workflow and manual procedure for the user's installation; source-shaped tests are not live acceptance. Do not claim feasibility proven or proceed with an invasive speculative workaround. Seek agreement before changing the approved UX or interface.

### H-01 — Promoted configuration callbacks

[Finding](https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7#discussion_r5100525421), web/mpc.js:112–128.

Promoted widgets maintain host-instance state rather than writing through to inner widgets. Review diagnostic: parent mode wildcard, inner mode off, library hidden, zero discovery calls.

- [ ] Establish supported host-instance-aware configuration and discovery, including mode visibility, cascading invalidation, separate TXT/YAML selections, refresh, stale choices and stable IDs.
- [ ] Preserve independent instances of the same subgraph definition; do not mutate shared inner definitions to emulate per-instance state.
- [ ] Verify direct and promoted controls, save/reload, asynchronous response ordering and endpoint failures. Test two instances with different configurations.
- [ ] Record upstream API evidence and actual host proof or explicitly identify the unresolved host blocker.

### H-02 — Promoted seed precision

[Finding](https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/7#discussion_r5100525429), web/mpc.js:133–142.

Promoted literals appear as links internally and can overwrite the guarded inner value during prompt serialization. Diagnostic: requested 9007199254740993, emitted 9007199254740992 without error.

- [ ] Distinguish promoted literals from genuine backend INT connections at the effective queue and workflow serialization boundaries.
- [ ] Preserve exact seeds or reject unsafe literals explicitly before silent persistence/queueing; document supported exact input paths. Do not narrow the backend uint64 range.
- [ ] Test direct and promoted values at 2**53-1, 2**53 and 2**53+1, genuine linked exact integers, API decimal-string uint64 maximum, modulo wraparound and fixed +100 reservation.
- [ ] Verify actual workflow save/reload and API prompt payload; acknowledge native host coercion limitations and do not claim exact UI entry where unsupported.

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

- [ ] Add regression tests reproducing H-01/H-02 before the fix and passing after it; distinguish promoted host literals from real backend links.
- [ ] Cover negative paths, missing selections, endpoint failures, refresh races and instance isolation.
- [ ] Measure actual implementation modules (not excluded data URLs); minimum 90%, target 95%, statement/line and branch coverage reported separately. Use coverage.py for Python and native Node instrumentation or equivalent for JS; enforce minimum in CI where practical. Do not substitute trace estimates for certified branch coverage.
- [ ] Run full existing Python and JS suites, syntax check, packaging and real-host integration checks where available. Preserve existing mappings and behaviour.

## Baseline evidence

Review HEAD CI passed. Independent Python 3.12 and 3.13 each ran 61 tests (60 passed, one Windows-only skip); four JS tests passed. Six real-host checks skipped. Python executable-line trace 99.09%, conditional-bytecode outcome estimate 92.76% (not coverage.py branch coverage). JS lines 100%, branches 84.29%, functions 96.15%. These are historical review results, not remediation results.

## Phase 3 — Delivery and acceptance gates

- [ ] Commit focused changes with Conventional Commit messages referencing OPA-31. Update implementation-report.md with finding-by-finding remediation, SHAs, actual test commands/results, coverage, decisions and limitations.
- [ ] Push to existing PR #7, confirm CI, reply to each original finding with evidence and request focused independent re-review of all five. Do not self-certify closure.
- [ ] Keep OPA-31 In Progress until review passes; then move to Validation.
- [ ] Complete live lighting reference acceptance without GPU/model loading, including parent widgets, two subgraph instances, save/reload, exact seed paths, refresh/stale/error handling and external file cache invalidation.
- [ ] Complete seven-module positive prompt subgraph, mixed modes, ordering, seed isolation, existing LoRA injection and Krea 2 generation.
- [ ] Record actual host/frontend versions and acceptance evidence. Merge/release only with approval; mark Done only after validation.

This brief prepares remediation; no findings are resolved by this document. The immediate next action is the frontend feasibility proof for H-01, then H-02. Straightforward backend fixes may be developed independently without bypassing the frontend acceptance gate.

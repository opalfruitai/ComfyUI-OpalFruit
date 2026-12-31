# OPA-32 — Preset Embellishment implementation report

Date: 2026-12-31  
Issue: https://linear.app/opalfruitai/issue/OPA-32  
Branch: `feature/opa-32-preset-embellishment`  
Baseline: v0.2.0, `5a63b331ceb00cbb1b26ca144e6a3e0239ac952a`  
Status: implemented and locally tested; independent review, remote CI and live acceptance pending.

## Implementation

- `nodes/modular_prompt.py`: optional trailing STRING input `embellishment`, native multiline with label/placeholder Embellishment and dynamic prompt expansion disabled. Normalisation and composition are standalone Python helpers called only after valid preset selection. Empty normalized text returns the original preset contribution. The selected library entry is never written or mutated. Embellishment remains inside one paragraph; the original double-newline assembler and +100 seed reservation are unchanged.
- `web/mpc.js`: visibility is mode-dependent via the existing layout function. No discovery callback on the field, no cascade reset, no new widget serialization hooks, no change to prior mode controls. Raw text remains on the node across mode and selector changes and refresh, including invalid/stale selectors.
- `tests/test_modular_prompt.py`: parameterized sentence cases, whitespace, CRLF, repeated punctuation, missing/existing punctuation, decimals/quoted endings, preservation of authored text and library bytes, invalid preset behaviour, inactive-mode isolation, exact seed wraparound and downstream selection, old API omission and optional input order.
- `tests/test_mpc_frontend.mjs`: actual extension with mocked host imports, preset-only visibility/height, text edit without discovery or ID changes, retained content after switching modes, presets, hierarchy and refresh, raw workflow value save/restore and pre-existing positional value order.
- README and this engineering brief/report document the new composition stage, normalized examples, retention and compatibility. The architecture update is submitted separately to [knowledge PR #6](https://github.com/opalfruitai/knowledge/pull/6) for coordinated review.

## Host evidence and compatibility

- [ComfyUI frontend v1.62.3 litegraphService.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/services/litegraphService.ts#L438-L494) constructs widgets from input specs, sets display labels and adds corresponding input slots. [useStringWidget.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/renderer/extensions/vueNodes/widgets/composables/useStringWidget.ts#L21-L117) implements the native multiline textarea, placeholder and dynamicPrompts option; no new DOM widget required.
- [LGraphNode.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/lib/litegraph/src/LGraphNode.ts#L312-L330) restores named or positional widget values. [widgetValueStore.ts](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/src/stores/widgetValueStore.ts#L202-L231) leaves a widget untouched if the saved name/position is absent. Appending the optional field preserves v0.2.0 widget value order and default for older workflows. Actual imported slot metadata, rendering and queue behaviour remain live acceptance checks; mock coverage is not proof of those.
- [ComfyUI v0.50.0 caching.py](https://github.com/Comfy-Org/ComfyUI/blob/v0.50.0/comfy_execution/caching.py#L112-L130) includes literal inputs and linked ancestor identities in execution cache signatures. The collection fingerprint need not incorporate the embellishment; host input signatures handle text changes. Changes in hidden inactive text may still cause harmless cache invalidation, not different selections or outputs.
- Normalisation is a deterministic sentence heuristic, not linguistic processing: explicit nonblank newlines delimit detail sentences; hard-wrapped prose should be entered on the same line if it is intended as one sentence. Repeated boundary marks reduce to a single mark; intentional multi-mark ellipses/exclamations are therefore normalized. Preset text is not rewritten; a trailing preset comma, colon or semicolon is kept as a continuation. The literal wording and capitalization of embellishment are not rewritten. No regex-based inference of sentence boundaries in unpunctuated prose.

## Actual local checks

Linux Python 3.12.16, PyYAML 6.0.3, Pillow 13.0.0, Node.js v24.24.0, coverage.py 7.18.1.

| Check | Outcome |
| --- | --- |
| Python full regression suite | 68 run, 66 passed, 2 Windows-only skips, no failures/errors |
| MPC Python statement coverage | 226/230 = 98.26% |
| MPC Python branch coverage | 95/98 = 96.94% |
| JavaScript syntax check | Passed |
| JavaScript actual-module coverage suite | 10 passed, 0 failures/skips/TODO; 100% line, 95.60% branch, 96.88% function coverage |
| Real-host integration checks | Six skipped, compatible real ComfyUI host unavailable |
| Wheel build | Passed; verified nodes/modular_prompt.py and web/mpc.js included |

Both 90% MUST and 95% SHOULD gates met locally. Existing Linux/Windows CI remains unchanged. No new runtime dependency or production prompt-library change. No version bump, merge or release.

## Manual acceptance (target ComfyUI v0.50.0 / frontend v1.62.3)

1. Import a saved v0.2.0 workflow with both positional and named variants where available. Verify existing links, mode and selected ID remain intact, new field defaults empty, and prompt/seed outputs match prior values.
2. Choose Preset → default / lighting / natural / daylight.yaml / Golden Hour. Preview the unmodified text and seed. Enter two lines: `A gentle golden rim light` and `Soft haze in the distance!!`. Preview `Warm, low-angle sunlight with soft elongated shadows. A gentle golden rim light. Soft haze in the distance!`; seed remains incoming+100.
3. Change only embellishment and queue again; inspect actual API prompt and updated output. Clear field; confirm original output. With saved embellishment switch preset, refresh, switch Off/Text/Wildcard and return; confirm raw text retained, hidden in other modes, no unwanted library selections changed, no effects on wildcard output at fixed seed.
4. Save/reload edited workflow; verify multiline value, mode, and selection preserved. Test two separate MPC nodes for independent embellishments. Verify compact Off layout and native field label/placeholder.
5. Review implementation and architecture changes before accepting the feature.

No claim of live-host verification for OPA-32. Independent review of both documentation and code is required.

## Independent review remediation — 2026-12-31

Codex reviewed the original node head `bcd54d86` and architecture head `8899b16`, identifying two P2 implementation defects and one equivalent cross-repository architecture finding.

| Finding | Remediation |
| --- | --- |
| [Node: punctuation-only no-op](https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/8#discussion_r5110600040) and [architecture consistency](https://github.com/opalfruitai/knowledge/pull/6#discussion_r5110605458) | Test meaningful content against the complete boundary-mark set before composing any sentence; mixed whitespace and punctuation runs now contribute nothing. Preserve the original preset exactly for an empty normalized result. Document the exact boundary set and mixed examples. |
| [Node: trailing separators before closers](https://github.com/opalfruitai/ComfyUI-OpalFruit/pull/8#discussion_r5110600055) | Reduce repeated marks, then replace terminal comma/semicolon/colon with a period in place, preserving closing straight/curly quotes and brackets. Existing terminal sentence marks take precedence. No rewriting of preset content or ordinary internal punctuation. |

Two new regression tests were added before remediation: 14 failing subtests reproduced the defects on original code; the corrected implementation passes both groups, including mixed punctuation-only lines, interleaved valid lines, nested closers, existing terminal marks and exact preset output/seed preservation. README, brief and architecture amended to match. Frontend implementation, input schema, selection, RNG and library files are unchanged.

Local results after remediation (Python 3.12.16, coverage.py 7.18.1, Node.js v24.24.0):

- Python full suite: 70 run, 68 passed, two Windows-only skips.
- Python statement coverage: 228/232 = 98.28%; branch coverage: 95/98 = 96.94%.
- JavaScript syntax/coverage: 10 passed; 100% lines, 95.60% branches, 96.88% functions.
- Both coverage targets met. Remote CI and independent re-review requested on the revised heads; real ComfyUI acceptance still outstanding.

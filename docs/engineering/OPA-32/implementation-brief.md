# OPA-32 — Universal Preset Embellishment

Date: 2026-12-31  
Issue: https://linear.app/opalfruitai/issue/OPA-32  
Baseline: released v0.2.0, main commit `5a63b331ceb00cbb1b26ca144e6a3e0239ac952a`.  
Branch: `feature/opa-32-preset-embellishment`.
Architecture review: https://github.com/opalfruitai/knowledge/pull/6

## Contract

Add optional native multiline STRING `embellishment` (display label and placeholder Embellishment, default empty, dynamic prompt expansion disabled). Append it to the existing optional input schema to preserve prior positional widget values and API callers. Visible in Preset only; raw node-local content persisted, retained through mode/preset/hierarchy changes and refresh. Editing it must not cause selection/discovery requests. No new custom control or collection schema field.

After explicit preset lookup, normalise embellishment in Python and combine into the same paragraph before existing assembly. Treat each nonblank line as a detail sentence; collapse whitespace, remove stray whitespace before boundary punctuation, reduce repeated marks at boundaries to the last sentence mark or last separator, replace trailing comma/colon/semicolon with a period in place, including immediately before closing quotes/brackets; append missing period when there is no sentence terminator. Preserve valid terminal punctuation and closing quotes/brackets, decimals, case and interior prose. Ignore blank lines and lines containing only whitespace and boundary marks (`.`, `!`, `?`, `…`, `,`, `;`, `:`), including mixed runs. No grammar inference or automatic capitalization. Join with single spaces. Preserve preset interior text; add a period and space only when needed (space after existing sentence mark or trailing continuation separator). Empty normalized detail leaves original contribution exactly unchanged.

Inactive modes do not inspect embellishment. Do not change library files, stable ID selection, parsing, seed arithmetic, local RNG or collection hashing. Normal host input signatures handle edits in the cache; no separate fingerprint manipulation.

## Acceptance

- Existing and new Python/API tests: empty, multi-line, mixed punctuation-only no-ops, trailing separators before closing quotes/brackets, whitespace, original text and library preservation, unaffected modes, stable ID/seed and wraparound, old API omission, optional schema order.
- Mocked frontend tests: visibility, height changes, no discovery upon edit, retention on refresh/selection, raw persistence and restoration including old positional values, other modes unchanged.
- Source check pinned ComfyUI v0.50.0 and frontend v1.62.3.
- Local complete tests and coverage: MUST ≥90%, SHOULD ≥95% separately for Python statement/branch and JS line/branch. Linux/Windows CI; package includes frontend asset.
- Linked architecture change and README examples reviewed with implementation. Do not merge or release until review and live acceptance.

Example: Golden Hour + two detail lines `A gentle golden rim light` and `Soft haze in the distance!!` becomes `Warm, low-angle sunlight with soft elongated shadows. A gentle golden rim light. Soft haze in the distance!` in one paragraph.

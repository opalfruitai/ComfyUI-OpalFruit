# OPA-33 — MPC Stack Builder implementation brief

Design agreed 2027-01-01; implementation pending. Baseline v0.3.0. [Architecture decision](https://github.com/opalfruitai/knowledge/commit/ff95c17f26732724928ecfe749104d3c7c5e2e13).


[OPA-33](https://linear.app/opalfruitai/issue/OPA-33) records the agreed design; implementation and validation are pending. This decision supersedes the deferred paragraph assembly discussion above, not the existing Prompt Builder contract.

### Rationale and alternatives

Seven creative departments remain the units of paragraph composition and seed reservation. Chaining additional original nodes shifts downstream seeds by 100 per insertion. A paragraph-break toggle alone therefore fails to preserve department-level reproducibility and can merge departments when the first contributing node is Off. Multiple selections inside the existing node would complicate its established widget/API contract. Choose a complementary standalone MPC Stack Builder, sharing backend capabilities with the original Prompt Builder. No migration of existing workflows, subgraph dependency, category-specific compatibility filtering or library schema change.

### Department and entry contract

The Stack Builder exposes the same prompt_in/seed_in and prompt_out/seed_out sockets. Department modes are On and Off only. Select one library and category for the entire stack. Add a subcategory, select a collection, then select a preset or wildcard mode; repeat as needed. Entries can be independently Off, Wildcard or Preset, reordered or removed. No entry-level Text mode or department-level Text mode: use the original Prompt Builder for pure text. One optional department-level Embellishment follows the stack.

Collection identity is the pair (subcategory, filename stem), scoped to the selected library/category. TXT and YAML versions of the same stem are one identity. Different collections within the same subcategory are allowed; duplicate identities are prevented in the UI and rejected by the backend, including disabled entries. Discover the union of supported formats: paired collections support both selection modes; YAML-only supports Preset, TXT-only supports Wildcard. Off is always available. No conversion or fallback. Preserve stale selections and report actionable errors for active missing collections/formats or preset IDs. Mode switches retain collection identity, prior preset ID and offset. Confirm before clearing a populated stack on library/category change.

### Seed allocation

Each department reserves 100 seeds, whether implemented by the original node or Stack Builder. Stack entries have persistent unique integer offsets 0–99, allocated from unused offsets on addition, released on removal. Reordering, disabling or editing other entries never renumbers surviving offsets. Maximum 100 entries, including disabled entries. Wildcard selection uses random.Random((seed_in + offset) % 2**64).randrange(len(entries)), preserving ordered collection semantics and global RNG isolation. Presets consume no random numbers. Every successful execution, including department Off or empty, returns (seed_in + 100) % 2**64. Native host bypass is not MPC Off.

Example: global seed 100000; Action receives 100200, Movement offset 0 uses 100200, Gesture offset 1 uses 100201, Expression offset 2 uses 100202. Environment receives 100300 regardless of Action stack size or modes. Removing Gesture leaves Expression at offset 2. Reordering changes sentence order only. Replacing an original node with a stack preserves downstream seeds; matching its wildcard collection at offset 0 also preserves that selection.

### Paragraph assembly

Resolve active entries in stack order, join into one department paragraph with conservative sentence-boundary handling, then apply existing Embellishment normalization once. Preserve authored wording and avoid rewriting prior departments. Empty stack or all entries Off contributes nothing unless embellishment is nonempty after normalization; department Off suppresses everything and preserves incoming text exactly. Append the completed nonempty department contribution using the existing double-newline outer separator; no empty paragraph placeholders. Seven contributing departments produce seven paragraphs; omitted departments produce fewer. No automatic semantic compatibility restrictions.

### Implementation and acceptance

Share discovery, safe parsing, stable preset selection, local wildcard RNG, seed arithmetic, embellishment and outer concatenation without altering original node behavior. Dedicated stack UI and backend validation; persist ordered entries, identity, mode, preset ID and offsets, department configuration and raw embellishment. Cache signatures must reflect configuration and active collection bytes, including edits/deletions. Inactive sources must not be read or parsed at execution. No new dependencies.

Before coding, specify exact serialized representation, ambiguous same-stem filenames, multiline contribution and punctuation boundary policy in the implementation brief; these are implementation details not yet agreed. Test original workflow/API regression, mixed modes, paired/unpaired discovery, duplicate rejection, stale selections, offset allocation/exhaustion/reuse, uint64 wraparound, reorder/remove/disable isolation, empty contributions, punctuation, embellishment, cache invalidation, UI persistence and refresh. Maintain MUST 90%, SHOULD 95% coverage. Independent code and architecture reviews and live ComfyUI seven-department acceptance are required before closure.

Related: [[MPC — Creative Departments and Preset Embellishment]], [[MPC — Prompt Semantics and Framing]]. Production library baseline: https://github.com/opalfruitai/prompts/pull/26.

## Engineering scope

Inspect nodes/modular_prompt.py, web/mpc.js and existing tests before refactoring. Preserve original registration, positional widget values, API defaults and output byte-for-byte. Use self-contained fixtures. Update README and implementation report during implementation. No code changes, version bump or release in this documentation PR.

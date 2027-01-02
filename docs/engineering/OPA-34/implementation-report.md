# OPA-34 — Consolidate Prompt Tools

## Scope and migration contract

Source: [ComfyUI-Prompt-Tools at bda4f76](https://github.com/opalfruitai/ComfyUI-Prompt-Tools/commit/bda4f76f72a73f15eaa74665415f8b33047be8d7).
Destination baseline: [ComfyUI-OpalFruit at 3bc40a7](https://github.com/opalfruitai/ComfyUI-OpalFruit/commit/3bc40a7f398c4612e14d7297ae07125224df4dc1).

Move the four class implementations without changing their logic, retain the exact legacy registration keys, display names, widget defaults, input and output order, function names and audit results. The menu category is deliberately changed from `image/tagging` to `OpalFruit/Tagging` after manual acceptance found the migrated nodes missing from the OpalFruit menu. Saved node IDs and execution contracts remain unchanged. Existing five OpalFruit node registrations and frontend assets remain unchanged. No new runtime dependencies, prompt library changes or version bump. Preserve the MIT notice and copyright for the migrated module; destination code remains Apache-2.0 and distribution metadata declares Apache-2.0 AND MIT.

The existing tag pipeline's limitations also remain unchanged, including the three-batch maximum and audit-only overflow. No semantic improvements are included. The registration test now checks all nine IDs; the separate integration test previously expected four instead of five and is corrected as part of this migration.

## Verification (2027-01-02)

- Python 3.13.5 and 3.12.16: unit suite 78 tests, 76 passed, 2 Windows-only skips on Linux. Eight tests added for the migrated nodes. The registration tests use the existing host stand-in when ComfyUI is unavailable.
- Coverage.py 7.18.1 on Python 3.12.16: migrated module statements 185/188 (98.40%), branches 68/70 (97.14%); original modular prompt module statements 240/252 (95.24%), branches 100/108 (92.59%). CI enforces the >=90% thresholds per module rather than on combined totals. The SHOULD target is 95%; the existing MPC branch result remains below that target but passes the minimum.
- Node.js 24.24.0: syntax checks passed for both existing frontend extensions; existing frontend suite 12/12 passed, MPC frontend 98.46% line and 93.33% branch coverage.
- Built a wheel locally with setuptools 84.2.1, inspecting the archive for the migrated module, both licences, and existing frontend JavaScript files. Metadata declares both licences.
- Real-host check: all six tests skipped because a live ComfyUI host was unavailable. Windows tests and independent review remain pending CI/review.

## Acceptance and cutover

1. Complete CI and independent review of the destination PR.
2. Stop ComfyUI and move the old pack outside every active custom-node path. Update the destination checkout to the migration revision; never load both packs together because IDs collide.
3. Load an existing WD14/Qwen-to-Illustrious workflow without replacing nodes. Verify all four nodes resolve, connections/widgets persist, and output/audit matches the previous pack for identical input. Check the five existing OpalFruit nodes remain available.
4. After operational acceptance, release the consolidated pack through the established version-bump/CI tagging process, add a migration notice to the old repository and archive it. Keep history and rollback possible. Do not archive before acceptance.

The old repository and existing user installations have not been altered by this PR.

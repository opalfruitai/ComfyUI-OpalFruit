# OPA-31 lighting feasibility diagnostic (manual host gate)

Status: **not live-tested**. These two workflow JSON files are diagnostic candidates, not a validated production template. They use the v0.50.0 native [PreviewAny (Preview as Text)](https://github.com/Comfy-Org/ComfyUI/blob/v0.50.0/comfy_extras/nodes_preview_any.py) output node and the v1.62.3 [promotion workflow structure](https://github.com/Comfy-Org/ComfyUI_frontend/blob/v1.62.3/browser_tests/assets/subgraphs/subgraph-dynamic-combo-promoted-child.json). No checkpoint, GPU generation, extra node pack or core modification is required. The JSON structure and link references are checked offline only; import behaviour and actual promoted combo slot metadata remain unverified.

## Preparation

1. Use the existing feature branch in the node pack, restart ComfyUI, hard-refresh the browser. Record ComfyUI git SHA/tag, frontend version from the UI/server startup and browser/canvas or Vue node mode. Target v0.50.0 / v1.62.3.
2. Use a test namespace. Copy the repository's `assets/of-prompt-library/default/lighting/natural/daylight.txt` and `daylight.yaml` into `D:\comfyui-user\user\of-prompt-library\mpc-diagnostic\lighting\natural\` (create directories; do not overwrite existing files). Keep production default untouched. Open browser DevTools Network, filter `/opalfruit/mpc/discover`, enable preserve log. For prompt tests inspect POST `/prompt` request payload; for save tests inspect exported workflow JSON.
3. Import [lighting-direct-diagnostic.json](lighting-direct-diagnostic.json). If import fails, add one MPC and two native Preview as Text nodes manually, linking prompt_out and seed_out respectively. Set prompt_in to Lighting reference, seed_in to 0. No other nodes needed.

## Standalone reference

- Queue Off: previews must show Lighting reference and 100.
- Text: set manual_text to Diagnostic text; prompt should be Lighting reference, two newlines, Diagnostic text. Seed remains 100.
- Wildcard: select mpc-diagnostic / lighting / natural / daylight.txt. Queue twice; identical output at seed 0. Preset: daylight.yaml / golden-hour should append Warm, low-angle sunlight with soft elongated shadows. Seed remains 100. Switch between modes and confirm independent collection retention.
- Change category/library; dependent selections must clear. Return to test namespace and reselect both modes. Rename the Golden Hour display name in the diagnostic YAML only, Refresh; ID and prompt remain unchanged. Delete/rename a diagnostic file, Refresh; selection must show missing and queue errors rather than silently substitute. Restore it; test external edit and queue without refresh to exercise the active file fingerprint. Restore original content.
- Test no collections and endpoint failure (DevTools request blocking on the discovery path, then unblock and Refresh). Rapidly switch mode while a request is pending (network throttling); last selection must win.
- Record visibility, inventory, label, request query parameters, result and errors.

## H-01: promoted parent feasibility

1. Import [lighting-promoted-diagnostic.json](lighting-promoted-diagnostic.json). Two nodes reference the **same** subgraph definition, each with its own inputs and two text previews. Initial Off values are Lighting A/0 and Lighting B/37; expected outputs A/100 and B/137.
2. If imported proxy widgets or combo types are not accepted, use the direct workflow instead: select only MPC, Convert to Subgraph; enter it, promote prompt_in, seed_in, mode, manual_text, library, category, subcategory, wildcard_collection, preset_collection and preset_id using the native promotion UI. Return to parent. Add another instance of the same definition (duplicate/reference, not a separate definition); confirm identical subgraph type UUID on save. Wire each output to a separate Preview as Text. Record any hidden widgets that cannot be promoted. Do not patch core or force a shared inner value.
3. Change **parent A** mode from off to wildcard. Expect visible relevant controls, a discovery request with wildcard mode and subsequent cascading choices. Capture the actual request and inner definition state. Set A to test namespace / lighting / natural / daylight.txt, B to text with a different contribution. Queue both. Then change B to preset with the same namespace but a different preset ID. Check A has not changed. Verify independent TXT/YAML retention, cascade clearing, refresh, stale labels, mode-specific visibility, async responses and errors on each host. If the Refresh button is not promotable or no per-host refresh is available, record that as failed, not a pass.
4. Save, reload and repeat. Record expected vs observed values and whether switching one instance altered the other or the shared definition. H-01 passes only with actual host-instance-aware supported mechanisms; current source review predicts no callback on host edits. Capture a screenshot/network trace of the first divergence. Stop if live host APIs cannot support the approved UX and agree a path before invasive changes.

## H-02: precision and effective serialization

For standalone and both promoted seeds (including reload), try 9007199254740991, 9007199254740992 and 9007199254740993; use fixed seed, not randomize. Safe maximum must queue exactly; unsafe literal must be rejected before silent save/queue or preserved exactly. Inspect raw workflow JSON and raw POST /prompt payload, not just displayed digits. Do not accept the rounded 9007199254740992 in place of 9007199254740993. Current code is expected to fail promoted literal and raw save boundaries; document actual results.

To test exact backend API independently, submit an API prompt to local ComfyUI (not through the numeric frontend), using PowerShell:

```powershell
$body = @{
  prompt = @{
    '1' = @{ class_type = 'OpalFruitModularPromptConstruction'; inputs = @{ prompt_in = 'exact seed'; seed_in = '18446744073709551615'; mode = 'off' } }
    '2' = @{ class_type = 'OpalFruitModularPromptConstruction'; inputs = @{ prompt_in = @('1', 0); seed_in = @('1', 1); mode = 'text'; manual_text = 'linked seed' } }
    '3' = @{ class_type = 'PreviewAny'; inputs = @{ source = @('1', 1) } }
    '4' = @{ class_type = 'PreviewAny'; inputs = @{ source = @('2', 1) } }
    '5' = @{ class_type = 'PreviewAny'; inputs = @{ source = @('2', 0) } }
  }
} | ConvertTo-Json -Depth 12
$result = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8188/prompt' -ContentType 'application/json' -Body $body
$result.prompt_id
# After execution:
Invoke-RestMethod -Uri "http://127.0.0.1:8188/history/$($result.prompt_id)" | ConvertTo-Json -Depth 30
```

Expected seed previews: 99 (max + 100 modulo 2^64) and 199; prompt preview exact seed followed by two newlines and linked seed. Repeat with seed string 9007199254740993: expected 9007199254741093 then 9007199254741193, proving a genuine link carries a large exact Python integer. Also test a genuine linked seed into the promoted host (e.g. upstream MPC with seed 9007199254740991, yielding 9007199254741091; next MPC returns 9007199254741191). Use the actual UI links; inspect raw payload for a connection array rather than literal. Adapt port only if the existing startup uses a different port.

## Evidence to return

- Actual versions, workflow saved after import/promotion, per-instance screenshots and network queries, raw prompt payload and saved widget values (safe/unsafe), actual preview results and exceptions.
- Pass/fail for direct, promoted instance isolation, refresh/stale/errors, workflow persistence, exact API/linked seed and file cache invalidation.
- Remove only the temporary diagnostic namespace after testing. Do not merge, release, or move the issue to Done. Seven-module workflow and Krea 2 generation are subsequent acceptance gates.

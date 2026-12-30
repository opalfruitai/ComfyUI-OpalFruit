# OPA-31 lighting feasibility diagnostic (manual host gate)

Status: **not live-tested**. The direct workflow JSON is a diagnostic candidate, not a validated production template. It uses v0.50.0 native [PreviewAny (Preview as Text)](https://github.com/Comfy-Org/ComfyUI/blob/v0.50.0/comfy_extras/nodes_preview_any.py). No checkpoint, GPU generation, extra node pack or core modification is required. JSON structure and link references were checked offline; live import remains unverified. The user-approved scope is standalone MPC nodes on the workflow canvas. The earlier promoted workflow is historical only and must not be used as an acceptance gate.

## Preparation

1. Use the existing feature branch in the node pack, restart ComfyUI, hard-refresh the browser. Record ComfyUI git SHA/tag, frontend version from the UI/server startup and browser/canvas or Vue node mode. Target v0.50.0 / v1.62.3.
2. Use a test namespace. Copy the repository's `assets/of-prompt-library/default/lighting/natural/daylight.txt` and `daylight.yaml` into `D:\comfyui-user\user\of-prompt-library\mpc-diagnostic\lighting\natural\` (create directories; do not overwrite existing files). Keep production default untouched. Open browser DevTools Network, filter `/opalfruit/mpc/discover`, enable preserve log. For prompt tests inspect POST `/prompt` request payload; for save tests inspect exported workflow JSON.
3. Import [lighting-direct-diagnostic.json](lighting-direct-diagnostic.json). If import fails, add one MPC, native Text (PrimitiveString), native Int (PrimitiveInt), and two native Preview as Text nodes manually. Connect Text with value Lighting reference to prompt_in, Int with fixed value 0 to seed_in, and MPC outputs to the previews respectively. Use fresh MPC nodes if an older pre-release workflow fails to restore its socket metadata.

## Standalone reference

- Queue Off: previews must show Lighting reference and 100.
- Text: set manual_text to Diagnostic text; prompt should be Lighting reference, two newlines, Diagnostic text. Seed remains 100.
- Wildcard: select mpc-diagnostic / lighting / natural / daylight.txt. Queue twice; identical output at seed 0. Preset: daylight.yaml / golden-hour should append Warm, low-angle sunlight with soft elongated shadows. Seed remains 100. Switch between modes and confirm independent collection retention.
- Change category/library; dependent selections must clear. Return to test namespace and reselect both modes. Rename the Golden Hour display name in the diagnostic YAML only, Refresh; ID and prompt remain unchanged. Delete/rename a diagnostic file, Refresh; selection must show missing and queue errors rather than silently substitute. Restore it; test external edit and queue without refresh to exercise the active file fingerprint. Restore original content.
- Test no collections and endpoint failure (DevTools request blocking on the discovery path, then unblock and Refresh). Rapidly switch mode while a request is pending (network throttling); last selection must win.
- Record visibility, inventory, label, request query parameters, result and errors.

## Independent direct instances

1. Add a second standalone MPC node on the same canvas (not a subgraph). Connect its outputs to separate Preview as Text nodes. Connect independent Text and Int sources with prompts Lighting A and Lighting B and fixed seeds 0 and 37; in Off mode expect A/100 and B/137.
2. Configure A wildcard in the diagnostic namespace; configure B text, then preset with a different contribution. Verify mode visibility, cascading choices, independent retained TXT/YAML selections, refresh, stale labels, asynchronous responses, endpoint failures and queue outputs. Changes to one node must not affect the other.
3. Save and reload; repeat and capture expected versus observed controls, queries, raw workflow and API payloads.

## H-02: precision and effective serialization

Verify that the MPC node shows only prompt_in and seed_in connection sockets, four mutually exclusive mode buttons, and the controls for the active mode. Switch from Text/Preset to Off and confirm that unused vertical space collapses. Save/reload and verify mode and configuration retention, input links, and that neither input nor the mode-button presentation appears in MPC's serialized widget values. Inspect the raw POST /prompt payload: both inputs should be connection arrays with genuine backend sources, not literals originating in MPC. Native external seed widgets are limited to JavaScript safe integers; do not use a rounded browser literal for a full-width seed. Run the exact decimal-string API diagnostic below for large seeds. No MPC-local seed widget guard is needed in the new schema; external widget precision remains the responsibility of that source.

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

Expected seed previews: 99 (max + 100 modulo 2^64) and 199; prompt preview exact seed followed by two newlines and linked seed. Repeat with seed string 9007199254740993: expected 9007199254741093 then 9007199254741193, proving a genuine link carries a large exact Python integer. Also test a genuine linked seed into the next standalone MPC node (e.g. upstream MPC with seed 9007199254740991, yielding 9007199254741091; next MPC returns 9007199254741191). Use the actual UI links; inspect raw payload for a connection array rather than literal. Adapt port only if the existing startup uses a different port.

## Evidence to return

- Actual versions, workflow saved after direct import/configuration, per-instance screenshots and network queries, raw prompt payload and saved widget values (mode and selections; no seed or prompt literals), actual preview results and exceptions.
- Pass/fail for direct instance isolation, refresh/stale/errors, workflow persistence, exact API/linked seed and file cache invalidation.
- Remove only the temporary diagnostic namespace after testing. Do not merge, release, or move the issue to Done. Seven directly chained MPC nodes on the main canvas and Krea 2 generation are subsequent acceptance gates.

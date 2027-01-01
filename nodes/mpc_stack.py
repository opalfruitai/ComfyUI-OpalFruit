"""Department-level MPC stack; original Prompt Builder remains unchanged."""
import asyncio
import hashlib
import json
import random
from pathlib import Path
from . import modular_prompt as mpc

def inventory(root, library, category, subcategory):
    result = {}
    for mode, ext in mpc.EXTENSIONS.items():
        for name in mpc._children(root, (library, category, subcategory), ext):
            stem = Path(name).stem
            mpc._component(stem)
            if any(key.casefold() == stem.casefold() and key != stem for key in result):
                raise ValueError(f"Ambiguous case-variant MPC collection {stem!r}")
            formats = result.setdefault(stem, {})
            if mode in formats:
                raise ValueError(f"Ambiguous MPC collection {stem!r} ({mode})")
            formats[mode] = name
    return result

def canonical_identity(subcategory, collection):
    return (subcategory.casefold(), collection.casefold())


def decode_stack(stack):
    try:
        rows = json.loads(stack)
    except (ValueError, TypeError, RecursionError) as exc:
        raise ValueError("MPC stack must be a JSON array") from exc
    if not isinstance(rows, list) or len(rows) > 100:
        raise ValueError("MPC stack must contain at most 100 entries")
    identities, offsets = set(), set()
    for row in rows:
        if not isinstance(row, dict) or set(row) != {"subcategory", "collection", "mode", "preset_id", "offset"}:
            raise ValueError("Invalid MPC stack entry fields")
        sub, stem = mpc._component(row["subcategory"]), mpc._component(row["collection"])
        offset = row["offset"]
        if type(offset) is not int or not 0 <= offset < 100 or offset in offsets:
            raise ValueError("MPC stack offsets must be unique integers 0–99")
        identity = canonical_identity(sub, stem)
        if identity in identities:
            raise ValueError("Duplicate MPC stack collection")
        if not isinstance(row["mode"], str) or row["mode"] not in mpc.MODES or row["mode"] == "text" or not isinstance(row["preset_id"], str):
            raise ValueError("Invalid MPC stack entry mode or preset ID")
        identities.add(identity)
        offsets.add(offset)
    return rows

def active_sources(root, library, category, rows):
    for row in rows:
        mode = row["mode"]
        if mode == "off":
            continue
        sub, stem = row["subcategory"], row["collection"]
        name = inventory(root, library, category, sub).get(stem, {}).get(mode)
        if not name:
            raise ValueError(f"MPC stack missing {mode} collection: {sub}/{stem}")
        yield row, mpc.collection_bytes(root, mode, library, category, sub, name)

def join_contributions(parts):
    # Flatten line breaks only in the local department, not earlier paragraphs.
    # Treat line breaks as whitespace, not necessarily sentence boundaries.
    result = ""
    for part in parts:
        part = " ".join(part.split())
        if not part.strip(" .!?…,;:"):
            continue
        if result:
            result += (" " if mpc._PRESET_BOUNDARY.search(result) else ". ") + part
        else:
            result = part
    return result

def construct_stack(prompt_in="", seed_in=0, enabled=False, library="default",
                    category="", stack="[]", embellishment="", *, root=None):
    if type(seed_in) is not int or not 0 <= seed_in <= mpc.MAX_SEED:
        raise ValueError("Invalid MPC seed")
    seed_out = (seed_in + 100) % (mpc.MAX_SEED + 1)
    if not enabled:
        return prompt_in, seed_out
    rows = decode_stack(stack)
    parts = []
    if any(row["mode"] != "off" for row in rows):
        root = mpc.library_root() if root is None else root
        for row, data in active_sources(root, library, category, rows):
            mode = row["mode"]
            entries = mpc.parse_collection(data, mode, row["collection"])
            if mode == "wildcard":
                seed = (seed_in + row["offset"]) % (mpc.MAX_SEED + 1)
                parts.append(entries[random.Random(seed).randrange(len(entries))])
            else:
                selected = next((e for e in entries if e["id"] == row["preset_id"]), None)
                if selected is None:
                    raise ValueError(f"MPC stack missing preset ID: {row['preset_id']!r}")
                parts.append(selected["prompt"])
    paragraph = join_contributions(parts)
    paragraph = mpc.embellish_preset(paragraph, embellishment) if paragraph else mpc.normalize_embellishment(embellishment)
    return mpc.append_paragraph(prompt_in, paragraph), seed_out

class MPCStackBuilder:
    CATEGORY = "OpalFruit/Prompt"
    RETURN_TYPES = ("STRING", "INT")
    RETURN_NAMES = ("prompt_out", "seed_out")
    FUNCTION = "construct"

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {
            "prompt_in": ("STRING", {"forceInput": True}),
            "seed_in": ("INT", {"forceInput": True, "min": 0, "max": mpc.MAX_SEED}),
            "enabled": ("BOOLEAN", {"default": False}),
        }, "optional": {
            "library": ("STRING", {"default": "default"}),
            "category": ("STRING", {"default": ""}),
            "stack": ("STRING", {"default": "[]", "dynamicPrompts": False}),
            "embellishment": ("STRING", {"default": "", "multiline": True, "dynamicPrompts": False}),
        }}

    def construct(self, **kwargs):
        return construct_stack(**kwargs)

    @classmethod
    def IS_CHANGED(cls, enabled=False, library="default", category="", stack="[]", **kwargs):
        if not enabled:
            return "off"
        try:
            rows = decode_stack(stack)
            if not any(row["mode"] != "off" for row in rows):
                return "empty"
            return tuple(hashlib.sha256(data).hexdigest() for _, data in
                         active_sources(mpc.library_root(), library, category, rows))
        except (ValueError, OSError, RuntimeError):
            return float("nan")

def discover_stack(root, library="", category="", stack="[]"):
    result = {"libraries": [], "categories": [], "collections": [], "identities": [], "error": ""}
    try:
        if not mpc._checked_path(root).is_dir():
            raise ValueError("MPC library directory is missing")
        result["identities"] = [{"subcategory": row["subcategory"], "collection": row["collection"],
                                 "identity": canonical_identity(row["subcategory"], row["collection"])}
                                for row in decode_stack(stack)]
        result["libraries"] = mpc._children(root)
        if library not in result["libraries"]:
            return result
        result["categories"] = mpc._children(root, (library,))
        if category not in result["categories"]:
            return result
        for sub in mpc._children(root, (library, category)):
            for stem, formats in inventory(root, library, category, sub).items():
                result["collections"].append({"subcategory": sub, "collection": stem, "formats": formats,
                                              "identity": canonical_identity(sub, stem)})
    except (ValueError, OSError, RuntimeError) as exc:
        result["error"] = str(exc)
    return result

def register_stack_routes():
    try:
        from server import PromptServer
    except ModuleNotFoundError as exc:
        if exc.name == "server":
            return
        raise
    instance = getattr(PromptServer, "instance", None)
    if instance is None or getattr(instance, "_opalfruit_stack_route", False):
        return
    from aiohttp import web

    @instance.routes.post("/opalfruit/mpc/stack")
    async def route(request):
        # Keep the serialized stack out of the HTTP request line.
        try:
            payload = await request.json()
            if not isinstance(payload, dict):
                raise ValueError("Expected a JSON object")
            args = [payload.get(name, default) for name, default in
                    (("library", ""), ("category", ""), ("stack", "[]"))]
            if not all(isinstance(value, str) for value in args):
                raise ValueError("Library, category and stack must be strings")
        except (ValueError, TypeError, RecursionError) as exc:
            return web.json_response({"error": f"Invalid MPC stack discovery request: {exc}"}, status=400)
        result = await asyncio.to_thread(discover_stack, mpc.library_root(), *args)
        return web.json_response(result)
    instance._opalfruit_stack_route = True

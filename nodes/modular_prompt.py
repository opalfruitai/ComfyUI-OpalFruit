"""Read-only MPC library, deterministic prompt construction, and ComfyUI adapter."""

import asyncio
import hashlib
from pathlib import Path
import random
import re
import stat

import yaml

MAX_SEED = 2**64 - 1
MODES = ("off", "text", "wildcard", "preset")
EXTENSIONS = {"wildcard": ".txt", "preset": ".yaml"}
SELECTORS = ("library", "category", "subcategory", "wildcard_collection",
             "preset_collection", "preset_id")


def library_root():
    import folder_paths
    return Path(folder_paths.get_user_directory()) / "of-prompt-library"


def _component(value):
    if (not isinstance(value, str) or not value or value.startswith(".")
            or value.endswith((".", " "))
            or any(c in value for c in ("/", "\\", ":", "\x00"))):
        raise ValueError(f"Invalid MPC path component: {value!r}; select a single visible name.")
    return value


def _is_link(path):
    return path.is_symlink() or getattr(path, "is_junction", lambda: False)()


def _checked_path(root, *parts):
    root = Path(root)
    if _is_link(root):
        raise ValueError(f"MPC library root must not be a link: {root}")
    target = root
    for part in parts:
        target = target / _component(part)
        if _is_link(target):
            raise ValueError(f"MPC links are not supported: {'/'.join(parts)}")
    if not target.resolve().is_relative_to(root.resolve()):
        raise ValueError(f"MPC path escapes library: {'/'.join(parts)}")
    return target


def _children(root, parts=(), extension=None):
    directory = _checked_path(root, *parts)
    if not directory.is_dir():
        return []
    result = []
    for child in directory.iterdir():
        try:
            _component(child.name)
        except ValueError:
            continue
        if _is_link(child):
            continue
        try:
            attributes = getattr(child.stat(), "st_file_attributes", 0)
        except FileNotFoundError:
            # A collection may disappear while the directory is being read.
            continue
        if attributes & stat.FILE_ATTRIBUTE_HIDDEN:
            continue
        if extension is None:
            eligible = child.is_dir()
        else:
            eligible = child.is_file() and child.suffix.lower() == extension
        if eligible:
            result.append(child.name)
    return sorted(result)


def collection_bytes(root, mode, library, category, subcategory, collection):
    parts = (library, category, subcategory, collection)
    label = "/".join(map(str, parts))
    try:
        target = _checked_path(root, *parts)
        if target.suffix.lower() != EXTENSIONS[mode]:
            raise ValueError(f"expected {EXTENSIONS[mode]} collection")
        if not target.is_file():
            raise ValueError("collection is missing or not a regular file")
        return target.read_bytes()
    except (ValueError, OSError, RuntimeError) as exc:
        raise ValueError(f"MPC collection {label!r}: {exc}") from exc


class _UniqueKeyLoader(yaml.SafeLoader):
    """Reject duplicate keys (including duplicates with identical values)."""

    def construct_mapping(self, node, deep=False):
        mapping = {}
        for key_node, value_node in node.value:
            key = self.construct_object(key_node, deep=deep)
            try:
                if key in mapping:
                    raise ValueError(f"duplicate YAML key {key!r}")
                mapping[key] = self.construct_object(value_node, deep=deep)
            except TypeError as exc:
                raise ValueError("YAML mapping keys must be hashable") from exc
        return mapping


def parse_collection(data, mode, label):
    try:
        content = data.decode("utf-8-sig")
        if mode == "wildcard":
            entries = [line.strip() for line in content.splitlines()
                       if line.strip() and not line.strip().startswith("#")]
            if not entries:
                raise ValueError("no usable wildcard entries")
            return entries
        if mode != "preset":
            raise ValueError(f"unsupported collection mode {mode!r}")
        entries = yaml.load(content, Loader=_UniqueKeyLoader)
        if not isinstance(entries, list) or not entries:
            raise ValueError("expected a nonempty YAML list")
        ids, names = set(), set()
        for index, entry in enumerate(entries, 1):
            if not isinstance(entry, dict) or set(entry) != {"id", "name", "prompt"}:
                raise ValueError(f"entry {index}: expected exactly id, name, prompt")
            if not all(isinstance(v, str) and v.strip() for v in entry.values()):
                raise ValueError(f"entry {index}: id, name, prompt must be nonempty strings")
            identifier, name = entry["id"], entry["name"]
            if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", identifier):
                raise ValueError(f"entry {index}: invalid lowercase kebab-case ID {identifier!r}")
            if identifier in ids:
                raise ValueError(f"entry {index}: duplicate ID {identifier!r}")
            if name in names:
                raise ValueError(f"entry {index}: duplicate name {name!r}")
            ids.add(identifier)
            names.add(name)
        return entries
    except RecursionError as exc:
        raise ValueError(f"MPC collection {label!r}: YAML nesting is too deep; expected a flat preset list.") from exc
    except (UnicodeError, ValueError, yaml.YAMLError) as exc:
        raise ValueError(f"MPC collection {label!r}: {exc}") from exc


def _entries(root, mode, library, category, subcategory, collection):
    return parse_collection(
        collection_bytes(root, mode, library, category, subcategory, collection),
        mode, "/".join((library, category, subcategory, collection)),
    )


def discover(root, mode, library="", category="", subcategory="", collection=""):
    """Return choices at each available level; retain partial results on errors."""
    result = dict(libraries=[], categories=[], subcategories=[], collections=[],
                  presets=[], error="")
    try:
        if mode not in EXTENSIONS:
            raise ValueError("MPC discovery requires wildcard or preset mode")
        if not _checked_path(root).is_dir():
            raise ValueError("MPC library directory is missing; create of-prompt-library in the user directory.")
        result["libraries"] = _children(root)
        if library not in result["libraries"]:
            return result
        result["categories"] = _children(root, (library,))
        if category not in result["categories"]:
            return result
        result["subcategories"] = _children(root, (library, category))
        if subcategory not in result["subcategories"]:
            return result
        result["collections"] = _children(root, (library, category, subcategory), EXTENSIONS[mode])
        if collection in result["collections"] and mode == "preset":
            result["presets"] = [
                {"id": entry["id"], "name": entry["name"]}
                for entry in _entries(root, mode, library, category, subcategory, collection)
            ]
    except (ValueError, OSError, RuntimeError) as exc:
        result["error"] = str(exc)
    return result


def wildcard_pool(root, library, category, subcategory, collection=""):
    """Return ordered wildcard entries and source bytes for one or all collections."""
    names = [collection] if collection else _children(root, (library, category, subcategory), EXTENSIONS["wildcard"])
    if not names:
        raise ValueError(f"MPC wildcard subcategory {subcategory!r}: no usable .txt collections found.")
    pool, sources = [], []
    for name in names:
        data = collection_bytes(root, "wildcard", library, category, subcategory, name)
        pool.extend(parse_collection(data, "wildcard", "/".join((library, category, subcategory, name))))
        sources.append((name, data))
    if not pool:
        raise ValueError(f"MPC wildcard subcategory {subcategory!r}: no usable entries found.")
    return pool, sources


def append_paragraph(prompt_in, contribution):
    contribution = contribution.strip()
    if not contribution:
        return prompt_in
    if not prompt_in.strip():
        return contribution
    return prompt_in.rstrip() + "\n\n" + contribution


# Preserve closing quotes/brackets when checking for an existing sentence end.
_SENTENCE_END = re.compile(r"""[.!?…]["'”’)\]}]*$""")
_PRESET_BOUNDARY = re.compile(r"""[.!?…,;:]["'”’)\]}]*$""")
_REPEATED_MARKS = re.compile(r"""[.!?…,;:]{2,}(?=["'”’)\]}]*(?:\s|$))""")
_TRAILING_SEPARATOR = re.compile(r"""[,;:]+(?=["'”’)\]}]*$)""")
_SPACE_BEFORE_MARK = re.compile(r"""\s+([.!?…,;:])(?=\s|[.!?…,;:"'”’)\]}]|$)""")


def normalize_embellishment(text):
    """Turn nonblank detail lines into a single, punctuation-safe sentence sequence."""
    if not isinstance(text, str):
        raise ValueError("MPC Embellishment must be text.")
    sentences = []
    for raw in text.splitlines():
        line = " ".join(raw.split())
        line = _SPACE_BEFORE_MARK.sub(r"\1", line)
        if not line.strip(" .!?…,;:"):
            continue
        line = _REPEATED_MARKS.sub(
            lambda match: match.group().rstrip(",;:")[-1]
            if match.group().rstrip(",;:") else match.group()[-1], line)
        # Replace a trailing separator in place, retaining any closing punctuation.
        line = _TRAILING_SEPARATOR.sub(".", line)
        if not _SENTENCE_END.search(line):
            line += "."
        sentences.append(line)
    return " ".join(sentences)


def embellish_preset(preset, embellishment):
    extra = normalize_embellishment(embellishment)
    if not extra:
        return preset
    # Preserve all authored preset text, apart from the existing edge trim.
    # A trailing comma/colon/semicolon is an intentional continuation.
    base = preset.rstrip()
    separator = " " if _PRESET_BOUNDARY.search(base) else ". "
    return base + separator + extra


def construct_prompt(prompt_in="", seed_in=0, mode="off", manual_text="",
                     library="default", category="", subcategory="",
                     wildcard_collection="", preset_collection="", preset_id="",
                     embellishment="", *, root=None):
    if type(seed_in) is not int or not 0 <= seed_in <= MAX_SEED:
        raise ValueError(f"MPC seed must be an integer between 0 and {MAX_SEED}.")
    if mode == "off":
        contribution = ""
    elif mode == "text":
        contribution = manual_text
    elif mode in EXTENSIONS:
        if root is None:
            root = library_root()
        collection = wildcard_collection if mode == "wildcard" else preset_collection
        if mode == "wildcard":
            entries, _ = wildcard_pool(root, library, category, subcategory, collection)
            contribution = entries[random.Random(seed_in).randrange(len(entries))]
        else:
            entries = _entries(root, mode, library, category, subcategory, collection)
            selected = next((entry for entry in entries if entry["id"] == preset_id), None)
            if selected is None:
                raise ValueError(f"MPC collection {collection!r}: select an existing preset ID; got {preset_id!r}.")
            contribution = embellish_preset(selected["prompt"], embellishment)
    else:
        raise ValueError(f"Unknown MPC mode: {mode!r}")
    return append_paragraph(prompt_in, contribution), (seed_in + 100) % (MAX_SEED + 1)


class ModularPromptConstruction:
    CATEGORY = "OpalFruit/Prompt"
    RETURN_TYPES = ("STRING", "INT")
    RETURN_NAMES = ("prompt_out", "seed_out")
    FUNCTION = "construct"

    @classmethod
    def INPUT_TYPES(cls):
        # Dynamic combo inventories are populated by the frontend, but the
        # server validates actual selections at execution, not against placeholders.
        return {"required": {
            "prompt_in": ("STRING", {"forceInput": True}),
            "seed_in": ("INT", {"forceInput": True, "min": 0, "max": MAX_SEED}),
            "mode": (list(MODES),),
        }, "optional": {
            "manual_text": ("STRING", {"default": "", "multiline": True}),
            "library": (["default", ""], {"default": "default"}),
            **{name: ([""], {"default": ""}) for name in SELECTORS[1:]},
            # Append to the schema: preserve existing positional workflow values.
            "embellishment": ("STRING", {"default": "", "multiline": True,
                                         "display_name": "Embellishment",
                                         "placeholder": "Embellishment",
                                         "dynamicPrompts": False}),
        }}

    @classmethod
    def VALIDATE_INPUTS(cls, library=None, category=None, subcategory=None,
                        wildcard_collection=None, preset_collection=None, preset_id=None):
        # ComfyUI v0.50.0 skips static combo-membership checks only for named
        # arguments here. Inactive selections must not prevent execution.
        return True

    @classmethod
    def IS_CHANGED(cls, mode="off", library="default", category="", subcategory="",
                   wildcard_collection="", preset_collection="", **kwargs):
        if mode in ("off", "text"):
            return mode
        if mode not in EXTENSIONS:
            return float("nan")
        collection = wildcard_collection if mode == "wildcard" else preset_collection
        try:
            if mode == "wildcard" and not collection:
                _, sources = wildcard_pool(library_root(), library, category, subcategory)
                digest = hashlib.sha256()
                for name, data in sources:
                    digest.update(name.encode("utf-8")); digest.update(bytes([0]))
                    digest.update(data); digest.update(bytes([0]))
                return digest.hexdigest()
            return hashlib.sha256(collection_bytes(
                library_root(), mode, library, category, subcategory, collection
            )).hexdigest()
        except (ValueError, OSError):
            # Missing/deleted/unsafe file or linked config unresolved in
            # IsChangedCache: force evaluation instead of reusing stale output.
            return float("nan")

    def construct(self, **kwargs):
        return construct_prompt(**kwargs)


def register_routes():
    """Register the discovery endpoint when loaded by the actual Comfy server."""
    try:
        from server import PromptServer
    except ModuleNotFoundError as exc:
        if exc.name != "server":
            raise
        return
    instance = getattr(PromptServer, "instance", None)
    if instance is None or getattr(instance, "_opalfruit_mpc_route", False):
        return
    from aiohttp import web

    @instance.routes.get("/opalfruit/mpc/discover")
    async def mpc_discover(request):
        args = [request.query.get(name, "") for name in
                ("mode", "library", "category", "subcategory", "collection")]
        result = await asyncio.to_thread(discover, library_root(), *args)
        return web.json_response(result)

    instance._opalfruit_mpc_route = True

import asyncio
import math
from pathlib import Path
import random
import shutil
import stat
import subprocess
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

from nodes import modular_prompt as mpc


class MPCTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.user = Path(self.tmp.name)
        self.root = self.user / "of-prompt-library"
        shutil.copytree(Path(__file__).resolve().parents[1] / "assets" / "of-prompt-library", self.root)
        self.directory = self.root / "default" / "lighting" / "natural"
        self.txt = self.directory / "daylight.txt"
        self.yaml = self.directory / "daylight.yaml"
        self.config = dict(library="default", category="lighting", subcategory="natural",
                           wildcard_collection="daylight.txt", preset_collection="daylight.yaml",
                           preset_id="golden-hour")
        self.addCleanup(patch.stopall)
        patch.dict(sys.modules, {"folder_paths": types.SimpleNamespace(
            get_user_directory=lambda: str(self.user))}).start()

    def run_mode(self, mode, **overrides):
        return mpc.construct_prompt(**(self.config | dict(mode=mode) | overrides))

    def test_discovery(self):
        (self.root / "aaa").mkdir()
        (self.root / ".hidden").mkdir()
        (self.root / "file").touch()
        (self.directory / "aaa.TXT").write_text("aaa")
        (self.directory / "wrong.yml").touch()
        (self.directory / ".hidden.txt").touch()
        (self.directory / "folder.txt").mkdir()
        (self.directory / "nested").mkdir()
        (self.directory / "nested" / "more.txt").touch()
        data = mpc.discover(self.root, "wildcard", "default", "lighting", "natural", "daylight.txt")
        self.assertEqual(data["libraries"], ["aaa", "default"])
        self.assertEqual(data["categories"], ["lighting"])
        self.assertEqual(data["subcategories"], ["natural"])
        self.assertEqual(data["collections"], ["aaa.TXT", "daylight.txt"])
        self.assertEqual(data["presets"], [])
        data = mpc.discover(self.root, "preset", "default", "lighting", "natural", "daylight.yaml")
        self.assertEqual(data["collections"], ["daylight.yaml"])
        self.assertEqual([p["id"] for p in data["presets"]],
                         ["golden-hour", "overcast", "direct-sunlight", "open-shade", "dappled-sunlight"])
        self.assertEqual(data["presets"][0]["name"], "Golden Hour")
        self.assertNotIn("prompt", data["presets"][0])

    def test_partial_and_missing_discovery(self):
        for parts, missing_key in [(("absent",), "categories"),
                                   (("default", "absent"), "subcategories"),
                                   (("default", "lighting", "absent"), "collections")]:
            self.assertEqual(mpc.discover(self.root, "preset", *parts)[missing_key], [])
        self.assertIn("missing", mpc.discover(self.root / "absent", "preset")["error"])
        self.assertIn("requires", mpc.discover(self.root, "off")["error"])
        self.assertEqual(mpc._children(self.root, ("absent",)), [])
        self.yaml.write_text("bad")
        data = mpc.discover(self.root, "preset", "default", "lighting", "natural", "daylight.yaml")
        self.assertEqual(data["collections"], ["daylight.yaml"])
        self.assertIn("nonempty YAML list", data["error"])

    def test_text_format(self):
        entries = mpc.parse_collection(b"\xef\xbb\xbf  # comment\r\n  a  b # inline \n\n a  b # inline\n last\n",
                                       "wildcard", "test")
        self.assertEqual(entries, ["a  b # inline", "a  b # inline", "last"])
        for raw in [b"", b" # comment\n", b"\xff"]:
            with self.assertRaisesRegex(ValueError, "test"):
                mpc.parse_collection(raw, "wildcard", "test")

    def test_yaml_format(self):
        data = b"\xef\xbb\xbf- id: a-b\n  name: First\n  prompt: |\n    line 1\n    line 2\n- id: c\n  name: Second\n  prompt: |\n    line 1\n    line 2\n"
        entries = mpc.parse_collection(data, "preset", "test")
        self.assertEqual(entries[0]["prompt"], "line 1\nline 2\n")
        self.assertEqual(entries[0]["prompt"], entries[1]["prompt"])
        self.assertEqual([e["id"] for e in entries], ["a-b", "c"])

    def test_invalid_yaml(self):
        good = "- id: a\n  name: A\n  prompt: hello\n"
        bad = ["", "[]", "{}", "[null]", "- id: a", good + "  extra: bad\n",
               good.replace("id: a", "id: A"), good.replace("id: a", "id: a--b"),
               good.replace("name: A", "name: 12"), good.replace("prompt: hello", "prompt: ' '"),
               good + good.replace("name: A", "name: B"),
               good + good.replace("id: a", "id: b"),
               good + "  id: a\n", "- { [x]: y }", "[", "!!python/object:foo {}",
               "- &a {id: a, name: A, prompt: hello}\n- *a"]
        for raw in bad:
            with self.subTest(raw=raw), self.assertRaisesRegex(ValueError, "test"):
                mpc.parse_collection(raw.encode(), "preset", "test")
        with self.assertRaises(ValueError):
            mpc.parse_collection(b"hi", "off", "test")

    def test_deep_yaml_is_actionable_and_recoverable(self):
        original = self.yaml.read_bytes()
        self.yaml.write_bytes(("- id: deep\n  name: Deep\n  prompt: " + "[" * 500 + "x" + "]" * 500).encode())
        with self.assertRaisesRegex(ValueError, r"daylight\.yaml.*nesting is too deep"):
            self.run_mode("preset")
        data = mpc.discover(self.root, "preset", "default", "lighting", "natural", "daylight.yaml")
        self.assertIn("nesting is too deep", data["error"])
        self.assertEqual(data["presets"], [])
        self.yaml.write_bytes(original)
        self.assertTrue(self.run_mode("preset")[0])

    def test_hidden_attributes_discovery(self):
        hidden_dir = self.root / "hidden-library"
        hidden_file = self.directory / "hidden.txt"
        hidden_dir.mkdir()
        hidden_file.write_text("hidden")
        original_stat = Path.stat

        def fake_stat(path, *args, **kwargs):
            result = original_stat(path, *args, **kwargs)
            if path in (hidden_dir, hidden_file):
                return types.SimpleNamespace(st_file_attributes=stat.FILE_ATTRIBUTE_HIDDEN,
                                             st_mode=result.st_mode)
            return result

        with patch.object(Path, "stat", fake_stat):
            data = mpc.discover(self.root, "wildcard", "default", "lighting", "natural")
        self.assertEqual(data["libraries"], ["default"])
        self.assertEqual(data["collections"], ["daylight.txt"])

    @unittest.skipUnless(sys.platform == "win32", "native Windows hidden attributes")
    def test_native_windows_hidden_attributes(self):
        hidden_dir = self.root / "hidden-library"
        hidden_file = self.directory / "hidden.txt"
        hidden_dir.mkdir()
        hidden_file.write_text("hidden")
        for path in (hidden_dir, hidden_file):
            subprocess.run(["attrib", "+h", str(path)], check=True)
            self.addCleanup(subprocess.run, ["attrib", "-h", str(path)], check=True)
        data = mpc.discover(self.root, "wildcard", "default", "lighting", "natural")
        self.assertEqual(data["libraries"], ["default"])
        self.assertEqual(data["collections"], ["daylight.txt"])

    def test_off_and_text_no_files(self):
        with patch.object(mpc, "library_root", side_effect=AssertionError("unexpected file access")):
            self.assertEqual(self.run_mode("off", prompt_in="a \n", category=None), ("a \n", 100))
            self.assertEqual(self.run_mode("text", prompt_in="a \n", manual_text="  b\n c  "), ("a\n\nb\n c", 100))
            self.assertEqual(self.run_mode("text", prompt_in=" \t", manual_text=" hi "), ("hi", 100))
            self.assertEqual(self.run_mode("text", prompt_in="a  ", manual_text=" \t"), ("a  ", 100))
            self.assertEqual(mpc.ModularPromptConstruction.IS_CHANGED(mode="off"), "off")
            self.assertEqual(mpc.ModularPromptConstruction.IS_CHANGED(mode="text"), "text")

    def test_wildcard_rng_and_seed_chain(self):
        entries = mpc.parse_collection(self.txt.read_bytes(), "wildcard", "test")
        state = random.getstate()
        prompt, seed = "", 37
        for i in range(7):
            expected = entries[random.Random(seed).randrange(len(entries))]
            result = self.run_mode("wildcard", prompt_in=prompt, seed_in=seed)
            self.assertEqual(result, self.run_mode("wildcard", prompt_in=prompt, seed_in=seed))
            self.assertEqual(result[0], mpc.append_paragraph(prompt, expected))
            prompt, seed = result
        self.assertEqual(seed, 737)
        self.assertEqual(random.getstate(), state)

    def test_preset_selection_and_rename(self):
        expected = mpc.parse_collection(self.yaml.read_bytes(), "preset", "test")[0]["prompt"]
        self.assertEqual(self.run_mode("preset", seed_in=123), (expected, 223))
        self.yaml.write_text(self.yaml.read_text().replace("Golden Hour", "Renamed"))
        self.assertEqual(self.run_mode("preset", seed_in=0), (expected, 100))
        with self.assertRaisesRegex(ValueError, "existing preset ID"):
            self.run_mode("preset", preset_id="stale")

    def test_embellishment_normalization(self):
        cases = (
            ("", ""),
            ("  \t\n ", ""),
            (" . . . \n!?; ", ""),
            ("A gold necklace", "A gold necklace."),
            ("A gold necklace.", "A gold necklace."),
            ("A necklace. Matching earrings!", "A necklace. Matching earrings!"),
            ("  A   necklace\r\n\nMatching\t earrings  ", "A necklace. Matching earrings."),
            ("Soft light . . .  Crisp shadows?!", "Soft light. Crisp shadows!"),
            ("Soft light!!!\nCrisp shadows??", "Soft light! Crisp shadows?"),
            ("Soft light,,\nCrisp shadows;\nA halo:", "Soft light. Crisp shadows. A halo."),
            ("Texture,, finely woven", "Texture, finely woven."),
            ("A glow…", "A glow…"),
            ('An inscription: "Stay curious!"', 'An inscription: "Stay curious!"'),
            ("At .5 seconds, f/2.8 and U.S. markings", "At .5 seconds, f/2.8 and U.S. markings."),
        )
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(mpc.normalize_embellishment(raw), expected)
        with self.assertRaisesRegex(ValueError, "Embellishment must be text"):
            mpc.normalize_embellishment(None)

    def test_embellishment_mixed_punctuation_only_is_noop(self):
        original = self.run_mode("preset", prompt_in="Subject  \n", seed_in=37)
        for raw in (".;.", ". ; .", "!?;!", ".,:", ",;:…?!", "  , : ;  ",
                    ". ; .\n!?;!\n ,;:"):
            with self.subTest(raw=raw):
                self.assertEqual(mpc.normalize_embellishment(raw), "")
                self.assertEqual(mpc.embellish_preset("  Original preset.  \n", raw),
                                 "  Original preset.  \n")
                self.assertEqual(self.run_mode("preset", prompt_in="Subject  \n",
                                               seed_in=37, embellishment=raw), original)
        self.assertEqual(mpc.normalize_embellishment(".;.\nSoft light\n!?;!"), "Soft light.")

    def test_embellishment_trailing_separator_before_closers(self):
        cases = (
            ('"Soft light,"', '"Soft light."'),
            ("(Soft light;)", "(Soft light.)"),
            ("[Soft light:]", "[Soft light.]"),
            ("{Soft light,;:}", "{Soft light.}"),
            ("“Warm haze;”", "“Warm haze.”"),
            ("‘Warm haze,’", "‘Warm haze.’"),
            ('("Soft light:,")', '("Soft light.")'),
            ('("Soft light!;")', '("Soft light!")'),
            ('"Soft light,"\nCrisp shadows', '"Soft light." Crisp shadows.'),
            ('"Soft light!"', '"Soft light!"'),
            ('"Soft light"', '"Soft light".'),
            ("(f/2.8)", "(f/2.8)."),
        )
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(mpc.normalize_embellishment(raw), expected)
                self.assertEqual(mpc.embellish_preset("Original preset.", raw),
                                 "Original preset. " + expected)

    def test_embellishment_preserves_preset_and_paragraph_boundary(self):
        original_bytes = self.yaml.read_bytes()
        original = self.run_mode("preset", prompt_in="Subject  \n", seed_in=37)
        for empty in ("", "  \n", " ... "):
            self.assertEqual(self.run_mode("preset", prompt_in="Subject  \n",
                                           seed_in=37, embellishment=empty), original)
        for text, suffix in (("Golden rim light", "Golden rim light."),
                             ("  A soft halo\nDefined shadows! ", "A soft halo. Defined shadows!")):
            result = self.run_mode("preset", prompt_in="Subject  \n",
                                   seed_in=37, embellishment=text)
            self.assertEqual(result, (original[0] + " " + suffix, original[1]))
        self.assertEqual(self.yaml.read_bytes(), original_bytes)
        # Authoring text remains intact even at atypical boundaries.
        for base, expected in (("A golden  glow", "A golden  glow. Soft shadows."),
                               ("A golden glow.", "A golden glow. Soft shadows."),
                               ("A golden glow:", "A golden glow: Soft shadows."),
                               ('A sign: "Glow!"', 'A sign: "Glow!" Soft shadows.'),
                               ("A golden glow…", "A golden glow… Soft shadows."),
                               ("A golden glow\n  from the left", "A golden glow\n  from the left. Soft shadows.")):
            self.assertEqual(mpc.embellish_preset(base, "Soft shadows"), expected)
        self.assertEqual(mpc.embellish_preset("  Original  \n", ""), "  Original  \n")
        with self.assertRaisesRegex(ValueError, "existing preset ID"):
            self.run_mode("preset", preset_id="missing", embellishment="extra")

    def test_embellishment_mode_and_seed_isolation(self):
        for mode in ("off", "text", "wildcard"):
            baseline = self.run_mode(mode, manual_text="Original", seed_in=37)
            # The inactive field is not even validated or normalized.
            with patch.object(mpc, "normalize_embellishment", side_effect=AssertionError("inactive")):
                self.assertEqual(self.run_mode(mode, manual_text="Original", seed_in=37,
                                               embellishment="Extra"), baseline)
        baseline = self.run_mode("preset", seed_in=mpc.MAX_SEED, preset_id="overcast")
        embellished = self.run_mode("preset", seed_in=mpc.MAX_SEED,
                                    preset_id="overcast", embellishment="Gentle haze")
        self.assertEqual(embellished, (baseline[0] + " Gentle haze.", 99))
        self.assertEqual(self.run_mode("wildcard", seed_in=99, prompt_in=baseline[0])[0].split("\n\n")[-1],
                         self.run_mode("wildcard", seed_in=99, prompt_in=embellished[0])[0].split("\n\n")[-1])

    def test_seed_bounds(self):
        for mode in mpc.MODES:
            for seed in (0, 2**53 + 1, mpc.MAX_SEED - 100, mpc.MAX_SEED):
                self.assertEqual(self.run_mode(mode, seed_in=seed)[1], (seed + 100) % 2**64)
        for invalid in (-1, 2**64, True, 1.5, "1", None):
            with self.subTest(invalid=invalid), self.assertRaisesRegex(ValueError, "seed"):
                self.run_mode("off", seed_in=invalid)
        with self.assertRaisesRegex(ValueError, "Unknown MPC mode"):
            self.run_mode("unknown")

    def test_exact_decimal_seed_after_host_conversion_and_link_chain(self):
        # ComfyUI v0.50.0 execution.py:1116-1118 converts INT inputs with
        # int(val). Model that conversion here; the real API is not running
        # in unit tests. Pass the exact returned Python integer, as a backend
        # link would, into the next node without crossing JavaScript.
        node = mpc.ModularPromptConstruction()
        for decimal, first_seed, second_seed in (
            ("9007199254740991", 9007199254741091, 9007199254741191),
            ("9007199254740993", 9007199254741093, 9007199254741193),
            ("18446744073709551615", 99, 199),
        ):
            with self.subTest(decimal=decimal):
                prompt, seed = node.construct(prompt_in="exact seed", seed_in=int(decimal), mode="off")
                self.assertEqual((prompt, seed), ("exact seed", first_seed))
                result = node.construct(prompt_in=prompt, seed_in=seed, mode="text", manual_text="linked seed")
                self.assertEqual(result, ("exact seed\n\nlinked seed", second_seed))

    def test_paths(self):
        # Empty/None wildcard selectors now intentionally mean "sample across
        # every collection in this subcategory"; non-empty invalid names remain rejected.
        for bad in (".", "..", "../outside.txt", "/tmp/a.txt", "C:\\a.txt",
                    "C:a.txt", "nested/a.txt", ".hidden.txt", "a.txt ", "a.txt.", "a\0.txt",
                    "wrong.yaml", "missing.txt"):
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, "MPC collection"):
                self.run_mode("wildcard", wildcard_collection=bad)
        self.assertTrue(self.run_mode("wildcard", wildcard_collection="")[0])
        self.assertTrue(self.run_mode("wildcard", wildcard_collection=None)[0])
        (self.directory / "folder.txt").mkdir()
        with self.assertRaisesRegex(ValueError, "regular file"):
            self.run_mode("wildcard", wildcard_collection="folder.txt")
        with self.assertRaisesRegex(ValueError, "path component"):
            self.run_mode("preset", library="../outside")

    def test_symlinks(self):
        outside = self.user / "outside.txt"
        outside.write_text("outside")
        alias = self.directory / "alias.txt"
        try:
            alias.symlink_to(outside)
            (self.directory / "inside.txt").symlink_to(self.txt)
            (self.root / "alias").symlink_to(self.root / "default", target_is_directory=True)
        except OSError:
            self.skipTest("symlink creation unavailable")
        data = mpc.discover(self.root, "wildcard", "default", "lighting", "natural")
        self.assertEqual(data["collections"], ["daylight.txt"])
        self.assertEqual(data["libraries"], ["default"])
        for name in ("alias.txt", "inside.txt"):
            with self.assertRaisesRegex(ValueError, "links"):
                self.run_mode("wildcard", wildcard_collection=name)
        with self.assertRaisesRegex(ValueError, "links"):
            self.run_mode("wildcard", library="alias")
        root_alias = self.user / "root_alias"
        root_alias.symlink_to(self.root, target_is_directory=True)
        self.assertIn("must not be a link", mpc.discover(root_alias, "wildcard")["error"])

    def test_cache_edits_replacement_deletion(self):
        def fingerprint(mode="wildcard", **kwargs):
            return mpc.ModularPromptConstruction.IS_CHANGED(**(self.config | dict(mode=mode) | kwargs))
        first = fingerprint()
        preset = fingerprint("preset")
        self.txt.write_text("changed")
        self.assertNotEqual(first, fingerprint())
        self.assertEqual(preset, fingerprint("preset"))
        second = fingerprint()
        self.txt.unlink()
        self.txt.write_text("replacement")
        self.assertNotEqual(second, fingerprint())
        self.txt.unlink()
        self.assertTrue(math.isnan(fingerprint()))
        self.assertTrue(math.isnan(fingerprint(category=None)))
        self.assertTrue(math.isnan(fingerprint(None)))
        with self.assertRaisesRegex(ValueError, "missing"):
            self.run_mode("wildcard")

    def test_node_contract(self):
        node = mpc.ModularPromptConstruction
        schema = node.INPUT_TYPES()
        self.assertEqual(schema["required"]["prompt_in"], ("STRING", {"forceInput": True}))
        self.assertTrue(schema["required"]["seed_in"][1]["forceInput"])
        self.assertEqual(schema["required"]["seed_in"][1]["max"], 2**64 - 1)
        self.assertEqual(schema["required"]["mode"][0], list(mpc.MODES))
        self.assertEqual(schema["optional"]["library"][1]["default"], "default")
        self.assertEqual(list(schema["optional"]), ["manual_text", *mpc.SELECTORS, "embellishment"])
        self.assertEqual(schema["optional"]["embellishment"], ("STRING", {
            "default": "", "multiline": True, "display_name": "Embellishment",
            "placeholder": "Embellishment", "dynamicPrompts": False}))
        # Legacy API inputs omit the optional field entirely.
        self.assertEqual(node().construct(mode="preset", **self.config), self.run_mode("preset"))
        self.assertEqual(node.RETURN_TYPES, ("STRING", "INT"))
        self.assertEqual(node.RETURN_NAMES, ("prompt_out", "seed_out"))
        self.assertTrue(node.VALIDATE_INPUTS(category="arbitrary"))
        self.assertEqual(node().construct(), ("", 100))
        self.assertEqual(mpc.library_root(), self.root)

    def test_discovery_route_registration(self):
        handlers = {}
        class Routes:
            def get(self, path):
                def register(handler):
                    handlers[path] = handler
                    return handler
                return register
        instance = types.SimpleNamespace(routes=Routes())
        server = types.SimpleNamespace(PromptServer=types.SimpleNamespace(instance=instance))
        aiohttp = types.SimpleNamespace(web=types.SimpleNamespace(json_response=lambda data: data))
        with patch.dict(sys.modules, {"server": server, "aiohttp": aiohttp}):
            mpc.register_routes()
            mpc.register_routes()
            request = types.SimpleNamespace(query=dict(mode="preset", library="default",
                category="lighting", subcategory="natural", collection="daylight.yaml"))
            response = asyncio.run(handlers["/opalfruit/mpc/discover"](request))
            self.assertEqual(response["presets"][0]["id"], "golden-hour")
            self.assertTrue(instance._opalfruit_mpc_route)
            server.PromptServer.instance = None
            mpc.register_routes()
        with patch.dict(sys.modules, {"server": None}):
            mpc.register_routes()


if __name__ == "__main__":
    unittest.main()


    def test_unselected_wildcard_combines_all_collections_in_sorted_order(self):
        (self.directory / "amber.txt").write_text("amber one\namber two\n")
        (self.directory / "zinc.txt").write_text("zinc one\n")
        pool, sources = mpc.wildcard_pool(self.root, "default", "lighting", "natural")
        self.assertEqual([name for name, _ in sources], ["amber.txt", "daylight.txt", "zinc.txt"])
        expected = pool[random.Random(1234).randrange(len(pool))]
        result, seed = self.run_mode("wildcard", seed_in=1234, wildcard_collection="")
        self.assertEqual(result, expected)
        self.assertEqual(seed, 1334)

    def test_explicit_wildcard_collection_remains_restricted(self):
        (self.directory / "amber.txt").write_text("only amber\n")
        for seed in range(20):
            result, _ = self.run_mode("wildcard", seed_in=seed, wildcard_collection="amber.txt")
            self.assertEqual(result, "only amber")

    def test_unselected_wildcard_cache_tracks_every_collection(self):
        (self.directory / "amber.txt").write_text("amber\n")
        def fingerprint():
            return mpc.ModularPromptConstruction.IS_CHANGED(mode="wildcard", library="default", category="lighting", subcategory="natural", wildcard_collection="")
        first = fingerprint()
        (self.directory / "amber.txt").write_text("changed amber\n")
        second = fingerprint()
        self.assertNotEqual(first, second)
        (self.directory / "zinc.txt").write_text("zinc\n")
        self.assertNotEqual(second, fingerprint())
        (self.directory / "zinc.txt").unlink()
        self.assertNotEqual(second, fingerprint())

    def test_unselected_wildcard_without_collections_is_actionable(self):
        for path in self.directory.glob("*.txt"):
            path.unlink()
        with self.assertRaisesRegex(ValueError, "no usable .txt collections"):
            self.run_mode("wildcard", wildcard_collection="")

"""Regression tests for the unchanged legacy prompt-tools contracts."""
import unittest

from nodes.prompt_tools import (
    DanbooruTagCleaner, DanbooruTagMerger, DanbooruTagBatcher,
    IllustriousTagFormatter,
)


class PromptToolsTests(unittest.TestCase):
    def test_node_contracts(self):
        cases = (
            (DanbooruTagCleaner, ("raw_text",), ("cleaned_tags", "audit"), "clean_tags"),
            (DanbooruTagMerger, ("wd_tags", "qwen_tags"), ("merged_tags", "audit"), "merge_tags"),
            (DanbooruTagBatcher, ("tags", "batch_size"), ("batch_1", "batch_2", "batch_3", "audit"), "split_tags"),
            (IllustriousTagFormatter, ("classified_tags",), ("prompt", "audit"), "format_tags"),
        )
        for cls, inputs, outputs, function in cases:
            with self.subTest(node=cls.__name__):
                schema = cls.INPUT_TYPES()["required"]
                self.assertEqual(tuple(schema), inputs)
                self.assertEqual(cls.RETURN_NAMES, outputs)
                self.assertEqual(cls.RETURN_TYPES, ("STRING",) * len(outputs))
                self.assertEqual(cls.FUNCTION, function)
                self.assertEqual(cls.CATEGORY, "OpalFruit/Tagging")
                for name in inputs:
                    if name != "batch_size":
                        self.assertEqual(schema[name], ("STRING", {"multiline": True, "default": ""}))
        self.assertEqual(DanbooruTagBatcher.INPUT_TYPES()["required"]["batch_size"],
                         ("INT", {"default": 20, "min": 1, "max": 30, "step": 1}))

    def test_cleaner_empty_and_unrecognised(self):
        node = DanbooruTagCleaner()
        for value in ("", "  ", None):
            self.assertEqual(node.clean_tags(value), ("", "No input received."))
        self.assertEqual(node.clean_tags("assistant\nNo tags found."),
                         ("", "Removed assistant wrapper.\nUnable to identify a reliable comma-separated tag list."))

    def test_cleaner_marker_and_quoted_content(self):
        node = DanbooruTagCleaner()
        raw = 'assistant\n**Tags**: \n```text\nwhite_hair, yellow_eyes, speech_bubble, "hello", caption, "title", text, unquoted, thought_bubble\n```'
        self.assertEqual(node.clean_tags(raw), (
            'white_hair, yellow_eyes, speech_bubble("hello"), caption("title"), text, unquoted, thought_bubble',
            "Removed assistant wrapper.\nExtracted tag list following a Tags: marker."))
        self.assertEqual(node.clean_tags("Tags: , alpha, beta\n gamma, ,"),
                         ("alpha, beta gamma", "Extracted tag list following a Tags: marker."))

    def test_cleaner_separator_and_plain(self):
        node = DanbooruTagCleaner()
        tags = "a, b, c, d, e"
        self.assertEqual(node.clean_tags("explanation\n---\n" + tags),
                         (tags, "Extracted tag list following a markdown separator."))
        self.assertEqual(node.clean_tags(tags), (tags, "Clean tag output — no prose wrapper detected."))
        self.assertEqual(node.clean_tags("assistant\n" + tags),
                         (tags, "Removed assistant wrapper. Tag output otherwise clean."))
        # The legacy separator heuristic falls back to the whole tag-like text.
        self.assertEqual(node.clean_tags(tags + "\n---\nshort"),
                         ("a, b, c, d, e --- short", "Clean tag output — no prose wrapper detected."))
        self.assertEqual(node.clean_tags("prose\n---\nshort"),
                         ("", "Unable to identify a reliable comma-separated tag list."))

    def test_merger_exact_casefold_first_occurrence(self):
        node = DanbooruTagMerger()
        self.assertEqual(node.merge_tags("White_hair, eyes\r\n, white_HAIR", "EYES, long_white_hair,"),
                         ("White_hair, eyes, long_white_hair",
                          "WD14 input: 3 tags\nQwen input: 2 tags\nMerged output: 3 tags\nExact duplicates removed: 2\n\nDUPLICATES REMOVED:\nWD14: white_HAIR\nQwen: EYES"))
        self.assertEqual(node.merge_tags("", None),
                         ("", "WD14 input: 0 tags\nQwen input: 0 tags\nMerged output: 0 tags\nExact duplicates removed: 0"))
        self.assertEqual(node.merge_tags("pointy_ears", "pointed_ears")[0], "pointy_ears, pointed_ears")

    def test_batcher_limits_and_overflow(self):
        node = DanbooruTagBatcher()
        self.assertEqual(node.split_tags("a, b\nc, d, e, f, g", 2),
                         ("a, b", "c, d", "e, f",
                          "Input: 7 tags\nBatch size: 2\nBatch 1: 2 tags\nBatch 2: 2 tags\nBatch 3: 2 tags\n\nWARNING: 1 tags exceed the current 6-tag capacity.\nOverflow tags: g"))
        self.assertEqual(node.split_tags("a,b,c", 1),
                         ("a", "b", "c", "Input: 3 tags\nBatch size: 1\nBatch 1: 1 tags\nBatch 2: 1 tags\nBatch 3: 1 tags\nNo overflow."))
        self.assertEqual(node.split_tags("", 20),
                         ("", "", "", "Input: 0 tags\nBatch size: 20\nBatch 1: 0 tags\nBatch 2: 0 tags\nBatch 3: 0 tags\nNo overflow."))

    def test_formatter_order_and_audit(self):
        node = IllustriousTagFormatter()
        raw = ("assistant\nTags:\n**Tags**:\n\nnight_sky | environment<<<BATCH>>>"
               "1girl | SUBJECT\nwhite_hair | HAIR\nunknown_tag | UNKNOWN\n"
               "rating_safe | REMOVE\nbad line\n | HAIR\nstrange | invalid")
        self.assertEqual(node.format_tags(raw), (
            node.HEADER + ",\n\n1girl,\n\nwhite hair,\n\nnight sky,\n\nunknown tag",
            "UNKNOWN:\nunknown_tag\n\nREMOVED:\nrating_safe\n\nMALFORMED / UNRECOGNISED:\nbad line\n| HAIR\nstrange | invalid"))
        self.assertEqual(node.format_tags(""), (node.HEADER, "No audit issues."))
        self.assertEqual(node.format_tags("solo | SUBJECT\n1girl | SUBJECT"),
                         (node.HEADER + ",\n\nsolo, 1girl", "No audit issues."))

    def test_formatter_all_categories(self):
        node = IllustriousTagFormatter()
        self.assertEqual(node.OUTPUT_ORDER, [
            "SUBJECT", "COPYRIGHT", "CHARACTER", "FEATURES", "HAIR", "EXPRESSION_AGE",
            "BODY", "OUTFIT", "FRAMING_POSE", "ENVIRONMENT", "STYLE_LIGHTING", "UNKNOWN",
        ])
        classified = "\n".join(f"{cat.lower()} | {cat}" for cat in reversed(node.OUTPUT_ORDER))
        self.assertEqual(node.format_tags(classified)[0],
                         node.HEADER + ",\n\n" + ",\n\n".join(cat.lower().replace("_", " ") for cat in node.OUTPUT_ORDER))


if __name__ == "__main__":
    unittest.main()

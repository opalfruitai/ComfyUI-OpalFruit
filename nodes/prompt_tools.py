# SPDX-License-Identifier: MIT
# Copyright (c) 2026 castleofbones
# Migrated from opalfruitai/ComfyUI-Prompt-Tools (bda4f76).
# See LICENSES/MIT-Prompt-Tools.txt.

import re


class DanbooruTagCleaner:
    """
    Extracts the comma-separated Danbooru tag list from potentially noisy
    Qwen Pass 1 output.

    This node performs structural cleaning only. It does NOT validate,
    correct, classify, deduplicate, or otherwise alter individual tags,
    except for binding quoted text to a known text-bearing visual tag.

    Example:
        speech_bubble, "you_want_me?"

    becomes:
        speech_bubble("you_want_me?")
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "raw_text": (
                    "STRING",
                    {
                        "multiline": True,
                        "default": "",
                    },
                ),
            }
        }

    RETURN_TYPES = ("STRING", "STRING")
    RETURN_NAMES = ("cleaned_tags", "audit")
    FUNCTION = "clean_tags"
    CATEGORY = "OpalFruit/Tagging"

    def clean_tags(self, raw_text):
        if not raw_text or not raw_text.strip():
            return ("", "No input received.")

        text = raw_text.strip()

        assistant_removed = False

        if re.match(r"^\s*assistant\s*(?:\r?\n|$)", text, re.IGNORECASE):
            text = re.sub(
                r"^\s*assistant\s*(?:\r?\n|$)",
                "",
                text,
                count=1,
                flags=re.IGNORECASE,
            ).strip()
            assistant_removed = True

        tags_match = re.search(
            r"(?:^|\r?\n)\s*(?:\*\*)?tags(?:\*\*)?\s*:\s*",
            text,
            re.IGNORECASE,
        )

        if tags_match:
            cleaned = text[tags_match.end():].strip()
            cleaned = self._normalise_tag_block(cleaned)
            return (
                cleaned,
                self._audit(
                    assistant_removed,
                    "Extracted tag list following a Tags: marker.",
                ),
            )

        separator_matches = list(
            re.finditer(
                r"(?:^|\r?\n)\s*-{3,}\s*(?:\r?\n|$)",
                text,
            )
        )

        if separator_matches:
            last_separator = separator_matches[-1]
            candidate = text[last_separator.end():].strip()

            if self._looks_like_tag_list(candidate):
                cleaned = self._normalise_tag_block(candidate)
                return (
                    cleaned,
                    self._audit(
                        assistant_removed,
                        "Extracted tag list following a markdown separator.",
                    ),
                )

        if self._looks_like_tag_list(text):
            cleaned = self._normalise_tag_block(text)
            message = "Clean tag output — no prose wrapper detected."

            if assistant_removed:
                message = (
                    "Removed assistant wrapper. "
                    "Tag output otherwise clean."
                )

            return (cleaned, message)

        lines = [
            line.strip()
            for line in text.splitlines()
            if line.strip()
        ]

        for line in reversed(lines):
            if self._looks_like_tag_list(line):
                cleaned = self._normalise_tag_block(line)
                return (
                    cleaned,
                    self._audit(
                        assistant_removed,
                        "Recovered final tag-like line after prose.",
                    ),
                )

        return (
            "",
            self._audit(
                assistant_removed,
                "Unable to identify a reliable comma-separated tag list.",
            ),
        )

    def _looks_like_tag_list(self, text):
        if not text:
            return False

        compact = " ".join(text.splitlines()).strip()

        parts = [
            part.strip()
            for part in compact.split(",")
            if part.strip()
        ]

        return len(parts) >= 5

    def _normalise_tag_block(self, text):
        text = re.sub(
            r"^\s*```[a-zA-Z0-9_-]*\s*",
            "",
            text,
        )

        text = re.sub(
            r"\s*```\s*$",
            "",
            text,
        )

        parts = [
            part.strip()
            for part in text.replace("\r", "\n").split(",")
            if part.strip()
        ]

        parts = [
            re.sub(r"\s*\n\s*", " ", part).strip()
            for part in parts
        ]

        parts = self._bind_text_content(parts)

        return ", ".join(parts)

    def _bind_text_content(self, parts):
        text_bearing_tags = {
            "speech_bubble",
            "thought_bubble",
            "text",
            "caption",
        }

        result = []
        index = 0

        while index < len(parts):
            current = parts[index].strip()

            if (
                current.lower() in text_bearing_tags
                and index + 1 < len(parts)
            ):
                next_item = parts[index + 1].strip()

                if (
                    len(next_item) >= 2
                    and next_item.startswith('"')
                    and next_item.endswith('"')
                ):
                    result.append(f"{current}({next_item})")
                    index += 2
                    continue

            result.append(current)
            index += 1

        return result

    def _audit(self, assistant_removed, message):
        if assistant_removed:
            return "Removed assistant wrapper.\n" + message

        return message


class DanbooruTagMerger:
    """
    Merges canonical Danbooru tags from WD14 with enriched visual tags
    produced by Qwen.

    Merge policy:
    - WD14 tags are placed first.
    - Qwen tags are appended afterwards.
    - Exact duplicate tags are removed.
    - First occurrence wins, preserving input order.
    - Duplicate comparison is case-insensitive.
    - No semantic correction, classification, or fuzzy deduplication
      is performed.
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "wd_tags": (
                    "STRING",
                    {
                        "multiline": True,
                        "default": "",
                    },
                ),
                "qwen_tags": (
                    "STRING",
                    {
                        "multiline": True,
                        "default": "",
                    },
                ),
            }
        }

    RETURN_TYPES = ("STRING", "STRING")
    RETURN_NAMES = ("merged_tags", "audit")
    FUNCTION = "merge_tags"
    CATEGORY = "OpalFruit/Tagging"

    def merge_tags(self, wd_tags, qwen_tags):
        wd_list = self._parse_tags(wd_tags)
        qwen_list = self._parse_tags(qwen_tags)

        merged = []
        seen = set()
        duplicates = []

        for source, tags in (
            ("WD14", wd_list),
            ("Qwen", qwen_list),
        ):
            for tag in tags:
                key = tag.casefold()

                if key in seen:
                    duplicates.append((source, tag))
                    continue

                seen.add(key)
                merged.append(tag)

        merged_text = ", ".join(merged)

        audit_lines = [
            f"WD14 input: {len(wd_list)} tags",
            f"Qwen input: {len(qwen_list)} tags",
            f"Merged output: {len(merged)} tags",
            f"Exact duplicates removed: {len(duplicates)}",
        ]

        if duplicates:
            audit_lines.append("")
            audit_lines.append("DUPLICATES REMOVED:")

            for source, tag in duplicates:
                audit_lines.append(f"{source}: {tag}")

        return (
            merged_text,
            "\n".join(audit_lines),
        )

    def _parse_tags(self, text):
        if not text or not text.strip():
            return []

        return [
            tag.strip()
            for tag in text.replace("\r", "\n").replace("\n", ",").split(",")
            if tag.strip()
        ]


class DanbooruTagBatcher:
    """
    Splits a comma-separated Danbooru tag string into up to three
    classification batches.

    The default batch size of 20 is deliberately conservative because
    Qwen Pass 2 has shown context-sensitive failures with larger combined
    tag sets.

    This node:
    - Preserves tag order.
    - Does not modify tags.
    - Does not classify tags.
    - Does not silently discard overflow.
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "tags": (
                    "STRING",
                    {
                        "multiline": True,
                        "default": "",
                    },
                ),
                "batch_size": (
                    "INT",
                    {
                        "default": 20,
                        "min": 1,
                        "max": 30,
                        "step": 1,
                    },
                ),
            }
        }

    RETURN_TYPES = (
        "STRING",
        "STRING",
        "STRING",
        "STRING",
    )

    RETURN_NAMES = (
        "batch_1",
        "batch_2",
        "batch_3",
        "audit",
    )

    FUNCTION = "split_tags"
    CATEGORY = "OpalFruit/Tagging"

    def split_tags(self, tags, batch_size):
        tag_list = self._parse_tags(tags)

        batch_1 = tag_list[:batch_size]

        batch_2 = tag_list[
            batch_size:batch_size * 2
        ]

        batch_3 = tag_list[
            batch_size * 2:batch_size * 3
        ]

        overflow = tag_list[
            batch_size * 3:
        ]

        audit_lines = [
            f"Input: {len(tag_list)} tags",
            f"Batch size: {batch_size}",
            f"Batch 1: {len(batch_1)} tags",
            f"Batch 2: {len(batch_2)} tags",
            f"Batch 3: {len(batch_3)} tags",
        ]

        if overflow:
            audit_lines.append("")
            audit_lines.append(
                f"WARNING: {len(overflow)} tags exceed "
                f"the current {batch_size * 3}-tag capacity."
            )

            audit_lines.append(
                "Overflow tags: " + ", ".join(overflow)
            )
        else:
            audit_lines.append("No overflow.")

        return (
            ", ".join(batch_1),
            ", ".join(batch_2),
            ", ".join(batch_3),
            "\n".join(audit_lines),
        )

    def _parse_tags(self, text):
        if not text or not text.strip():
            return []

        return [
            tag.strip()
            for tag in text.replace("\r", "\n").replace("\n", ",").split(",")
            if tag.strip()
        ]


class IllustriousTagFormatter:
    CATEGORIES = [
        "SUBJECT",
        "COPYRIGHT",
        "CHARACTER",
        "FEATURES",
        "HAIR",
        "EXPRESSION_AGE",
        "BODY",
        "OUTFIT",
        "FRAMING_POSE",
        "ENVIRONMENT",
        "STYLE_LIGHTING",
        "UNKNOWN",
        "REMOVE",
    ]

    OUTPUT_ORDER = [
        "SUBJECT",
        "COPYRIGHT",
        "CHARACTER",
        "FEATURES",
        "HAIR",
        "EXPRESSION_AGE",
        "BODY",
        "OUTFIT",
        "FRAMING_POSE",
        "ENVIRONMENT",
        "STYLE_LIGHTING",
        "UNKNOWN",
    ]

    HEADER = "masterpiece, best quality, very aesthetic, absurdres"

    BATCH_SEPARATOR = "<<<BATCH>>>"

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "classified_tags": (
                    "STRING",
                    {
                        "multiline": True,
                        "default": "",
                    },
                ),
            }
        }

    RETURN_TYPES = ("STRING", "STRING")
    RETURN_NAMES = ("prompt", "audit")
    FUNCTION = "format_tags"
    CATEGORY = "OpalFruit/Tagging"

    def format_tags(self, classified_tags):
        # Convert our safe inter-batch delimiter into real line breaks
        # before parsing the classifier output.
        classified_tags = classified_tags.replace(
            self.BATCH_SEPARATOR,
            "\n",
        )

        groups = {
            category: []
            for category in self.CATEGORIES
        }

        malformed = []

        for raw_line in classified_tags.splitlines():
            line = raw_line.strip()

            if not line:
                continue

            if line.lower() in {
                "assistant",
                "tags:",
                "**tags**:",
            }:
                continue

            if "|" not in line:
                malformed.append(line)
                continue

            tag, category = line.rsplit("|", 1)

            tag = tag.strip()
            category = category.strip().upper()

            if not tag:
                malformed.append(line)
                continue

            if category not in groups:
                malformed.append(line)
                continue

            groups[category].append(tag)

        prompt_groups = []

        for category in self.OUTPUT_ORDER:
            tags = groups[category]

            if not tags:
                continue

            formatted_tags = [
                tag.replace("_", " ")
                for tag in tags
            ]

            prompt_groups.append(
                ", ".join(formatted_tags)
            )

        if prompt_groups:
            prompt = (
                self.HEADER
                + ",\n\n"
                + ",\n\n".join(prompt_groups)
            )
        else:
            prompt = self.HEADER

        audit_parts = []

        if groups["UNKNOWN"]:
            audit_parts.append(
                "UNKNOWN:\n"
                + ", ".join(groups["UNKNOWN"])
            )

        if groups["REMOVE"]:
            audit_parts.append(
                "REMOVED:\n"
                + ", ".join(groups["REMOVE"])
            )

        if malformed:
            audit_parts.append(
                "MALFORMED / UNRECOGNISED:\n"
                + "\n".join(malformed)
            )

        audit = "\n\n".join(audit_parts)

        if not audit:
            audit = "No audit issues."

        return (
            prompt,
            audit,
        )

"""ComfyUI registration for the OpalFruit node collection."""

from .nodes.yaml_expressions import YAMLExpressionLoader, YAMLExpressionExtractor
from .nodes.image_contact_sheet import ImageContactSheet
from .nodes.modular_prompt import ModularPromptConstruction, register_routes

from .nodes.mpc_stack import MPCStackBuilder, register_stack_routes

from .nodes.prompt_tools import (
    DanbooruTagCleaner, DanbooruTagMerger, DanbooruTagBatcher, IllustriousTagFormatter,
)

WEB_DIRECTORY = "./web"
register_routes()
register_stack_routes()


NODE_CLASS_MAPPINGS = {
    "DanbooruTagCleaner": DanbooruTagCleaner,
    "DanbooruTagMerger": DanbooruTagMerger,
    "DanbooruTagBatcher": DanbooruTagBatcher,
    "IllustriousTagFormatter": IllustriousTagFormatter,
    "OpalFruitMPCStackBuilder": MPCStackBuilder,
    "OpalFruitYAMLExpressionLoader": YAMLExpressionLoader,
    "OpalFruitYAMLExpressionExtractor": YAMLExpressionExtractor,
    "OpalFruitImageContactSheet": ImageContactSheet,
    "OpalFruitModularPromptConstruction": ModularPromptConstruction,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "DanbooruTagCleaner": "Danbooru Tag Cleaner",
    "DanbooruTagMerger": "Danbooru Tag Merger",
    "DanbooruTagBatcher": "Danbooru Tag Batcher",
    "IllustriousTagFormatter": "Illustrious Tag Formatter",
    "OpalFruitMPCStackBuilder": "MPC Stack Builder (OpalFruit)",
    "OpalFruitYAMLExpressionLoader": "YAML Expression Loader",
    "OpalFruitYAMLExpressionExtractor": "YAML Expression Extractor",
    "OpalFruitImageContactSheet": "Image Contact Sheet",
    "OpalFruitModularPromptConstruction": "Modular Prompt Construction (OpalFruit)",
}

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]

"""ComfyUI registration for the OpalFruit node collection."""

from .nodes.yaml_expressions import YAMLExpressionLoader, YAMLExpressionExtractor
from .nodes.image_contact_sheet import ImageContactSheet
from .nodes.modular_prompt import ModularPromptConstruction, register_routes

WEB_DIRECTORY = "./web"
register_routes()


NODE_CLASS_MAPPINGS = {
    "OpalFruitYAMLExpressionLoader": YAMLExpressionLoader,
    "OpalFruitYAMLExpressionExtractor": YAMLExpressionExtractor,
    "OpalFruitImageContactSheet": ImageContactSheet,
    "OpalFruitModularPromptConstruction": ModularPromptConstruction,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "OpalFruitYAMLExpressionLoader": "YAML Expression Loader",
    "OpalFruitYAMLExpressionExtractor": "YAML Expression Extractor",
    "OpalFruitImageContactSheet": "Image Contact Sheet",
    "OpalFruitModularPromptConstruction": "Modular Prompt Construction (OpalFruit)",
}

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]

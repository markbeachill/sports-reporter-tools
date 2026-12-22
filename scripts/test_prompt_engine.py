import unittest
from types import SimpleNamespace
from prompt_engine import assemble


class Assembly(unittest.TestCase):
    def render(self, **kwargs):
        spec = dict(id="test", sections=["rules"], tools=["tools/a"], footer=["tail"])
        spec.update(kwargs)
        sources = {"header.md": "start", "other": "app", "rules": "rules",
                   "tools/a": "body\n<!-- LIBRARY ONLY -->\nmenu\n<!-- END LIBRARY ONLY -->\n",
                   "tail": "!"}
        return assemble(spec, [SimpleNamespace(tool_mode="interactive")],
                        sources.__getitem__, lambda text, *_: text, lambda text, _: text)

    def test_library(self):
        self.assertEqual(self.render(footer=[]), "start\n\n\nrules\n\n\nbody\nmenu\n")

    def test_app(self):
        self.assertEqual(self.render(kind="app", header="other"), "app\n\n\nrules\n\n\nbody\n\n\n!\n")

    def test_invalid(self):
        with self.assertRaises(ValueError):
            self.render(tools="tools/a")


class Recipes(unittest.TestCase):
    def test_local_recipes(self):
        from pathlib import Path
        from compose import build, read_json
        root = Path(__file__).resolve().parents[1]
        recipes = root / "src/prompt-library/recipes"
        if not recipes.exists() and Path(__file__).parent.name != "scripts":
            self.skipTest("Product adapter tests run in each product")
        paths = list(recipes.glob("*.json"))
        self.assertTrue(paths)
        for path in paths:
            recipe = read_json(path)
            text, manifest = build(recipe, [root])
            self.assertEqual((text, manifest), build(recipe, [root]))
            with self.assertRaises(ValueError):
                build(dict(recipe, include_tools=["unknown"]), [root])
            if recipe["kind"] == "app":
                self.assertIn("pause until", text)
                self.assertNotIn("**Routing helpers**", text)
                self.assertNotIn("**Full-review tools**", text)
                self.assertEqual("**Interactive tools**" in text, "RF8" in recipe["include_tools"])
                self.assertEqual("**Tiered-review tools**" in text, "RF6" in recipe["include_tools"])
                self.assertNotIn("menu_number:", text)
                self.assertEqual("copy back" in text, recipe["delivery"] == "chat")
                self.assertEqual("Give Tier 1 only" in text, "RF6" in recipe["include_tools"])


if __name__ == "__main__":
    unittest.main()

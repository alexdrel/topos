import { test } from "node:test";
import { deepStrictEqual as assertEquals } from "node:assert/strict";
import { GLYPHS, TEXT_CONTROL_GLYPHS, Trait } from "../../../src/grammar.ts";
import { GlyphPalette } from "../glyph-palette.ts";

test("glyph palette includes Topos text controls", () => {
  const items = GlyphPalette.groups.flatMap((group) => group.options);

  for (const glyph of [...TEXT_CONTROL_GLYPHS, "•", "·", "×", "÷", "±", "✓", "✗", "…", "—", "–"]) {
    assertEquals(items.some((item) => item.glyph === glyph), true);
  }
});

test("glyph palette keeps every non-ASCII grammar glyph", () => {
  const values = new Set(GlyphPalette.groups.flatMap((group) => group.options.map((item) => item.glyph)));
  const expected = Object.entries(GLYPHS)
    .filter(([char, spec]) => char !== "" && char !== " " && char !== "@@" && spec.family !== "ascii" && !(spec.trait & Trait.Brace))
    .map(([char]) => char);

  assertEquals(expected.filter((char) => !values.has(char)), []);
});

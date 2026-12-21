import { test } from "node:test";
import { deepStrictEqual as assertEquals } from "node:assert/strict";
import { Dir } from "../../../src/geo.ts";
import { findTrace } from "../../../src/trace/test/trace-utils.ts";
import { traceMap } from "../../../src/trace/trace-map.ts";
import { attrs, children } from "../../../src/jsonml/jsonml.ts";
import { findEl } from "../../../src/jsonml/assert.ts";
import { buildQuickInspectorNode, hasQuickInspectorContinuity } from "../quick-inspector.ts";
import { OPEN_TERMINUS_GLYPH, setTerminusGlyph } from "../../model/mutate.ts";

test("quick inspector: only selections with available controls have content", () => {
  const map = traceMap(`\
┌─Box─┐
│     │
└─────┘

Note`);
  const box = findTrace(map, { type: "box", x: 0, y: 0 });
  const label = box.rawLabels![0];
  const note = findTrace(map, { type: "text", x: 0, y: 4 });

  assertEquals(children(buildQuickInspectorNode([box])).length > 0, true);
  assertEquals(children(buildQuickInspectorNode([label])).length, 0);
  assertEquals(children(buildQuickInspectorNode([note])).length, 0);
});

test("quick inspector: continuity follows a line and either of its termini", () => {
  const map = traceMap(`A ───▶ B     C ───▶ D`);
  const first = findTrace(map, { type: "line", x: 2, y: 0, startDir: Dir.W });
  const second = findTrace(map, { type: "line", x: 15, y: 0, startDir: Dir.W });

  assertEquals(hasQuickInspectorContinuity([first], [first.target!]), true);
  assertEquals(hasQuickInspectorContinuity([first.source!], [first.target!]), true);
  assertEquals(hasQuickInspectorContinuity([first.target!], [first]), true);
  assertEquals(hasQuickInspectorContinuity([first], [second]), false);
});

test("quick inspector: style controls reflect active and unavailable choices", () => {
  const unicode = findTrace(traceMap(`\
┌───┐
│   │
└───┘`), { type: "box", x: 0, y: 0 });
  const unicodeNode = buildQuickInspectorNode([unicode]);
  const unicodeButton = findEl(unicodeNode, "button", { "data-prop": "family", "data-value": "unicode" })!;
  assertEquals(attrs(unicodeButton).class, "qi-btn active");

  const ascii = findTrace(traceMap(`\
+---+
|   |
+---+`), { type: "box", x: 0, y: 0 });
  const asciiNode = buildQuickInspectorNode([ascii]);
  const roundedButton = findEl(asciiNode, "button", { "data-prop": "corner", "data-value": "rounded" })!;
  assertEquals(attrs(roundedButton).disabled, true);

  const mixedNode = buildQuickInspectorNode([unicode, ascii]);
  const mixedUnicode = findEl(mixedNode, "button", { "data-prop": "family", "data-value": "unicode" })!;
  assertEquals(attrs(mixedUnicode).class, "qi-btn mixed");
});

test("quick inspector: hub controls mark the selected glyph", () => {
  const hub = findTrace(traceMap("●"), { type: "hub", x: 0, y: 0 });
  const node = buildQuickInspectorNode([hub]);
  const active = findEl(node, "button", { "data-action": "hub", "data-glyph": "●" })!;

  assertEquals(attrs(active).class, "qi-btn active");
});

test("quick inspector: terminus controls mark the selected arrow", () => {
  const line = findTrace(traceMap("A ───▶ B"), { type: "line", x: 2, y: 0, startDir: Dir.W });
  const node = buildQuickInspectorNode([line.target!]);
  const active = findEl(node, "button", { "data-action": "terminus", "data-glyph": line.target!.text })!;

  assertEquals(attrs(active).class, "qi-btn active");
});

test("quick inspector: open terminus derives variants from its path", () => {
  const line = findTrace(traceMap("╶──╴"), { type: "line", x: 0, y: 0, startDir: Dir.None });
  const node = buildQuickInspectorNode([line.target!]);
  const arrow = findEl(node, "button", { "data-action": "terminus", "data-glyph": "▶" });
  const open = findEl(node, "button", { "data-action": "terminus", "data-glyph": OPEN_TERMINUS_GLYPH })!;

  assertEquals(arrow !== undefined, true);
  assertEquals(attrs(open).class, "qi-btn active");
});

test("quick inspector: adaptive terminus starts with the plain terminus selected", () => {
  const map = traceMap("A ───▶ B");
  const line = findTrace(map, { type: "line", x: 2, y: 0, startDir: Dir.W });
  setTerminusGlyph(map, line.target!, "");

  const node = buildQuickInspectorNode([line.target!]);
  const plain = findEl(node, "button", { "data-action": "terminus", "data-glyph": "" })!;
  const open = findEl(node, "button", { "data-action": "terminus", "data-glyph": OPEN_TERMINUS_GLYPH })!;

  assertEquals(line.target!.recoilDir, Dir.E);
  assertEquals(attrs(plain).class, "qi-btn active");
  assertEquals(attrs(open).class, "qi-btn");
});

test("quick inspector: parsed box T-stops are plain termini, not half-wires", () => {
  const map = traceMap(`\
┌───┐   ┌───┐
│ C ├───┤ D │
└───┘   └───┘`);
  const line = findTrace(map, { type: "line", x: 4, y: 1, startDir: Dir.None });

  for (const terminus of [line.source!, line.target!]) {
    const node = buildQuickInspectorNode([terminus]);
    const plain = findEl(node, "button", { "data-action": "terminus", "data-glyph": "" })!;
    const open = findEl(node, "button", { "data-action": "terminus", "data-glyph": OPEN_TERMINUS_GLYPH })!;

    assertEquals(terminus.text, "");
    assertEquals(attrs(plain).class, "qi-btn active");
    assertEquals(attrs(open).class, "qi-btn");
  }
});

test("quick inspector: unsupported selections build an empty inspector", () => {
  const note = findTrace(traceMap("Note"), { type: "text", x: 0, y: 0 });

  assertEquals(children(buildQuickInspectorNode([note])), []);
});

test("quick inspector: horizontal controls require a shared column", () => {
  const map = traceMap(`\
┌───┐               [ B ]
│   │
└───┘

  [ A ]`);
  const box = findTrace(map, { type: "box", x: 0, y: 0 });
  const inline = findTrace(map, { type: "inline", x: 2, y: 4 });
  const node = buildQuickInspectorNode([box, inline]);
  assertEquals(!!findEl(node, "button", { "data-action": "align", "data-value": "right" }), true);
  assertEquals(!!findEl(node, "button", { "data-action": "extend", "data-value": "right" }), true);
  assertEquals(!!findEl(node, "button", { "data-action": "trim", "data-value": "right" }), true);
  assertEquals(!!findEl(node, "button", { "data-action": "size", "data-value": "w" }), true);
  assertEquals(!!findEl(node, "button", { "data-action": "size", "data-value": "h" }), false);
  const separate = findTrace(map, { type: "inline", x: 20, y: 0 });
  const separateNode = buildQuickInspectorNode([box, separate]);
  assertEquals(!!findEl(separateNode, "button", { "data-action": "size", "data-value": "w" }), true);
  assertEquals(!!findEl(separateNode, "button", { "data-action": "align", "data-value": "right" }), false);
  assertEquals(!!findEl(separateNode, "button", { "data-action": "trim", "data-value": "right" }), false);
  assertEquals(!!findEl(separateNode, "button", { "data-action": "align", "data-value": "top" }), true);
});

test("quick inspector: one shared column allows move and extend but not trim", () => {
  const map = traceMap(`\
┌───┐
│   │
└───┘

    ┌───┐
    │   │
    └───┘`);
  const node = buildQuickInspectorNode(map.traces.filter((trace) => trace.type === "box"));
  assertEquals(!!findEl(node, "button", { "data-action": "align", "data-value": "left" }), true);
  assertEquals(!!findEl(node, "button", { "data-action": "extend", "data-value": "left" }), true);
  assertEquals(!!findEl(node, "button", { "data-action": "trim", "data-value": "left" }), false);
});

test("quick inspector: move and resize controls highlight matched edges", () => {
  const map = traceMap(`\
┌───┐
│   │
└───┘

┌───┐
│   │
└───┘`);
  const boxes = map.traces.filter((trace) => trace.type === "box");
  const node = buildQuickInspectorNode(boxes);
  for (const [action, value, state] of [
    ["align", "left", "qi-btn active"],
    ["align-inward", "left", "qi-btn active"],
    ["extend", "left", "qi-btn active"],
    ["trim", "left", "qi-btn active"],
    ["size", "w", "qi-btn active"],
    ["size", "h", "qi-btn active"],
  ]) {
    const button = findEl(node, "button", { "data-action": action, "data-value": value })!;
    assertEquals(attrs(button).class, state);
  }
  assertEquals(!!findEl(node, "button", { "data-action": "align", "data-value": "top" }), false);
});

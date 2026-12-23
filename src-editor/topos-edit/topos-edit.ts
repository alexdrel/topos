import { readFileSync } from "node:fs";
import { start } from "node:repl";
import { runInThisContext } from "node:vm";
import { formatInspection } from "../../package-topos/inspect.ts";
import { renderToSVG } from "../../src/enamel/svg.ts";
import * as geo from "../../src/geo.ts";
import { projectTracesToGrid } from "../../src/ink/ink.ts";
import { type Entity, matches } from "../../src/legend/annotate.ts";
import { parseLegendBlock } from "../../src/legend/parse.ts";
import { parseTopos, type Topos } from "../../src/topos.ts";
import { traceMap } from "../../src/trace/trace-map.ts";
import type { TraceBox, TraceKind, TraceMap } from "../../src/trace/types.ts";
import { ToposDocument } from "../model/document.ts";
import * as mutate from "../model/mutate.ts";
import { traceHit } from "../slate/grid.ts";

function help() {
  console.log(`topos-edit [diagram.topos] [script.js]

Open a JavaScript REPL with the diagram loaded. Omit the diagram to start empty.
For batch edits, pass a script file or pipe JavaScript through stdin. Run only trusted code.

  inspect(map)             List editable traces.
  project(map)             Return map text.
  inspect(parse(map))      Inspect the resolved diagram with its current Legend.
  renderToSVG(parse(map))  Return SVG as a string.

Guide
  Topos Edit CLI Guide.md`);
}

function inspect(value: Topos | Entity | Entity[] | TraceMap | TraceBox | TraceBox[]): void {
  process.stdout.write(formatInspection(value));
}

function query(diagram: Topos, selector: string): Entity[] {
  const selectors = parseLegendBlock(selector).flatMap((rule) => rule.selectors);
  return [diagram.root, ...diagram.nodes, ...diagram.edges].filter((entity) => selectors.some((sel) => matches(entity, sel)));
}

function intersects(trace: TraceBox, rect: geo.Rect) {
  if (trace.type === "line") return trace.path?.some((point) => geo.contains(rect, point));
  return geo.rectsOverlap(trace, rect);
}

function at(map: TraceMap, x: number, y: number, type?: TraceKind) {
  return map.traces.filter((t) => (!type || t.type === type) && traceHit(t, { x, y }));
}

function within(map: TraceMap, rect: geo.Rect, type?: TraceKind) {
  return map.traces.filter((t) => (!type || t.type === type) && geo.contains(rect, t));
}

function intersect(map: TraceMap, rect: geo.Rect, type?: TraceKind) {
  return map.traces.filter((t) => (!type || t.type === type) && intersects(t, rect));
}

function project(map: TraceMap) {
  return projectTracesToGrid(map).text;
}

export function editingContext(source: string) {
  const document = new ToposDocument(source);
  const map: TraceMap = traceMap(document.mapSource);
  const legend = document.legendSource;

  function parse(map: TraceMap, legend?: string): Topos {
    document.setMapProjection(projectTracesToGrid(map));
    if (legend !== undefined) document.setLegendSource(legend ? { text: legend, lines: legend.split(/\r?\n/) } : null);
    return parseTopos(document.source);
  }

  return { source, legend, map, geo, mutate, at, within, intersect, project, traceMap, parse, query, inspect, renderToSVG, help };
}

function main() {
  const [, , input, script] = process.argv;
  if (input === "--help" || input === "-h") return help();

  const bindings = editingContext(input ? readFileSync(input, "utf8") : "");
  if (process.stdin.isTTY && !script) {
    const repl = start({ prompt: "topos-edit> ", ignoreUndefined: true });
    Object.assign(repl.context, bindings);
    repl.on("reset", (context) => Object.assign(context, bindings));
  } else {
    Object.assign(globalThis, bindings);
    runInThisContext(readFileSync(script ?? 0, "utf8"), { filename: script ?? "<stdin>" });
  }
}

if (import.meta.main ?? true) main();

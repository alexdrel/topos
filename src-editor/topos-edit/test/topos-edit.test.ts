import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { inspectAnnotated, inspectEntities } from "../../../package-topos/inspect.ts";
import { parseTopos } from "../../../src/topos.ts";
import { editingContext } from "../topos-edit.ts";

test("project only the edited map and query it independently of the original document", () => {
  const source = `\
:map theme=dark
Client ───────▶ API

:legend
API: blue
`.replaceAll("\n", "\r\n");
  const { map, at, mutate, project, query, parse, legend } = editingContext(source);
  assert.equal(legend, ":legend\nAPI: blue\n");
  const original = parse(map, legend);
  const [line] = at(map, 9, 0, "line");
  mutate.createLabel(map, line, "TLS");
  const result = project(map);
  assert.equal(result, "Client ──TLS──▶ API");
  assert.equal(project(map), result);
  assert.equal(parse(map).parameters.theme, "dark");
  assert.equal(query(parse(map, "API: #temporary"), "#temporary").length, 1);
  assert.equal(query(parse(map, undefined), "#temporary").length, 1);
  assert.equal(query(parse(map, legend), "#temporary").length, 0);
  assert.equal(query(parse(map), "Client -> API")[0].label, "TLS");
  assert.equal(query(original, "TLS").length, 0);
});

test("projection preserves coincident editable boxes and working coordinates", () => {
  const { map, mutate, project, at, within, intersect, traceMap } = editingContext("");
  const rect = { x: -1, y: 0, w: 5, h: 3 };
  const a = mutate.createBox(map, rect);
  const b = mutate.createBox(map, rect);
  const fresh = traceMap(project(map));
  assert.equal(at(fresh, 0, 0, "box").length, 1);
  assert.equal(project(map).trimEnd(), `\
┌───┐
│   │
└───┘`);
  assert.deepEqual(at(map, -1, 0), [a, b]);
  assert.deepEqual(within(map, rect, "box"), [a, b]);
  assert.deepEqual(intersect(map, { x: 0, y: 1, w: 1, h: 1 }, "box"), [a, b]);
  assert.deepEqual(at(map, 0, 1, "box"), []);
  mutate.moveTraces(map, [b], 7, 0);
  assert.equal(project(map).trimEnd(), `\
┌───┐  ┌───┐
│   │  │   │
└───┘  └───┘`);
});

test("intersection follows a routed line rather than its bounds", () => {
  const { map, mutate, intersect } = editingContext("");
  const line = mutate.createLine(map, [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }]);
  assert.deepEqual(intersect(map, { x: 1, y: 1, w: 1, h: 1 }, "line"), []);
  assert.deepEqual(intersect(map, { x: 4, y: 1, w: 1, h: 1 }, "line"), [line]);
});

test("parse and render the working geometry with an explicit Legend", () => {
  const { map, legend, mutate, parse, renderToSVG, query } = editingContext(`\
Client ───────▶ API
:legend ink=#b8521b
API: #service
`);
  mutate.createLabel(map, map.traces.find(t => t.type === "line")!, "TLS");
  const diagram = parse(map, legend);
  assert.equal(query(diagram, "#service").length, 1);
  assert.equal(query(parse(map), "#service").length, 1);
  assert.equal(query(parse(map, ""), "#service").length, 0);
  assert.equal(query(parse(map), "#service").length, 0);
  const expected = parseTopos(`\
Client ──TLS──▶ API
:legend ink=#b8521b
API: #service
`);
  assert.equal(renderToSVG(diagram), renderToSVG(expected));
});

test("selected entities have the same inspection fields and references as the diagram", () => {
  const { map, parse, query } = editingContext(`\
Client ──TLS──▶ API`);
  const diagram = parse(map);
  const { root } = JSON.parse(inspectAnnotated(diagram));
  const edges = query(diagram, "Client -> API");
  assert.equal(edges.length, 1);
  assert.deepEqual(JSON.parse(inspectEntities(edges)), root.edges);
  assert.deepEqual(JSON.parse(inspectEntities(query(diagram, "Client")[0])), root.children[0]);
  assert.equal(inspectEntities([]), "[]\n");
});

test("inspection of a parsed map prints resolved entities and endpoints", () => {
  const result = spawnSync(process.execPath, ["--import", "@oxc-node/core/register", "src-editor/topos-edit/topos-edit.ts"], {
    input: 'inspect(parse(traceMap("Client ───────▶ API")))',
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  const { root } = JSON.parse(result.stdout);
  assert.deepEqual(root.children.map((node: { label: string }) => node.label), ["Client", "API"]);
  assert.equal(root.edges[0].source.label, "Client");
  assert.equal(root.edges[0].target.label, "API");
});

test("trace inspection indexes hits and compresses long lines to vertices", () => {
  const result = spawnSync(process.execPath, ["--import", "@oxc-node/core/register", "src-editor/topos-edit/topos-edit.ts"], {
    input: `mutate.createLine(map, [{x:0,y:0}, {x:50,y:0}, {x:50,y:10}])
mutate.createLabel(map, map.traces.find(t => t.type === "line"), "TLS")
inspect(at(map, 10, 0))
inspect(traceMap("Hello"))
inspect(at(traceMap("──TLS────HTTP──▶"), 2, 0))`,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, `\
[0] line (0 0) (50 0) (50 10) ends=["", ""] labels=[(24 0) "TLS"]
[0] text (0 0) 5x1 "Hello"
[0] line (0 0) (15 0) ends=["", "▶"] labels=[(2 0) "TLS", (9 0) "HTTP"]
[1] label (2 0) 3x1 "TLS"
`);
});

test("batch scripts print only explicit output and fail on errors", () => {
  const args = ["--import", "@oxc-node/core/register", "src-editor/topos-edit/topos-edit.ts"];
  const result = spawnSync(process.execPath, args, { input: '42; process.stdout.write("ok")', encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "ok");
  const failure = spawnSync(process.execPath, args, { input: 'throw new Error("failed edit")', encoding: "utf8" });
  assert.equal(failure.status, 1);
  assert.match(failure.stderr, /failed edit/);
});

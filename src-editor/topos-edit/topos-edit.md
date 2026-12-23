# Topos Edit CLI Guide

Run `topos-edit diagram.topos` for a JavaScript REPL. For batch edits, run `topos-edit diagram.topos edit.js` or pipe JavaScript into `topos-edit diagram.topos`. Omit the diagram to start empty. Run only trusted JavaScript.

If the command is missing from `PATH`, use the executable directory from **Topos: Copy Coding Agent Instructions**. The launcher is named `topos-edit.cmd` on Windows.

## Find a line and label it

`map` holds the editable traces. `source` and `legend` hold the initial document and its Legend section. This example uses `examples/topos.topos` from the Topos repository. For your own diagram, start with `inspect(map)` to find a line and its coordinates.

```js
const hits = at(map, 55, 20, "line")
inspect(hits)
```

Two lines cross there. The horizontal one runs from Trace to Model. Pick it by its index in the result.

```js
mutate.createLabel(map, hits[1], "geometry")
console.log(project(map))
const diagram = parse(map)
inspect(query(diagram, "Trace -> Model"))
const svg = renderToSVG(diagram)
process.getBuiltinModule("node:fs").writeFileSync("architecture.svg", svg)
```

`project(map)` returns map text only. `parse(map)` resolves a fresh diagram with the current document headers and Legend. Pass new Legend text as a second argument to replace the current Legend, `""` to clear it, or the initial `legend` to restore it.

`traceMap(project(map))` gives you independent editable geometry. Keep the original map while experimenting. Two coincident boxes may become one after projection, and negative coordinates may shift.

To save a complete `.topos` file, replace the map section in the original document and retain its headers and Legend. `project(map)` supplies the replacement map text.

```ts
parse(map: TraceMap, legend?: string): Topos
traceMap(text: string): TraceMap
```

```ts-decl src/enamel/svg.ts
renderToSVG
```

```ts-decl src/enamel/render-params.ts
RenderOptions
```

## Find geometry

Coordinates start at zero in the map. `at` tests a single cell and hits boxes at their borders. `within` requires full containment. `intersect` matches overlapping trace rectangles, including box interiors. For lines, it checks whether the path enters the query rectangle. All three return live references. Use `inspect(map)` for an overview.

These functions are already in scope. Use `query` with a Legend selector to find resolved nodes and edges. Their coordinates refer to the projected map. If projection shifted the origin to fit negative coordinates, use `inspect(map)` to check the original trace positions before selecting.

```ts-decl src-editor/topos-edit/topos-edit.ts
!editingContext
```

## Geometry

Call geometry helpers through `geo`. For example, `geo.boundingRect(map.traces)` gives the combined bounds and `geo.simplifyPath(line.path)` gives the turning points of a line.

Use `geo.compareByArea` to sort smallest first. Given an interior text trace, the smallest overlapping box is usually the one you want. Check that it exists and fully contains the text if boxes overlap. Use `geo.naturalOrder` for top-to-bottom, then left-to-right ordering.

```js
const [box] = intersect(map, textTrace, "box").sort(geo.compareByArea)
```

Use `geo.contains` to check full containment and `geo.rectsOverlap` to check shared area. Rectangles that only touch at an edge do not overlap. Use `geo.rectFromPoints` to build a query rectangle, `geo.insetRect` to trim its margins, and `geo.midpoint` to find its center. For box resizing, `geo.resizeOffsets` computes the side offsets between two rectangles.

```ts-decl src/geo.ts
Point
Loc
Rect
ResizeOffsets
Dir
Direction
boundingRect
simplifyPath
compareByArea
naturalOrder
contains
rectsOverlap
rectFromPoints
insetRect
midpoint
resizeOffsets
```

## Traces

`moveTraces` follows the attachments already recorded on the working traces. Moving a box, line, or hub carries its attached labels (listed in `rawLabels`). A line also carries its endpoints. Ordinary text inside a box is a separate trace. Include it explicitly if it should move with the box, even if semantic inspection displays it as the box's label. When moving a selection, omit attachments whose owner is also selected so they move only once.

Moving traces keeps their current label associations. If an edit deliberately changes what a label belongs to, call `mutate.reconcileLabels(map)` after arranging the geometry. It can detach labels that no longer fit their owner and attach nearby text that now qualifies. `parse(map)` resolves the projected diagram for inspection and leaves the working trace associations as they were.

```ts-decl src/trace/types.ts
TraceKind
TraceBox
TraceMap
```

```ts-decl src/stacked-box.ts
Stack
```

```ts-decl src/style.ts
Pen*
```

## Mutations

Call these functions through `mutate`. Pass the map that owns the traces. Mutations update geometry in place.

### Boxes

Use `reshapeBoxTrace` for a target rectangle, `resizeBoxTrace` for side offsets, and `resizeBoxTraces` to resize several boxes or grid cells together.

```js
const drawing = traceMap("")
const service = mutate.createBox(drawing, { x: 0, y: 0, w: 16, h: 4 })
mutate.createLabel(drawing, service, "API")
console.log(project(drawing))
```

```ts-decl src-editor/model/mutate/box.ts
```

### Lines and endpoints

Supply the start, bends, and end to `mutate.createLine`. Set the arrowhead on the returned line's target.

```js
const route = traceMap("")
const line = mutate.createLine(route, [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 3 }])
mutate.setTerminusGlyph(route, line.target, "▼")
```

```ts-decl src-editor/model/mutate/line.ts
!reconcileTermini
```

Use `mutate.OPEN_TERMINUS_GLYPH` for an endpoint that should stop at another stroke.

### Attached labels

`createLabel` takes the owner. `setLabel` takes the label trace itself.

```ts-decl src-editor/model/mutate/label.ts
createLabel
setLabel
reconcileLabels
```

### Text, hubs, movement and styling

```ts-decl src-editor/model/mutate/trace.ts
!deleteDraftTrace
```

### Inline boxes

```ts-decl src-editor/model/mutate/inline.ts
```

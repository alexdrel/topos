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

```ts
/** Topos Diagram → SVG string. */
function renderToSVG(diagram: Topos, options?: RenderOptions): string;
```

```ts
interface RenderOptions {
    /** External parameters supplied by this renderer consumer. */
    parameters: StringParameters;
    /** Whether external parameters replace corresponding diagram parameters. */
    override: boolean;
    /** Force transparent/opaque output; omit to use the merged background. */
    transparent?: boolean;
    /** Include the XML declaration required by standalone SVG documents. */
    xmlDeclaration?: boolean;
}
```

## Find geometry

Coordinates start at zero in the map. `at` tests a single cell and hits boxes at their borders. `within` requires full containment. `intersect` matches overlapping trace rectangles, including box interiors. For lines, it checks whether the path enters the query rectangle. All three return live references. Use `inspect(map)` for an overview.

These functions are already in scope. Use `query` with a Legend selector to find resolved nodes and edges. Their coordinates refer to the projected map. If projection shifted the origin to fit negative coordinates, use `inspect(map)` to check the original trace positions before selecting.

```ts
function help(): void;
function inspect(value: Topos | Entity | Entity[] | TraceMap | TraceBox | TraceBox[]): void;
function query(diagram: Topos, selector: string): Entity[];
function at(map: TraceMap, x: number, y: number, type?: TraceKind): TraceBox[];
function within(map: TraceMap, rect: geo.Rect, type?: TraceKind): TraceBox[];
function intersect(map: TraceMap, rect: geo.Rect, type?: TraceKind): TraceBox[];
function project(map: TraceMap): string;
```

## Geometry

Call geometry helpers through `geo`. For example, `geo.boundingRect(map.traces)` gives the combined bounds and `geo.simplifyPath(line.path)` gives the turning points of a line.

Use `geo.compareByArea` to sort smallest first. Given an interior text trace, the smallest overlapping box is usually the one you want. Check that it exists and fully contains the text if boxes overlap. Use `geo.naturalOrder` for top-to-bottom, then left-to-right ordering.

```js
const [box] = intersect(map, textTrace, "box").sort(geo.compareByArea)
```

Use `geo.contains` to check full containment and `geo.rectsOverlap` to check shared area. Rectangles that only touch at an edge do not overlap. Use `geo.rectFromPoints` to build a query rectangle, `geo.insetRect` to trim its margins, and `geo.midpoint` to find its center. For box resizing, `geo.resizeOffsets` computes the side offsets between two rectangles.

```ts
interface Point {
    x: number;
    y: number;
}
interface Rect extends Point {
    w: number;
    h: number;
}
/** Sort points top to bottom, then left to right. */
const naturalOrder: (a: Point, b: Point) => number;
/** Sort rectangles from smallest to largest area. */
const compareByArea: (a: Rect, b: Rect) => number;
/** Return the geometric center, which may fall between cells. */
const midpoint: (r: Rect) => Point;
/**
 * Returns true if `inner` point/rect is fully contained within `outer` rect.
 * For points, `inclusive` controls whether the right/bottom boundary is included (defaults to false for grid consistency).
 */
function contains(outer: Rect, inner: Point | Rect, inclusive?: boolean): boolean;
/** True when the rectangles share positive area. */
function rectsOverlap(a: Rect, b: Rect): boolean;
type Loc = Point;
enum Dir {
    None = 0,
    N = 1,
    E = 2,
    S = 4,
    W = 8,
    Text = 16,
    TL = 9,// Top-Left
    TR = 3,// Top-Right
    BL = 12,// Bottom-Left
    BR = 6,// Bottom-Right
    Horizontal = 10,
    Vertical = 5,
    All = 15
}
type Direction = Dir.N | Dir.E | Dir.S | Dir.W | Dir.None;
/** Reduce a cell path to its endpoints and turning points. */
function simplifyPath(path: Loc[]): Loc[];
/** Bounding rect of a set of rects. Returns null if empty. */
function boundingRect(rects: Iterable<Rect>): Rect | null;
/** Construct a bounding Rect from two corner points (inclusive of both) */
function rectFromPoints(p1: Point, p2: Point): Rect;
/** Inset a rect by margin on all sides (shrink). */
function insetRect(r: Rect, margin: number): Rect;
interface ResizeOffsets {
    top?: number;
    left?: number;
    bottom?: number;
    right?: number;
}
/** Compute the side offsets that transform one rectangle into another. */
function resizeOffsets(from: Rect, to: Rect): ResizeOffsets;
```

## Traces

`moveTraces` follows the attachments already recorded on the working traces. Moving a box, line, or hub carries its attached labels (listed in `rawLabels`). A line also carries its endpoints. Ordinary text inside a box is a separate trace. Include it explicitly if it should move with the box, even if semantic inspection displays it as the box's label. When moving a selection, omit attachments whose owner is also selected so they move only once.

Moving traces keeps their current label associations. If an edit deliberately changes what a label belongs to, call `mutate.reconcileLabels(map)` after arranging the geometry. It can detach labels that no longer fit their owner and attach nearby text that now qualifies. `parse(map)` resolves the projected diagram for inspection and leaves the working trace associations as they were.

```ts
type TraceKind = "box" | "grid-cell" | "line" | "text" | "label" | "hub" | "inline" | "terminus";
interface TraceBox extends Rect {
    type: TraceKind;
    path?: Loc[];
    text?: string;
    dir?: Direction;
    recoilDir?: Direction;
    source?: TraceBox;
    target?: TraceBox;
    stack?: Stack;
    parent?: TraceBox;
    rawLabels?: TraceBox[];
    bracket?: string;
    header?: number;
    style?: PenStyle;
}
interface TraceMap {
    grid: TextGrid;
    traces: TraceBox[];
}
```

```ts
type Stack = {
    layers: number;
    dx: number;
    dy: number;
};
```

```ts
/** Pen family: ASCII art (+--+) vs Unicode box-drawing (┌──┐) */
type PenFamily = "ascii" | "unicode";
/** Pen weight / dash pattern:
 *  single  ─  standard thin line
 *  bold    ━  heavy line (┏━┓)
 *  double  ═  double line (╔═╗)
 *  dashed  ┄  dashed line
 *  dotted  ┈  dotted line
 */
type PenWeight = "single" | "bold" | "double" | "dashed" | "dotted";
/** Corner shape: sharp (┌) or rounded (╭) */
type PenCorner = "sharp" | "rounded";
/**
 * Composable pen style — used by both nodes (border) and edges (line).
 * Extensible base: Annotate layer can add color, fill, opacity etc.
 * `undefined` means no visible border/stroke (notes, root, hubs).
 */
interface PenStyle {
    family: PenFamily;
    weight: PenWeight;
    corner: PenCorner;
}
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

```ts
/** Create an empty bordered box. Both dimensions include the border and must be at least two cells. */
function createBox(traceMap: TraceMap, rect: Rect): TraceBox;
/** Set or clear a box’s stack. By default the front face stays in place. Pass preserveOrigin to keep the outer bounds’ origin instead. */
function setBoxStack(_traceMap: TraceMap, trace: TraceBox, stack?: Stack, preserveOrigin?: boolean): boolean;
/** Move the specified sides by cell offsets. Shared grid boundaries resize together. */
function resizeBoxTrace(traceMap: TraceMap, trace: TraceBox, delta: ResizeOffsets): boolean;
/** Apply side offsets to boxes or grid cells, propagating changes across shared boundaries. */
function resizeBoxTraces(traceMap: TraceMap, traces: TraceBox[], delta: ResizeOffsets): boolean;
/** Resize a box or grid cell to a target rectangle. Returns false if the resize would leave a box or cell smaller than 2×2. */
function reshapeBoxTrace(traceMap: TraceMap, trace: TraceBox, rect: Rect): boolean;
```

### Lines and endpoints

Supply the start, bends, and end to `mutate.createLine`. Set the arrowhead on the returned line's target.

```js
const route = traceMap("")
const line = mutate.createLine(route, [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 3 }])
mutate.setTerminusGlyph(route, line.target, "▼")
```

```ts
const OPEN_TERMINUS_GLYPH = "\u2205";
/** Create a line from at least two distinct vertices. Include the bends and set arrowheads separately on the returned line’s termini. */
function createLine(traceMap: TraceMap, vertices: Loc[]): TraceBox;
/** Move a vertex by its index in geo.simplifyPath(trace.path), counting both endpoints. */
function moveLinePoint(_traceMap: TraceMap, trace: TraceBox, pointIndex: number, loc: Loc, bendThreshold?: number): void;
/**
 * Move a terminus to an exact location. A numeric threshold is reserved for
 * interactive dragging: smaller off-axis movement stays on the current axis.
 */
function setTerminusLocation(traceMap: TraceMap, terminus: TraceBox, loc: Loc, bendThreshold?: number): void;
/** Set an arrowhead and orient it to the line. Use an empty string to clear it or OPEN_TERMINUS_GLYPH for an open end. */
function setTerminusGlyph(_traceMap: TraceMap, terminus: TraceBox, glyph: string): void;
/** Swap the line’s source and target while keeping its route. */
function reverseLineTrace(traceMap: TraceMap, trace: TraceBox): void;
```

Use `mutate.OPEN_TERMINUS_GLYPH` for an endpoint that should stop at another stroke.

### Attached labels

`createLabel` takes the owner. `setLabel` takes the label trace itself.

```ts
/** Recheck label ownership from current geometry, attaching eligible text and detaching displaced labels. */
function reconcileLabels(traceMap: TraceMap): void;
/** Attach a nonblank, single-line label to a box, line, or hub and return the label trace. */
function createLabel(traceMap: TraceMap, parent: TraceBox, text: string): TraceBox;
/** Replace the text on an attached label trace. The replacement must be nonblank and single-line. */
function setLabel(_traceMap: TraceMap, label: TraceBox, text: string): void;
```

### Text, hubs, movement and styling

```ts
/** Add nonblank text at a grid location. Bracketed text can create an inline box. */
function createText(traceMap: TraceMap, loc: Loc, text: string): TraceBox;
/** Place a single-cell hub using a hub glyph such as ◆. */
function createHub(traceMap: TraceMap, loc: Loc, glyph: string): TraceBox;
/** Remove a trace and its owned attachments. On a line terminus, clear the glyph and keep the endpoint. */
function deleteTrace(traceMap: TraceMap, trace: TraceBox): void;
/** Replace the contents of a text or inline trace. The new text can change its classification and bounds. */
function setText(_traceMap: TraceMap, trace: TraceBox, text: string): void;
/** Translate traces by cell offsets. Owners carry their attachments, so omit attachments whose owner is also in the selection. */
function moveTraces(traceMap: TraceMap, selection: TraceBox[], dx: number, dy: number): void;
/** Merge pen attributes into a box, grid cell, or line. Omitted attributes retain their current values. */
function setTraceStyle(_traceMap: TraceMap, trace: TraceBox, style: Partial<PenStyle>): void;
/** Replace a hub’s marker with another hub glyph. */
function setHubTraceGlyph(_traceMap: TraceMap, trace: TraceBox, glyph: string): void;
```

### Inline boxes

```ts
/** Convert nonempty single-row text to a square-bracket inline box, or unwrap an inline box and trim its padding. */
function toggleInlineNote(_traceMap: TraceMap, trace: TraceBox): boolean;
/** Cycle an inline box through [], (), <>, and {} while keeping its contents. */
function cycleInlineBracket(_traceMap: TraceMap, trace: TraceBox): boolean;
/** Move the left and right edges by cell offsets. Vertical offsets are ignored. */
function resizeInlineTrace(traceMap: TraceMap, trace: TraceBox, delta: ResizeOffsets): boolean;
/** Set an inline box’s position and width from a target rectangle with h: 1. Width includes both brackets. Centers the trimmed text with space padding and returns false without editing if the text will not fit. */
function reshapeInlineTrace(_traceMap: TraceMap, trace: TraceBox, rect: Rect): boolean;
```

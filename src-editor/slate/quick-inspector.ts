import type { Slate } from "./slate.ts";
import { Dir, getDirection, Loc, opposite } from "../../src/geo.ts";
import { getArrowOptions, getHubGlyphs, spec } from "../../src/grammar.ts";
import { htmlEl, mount } from "./dom.ts";
import type { XmlEl } from "../../src/jsonml/jsonml.ts";
import { detectSelectionStyles, getValState } from "./style.ts";
import type { TraceBox } from "../../src/trace/types.ts";
import { PenStyle } from "../../src/style.ts";
import { clsx } from "../../src/clsx.ts";
import { positionPopup } from "./popup.ts";
import { OPEN_TERMINUS_GLYPH } from "../model/mutate.ts";
import { alignableTraces, alignedPosition, alignmentFrame, resizableTraces, type SelectionAlignment, type SelectionEdge } from "../model/selection.ts";

function axisExtents(traces: TraceBox[], dimension: "w" | "h") {
  const axis = dimension === "w" ? "x" : "y";
  let firstStart = Infinity, lastStart = -Infinity, firstEnd = Infinity, lastEnd = -Infinity;
  for (const trace of traces) {
    const start = trace[axis];
    const end = start + trace[dimension];
    firstStart = Math.min(firstStart, start);
    lastStart = Math.max(lastStart, start);
    firstEnd = Math.min(firstEnd, end);
    lastEnd = Math.max(lastEnd, end);
  }
  return { overlap: firstEnd - lastStart, sameStart: firstStart === lastStart, sameEnd: firstEnd === lastEnd };
}

export function hasQuickInspectorContinuity(previous: TraceBox[], next: TraceBox[]): boolean {
  return next.some((trace) =>
    previous.some((candidate) =>
      trace === candidate ||
      trace.parent === candidate ||
      candidate.parent === trace ||
      (trace.parent !== undefined && trace.parent === candidate.parent)
    )
  );
}

function terminusDirection(terminus: TraceBox): Dir {
  const direction = terminus.recoilDir ?? terminus.dir;
  if (direction !== undefined && direction !== Dir.None) return opposite(direction);
  const { parent } = terminus;
  const path = parent?.path;
  if (!path || path.length < 2) return Dir.None;
  return parent.source === terminus ? getDirection(path[0], path[1]) : getDirection(path.at(-1)!, path.at(-2)!);
}

export function buildQuickInspectorNode(selection: TraceBox[]): XmlEl {
  const styles = detectSelectionStyles(selection);
  const styleable = selection.filter((trace) => trace.style !== undefined);
  const hubs = selection.filter((trace) => trace.type === "hub");
  const termini = selection.filter((trace) => trace.type === "terminus");

  const groups: XmlEl[] = [];

  if (styleable.length > 0) {
    const isUnanimousAscii = styles.family.size === 1 && styles.family.has("ascii");

    const styleBtn = <K extends keyof PenStyle>(prop: K, val: PenStyle[K], title: string, symbol: string, extraDisabled = false) =>
      htmlEl("button", {
        type: "button",
        class: clsx("qi-btn", getValState(styles[prop], val)),
        disabled: extraDisabled,
        title,
        "data-action": "style",
        "data-prop": prop,
        "data-value": val,
      }, symbol);

    groups.push(
      htmlEl("div", { class: "qi-group" }, styleBtn("family", "ascii", "ASCII style (+)", "+"), styleBtn("family", "unicode", "Unicode style (┼)", "┼")),
      htmlEl(
        "div",
        { class: "qi-group" },
        styleBtn("corner", "sharp", "Sharp Corners (┌)", "┌", isUnanimousAscii),
        styleBtn("corner", "rounded", "Rounded Corners (╭)", "╭", isUnanimousAscii),
      ),
      htmlEl(
        "div",
        { class: "qi-group" },
        styleBtn("weight", "single", "Thin", "─"),
        styleBtn("weight", "bold", "Bold", "━", isUnanimousAscii),
        styleBtn("weight", "double", "Double", "═"),
        styleBtn("weight", "dashed", "Dashed", "┄", isUnanimousAscii),
        styleBtn("weight", "dotted", "Dotted", "┈", isUnanimousAscii),
      ),
    );
  } else if (hubs.length > 0) {
    const hubTexts = new Set(hubs.map((trace) => trace.text ?? ""));
    const buttons = getHubGlyphs().map((glyph) =>
      htmlEl("button", {
        type: "button",
        class: clsx("qi-btn", getValState(hubTexts, glyph)),
        title: `Pick ${glyph}`,
        "data-action": "hub",
        "data-glyph": glyph,
      }, glyph)
    );
    groups.push(htmlEl("div", { class: "qi-group" }, ...buttons));
  } else if (termini.length > 0) {
    const dir = terminusDirection(termini[0]);
    const termMarkers = new Set(termini.map((trace) => trace.text === undefined ? OPEN_TERMINUS_GLYPH : spec(trace.text).marker));
    const arrows = ["", ...getArrowOptions(dir), OPEN_TERMINUS_GLYPH];
    const buttons = arrows.map((arrow) =>
      htmlEl("button", {
        type: "button",
        class: clsx("qi-btn", getValState(termMarkers, arrow === OPEN_TERMINUS_GLYPH ? arrow : spec(arrow).marker)),
        title: arrow === OPEN_TERMINUS_GLYPH ? "No connection" : arrow ? `Pick ${arrow}` : "None",
        "data-action": "terminus",
        "data-glyph": arrow,
      }, arrow || "·")
    );
    groups.push(htmlEl("div", { class: "qi-group" }, ...buttons));
  }

  const alignable = alignableTraces(selection);
  let canArrange = false;
  const content = styleable.length > 0
    ? [htmlEl("div", { class: "slate-quick-title" }, "Style"), htmlEl("div", { class: "slate-quick-controls" }, ...groups)]
    : groups;
  if (alignable.length > 1) {
    const { bounds, items } = alignmentFrame(alignable);
    const button = (
      action: "align" | "align-inward" | "size" | "extend" | "trim",
      value: SelectionAlignment | "w" | "h",
      title: string,
      symbol: string,
      active: boolean,
    ) => htmlEl("button", { type: "button", class: clsx("qi-btn", active && "active"), title, "data-action": action, "data-value": value }, symbol);
    const group = (...buttons: XmlEl[]) => htmlEl("div", { class: "slate-arrange-buttons" }, ...buttons);
    const grid = (
      start: "left" | "top",
      center: "center" | "middle",
      end: "right" | "bottom",
      [towardStart, towardEnd, extendStart, extendEnd, centerGlyph, sizeGlyph]: readonly string[],
    ) => {
      const dimension = start === "left" ? "w" : "h";
      const axis = dimension === "w" ? "x" : "y";
      const resizable = resizableTraces(selection, dimension);
      const canResize = resizable.length > 1;
      const sameSize = resizable.every((trace) => trace[dimension] === resizable[0][dimension]);
      const sizeButton = button("size", dimension, dimension === "w" ? "Same width" : "Same height", sizeGlyph, sameSize);
      if (axisExtents(alignable, dimension).overlap <= 0) {
        return canResize ? htmlEl("div", { class: "slate-arrange-grid slate-arrange-size-only" }, sizeButton) : undefined;
      }
      const { overlap, sameStart, sameEnd } = axisExtents(resizable, dimension);
      const canTrim = overlap >= 2;
      const aligned = (alignment: SelectionAlignment) => items.every((trace) => trace[axis] === alignedPosition(bounds, trace, alignment));
      const startAligned = aligned(start);
      const endAligned = aligned(end);
      return htmlEl(
        "div",
        { class: "slate-arrange-grid" },
        htmlEl("span", { class: "slate-arrange-heading" }, start === "left" ? "Left" : "Top"),
        htmlEl("span", { class: "slate-arrange-heading" }, "Center"),
        htmlEl("span", { class: "slate-arrange-heading" }, end === "right" ? "Right" : "Bottom"),
        group(
          button("align", start, `Move to align ${start} edges outward`, towardStart, startAligned),
          button("align-inward", start, `Move to align ${start} edges inward`, towardEnd, startAligned),
        ),
        group(button("align", center, dimension === "w" ? "Center horizontally" : "Center vertically", centerGlyph, aligned(center))),
        group(
          button("align-inward", end, `Move to align ${end} edges inward`, towardStart, endAligned),
          button("align", end, `Move to align ${end} edges outward`, towardEnd, endAligned),
        ),
        ...(canResize
          ? [
            group(
              button("extend", start, `Extend ${start} edge`, extendStart, sameStart),
              ...(canTrim ? [button("trim", start, `Trim ${start} edge`, extendEnd, sameStart)] : []),
            ),
            group(sizeButton),
            group(
              ...(canTrim ? [button("trim", end, `Trim ${end} edge`, extendStart, sameEnd)] : []),
              button("extend", end, `Extend ${end} edge`, extendEnd, sameEnd),
            ),
          ]
          : []),
      );
    };
    const horizontal = grid("left", "center", "right", ["←", "→", "⇤", "⇥", "↔", "⇄"]);
    const vertical = grid("top", "middle", "bottom", ["↑", "↓", "⤒", "⤓", "↕", "⇅"]);
    canArrange = horizontal !== undefined || vertical !== undefined;
    if (horizontal) content.push(horizontal);
    if (vertical) content.push(vertical);
  }
  return htmlEl("div", { class: clsx("quick-inspector", (styleable.length > 0 || canArrange) && "slate-selection-inspector") }, ...content);
}

export class QuickInspector {
  private domEl: HTMLElement;

  constructor(
    private editor: Slate,
    public selection: TraceBox[],
    public pos: Loc,
    node: XmlEl,
  ) {
    this.domEl = mount(node) as HTMLElement;

    this.positionInspector(pos);

    // Stop mousedown from closing selection on grid
    this.domEl.addEventListener("mousedown", (e) => e.stopPropagation());
    // Keep Slate's canvas shortcuts from consuming native button activation.
    this.domEl.addEventListener("keydown", (e) => e.stopPropagation());

    this.bindClickHandlers();

    // Click outside handler
    document.addEventListener("click", this.handleDocumentClick);
  }

  private positionInspector(pos: Loc) {
    this.editor.surface.appendViewportElement(this.domEl);
    positionPopup(this.editor, this.domEl, pos, {
      placement: "above",
      gap: 12,
      flipBelow: true,
    });
  }

  private handleDocumentClick = (e: MouseEvent) => {
    // Keep visible on clicks inside the toolbar or inside the canvas/grid
    const isInsideInspector = this.domEl.contains(e.target as Node);
    const isInsideEditor = this.editor.containerEl.contains(e.target as Node);
    if (!isInsideInspector && !isInsideEditor) {
      this.editor.toggleQuickInspector();
    }
  };

  private bindClickHandlers() {
    this.domEl.querySelectorAll("[data-action]").forEach((el) => {
      const btn = el as HTMLButtonElement;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const { action, glyph, prop, value } = btn.dataset;
        if (action === "hub") {
          this.editor.model.applyHubGlyph(glyph!);
        } else if (action === "terminus") {
          this.editor.model.applyTerminusGlyph(glyph!);
        } else if (action === "style" && prop && value) {
          this.editor.model.applyStyle({ [prop as keyof PenStyle]: value });
        } else if (action === "align" && value) {
          this.editor.model.alignSelection(value as SelectionAlignment);
        } else if (action === "align-inward" && value) {
          this.editor.model.alignSelection(value as SelectionEdge, true);
        } else if (action === "size" && (value === "w" || value === "h")) {
          this.editor.model.matchSelectionSize(value);
        } else if ((action === "extend" || action === "trim") && value) {
          this.editor.model.resizeSelectionEdge(value as SelectionEdge, action);
        }
        this.editor.focus();
      });
    });
  }

  public dispose() {
    document.removeEventListener("click", this.handleDocumentClick);
    this.domEl.remove();
  }
}

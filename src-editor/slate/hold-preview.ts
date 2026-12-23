import type { Slate } from "./slate.ts";
import { CHAR_HEIGHT, CHAR_WIDTH } from "../../src/enamel/geometry.ts";
import { renderToSVG } from "../../src/enamel/svg.ts";
import { parseTopos, type StringParameters } from "../../src/topos.ts";

export function createHoldPreview(slate: Slate, parameters: StringParameters = { theme: "light" }) {
  const canvas = slate.containerEl;
  const preview = document.createElement("div");
  preview.className = "slate-hold-preview";
  preview.hidden = true;
  preview.setAttribute("aria-hidden", "true");
  slate.surface.hostEl.append(preview);
  const listeners = new AbortController();
  const { signal } = listeners;
  const themes = [
    parameters,
    ...["light", "dark"]
      .filter((theme) => theme !== parameters.theme)
      .map((theme) => ({ theme })),
  ];
  let themeIndex = 0;
  let heldBy: "enter" | number | undefined;
  let panPointer: number | undefined;
  let pointerX = 0;
  let pointerY = 0;

  function pan(svg: SVGSVGElement, x: number, y: number): void {
    svg.style.left = `${parseFloat(svg.style.left) + x}px`;
    svg.style.top = `${parseFloat(svg.style.top) + y}px`;
  }

  function zoomAt(svg: SVGSVGElement, factor: number, x: number, y: number): void {
    const zoom = Number(svg.style.scale || 1);
    const next = Math.min(4, Math.max(0.1, zoom * factor));
    const delta = 1 - next / zoom;
    const bounds = svg.getBoundingClientRect();
    pan(svg, (x - bounds.left) * delta, (y - bounds.top) * delta);
    svg.style.scale = String(next);
  }

  function fit(svg: SVGSVGElement, key: string): void {
    const view = svg.viewBox.baseVal;
    const width = Number.parseFloat(svg.getAttribute("width") ?? "") || view.width;
    const height = Number.parseFloat(svg.getAttribute("height") ?? "") || view.height;
    const frame = preview.getBoundingClientRect();
    const padding = 12;
    const fitWidth = Math.max(1, frame.width - 2 * padding) / width;
    const fitHeight = Math.max(1, frame.height - 2 * padding) / height;
    const atActualSize = Math.abs(svg.getBoundingClientRect().width - width) < 0.5;
    const scale = key === "1" ? fitWidth : key === "2" ? fitHeight : atActualSize ? Math.min(fitWidth, fitHeight) : 1;
    svg.style.width = `${width * scale}px`;
    svg.style.height = `${height * scale}px`;
    svg.style.scale = "";
    svg.style.left = `${Math.max(padding, (frame.width - width * scale) / 2)}px`;
    svg.style.top = `${Math.max(padding, (frame.height - height * scale) / 2)}px`;
  }

  function start(input: "enter" | number): void {
    heldBy = input;
    show();
  }

  function stop(): void {
    if (heldBy === undefined) return;
    const target = heldBy === "enter" ? preview : canvas;
    const pointer = panPointer;
    heldBy = undefined;
    panPointer = undefined;
    if (pointer !== undefined && target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
    preview.hidden = true;
    preview.replaceChildren();
  }

  function startPan(event: PointerEvent, target: HTMLElement): void {
    event.preventDefault();
    panPointer = event.pointerId;
    pointerX = event.clientX;
    pointerY = event.clientY;
    target.setPointerCapture(event.pointerId);
  }

  canvas.addEventListener("keydown", (event) => {
    const modified = event.ctrlKey || event.metaKey || event.altKey;
    if (heldBy !== undefined) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (modified) return;
      const svg = preview.querySelector("svg");
      const zoomIn = event.key === "+" || event.key === "=";
      if (event.key === "Escape") {
        stop();
      } else if (svg && (zoomIn || event.key === "-")) {
        const { left, top, width, height } = preview.getBoundingClientRect();
        zoomAt(svg, zoomIn ? 1.2 : 1 / 1.2, left + width / 2, top + height / 2);
      } else if (!event.repeat && !event.shiftKey && event.code === "KeyT") {
        themeIndex = (themeIndex + 1) % themes.length;
        show(svg?.style);
      } else if (svg && !event.repeat && !event.shiftKey && (event.key === "0" || event.key === "1" || event.key === "2")) {
        fit(svg, event.key);
      }
      return;
    }
    if (
      event.key !== "Enter" || event.target !== canvas || modified || event.shiftKey ||
      !slate.isCanvasIdle || slate.model.selection.length
    ) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) start("enter");
  }, { capture: true, signal });

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 1 || !slate.isCanvasIdle || heldBy !== undefined) return;
    canvas.focus({ preventScroll: true });
    startPan(event, canvas);
    start(event.pointerId);
  }, { signal });

  preview.addEventListener("pointerdown", (event) => {
    if (heldBy === "enter" && event.button === 0 && panPointer === undefined) startPan(event, preview);
  }, { signal });

  globalThis.addEventListener("pointermove", (event) => {
    if (event.pointerId !== panPointer) return;
    const svg = preview.querySelector("svg");
    if (svg) pan(svg, event.clientX - pointerX, event.clientY - pointerY);
    pointerX = event.clientX;
    pointerY = event.clientY;
  }, { signal });

  preview.addEventListener("wheel", (event) => {
    const svg = preview.querySelector("svg");
    if (!svg || event.deltaY === 0) return;
    event.preventDefault();
    zoomAt(svg, Math.exp(-event.deltaY * 0.002), event.clientX, event.clientY);
  }, { passive: false, signal });

  globalThis.addEventListener("keyup", (event) => {
    if (event.key === "Enter" && heldBy === "enter") stop();
  }, { capture: true, signal });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    globalThis.addEventListener(type, (event) => {
      if (event.pointerId === heldBy) stop();
      else if (event.pointerId === panPointer) panPointer = undefined;
    }, { signal });
  }
  globalThis.addEventListener("blur", stop, { signal });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  }, { signal });

  function show(previous?: CSSStyleDeclaration): void {
    preview.innerHTML = renderToSVG(parseTopos(slate.model.document.source), {
      parameters: themes[themeIndex],
      override: false,
      xmlDeclaration: false,
    });
    const svg = preview.querySelector("svg");
    if (!svg) return;

    preview.style.background = themeIndex === 0 ? "" : svg.style.getPropertyValue("--tp-paper");
    svg.style.transformOrigin = "top left";
    if (previous) {
      const { width, height, left, top, scale } = previous;
      Object.assign(svg.style, { width, height, left, top, scale });
      return;
    }

    const pane = slate.surface.scrollEl.getBoundingClientRect();
    const grid = slate.gridEl.getBoundingClientRect();
    const { charWidth, charHeight } = slate.metrics;
    const { offset } = slate.model.projection;
    const mapX = (pane.left - grid.left) / charWidth - offset.x;
    const mapY = (pane.top - grid.top) / charHeight - offset.y;
    const scale = Math.max(charWidth / CHAR_WIDTH, charHeight / CHAR_HEIGHT);
    const view = svg.viewBox.baseVal;
    preview.hidden = false;
    const frame = preview.getBoundingClientRect();
    svg.style.width = `${view.width * scale}px`;
    svg.style.height = `${view.height * scale}px`;
    svg.style.left = `${pane.left - frame.left + (view.x - mapX * CHAR_WIDTH) * scale}px`;
    svg.style.top = `${pane.top - frame.top + (view.y - mapY * CHAR_HEIGHT) * scale}px`;
  }

  return {
    cancel: stop,
    dispose(): void {
      listeners.abort();
      stop();
      preview.remove();
    },
  };
}

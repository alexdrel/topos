import type { Slate } from "./slate/slate.ts";
import { CHAR_HEIGHT, CHAR_WIDTH } from "../src/enamel/geometry.ts";

export function installHoldPreview(slate: Slate, preview: HTMLElement, render: (request: number) => void): (request: number, svg: string) => void {
  const canvas = slate.containerEl;
  let heldBy: "enter" | number | undefined;
  let pointerX = 0;
  let pointerY = 0;
  let request = 0;

  function pan(svg: SVGSVGElement, x: number, y: number): void {
    svg.style.left = `${parseFloat(svg.style.left) + x}px`;
    svg.style.top = `${parseFloat(svg.style.top) + y}px`;
  }

  function start(input: "enter" | number): void {
    heldBy = input;
    render(++request);
  }

  function stop(): void {
    heldBy = undefined;
    preview.hidden = true;
    preview.replaceChildren();
  }

  canvas.addEventListener("keydown", (event) => {
    if (
      event.key !== "Enter" || event.target !== canvas || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      !slate.isCanvasIdle || slate.model.selection.length
    ) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat && heldBy === undefined) start("enter");
  }, true);

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 1 || !slate.isCanvasIdle || heldBy !== undefined) return;
    event.preventDefault();
    pointerX = event.clientX;
    pointerY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
    start(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== heldBy) return;
    const svg = preview.querySelector("svg");
    if (svg) pan(svg, event.clientX - pointerX, event.clientY - pointerY);
    pointerX = event.clientX;
    pointerY = event.clientY;
  });

  preview.addEventListener("wheel", (event) => {
    const svg = preview.querySelector("svg");
    if (!svg || event.deltaY === 0) return;
    event.preventDefault();
    const zoom = Number(svg.style.scale || 1);
    const next = Math.min(4, Math.max(0.1, zoom * Math.exp(-event.deltaY * 0.002)));
    const delta = 1 - next / zoom;
    const bounds = svg.getBoundingClientRect();
    pan(svg, (event.clientX - bounds.left) * delta, (event.clientY - bounds.top) * delta);
    svg.style.scale = String(next);
  }, { passive: false });

  window.addEventListener("keyup", (event) => {
    if (event.key === "Enter" && heldBy === "enter") stop();
  }, true);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(type, (event) => {
      if (event.pointerId === heldBy) stop();
    });
  }
  window.addEventListener("blur", stop);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });

  return (id, markup) => {
    if (heldBy === undefined || id !== request) return;
    preview.innerHTML = markup;
    const svg = preview.querySelector("svg");
    if (!svg) return;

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
    svg.style.transformOrigin = "top left";
  };
}

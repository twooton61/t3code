import type { Editor } from "@tiptap/core";

import { createComposerCaretGlow, type CaretRect } from "./composerCaretGlow";

const DURATION_MS = 300;
const GLOW_PADDING = 24;
const FLAME_LENGTH_MULTIPLIER = 3;

function flameTip(from: CaretRect, to: CaretRect, editorBounds: HTMLElement) {
  const centerX = to.x + to.width / 2;
  const centerY = to.y + to.height / 2;
  const dx = from.x + from.width / 2 - centerX;
  const dy = from.y + from.height / 2 - centerY;
  const travel = Math.hypot(dx, dy);
  if (travel < 1) return;

  const directionX = dx / travel;
  const directionY = dy / travel;
  const limitX = dx < 0 ? centerX : editorBounds.clientWidth - centerX;
  const limitY = dy < 0 ? centerY : editorBounds.clientHeight - centerY;
  const length = Math.max(
    0,
    Math.min(
      (travel + GLOW_PADDING) * FLAME_LENGTH_MULTIPLIER,
      dx === 0 ? Infinity : limitX / Math.abs(directionX),
      dy === 0 ? Infinity : limitY / Math.abs(directionY),
    ),
  );
  return { x: centerX + directionX * length, y: centerY + directionY * length };
}

export function attachComposerCaretTrail(editor: Editor, canvas: HTMLCanvasElement): () => void {
  const { view } = editor;
  const { dom } = view;
  const parent = canvas.parentElement;
  if (!parent) return () => {};

  const root = dom.ownerDocument.documentElement;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const enabled = () =>
    root.dataset.themeId === "neon-dream" &&
    !reducedMotion.matches &&
    view.hasFocus() &&
    view.editable &&
    !view.composing &&
    view.state.selection.empty;

  const readCaret = (): CaretRect | undefined => {
    const rect = view.coordsAtPos(view.state.selection.head);
    const height = rect.bottom - rect.top;
    const viewport = dom.getBoundingClientRect();
    if (height < 1 || rect.bottom <= viewport.top || rect.top >= viewport.bottom) return;
    const box = parent.getBoundingClientRect();
    return {
      x: rect.left - box.left,
      y: rect.top - box.top,
      width: height * 0.46,
      height,
    };
  };

  let renderer: ReturnType<typeof createComposerCaretGlow> | undefined;
  let previous: CaretRect | undefined;
  let motion: { tip: Pick<CaretRect, "x" | "y">; caret: CaretRect; startedAt: number } | undefined;
  let needsMeasurement = false;
  let frame = 0;

  const hide = () => {
    motion = undefined;
    canvas.style.visibility = "";
  };
  const clear = () => {
    window.cancelAnimationFrame(frame);
    frame = 0;
    needsMeasurement = false;
    previous = undefined;
    hide();
  };
  const syncCaret = () => {
    clear();
    if (enabled()) previous = readCaret();
  };

  const paint = (time: number) => {
    frame = 0;
    if (!enabled()) {
      clear();
      return;
    }
    if (needsMeasurement) {
      needsMeasurement = false;
      const from = previous;
      const to = readCaret();
      previous = to;
      if (!to) {
        hide();
        return;
      }
      const tip = from && flameTip(from, to, parent);
      if (tip) {
        motion = { tip, caret: to, startedAt: time };
        const left = Math.floor(Math.min(tip.x, to.x) - GLOW_PADDING);
        const top = Math.floor(Math.min(tip.y, to.y) - GLOW_PADDING);
        const right = Math.ceil(Math.max(tip.x, to.x + to.width) + GLOW_PADDING);
        const bottom = Math.ceil(Math.max(tip.y, to.y + to.height) + GLOW_PADDING);
        if (renderer === undefined) renderer = createComposerCaretGlow(canvas);
        renderer?.place(left, top, right - left, bottom - top);
      }
    }
    if (!motion || !renderer) return;

    const progress = (time - motion.startedAt) / DURATION_MS;
    if (progress >= 1 || !renderer.draw(motion.caret, motion.tip, (1 - progress) ** 3)) {
      hide();
      return;
    }
    canvas.style.visibility = "visible";
    frame = window.requestAnimationFrame(paint);
  };
  const scheduleMeasurement = () => {
    if (!enabled()) {
      clear();
      return;
    }
    needsMeasurement = true;
    if (!frame) frame = window.requestAnimationFrame(paint);
  };
  const scroll = () => {
    if (!needsMeasurement) syncCaret();
  };

  syncCaret();
  editor.on("transaction", scheduleMeasurement);
  dom.addEventListener("focus", syncCaret);
  dom.addEventListener("blur", clear);
  dom.addEventListener("compositionstart", clear);
  dom.addEventListener("compositionend", scheduleMeasurement);
  dom.addEventListener("scroll", scroll);
  return () => {
    clear();
    renderer?.dispose();
    editor.off("transaction", scheduleMeasurement);
    dom.removeEventListener("focus", syncCaret);
    dom.removeEventListener("blur", clear);
    dom.removeEventListener("compositionstart", clear);
    dom.removeEventListener("compositionend", scheduleMeasurement);
    dom.removeEventListener("scroll", scroll);
  };
}

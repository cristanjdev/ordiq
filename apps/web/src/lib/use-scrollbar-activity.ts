import * as React from "react";

const FADE_IN_MS = 150;
const FADE_OUT_MS = 450;

interface Fade {
  /** 0 = hidden, 1 = fully shown. */
  value: number;
  target: number;
  frame?: number;
  last?: number;
  hideTimer?: number;
}

/**
 * Fades the scrollbar of whatever is scrolling (any scrollable area, or the
 * page itself) in while it scrolls and out once it has been still for a
 * moment. It sets `--ordiq-sb` (0 to 1) on that element; globals.css draws
 * the scrollbar thumb at that strength. Browsers cannot transition scrollbar
 * colours in CSS, so the fade runs here. Mounted once for the whole app.
 */
export function useScrollbarActivity(hideAfterMs = 800): void {
  React.useEffect(() => {
    const fades = new WeakMap<HTMLElement, Fade>();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const paint = (el: HTMLElement, fade: Fade) => {
      if (fade.value <= 0) el.style.removeProperty("--ordiq-sb");
      else el.style.setProperty("--ordiq-sb", fade.value.toFixed(3));
    };

    const step = (el: HTMLElement, fade: Fade) => (now: number) => {
      const elapsed = now - (fade.last ?? now);
      fade.last = now;
      const span = fade.target > fade.value ? FADE_IN_MS : FADE_OUT_MS;
      const delta = elapsed / span;
      fade.value =
        fade.target > fade.value
          ? Math.min(fade.target, fade.value + delta)
          : Math.max(fade.target, fade.value - delta);
      paint(el, fade);
      if (fade.value !== fade.target) fade.frame = requestAnimationFrame(step(el, fade));
      else fade.frame = undefined;
    };

    const fadeTo = (el: HTMLElement, fade: Fade, target: number) => {
      fade.target = target;
      if (reduceMotion.matches) {
        fade.value = target;
        paint(el, fade);
        return;
      }
      if (fade.frame === undefined && fade.value !== target) {
        fade.last = undefined;
        fade.frame = requestAnimationFrame(step(el, fade));
      }
    };

    const onScroll = (event: Event) => {
      const target = event.target;
      const el =
        target instanceof HTMLElement ? target : target === document ? document.documentElement : null;
      if (!el) return;
      let fade = fades.get(el);
      if (!fade) {
        fade = { value: 0, target: 0 };
        fades.set(el, fade);
      }
      const current = fade;
      fadeTo(el, current, 1);
      window.clearTimeout(current.hideTimer);
      current.hideTimer = window.setTimeout(() => fadeTo(el, current, 0), hideAfterMs);
    };

    // Scroll events do not bubble; listening while they are captured sees them all.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [hideAfterMs]);
}

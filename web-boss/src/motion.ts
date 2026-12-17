import { useEffect, useState } from 'react';

export function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Counts from 0 to target after delayMs. Any failure shows the final number at once. */
export function useCountUp(target: number, delayMs = 0, durationMs = 900) {
  const still = prefersReducedMotion();
  const [value, setValue] = useState(still ? target : 0);

  useEffect(() => {
    if (still || !Number.isFinite(target)) {
      setValue(target);
      return;
    }
    let frame = 0;
    let start = 0;
    const tick = (now: number) => {
      if (!start) start = now;
      const t = Math.min(1, (now - start) / durationMs);
      setValue(target * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    const wait = window.setTimeout(() => {
      try {
        frame = requestAnimationFrame(tick);
      } catch {
        setValue(target);
      }
    }, delayMs);
    return () => {
      window.clearTimeout(wait);
      cancelAnimationFrame(frame);
    };
  }, [target, delayMs, durationMs, still]);

  return value;
}

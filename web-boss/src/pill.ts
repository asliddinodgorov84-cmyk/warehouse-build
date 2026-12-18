import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Moves the sliding highlight under the `.on` child of a dock or segmented control.
    The container draws the highlight itself (CSS ::before), this hook only tells it where. */
export function usePill<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const place = () => {
      const on = box.querySelector<HTMLElement>(':scope > .on');
      if (!on) {
        box.classList.remove('has-pill');
        return;
      }
      box.style.setProperty('--pill-x', `${on.offsetLeft}px`);
      box.style.setProperty('--pill-w', `${on.offsetWidth}px`);
      if (!box.classList.contains('has-pill')) {
        void box.offsetWidth;
        box.classList.add('has-pill');
      }
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(box);
    box.querySelectorAll(':scope > button').forEach((button) => watch.observe(button));
    return () => watch.disconnect();
  }, [key]);
  return ref;
}

/** True once the page has scrolled a little; used for the header hairline. */
export function useScrolled(offset = 4) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > offset);
    check();
    window.addEventListener('scroll', check, { passive: true });
    return () => window.removeEventListener('scroll', check);
  }, [offset]);
  return scrolled;
}

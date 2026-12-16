import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

// 长页只在接近相应章节时请求图片。第一次到达后保留，避免反向滚动时闪烁。
export function useNearScreen<T extends HTMLElement>(margin = 400) {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!('IntersectionObserver' in window)) {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setNear(true);
      observer.disconnect();
    }, { rootMargin: `${margin}px 0px` });
    observer.observe(element);
    return () => observer.disconnect();
  }, [margin]);
  return [ref, near] as const;
}

export function useReveal<T extends HTMLElement = HTMLDivElement>(threshold = 0.12) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        el.classList.add('is-visible');
        io.disconnect();
      }
    }, { threshold, rootMargin: '0px 0px 40px' });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return ref;
}

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const subscribe = (notify: () => void) => {
  motion.addEventListener('change', notify);
  return () => motion.removeEventListener('change', notify);
};
export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribe, () => motion.matches);
}

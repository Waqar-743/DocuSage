import { useEffect, useMemo, useState } from 'react';

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(REDUCED_QUERY).matches);
}

/** Live view of the visitor's reduced-motion setting. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);
  useEffect(() => {
    const query = window.matchMedia?.(REDUCED_QUERY);
    if (!query) return;
    const update = () => setReduced(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

/**
 * Fades `[data-reveal]` elements in as they scroll into view. Elements stay
 * fully visible when motion is reduced or IntersectionObserver is missing.
 */
export function useScrollReveal() {
  useEffect(() => {
    const root = document.documentElement;
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') return;
    root.classList.add('reveal-ready');

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    );

    document.querySelectorAll('[data-reveal]:not(.is-revealed)').forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
      root.classList.remove('reveal-ready');
    };
  }, []);
}

/**
 * Reveals `text` word by word, like a model streaming its answer. Restarts
 * whenever `text` changes; returns the full text at once when motion is reduced.
 */
export function useStreamedText(text: string, wordMs = 28) {
  const reduced = useReducedMotion();
  const words = useMemo(() => text.split(' '), [text]);
  // Progress is keyed by text so a new answer never flashes the previous one.
  const [progress, setProgress] = useState({ text, count: 0 });
  const count = progress.text === text ? progress.count : 0;

  useEffect(() => {
    if (reduced) return;
    let n = 0;
    setProgress({ text, count: 0 });
    const timer = window.setInterval(() => {
      n += 1;
      setProgress({ text, count: n });
      if (n >= words.length) window.clearInterval(timer);
    }, wordMs);
    return () => window.clearInterval(timer);
  }, [text, words, wordMs, reduced]);

  if (reduced) return { shown: text, done: true };
  return { shown: words.slice(0, count).join(' '), done: count >= words.length };
}

export type SiteTheme = 'light' | 'dark';
const THEME_KEY = 'docusage-site-theme';

function initialTheme(): SiteTheme {
  if (typeof document === 'undefined') return 'light';
  const fromDom = document.documentElement.dataset.siteTheme;
  if (fromDom === 'light' || fromDom === 'dark') return fromDom;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Light/dark theme for the website, remembered between visits. */
export function useSiteTheme() {
  const [theme, setTheme] = useState<SiteTheme>(initialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.siteTheme = theme;
    root.style.colorScheme = theme;
    document
      .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
      .forEach((meta) => (meta.content = theme === 'dark' ? '#0E1011' : '#F4F1E9'));
  }, [theme]);

  const toggle = () =>
    setTheme((current) => {
      const next = current === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // Storage may be blocked (private mode); the toggle still works for this visit.
      }
      return next;
    });

  return [theme, toggle] as const;
}

/** Index-based roving focus for an ARIA tablist (Arrow keys, Home, End). */
export function tabKeyTarget(key: string, index: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

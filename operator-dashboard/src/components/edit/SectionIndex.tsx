import { useEffect, useState } from 'react';

export type IndexEntry = { id: string; label: string; note?: string };

/** The element a section entry scrolls to: the card that holds its heading. */
function target(id: string): HTMLElement | null {
  const el = document.getElementById(id);
  return (el?.closest('section, [data-et-section]') as HTMLElement | null) ?? el;
}

/**
 * Edit trip, desktop: the sticky list of sections on the left. A click
 * scrolls to the card; the card in view is highlighted. CSS hides it under
 * 1100px, where the page is one column again.
 */
export function SectionIndex({ entries }: { entries: IndexEntry[] }) {
  const [active, setActive] = useState(entries[0]?.id ?? '');
  const ids = entries.map(e => e.id).join('|');

  useEffect(() => {
    const list = ids.split('|').filter(Boolean);
    let frame = 0;
    const measure = () => {
      frame = 0;
      // The last section whose top has passed a line a little below the top
      // of the window. At the very bottom, the last section wins even if it
      // is too short to reach that line.
      const line = Math.min(160, window.innerHeight / 3);
      let current = list[0] ?? '';
      for (const id of list) {
        const el = target(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (atBottom && list.length) current = list[list.length - 1];
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ids]);

  const go = (id: string) => {
    const el = target(id);
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    setActive(id);
  };

  return (
    <nav className="et-index" aria-label="Sections">
      {entries.map(e => (
        <a
          key={e.id}
          href={`#${e.id}`}
          className="et-index-link"
          aria-current={active === e.id ? 'location' : undefined}
          onClick={ev => {
            ev.preventDefault();
            go(e.id);
          }}
        >
          <span className="et-index-label">{e.label}</span>
          {e.note && <span className="et-index-note">{e.note}</span>}
        </a>
      ))}
    </nav>
  );
}

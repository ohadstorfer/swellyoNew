import { useEffect, useRef } from 'react';
import { Avatar, StateTag } from '../StateBits';
import { relativeDay, type QueueEntry } from '../../domain/reviewQueue';
import type { SurferProfile } from '../../services/travelers';

type Props = {
  queue: QueueEntry[];
  selected: string | null;
  onSelect: (key: string) => void;
  profiles: Map<string, SurferProfile> | undefined;
  /** "Oldest first" on the waiting views; Everyone mixes decided documents in. */
  caption: string;
  /** Hidden on touch screens, where there is no keyboard to hint at. */
  showKeyHint: boolean;
};

/**
 * The left pane: what is waiting, oldest first.
 *
 * Rows are buttons, so Tab reaches them and Enter selects. The selected row is
 * marked with `aria-current` and a cyan edge — no transition on it, because the
 * arrow keys move it dozens of times a session and an animated highlight would
 * trail behind the finger.
 */
export function ReviewQueue({ queue, selected, onSelect, profiles, caption, showKeyHint }: Props) {
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the selected row on screen when the keyboard moves past the fold.
  useEffect(() => {
    if (!selected) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(selected)}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  return (
    <section aria-label="Documents to review" className="card rv-pane rv-queue">
      <div className="rv-lbl rv-queue-head">
        {caption} · {queue.length}
      </div>
      <div className="rv-queue-list" ref={listRef}>
        {queue.map(e => {
          const name = profiles?.get(e.userId)?.name ?? 'Traveler';
          const isSel = e.key === selected;
          return (
            <button
              key={e.key}
              type="button"
              data-key={e.key}
              className="rv-row"
              aria-current={isSel ? 'true' : undefined}
              onClick={() => onSelect(e.key)}
            >
              <Avatar url={profiles?.get(e.userId)?.photoUrl ?? null} name={name} size={32} />
              <span className="rv-row-text">
                <span className="rv-row-name">{name}</span>
                <span className="rv-lbl">
                  {e.title} · {relativeDay(e.submittedAt)}
                </span>
              </span>
              {e.state !== 'submitted' && (
                <span className="rv-row-tag">
                  <StateTag state={e.state} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      {showKeyHint && (
        <div className="rv-lbl rv-queue-foot" aria-hidden>
          <kbd>↑</kbd> <kbd>↓</kbd> to move · <kbd>A</kbd> approve · <kbd>R</kbd> reject
        </div>
      )}
    </section>
  );
}

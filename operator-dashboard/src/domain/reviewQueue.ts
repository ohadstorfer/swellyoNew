/**
 * The document review queue — pure rules, no React, no Supabase.
 *
 * The review page (`routes/ReviewPage.tsx`) is three panes over ONE list: the
 * queue on the left decides what the middle and right panes show, and the
 * keyboard moves through it. Everything that decides "what is in the list, in
 * what order, and what comes next" lives here so it can be tested without a
 * browser.
 *
 * Only UPLOADS with a document row are reviewable. A waiver is agreed, the
 * medical form is filled in — neither has a file or a row the approve RPC can
 * take, so neither is ever in this list (same `isUploadRequirement` rule as
 * every other page).
 */
import { isUploadRequirement, type RequirementState } from './requirements';
import type { TripReview } from '../services/review';

export type QueueFilter =
  /** Everything waiting, across every requirement. The default. */
  | { kind: 'toReview' }
  /** Waiting, for one requirement only. */
  | { kind: 'requirement'; requirementId: string }
  /** Every document anyone has sent — waiting first, then the decided ones. */
  | { kind: 'everyone' };

export type QueueEntry = {
  /** Stable across refetches: the document row's id. */
  key: string;
  userId: string;
  requirementId: string;
  documentId: string;
  title: string;
  state: RequirementState;
  submittedAt: string | null;
};

/** Parse the `?f=` search param. Anything unknown falls back to the default. */
export function parseFilter(raw: string | null): QueueFilter {
  if (!raw || raw === 'todo') return { kind: 'toReview' };
  if (raw === 'all') return { kind: 'everyone' };
  if (raw.startsWith('req:') && raw.length > 4) return { kind: 'requirement', requirementId: raw.slice(4) };
  return { kind: 'toReview' };
}

export function filterParam(f: QueueFilter): string | null {
  if (f.kind === 'everyone') return 'all';
  if (f.kind === 'requirement') return `req:${f.requirementId}`;
  return null;
}

export function sameFilter(a: QueueFilter, b: QueueFilter): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'requirement' && b.kind === 'requirement') return a.requirementId === b.requirementId;
  return true;
}

/** Every reviewable document on the trip, unordered. */
export function reviewableEntries(review: TripReview): QueueEntry[] {
  return review.travelers.flatMap(t =>
    t.items
      .filter(i => isUploadRequirement(i) && !!i.documentId)
      .map(i => ({
        key: i.documentId!,
        userId: t.userId,
        requirementId: i.requirementId,
        documentId: i.documentId!,
        title: i.title,
        state: i.state,
        submittedAt: i.submittedAt,
      })),
  );
}

/**
 * Oldest first: whoever has waited longest is reviewed first. An entry with no
 * timestamp (should not happen for a submitted file) sorts last, and ties break
 * on the key so the order never shuffles between refetches.
 */
export function compareOldestFirst(a: QueueEntry, b: QueueEntry): number {
  const ta = a.submittedAt ? Date.parse(a.submittedAt) : Number.POSITIVE_INFINITY;
  const tb = b.submittedAt ? Date.parse(b.submittedAt) : Number.POSITIVE_INFINITY;
  if (ta !== tb) return ta < tb ? -1 : 1;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function compareNewestFirst(a: QueueEntry, b: QueueEntry): number {
  const ta = a.submittedAt ? Date.parse(a.submittedAt) : Number.NEGATIVE_INFINITY;
  const tb = b.submittedAt ? Date.parse(b.submittedAt) : Number.NEGATIVE_INFINITY;
  if (ta !== tb) return ta > tb ? -1 : 1;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

export function buildQueue(review: TripReview, filter: QueueFilter): QueueEntry[] {
  const all = reviewableEntries(review);
  const waiting = all.filter(e => e.state === 'submitted').sort(compareOldestFirst);

  if (filter.kind === 'toReview') return waiting;
  if (filter.kind === 'requirement') return waiting.filter(e => e.requirementId === filter.requirementId);

  // Everyone: the work still to do on top, in the same order as To review, then
  // what has already been decided, most recent first.
  const decided = all.filter(e => e.state !== 'submitted').sort(compareNewestFirst);
  return [...waiting, ...decided];
}

/** The pills: one per upload requirement, with how many are waiting on it. */
export function requirementPills(
  review: TripReview,
): { requirementId: string; title: string; waiting: number }[] {
  const waiting = reviewableEntries(review).filter(e => e.state === 'submitted');
  return review.requirements
    .filter(r => isUploadRequirement(r))
    .map(r => ({
      requirementId: r.id,
      title: r.title,
      waiting: waiting.filter(e => e.requirementId === r.id).length,
    }));
}

/** Arrow / J-K movement. Clamped at both ends — no wrap-around surprise. */
export function moveSelection(keys: string[], selected: string | null, delta: 1 | -1): string | null {
  if (keys.length === 0) return null;
  const i = selected ? keys.indexOf(selected) : -1;
  if (i === -1) return delta === 1 ? keys[0] : keys[keys.length - 1];
  const next = Math.min(keys.length - 1, Math.max(0, i + delta));
  return keys[next];
}

/**
 * What to select once `decided` has been approved or rejected: the one after
 * it, or — when it was the last — the one before. Null when it was the only one.
 *
 * Computed from the queue as it stood WHEN the decision was made, because by the
 * time the refetch lands the decided entry may be gone from it.
 */
export function pickAfterDecision(keys: string[], decided: string): string | null {
  const i = keys.indexOf(decided);
  if (i === -1) return keys[0] ?? null;
  return keys[i + 1] ?? keys[i - 1] ?? null;
}

/**
 * The selection disappeared from the queue (someone else decided it, or the
 * refetch dropped it). Walk outward from where it used to be in `prevKeys` and
 * take the nearest neighbour that still exists — forward first, which is the
 * direction the operator was working in.
 */
export function nearestSurviving(prevKeys: string[], lost: string, keys: string[]): string | null {
  const alive = new Set(keys);
  const i = prevKeys.indexOf(lost);
  if (i !== -1) {
    for (let j = i + 1; j < prevKeys.length; j++) if (alive.has(prevKeys[j])) return prevKeys[j];
    for (let j = i - 1; j >= 0; j--) if (alive.has(prevKeys[j])) return prevKeys[j];
  }
  return keys[0] ?? null;
}

/**
 * The selection to RENDER this frame. Wide screens always show a document when
 * there is one; narrow screens show the list until the operator taps a row.
 */
export function visibleSelection(keys: string[], selected: string | null, autoSelectFirst: boolean): string | null {
  if (selected && keys.includes(selected)) return selected;
  return autoSelectFirst ? (keys[0] ?? null) : null;
}

/* ── Keyboard ─────────────────────────────────────────────────────────────── */

export type ReviewKeyAction = 'next' | 'prev' | 'approve' | 'reject' | 'close';

export type KeyInput = {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  /** Tag name of the event target, upper- or lower-case. */
  targetTag?: string | null;
  targetEditable?: boolean;
};

export type KeyContext = {
  /** A mutation is in flight. Every key is ignored until it settles. */
  busy: boolean;
  /** The reject dialog is open. Only Escape means anything then. */
  dialogOpen: boolean;
  canApprove: boolean;
  canReject: boolean;
  hasSelection: boolean;
};

const TEXT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Turn a keydown into a review action, or null to leave it alone.
 *
 * Leave it alone whenever the operator is typing (any text field, including the
 * reject reason), whenever a modifier is held (Cmd+R reloads, Ctrl+A selects —
 * those belong to the browser), and while a decision is still being saved. A
 * held-down A or R auto-repeats; only the first press counts, so a heavy finger
 * can never approve three passports in a row.
 */
export function reviewKeyAction(e: KeyInput, ctx: KeyContext): ReviewKeyAction | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  if (e.targetEditable) return null;
  if (e.targetTag && TEXT_TAGS.has(e.targetTag.toUpperCase())) return null;

  if (ctx.dialogOpen) return e.key === 'Escape' && !ctx.busy ? 'close' : null;
  if (ctx.busy) return null;

  switch (e.key) {
    case 'ArrowDown':
    case 'j':
    case 'J':
      return 'next';
    case 'ArrowUp':
    case 'k':
    case 'K':
      return 'prev';
    case 'a':
    case 'A':
      return !e.repeat && ctx.hasSelection && ctx.canApprove ? 'approve' : null;
    case 'r':
    case 'R':
      return !e.repeat && ctx.hasSelection && ctx.canReject ? 'reject' : null;
    default:
      return null;
  }
}

/* ── Display ──────────────────────────────────────────────────────────────── */

/**
 * 'today', 'yesterday', '3 days ago' — how long someone has been waiting reads
 * faster as a distance than as a date. Past a month it is a date again.
 * Calendar days in the reader's timezone, not 24-hour blocks.
 */
export function relativeDay(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((b - a) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 31) return `${days} days ago`;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * A passport that runs out before the trip is over is the one fact on this
 * page an operator most needs and is least likely to compute in their head.
 * Plain date strings; both compared as YYYY-MM-DD.
 */
export function expiresBeforeTripEnds(expiry: string | null, tripEnd: string | null): boolean {
  if (!expiry || !tripEnd) return false;
  return expiry.slice(0, 10) < tripEnd.slice(0, 10);
}

import { describe, it, expect } from 'vitest';
import {
  buildQueue,
  expiresBeforeTripEnds,
  filterParam,
  moveSelection,
  nearestSurviving,
  parseFilter,
  pickAfterDecision,
  relativeDay,
  requirementPills,
  reviewKeyAction,
  visibleSelection,
  type KeyContext,
} from './reviewQueue';
import type { ReviewItem, TripReview } from '../services/review';
import type { Requirement } from './requirements';

const req = (id: string, kind: string, reqType = 'upload'): Requirement =>
  ({ id, kind, reqType, title: id }) as unknown as Requirement;

const item = (
  requirementId: string,
  state: string,
  documentId: string | null,
  submittedAt: string | null,
  kind = requirementId,
  reqType = 'upload',
): ReviewItem =>
  ({ requirementId, kind, reqType, title: requirementId, state, documentId, submittedAt }) as unknown as ReviewItem;

const review = (): TripReview => ({
  requirements: [req('passport', 'passport'), req('insurance', 'insurance'), req('waiver', 'waiver', 'acknowledge')],
  travelers: [
    {
      userId: 'u1',
      items: [
        item('passport', 'submitted', 'd1', '2026-11-03T10:00:00Z'),
        item('insurance', 'approved', 'd2', '2026-11-01T10:00:00Z'),
        // An agreement has no document — never reviewable here.
        item('waiver', 'submitted', null, '2026-10-01T10:00:00Z', 'waiver', 'acknowledge'),
      ],
      toReview: 2,
      done: 1,
      total: 3,
    },
    {
      userId: 'u2',
      items: [
        item('passport', 'submitted', 'd3', '2026-11-01T09:00:00Z'),
        item('insurance', 'submitted', 'd4', '2026-11-02T09:00:00Z'),
        item('waiver', 'not_started', null, null, 'waiver', 'acknowledge'),
      ],
      toReview: 2,
      done: 0,
      total: 3,
    },
    {
      userId: 'u3',
      items: [
        item('passport', 'rejected', 'd5', '2026-11-04T09:00:00Z'),
        // The medical-shaped upload never has a file — excluded by isUploadRequirement.
        item('insurance', 'submitted', 'd6', '2026-10-01T09:00:00Z', 'medical'),
        item('waiver', 'not_started', null, null, 'waiver', 'acknowledge'),
      ],
      toReview: 1,
      done: 0,
      total: 3,
    },
  ],
  totalToReview: 5,
  currentWaiverId: null,
});

const keys = (q: { key: string }[]) => q.map(e => e.key);

describe('buildQueue', () => {
  it('To review: only waiting uploads with a document, oldest first', () => {
    expect(keys(buildQueue(review(), { kind: 'toReview' }))).toEqual(['d3', 'd4', 'd1']);
  });

  it('one requirement: waiting only, same order', () => {
    expect(keys(buildQueue(review(), { kind: 'requirement', requirementId: 'passport' }))).toEqual(['d3', 'd1']);
  });

  it('Everyone: waiting first, then decided newest first', () => {
    expect(keys(buildQueue(review(), { kind: 'everyone' }))).toEqual(['d3', 'd4', 'd1', 'd5', 'd2']);
  });

  it('a missing timestamp sorts last rather than first', () => {
    const r = review();
    (r.travelers[0].items[0] as any).submittedAt = null;
    expect(keys(buildQueue(r, { kind: 'toReview' }))).toEqual(['d3', 'd4', 'd1']);
    (r.travelers[1].items[0] as any).submittedAt = null;
    expect(keys(buildQueue(r, { kind: 'toReview' }))).toEqual(['d4', 'd1', 'd3']);
  });
});

describe('requirementPills', () => {
  it('lists upload requirements with their waiting count, no waiver', () => {
    expect(requirementPills(review())).toEqual([
      { requirementId: 'passport', title: 'passport', waiting: 2 },
      { requirementId: 'insurance', title: 'insurance', waiting: 1 },
    ]);
  });
});

describe('filter param', () => {
  it('round-trips', () => {
    for (const f of [{ kind: 'toReview' }, { kind: 'everyone' }, { kind: 'requirement', requirementId: 'x' }] as const) {
      expect(parseFilter(filterParam(f))).toEqual(f);
    }
  });
  it('falls back to To review on junk', () => {
    expect(parseFilter('nope')).toEqual({ kind: 'toReview' });
    expect(parseFilter('req:')).toEqual({ kind: 'toReview' });
  });
});

describe('selection', () => {
  const k = ['a', 'b', 'c'];

  it('moves and clamps', () => {
    expect(moveSelection(k, 'a', 1)).toBe('b');
    expect(moveSelection(k, 'c', 1)).toBe('c');
    expect(moveSelection(k, 'a', -1)).toBe('a');
    expect(moveSelection(k, null, 1)).toBe('a');
    expect(moveSelection(k, null, -1)).toBe('c');
    expect(moveSelection([], 'a', 1)).toBeNull();
  });

  it('after a decision takes the next one, or the previous at the end', () => {
    expect(pickAfterDecision(k, 'a')).toBe('b');
    expect(pickAfterDecision(k, 'b')).toBe('c');
    expect(pickAfterDecision(k, 'c')).toBe('b');
    expect(pickAfterDecision(['a'], 'a')).toBeNull();
  });

  it('a vanished selection lands on its nearest surviving neighbour', () => {
    expect(nearestSurviving(['a', 'b', 'c', 'd'], 'b', ['a', 'd'])).toBe('d');
    expect(nearestSurviving(['a', 'b', 'c'], 'c', ['a'])).toBe('a');
    expect(nearestSurviving(['a', 'b'], 'zz', ['x'])).toBe('x');
    expect(nearestSurviving(['a'], 'a', [])).toBeNull();
  });

  it('wide screens auto-select the first; narrow ones wait for a tap', () => {
    expect(visibleSelection(k, 'b', true)).toBe('b');
    expect(visibleSelection(k, 'gone', true)).toBe('a');
    expect(visibleSelection(k, null, false)).toBeNull();
    expect(visibleSelection(k, 'b', false)).toBe('b');
  });
});

describe('reviewKeyAction', () => {
  const ctx: KeyContext = { busy: false, dialogOpen: false, canApprove: true, canReject: true, hasSelection: true };

  it('maps the keys', () => {
    expect(reviewKeyAction({ key: 'ArrowDown' }, ctx)).toBe('next');
    expect(reviewKeyAction({ key: 'j' }, ctx)).toBe('next');
    expect(reviewKeyAction({ key: 'ArrowUp' }, ctx)).toBe('prev');
    expect(reviewKeyAction({ key: 'K' }, ctx)).toBe('prev');
    expect(reviewKeyAction({ key: 'a' }, ctx)).toBe('approve');
    expect(reviewKeyAction({ key: 'r' }, ctx)).toBe('reject');
    expect(reviewKeyAction({ key: 'x' }, ctx)).toBeNull();
  });

  it('ignores typing in any text field', () => {
    expect(reviewKeyAction({ key: 'a', targetTag: 'textarea' }, ctx)).toBeNull();
    expect(reviewKeyAction({ key: 'r', targetTag: 'INPUT' }, ctx)).toBeNull();
    expect(reviewKeyAction({ key: 'j', targetTag: 'SELECT' }, ctx)).toBeNull();
    expect(reviewKeyAction({ key: 'a', targetTag: 'DIV', targetEditable: true }, ctx)).toBeNull();
    expect(reviewKeyAction({ key: 'a', targetTag: 'BUTTON' }, ctx)).toBe('approve');
  });

  it('leaves browser shortcuts alone', () => {
    expect(reviewKeyAction({ key: 'r', metaKey: true }, ctx)).toBeNull();
    expect(reviewKeyAction({ key: 'a', ctrlKey: true }, ctx)).toBeNull();
    expect(reviewKeyAction({ key: 'ArrowDown', altKey: true }, ctx)).toBeNull();
  });

  it('does nothing while a decision is saving', () => {
    const busy = { ...ctx, busy: true };
    for (const key of ['ArrowDown', 'ArrowUp', 'a', 'r']) expect(reviewKeyAction({ key }, busy)).toBeNull();
  });

  it('ignores auto-repeat on A and R', () => {
    expect(reviewKeyAction({ key: 'a', repeat: true }, ctx)).toBeNull();
    expect(reviewKeyAction({ key: 'r', repeat: true }, ctx)).toBeNull();
    expect(reviewKeyAction({ key: 'ArrowDown', repeat: true }, ctx)).toBe('next');
  });

  it('respects what this person may do and what is selected', () => {
    expect(reviewKeyAction({ key: 'a' }, { ...ctx, canApprove: false })).toBeNull();
    expect(reviewKeyAction({ key: 'r' }, { ...ctx, canReject: false })).toBeNull();
    expect(reviewKeyAction({ key: 'a' }, { ...ctx, hasSelection: false })).toBeNull();
  });

  it('with the dialog open only Escape counts, and not mid-save', () => {
    const open = { ...ctx, dialogOpen: true };
    expect(reviewKeyAction({ key: 'a' }, open)).toBeNull();
    expect(reviewKeyAction({ key: 'ArrowDown' }, open)).toBeNull();
    expect(reviewKeyAction({ key: 'Escape' }, open)).toBe('close');
    expect(reviewKeyAction({ key: 'Escape' }, { ...open, busy: true })).toBeNull();
  });
});

describe('relativeDay', () => {
  const now = new Date(2026, 11, 2, 15, 0);
  it('reads as a distance', () => {
    expect(relativeDay(new Date(2026, 11, 2, 1, 0).toISOString(), now)).toBe('today');
    expect(relativeDay(new Date(2026, 11, 1, 23, 0).toISOString(), now)).toBe('yesterday');
    expect(relativeDay(new Date(2026, 10, 29, 12, 0).toISOString(), now)).toBe('3 days ago');
    expect(relativeDay(new Date(2026, 8, 1, 12, 0).toISOString(), now)).toBe('1 Sep 2026');
    expect(relativeDay(null, now)).toBe('—');
  });
});

describe('expiresBeforeTripEnds', () => {
  it('compares plain dates', () => {
    expect(expiresBeforeTripEnds('2026-12-10', '2026-12-14')).toBe(true);
    expect(expiresBeforeTripEnds('2027-06-01', '2026-12-14')).toBe(false);
    expect(expiresBeforeTripEnds(null, '2026-12-14')).toBe(false);
    expect(expiresBeforeTripEnds('2026-12-10', null)).toBe(false);
  });
});

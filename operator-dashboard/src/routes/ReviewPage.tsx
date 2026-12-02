import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { fetchMembers, fetchTrip } from '../services/trips';
import { useTripReview } from '../services/useTripReview';
import { DASHBOARD_CAPABILITY, useTripAccess } from '../services/access';
import { fetchProfiles } from '../services/travelers';
import { approveDocuments, rejectDocument } from '../services/actions';
import type { ReviewItem } from '../services/review';
import { friendlyError } from '../lib/errors';
import { ErrorBox, Loading, NoPaperworkAccess } from '../components/StateBits';
import { PageHead } from '../components/Shell';
import { RejectDialog } from '../components/RejectDialog';
import { ReviewQueue } from '../components/review/ReviewQueue';
import { DocumentStage } from '../components/review/DocumentStage';
import { DecisionPanel } from '../components/review/DecisionPanel';
import { useMediaQuery } from '../components/review/useMediaQuery';
import {
  buildQueue,
  filterParam,
  moveSelection,
  nearestSurviving,
  parseFilter,
  pickAfterDecision,
  requirementPills,
  reviewKeyAction,
  sameFilter,
  visibleSelection,
  type QueueEntry,
  type QueueFilter,
  type ReviewKeyAction,
} from '../domain/reviewQueue';
import '../styles/review.css';

type Decision = { entry: QueueEntry; item: ReviewItem; next: string | null };

/**
 * Documents — one screen to clear the review backlog.
 *
 * Queue on the left (oldest first), the document in the middle, the facts and
 * the decision on the right. A–R–↓ without leaving the keyboard. Under 1100px
 * it stacks: the list, and a tap opens the document with its actions below.
 *
 * Nothing new underneath. The review comes from `useTripReview` (which strips
 * the medical form for anyone without `medical.view`), files are short-lived
 * signed links, and approve / reject are the same two RPC-backed calls the
 * requirement and traveler pages make.
 */
export function ReviewPage() {
  const { tripId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const fParam = params.get('f');
  const filter = useMemo(() => parseFilter(fParam), [fParam]);
  const qc = useQueryClient();
  const access = useTripAccess(tripId);
  const wide = useMediaQuery('(min-width: 1100px)');
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)');

  const [selected, setSelected] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Decision | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => fetchTrip(tripId) });
  const members = useQuery({ queryKey: ['members', tripId], queryFn: () => fetchMembers(tripId) });
  const userIds = useMemo(() => (members.data ?? []).map(m => m.userId), [members.data]);
  const review = useTripReview(tripId, userIds, members.isSuccess);
  const profiles = useQuery({
    queryKey: ['profiles', userIds],
    queryFn: () => fetchProfiles(userIds),
    enabled: userIds.length > 0,
  });

  const queue = useMemo(() => (review.data ? buildQueue(review.data, filter) : []), [review.data, filter]);
  const keys = useMemo(() => queue.map(e => e.key), [queue]);
  const pills = useMemo(() => (review.data ? requirementPills(review.data) : []), [review.data]);
  const totalWaiting = useMemo(() => (review.data ? buildQueue(review.data, { kind: 'toReview' }).length : 0), [review.data]);

  // The selection vanished from the list — decided elsewhere, or by someone
  // else on the crew. Land on its nearest neighbour rather than jumping to the
  // top of the list.
  const prevKeys = useRef<string[]>([]);
  useEffect(() => {
    if (selected && !keys.includes(selected) && prevKeys.current.includes(selected)) {
      setSelected(nearestSurviving(prevKeys.current, selected, keys));
    }
    prevKeys.current = keys;
  }, [keys, selected]);

  const current = visibleSelection(keys, selected, wide);
  const entry = current ? (queue.find(e => e.key === current) ?? null) : null;
  const item = useMemo(() => {
    if (!entry || !review.data) return null;
    const t = review.data.travelers.find(x => x.userId === entry.userId);
    return t?.items.find(i => i.requirementId === entry.requirementId) ?? null;
  }, [entry, review.data]);

  const canDecide = access.ready && access.can('docs.approve');

  // Awaited, so the mutation stays pending until the refetched queue is on
  // screen. The keys and buttons stay disabled for that beat, which is what
  // stops a fast second A from landing on a stale row.
  const refresh = async () => {
    void qc.invalidateQueries({ queryKey: ['counts', tripId] });
    await qc.invalidateQueries({ queryKey: ['review', tripId] });
  };

  const approve = useMutation({
    mutationFn: (d: Decision) => approveDocuments([d.entry.documentId]),
    onSuccess: async (_n, d) => {
      setActionError(null);
      setSelected(d.next);
      await refresh();
    },
    onError: e => setActionError(friendlyError(e)),
  });

  const reject = useMutation({
    mutationFn: ({ d, note }: { d: Decision; note?: string }) =>
      rejectDocument({ id: d.entry.documentId, storagePath: d.item.storagePath }, note),
    onSuccess: async (_v, { d }) => {
      setActionError(null);
      setRejecting(null);
      setSelected(d.next);
      await refresh();
    },
    onError: e => setActionError(friendlyError(e)),
  });

  const busy = approve.isPending || reject.isPending;
  const canApproveNow = canDecide && !!item && item.state === 'submitted' && !!item.documentId;
  const canRejectNow = canDecide && !!item && item.state !== 'rejected' && !!item.documentId;

  function decision(): Decision | null {
    if (!entry || !item) return null;
    return { entry, item, next: pickAfterDecision(keys, entry.key) };
  }

  function doApprove() {
    const d = decision();
    if (d && canApproveNow && !busy) approve.mutate(d);
  }

  function openReject() {
    const d = decision();
    if (d && canRejectNow && !busy) {
      setActionError(null);
      setRejecting(d);
    }
  }

  // Keyboard. On window so it works wherever focus sits on the page, but
  // registered by this component and removed on unmount — it never outlives
  // the page. The decisions (text field? modifier? busy?) are in
  // `reviewKeyAction`; this only routes them.
  const handlers = useRef<Record<ReviewKeyAction, () => void>>(null!);
  handlers.current = {
    next: () => setSelected(moveSelection(keys, current, 1)),
    prev: () => setSelected(moveSelection(keys, current, -1)),
    approve: doApprove,
    reject: openReject,
    close: () => setRejecting(null),
  };
  const ctx = useRef({ busy, dialogOpen: false, canApprove: false, canReject: false, hasSelection: false });
  ctx.current = {
    busy,
    dialogOpen: !!rejecting,
    canApprove: canApproveNow,
    canReject: canRejectNow,
    hasSelection: !!entry,
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      const action = reviewKeyAction(
        {
          key: e.key,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          altKey: e.altKey,
          repeat: e.repeat,
          targetTag: t?.tagName ?? null,
          targetEditable: t?.isContentEditable ?? false,
        },
        ctx.current,
      );
      if (!action) return;
      e.preventDefault();
      handlers.current[action]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function setFilter(next: QueueFilter) {
    if (sameFilter(next, filter)) return;
    const p = filterParam(next);
    setParams(p ? { f: p } : {}, { replace: true });
    setSelected(null);
    setActionError(null);
  }

  if (trip.isError) return <ErrorBox what="This trip" error={trip.error} onRetry={() => void trip.refetch()} />;
  if (members.isError)
    return <ErrorBox what="The travelers" error={members.error} onRetry={() => void members.refetch()} />;
  if (review.isError)
    return <ErrorBox what="The documents" error={review.error} onRetry={() => void review.refetch()} />;
  if (trip.isPending || members.isPending || review.isPending || access.isPending)
    return <Loading what="Loading documents" />;

  const back = `/trips/${tripId}`;

  if (access.ready && !access.can(DASHBOARD_CAPABILITY)) {
    return (
      <>
        <PageHead back={back} backLabel={trip.data.title} title="Documents" />
        <NoPaperworkAccess />
      </>
    );
  }

  const activeReq = filter.kind === 'requirement' ? pills.find(p => p.requirementId === filter.requirementId) : null;
  const showKeyHint = finePointer && wide;

  const pillBar = (
    <div role="tablist" aria-label="Which documents" className="rv-pills">
      <button
        type="button"
        role="tab"
        aria-selected={filter.kind === 'toReview'}
        className="rv-pill"
        onClick={() => setFilter({ kind: 'toReview' })}
      >
        To review · {totalWaiting}
      </button>
      {pills.map(p => (
        <button
          key={p.requirementId}
          type="button"
          role="tab"
          aria-selected={filter.kind === 'requirement' && filter.requirementId === p.requirementId}
          className="rv-pill"
          onClick={() => setFilter({ kind: 'requirement', requirementId: p.requirementId })}
        >
          {p.title}
          {p.waiting > 0 && <span className="rv-pill-n"> · {p.waiting}</span>}
        </button>
      ))}
      <button
        type="button"
        role="tab"
        aria-selected={filter.kind === 'everyone'}
        className="rv-pill"
        onClick={() => setFilter({ kind: 'everyone' })}
      >
        Everyone
      </button>
    </div>
  );

  const head = (
    <PageHead back={back} backLabel={trip.data.title} title="Documents" right={pillBar} />
  );

  if (queue.length === 0) {
    return (
      <>
        {head}
        <div className="card enter">
          <div className="card-body rv-empty">
            {filter.kind === 'everyone' ? (
              <>
                <h3>No documents yet</h3>
                <p className="muted small">When travelers upload their paperwork it shows up here.</p>
              </>
            ) : (
              <>
                <h3>Nothing waiting{activeReq ? ` for ${activeReq.title}` : ''}</h3>
                <p className="muted small">
                  {filter.kind === 'requirement' && totalWaiting > 0
                    ? `${totalWaiting} other ${totalWaiting === 1 ? 'document is' : 'documents are'} still waiting.`
                    : "You're all caught up. New uploads land here, oldest first."}
                </p>
              </>
            )}
            <div className="row rv-empty-actions">
              {filter.kind === 'requirement' && totalWaiting > 0 && (
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setFilter({ kind: 'toReview' })}>
                  Review the rest
                </button>
              )}
              {filter.kind !== 'everyone' && (
                <button type="button" className="btn btn-sm" onClick={() => setFilter({ kind: 'everyone' })}>
                  See everything sent
                </button>
              )}
              <Link to={back} className="btn btn-sm">
                Back to {trip.data.title}
              </Link>
            </div>
          </div>
        </div>
      </>
    );
  }

  const caption = filter.kind === 'everyone' ? 'Waiting first' : 'Oldest first';
  const name = entry ? (profiles.data?.get(entry.userId)?.name ?? 'Traveler') : '';

  // Narrow: the list, OR the document with its decision — never both.
  const showList = wide || !entry;
  const showDetail = !!entry && !!item;

  return (
    <>
      {head}
      <div className="rv-grid" data-detail={!wide && showDetail ? 'open' : undefined}>
        {showList && (
          <ReviewQueue
            queue={queue}
            selected={current}
            onSelect={setSelected}
            profiles={profiles.data}
            caption={caption}
            showKeyHint={showKeyHint}
          />
        )}

        {!wide && showDetail && (
          <button type="button" className="btn btn-sm rv-back" onClick={() => setSelected(null)}>
            ← All {queue.length}
          </button>
        )}

        {showDetail && (
          <>
            <DocumentStage key={entry!.key} item={item!} travelerName={name} />
            <DecisionPanel
              tripId={tripId}
              userId={entry!.userId}
              item={item!}
              profile={profiles.data?.get(entry!.userId)}
              tripEndDate={trip.data.endDate}
              canDecide={canDecide}
              approving={approve.isPending}
              busy={busy}
              error={rejecting ? null : actionError}
              onApprove={doApprove}
              onReject={openReject}
              showKeyHint={showKeyHint}
            />
          </>
        )}
      </div>

      {rejecting && (
        <>
          <RejectDialog
            travelerName={profiles.data?.get(rejecting.entry.userId)?.name ?? 'this traveler'}
            requirementTitle={rejecting.entry.title}
            busy={reject.isPending}
            onCancel={() => {
              if (!reject.isPending) setRejecting(null);
            }}
            onConfirm={note => reject.mutate({ d: rejecting, note })}
          />
          {actionError && (
            <p className="small rv-error rv-error-float" role="alert">
              {actionError}
            </p>
          )}
        </>
      )}
    </>
  );
}

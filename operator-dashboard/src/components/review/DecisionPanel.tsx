import { Link } from 'react-router-dom';
import { Avatar, StateTag } from '../StateBits';
import { formatDate, formatDateTime } from '../../lib/format';
import { expiresBeforeTripEnds, relativeDay } from '../../domain/reviewQueue';
import type { ReviewItem } from '../../services/review';
import type { SurferProfile } from '../../services/travelers';

type Props = {
  tripId: string;
  userId: string;
  item: ReviewItem;
  profile: SurferProfile | undefined;
  tripEndDate: string | null;
  /** `docs.approve`. Without it the facts still show; the buttons do not. */
  canDecide: boolean;
  approving: boolean;
  busy: boolean;
  error: string | null;
  onApprove: () => void;
  onReject: () => void;
  showKeyHint: boolean;
};

/**
 * The right pane: who, what, what they typed — and the decision.
 *
 * Which buttons show follows `DocumentViewer` exactly: Approve only while the
 * document is waiting, Reject on anything not already rejected (an approved
 * passport that turns out to be wrong can still be sent back). Both need a
 * document row, which a waiver or the medical form never has.
 */
export function DecisionPanel({
  tripId,
  userId,
  item,
  profile,
  tripEndDate,
  canDecide,
  approving,
  busy,
  error,
  onApprove,
  onReject,
  showKeyHint,
}: Props) {
  const name = profile?.name ?? 'Traveler';
  const canApprove = canDecide && !!item.documentId && item.state === 'submitted';
  const canReject = canDecide && !!item.documentId && item.state !== 'rejected';
  const expiresEarly = expiresBeforeTripEnds(item.expiryDate, tripEndDate);

  return (
    <aside aria-label="Decision" className="card rv-pane rv-decide">
      <div className="rv-who">
        <Avatar url={profile?.photoUrl ?? null} name={name} size={44} />
        <div style={{ minWidth: 0 }}>
          <div className="rv-who-name">{name}</div>
          <Link to={`/trips/${tripId}/t/${userId}`} className="small">
            Open traveler →
          </Link>
        </div>
      </div>

      <div>
        <StateTag state={item.state} />
      </div>

      <dl className="rv-facts">
        <dt className="rv-lbl">Requirement</dt>
        <dd>{item.title}</dd>
        <dt className="rv-lbl">Uploaded</dt>
        <dd title={item.submittedAt ? formatDateTime(item.submittedAt) : undefined}>
          {relativeDay(item.submittedAt)}
        </dd>
        {item.dueDate && (
          <>
            <dt className="rv-lbl">Due</dt>
            <dd>{formatDate(item.dueDate)}</dd>
          </>
        )}
        {/* Typed fields survive the 30-day purge, so they show even when the
            file is gone. Passport only today — nothing else is typed. */}
        {item.fullName && (
          <>
            <dt className="rv-lbl">Full name</dt>
            <dd>{item.fullName}</dd>
          </>
        )}
        {item.nationality && (
          <>
            <dt className="rv-lbl">Nationality</dt>
            <dd>{item.nationality}</dd>
          </>
        )}
        {item.expiryDate && (
          <>
            <dt className="rv-lbl">Expires</dt>
            <dd style={expiresEarly ? { color: 'var(--danger)' } : undefined}>
              {formatDate(item.expiryDate)}
              {expiresEarly && <div className="rv-lbl rv-warn">Before the trip ends</div>}
            </dd>
          </>
        )}
        {item.note && (
          <>
            <dt className="rv-lbl">Note</dt>
            <dd className="rv-note">{item.note}</dd>
          </>
        )}
      </dl>

      {item.fileDeleted && (
        <p className="rv-lbl" style={{ margin: 0 }}>
          The file was deleted after 30 days. The record and what they typed stay.
        </p>
      )}

      {canDecide && item.state === 'submitted' && (
        <p className="rv-lbl" style={{ margin: 0 }}>
          Check the file matches what they typed. Rejecting deletes it and asks them to upload
          again.
        </p>
      )}

      {!canDecide && (
        <p className="rv-lbl" style={{ margin: 0 }}>
          You can see documents on this trip, but approving them is not part of your role.
        </p>
      )}

      {error && (
        <p className="small rv-error" role="alert">
          {error}
        </p>
      )}

      {(canApprove || canReject) && (
        <div className="rv-actions">
          {canApprove && (
            <button type="button" className="btn btn-primary" onClick={onApprove} disabled={busy}>
              {approving ? 'Approving…' : 'Approve'}
              {showKeyHint && !approving && <kbd className="rv-kbd-dark">A</kbd>}
            </button>
          )}
          {canReject && (
            <button type="button" className="btn btn-danger" onClick={onReject} disabled={busy}>
              Reject…
              {showKeyHint && <kbd>R</kbd>}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}

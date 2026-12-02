import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { fetchOperatorTrips } from '../services/trips';
import { formatRange, daysUntil, plural } from '../lib/format';
import { Empty, ErrorBox, Loading } from '../components/StateBits';
import { PageHead } from '../components/Shell';
import '../styles/dashboardDesktop.css';

export function TripsPage() {
  const { user, isOperator } = useAuth();

  const q = useQuery({
    queryKey: ['operator-trips', user?.id],
    queryFn: () => fetchOperatorTrips(user!.id),
    enabled: !!user?.id,
  });

  return (
    <>
      <PageHead
        title="Your trips"
        sub="Trips you run, and trips you're crew on"
        right={isOperator ? <Link to="/trips/new" className="btn btn-primary hide-desktop">Create trip</Link> : undefined}
      />

      {q.isPending && <Loading what="Loading your trips" />}
      {q.isError && <ErrorBox what="Your trips" error={q.error} onRetry={() => void q.refetch()} />}

      {q.data && q.data.length === 0 && (
        <Empty
          title="No operator trips on this account"
          note="You are signed in. Trips you host, or are crew on, will show up here."
        />
      )}

      {q.data && q.data.length > 0 && (
        // One across on a phone, two from 640px, three from 1100px. A cover
        // photo per trip, because operators find their trips by picture
        // before they read the title.
        //
        // No "Needs you today" strip above it. It would need every trip's
        // document review and join requests — two more reads per trip on a
        // page that today makes one — and the trip page already leads with
        // both. Seats and money are left off the card for the same reason:
        // the honest seat count needs each trip's member list (the stored
        // `participant_count` cannot see anyone still joining).
        <div className="trip-grid">
          {q.data.map(trip => {
            const days = daysUntil(trip.startDate);
            return (
              <Link
                key={trip.id}
                to={`/trips/${trip.id}`}
                className="card card-link trip-card enter"
              >
                <div className="trip-card-cover">
                  {trip.heroImageUrl && (
                    <img src={trip.heroImageUrl} alt="" loading="lazy" decoding="async" />
                  )}
                  <div className="trip-card-tags">
                    {days !== null && days >= 0 && (
                      <span className="tag tag-cover">{plural(days, 'day')} to go</span>
                    )}
                    {days !== null && days < 0 && <span className="tag tag-cover">Finished</span>}
                    {/* Testing mode can list peer trips. Say so, or you will
                        forget which one is the real operator trip. */}
                    {trip.hostingStyle !== 'C' && (
                      <span className="tag tag-warn">Not an operator trip</span>
                    )}
                    {/* Whose trip this is. Someone who both runs trips and
                        crews on other people's needs to tell them apart before
                        they open one — the pages inside look the same. */}
                    {trip.viaCrew && <span className="tag tag-crew">Crew</span>}
                  </div>
                </div>
                <div className="trip-card-body">
                  <div>
                    <h3 className="trip-card-title">{trip.title}</h3>
                    <p className="muted small" style={{ marginTop: 2 }}>
                      {formatRange(trip.startDate, trip.endDate)}
                      {trip.maxParticipants
                        ? ` · up to ${plural(trip.maxParticipants, 'spot')}`
                        : ''}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}

          {/* Operators only — the same gate as the header button. Crew
              cannot create trips. */}
          {isOperator && (
            <Link to="/trips/new" className="trip-card-new enter">
              <span className="trip-card-new-icon" aria-hidden>
                <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M8 3v10M3 8h10"
                    stroke="var(--text)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span style={{ fontWeight: 600, color: 'var(--text)' }}>Create a trip</span>
              <span>Same steps as the app. Your draft is kept if you leave.</span>
            </Link>
          )}
        </div>
      )}
    </>
  );
}

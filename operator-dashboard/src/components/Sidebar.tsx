import { useQuery } from '@tanstack/react-query';
import { Link, NavLink, useLocation, useMatch } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { fetchOperatorTrips } from '../services/trips';
import { Logo } from './Logo';

/**
 * The desktop sidebar (design: "Operator Dashboard — Desktop" canvas).
 *
 * On a desk the top bar wasted the left third of the screen and buried every
 * trip page one "← All trips" away. The sidebar keeps the trips and the open
 * trip's own pages one click apart. Hidden under 900px — the phone keeps the
 * top bar and the in-page tabs, exactly as before.
 *
 * Same query key as TripsPage, so the list is one read, shared.
 */
export function Sidebar() {
  const { user, isOperator, signOut } = useAuth();
  const location = useLocation();
  const tripMatch = useMatch('/trips/:tripId/*');
  const openTripId = tripMatch?.params.tripId && tripMatch.params.tripId !== 'new' ? tripMatch.params.tripId : null;

  const trips = useQuery({
    queryKey: ['operator-trips', user?.id],
    queryFn: () => fetchOperatorTrips(user!.id),
    enabled: !!user?.id,
  });

  const onTripsIndex = location.pathname === '/trips';

  return (
    <nav className="sidebar" aria-label="Main">
      <Link to="/trips" className="brand" aria-label="Swellyo Operator — your trips">
        <Logo size={32} />
        <span className="brand-name">
          Swellyo <span className="brand-sub">Operator</span>
        </span>
      </Link>

      {isOperator && (
        <Link to="/trips/new" className="btn btn-primary sidebar-create">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          Create trip
        </Link>
      )}

      <div className="sidebar-group">
        <div className="sidebar-label">Trips</div>
        <Link to="/trips" className="side-link" aria-current={onTripsIndex ? 'page' : undefined}>
          All trips
        </Link>

        {(trips.data ?? []).map(trip =>
          trip.id === openTripId ? (
            <div key={trip.id} className="side-trip">
              <Link to={`/trips/${trip.id}`} className="side-trip-head">
                <span className="side-trip-dot" aria-hidden />
                <span className="side-trip-name">{trip.title}</span>
              </Link>
              <TripLinks tripId={trip.id} />
            </div>
          ) : (
            <Link key={trip.id} to={`/trips/${trip.id}`} className="side-link side-link-trip">
              {trip.title}
            </Link>
          ),
        )}
      </div>

      <div className="sidebar-foot">
        {isOperator && (
          <NavLink to="/settings" className="side-link">
            Settings
          </NavLink>
        )}
        {user && (
          <div className="sidebar-account">
            <span className="sidebar-avatar" aria-hidden>
              {(user.email ?? '?').charAt(0).toUpperCase()}
            </span>
            <span className="sidebar-email" title={user.email ?? ''}>
              {user.email}
            </span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}

/** The open trip's own pages. `?tab=overview` is the Overview tab of /trips/:id. */
function TripLinks({ tripId }: { tripId: string }) {
  const { pathname, search } = useLocation();
  const base = `/trips/${tripId}`;
  const onTrip = pathname === base;
  const overview = onTrip && new URLSearchParams(search).get('tab') === 'overview';

  const items: { to: string; label: string; current: boolean }[] = [
    { to: `${base}?tab=overview`, label: 'Overview', current: overview },
    { to: base, label: 'Dashboard', current: onTrip && !overview },
    { to: `${base}/review`, label: 'Documents', current: pathname.startsWith(`${base}/review`) || pathname.startsWith(`${base}/d/`) },
    { to: `${base}/money`, label: 'Money', current: pathname.startsWith(`${base}/money`) || pathname.startsWith(`${base}/payments`) },
    { to: `${base}/crew`, label: 'Crew', current: pathname.startsWith(`${base}/crew`) },
    { to: `${base}/edit`, label: 'Edit trip', current: pathname.startsWith(`${base}/edit`) },
  ];

  return (
    <>
      {items.map(i => (
        <Link key={i.label} to={i.to} className="side-link side-sub" aria-current={i.current ? 'page' : undefined}>
          {i.label}
        </Link>
      ))}
    </>
  );
}

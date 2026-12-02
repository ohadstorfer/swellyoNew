import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useTripAccess } from '../services/access';
import { ShareTripDialog } from '../components/ShareTripDialog';
import { fetchTrip } from '../services/trips';
import { PageHead } from '../components/Shell';
import { TripTabs, type TripTabKey } from '../components/TripTabs';
import { TripOverviewTab } from '../components/overview/TripOverview';
import { TripPage } from './TripPage';

/**
 * One trip, two tabs — the app's operator pair (TripDetailScreen
 * `visibleTabs`): Overview on the left, Dashboard on the right, and it OPENS on
 * Dashboard, because that is the tab with news. Overview is the page the
 * operator wrote themselves.
 *
 * The tab lives in the URL (`?tab=overview`) so a reload or a shared link keeps
 * it. Switching replaces the history entry instead of pushing one: a tab is not
 * a page, and Back should leave the trip rather than flip tabs.
 */
export function TripScreen() {
  const { tripId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const tab: TripTabKey = params.get('tab') === 'overview' ? 'overview' : 'dashboard';
  // Same key as TripPage, so the title is already cached either way.
  const trip = useQuery({ queryKey: ['trip', tripId], queryFn: () => fetchTrip(tripId) });
  const { user } = useAuth();
  const access = useTripAccess(tripId);
  const [sharing, setSharing] = useState(false);

  const tabs = (
    <TripTabs
      value={tab}
      onChange={next => setParams(next === 'dashboard' ? {} : { tab: next }, { replace: true })}
    />
  );

  if (tab === 'dashboard') return <TripPage tabs={tabs} />;

  return (
    <>
      <PageHead back="/trips" backLabel="All trips" title={trip.data?.title ?? ''} />
      {tabs}
      <TripOverviewTab
        tripId={tripId}
        // Shown in the desktop facts card only — the same two things the
        // Dashboard header offers, so the operator never has to switch tabs
        // to share or fix what they are reading.
        actions={
          <>
            <button type="button" className="btn btn-primary" style={{ justifyContent: 'center' }} onClick={() => setSharing(true)}>
              Share trip
            </button>
            {(access.can('trip.edit') || (!!user && trip.data?.hostId === user.id)) && (
              <Link to={`/trips/${tripId}/edit`} className="btn" style={{ justifyContent: 'center' }}>
                Edit trip
              </Link>
            )}
          </>
        }
      />
      {sharing && trip.data && (
        <ShareTripDialog tripId={tripId} tripTitle={trip.data.title} onClose={() => setSharing(false)} />
      )}
    </>
  );
}

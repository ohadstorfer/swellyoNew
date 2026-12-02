import {
  ACCOMMODATION_LABEL,
  CATEGORY_ORDER,
  CATEGORY_TITLE,
  CURRENCY_SYMBOL,
  JOIN_MODE_OPTIONS,
  TRIP_STRUCTURE_OPTIONS,
  TRIP_VIBE_OPTIONS,
  hasCategoryValue,
  normalizePriceInclusions,
  tripCalendarDays,
  type OperatorCurrency,
  type WizardState,
} from '../../domain/createTrip';
import { formatRange, plural } from '../../lib/format';

/**
 * Create trip, desktop: the sticky summary on the right that fills in as the
 * operator goes. Read-only, built from the draft in memory — nothing here is
 * saved. The full page is the Preview step.
 */
export function DraftPreview({
  s,
  src,
  currency,
}: {
  s: WizardState;
  src: (ref: string) => string;
  currency: OperatorCurrency;
}) {
  const days = tripCalendarDays(s.startDateISO, s.endDateISO);
  const when = s.startDateISO ? formatRange(s.startDateISO, s.endDateISO) : null;
  const where = s.destinationGeo?.short ?? (s.destination || null);
  const tags = [
    ...s.tripStructure.map(k => TRIP_STRUCTURE_OPTIONS.find(o => o.slug === k)?.label),
    ...s.tripVibes.map(k => TRIP_VIBE_OPTIONS.find(o => o.slug === k)?.label),
    s.accommodationKind ? ACCOMMODATION_LABEL[s.accommodationKind] : undefined,
  ].filter((x): x is string => !!x);
  const inc = normalizePriceInclusions(s.priceInclusions);
  const included = inc
    ? CATEGORY_ORDER.filter(k => k !== 'custom' && hasCategoryValue(inc, k)).map(k => CATEGORY_TITLE[k])
    : [];
  const customCount = inc?.custom?.length ?? 0;
  const includedLabel = [...included, ...(customCount ? [plural(customCount, 'other item')] : [])].join(', ');
  const sym = CURRENCY_SYMBOL[currency];
  const cover = s.heroImage ? src(s.heroImage) : '';

  return (
    <aside className="ct-rail" aria-label="Preview">
      <div className="ct-rail-kicker">Preview · updates as you go</div>
      <div className="card ct-rail-card">
        <div className="ct-rail-cover">{cover && <img src={cover} alt="" />}</div>
        <div className="ct-rail-body">
          <div className="ct-rail-when">
            {when ?? 'Dates not set'}
            {when && days > 0 ? ` · ${plural(days, 'day')}` : ''}
          </div>
          <div className="ct-rail-title" data-empty={!s.title}>
            {s.title || 'Your trip name'}
          </div>
          {where && <div className="ct-rail-when">{where}</div>}
          {tags.length > 0 && (
            <div className="ct-rail-tags">
              {tags.map(t => (
                <span key={t} className="tag">
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
        <dl className="ct-rail-facts">
          <div>
            <dt>Price</dt>
            <dd>{s.costPerPerson ? `${sym}${Number(s.costPerPerson).toLocaleString('en-US')} / person` : '—'}</dd>
          </div>
          <div>
            <dt>Included</dt>
            <dd>{includedLabel || '—'}</dd>
          </div>
          <div>
            <dt>Joining</dt>
            <dd>{JOIN_MODE_OPTIONS.find(o => o.key === s.joinMode)?.title ?? '—'}</dd>
          </div>
          <div>
            <dt>Spots</dt>
            <dd>{s.maxParticipants || 'Any'}</dd>
          </div>
        </dl>
      </div>
    </aside>
  );
}

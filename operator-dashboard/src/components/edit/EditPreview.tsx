import { Link } from 'react-router-dom';
import { formatRange, formatUsd, plural } from '../../lib/format';
import { tripCalendarDays } from '../../domain/createTrip';
import {
  LEVEL_OPTIONS,
  WAVE_SHAPE_OPTIONS,
  labelOf,
  selectableLevels,
  waveSizeLabel,
} from '../../domain/editTrip';
import type { EditableTrip } from '../../services/editTrip';

/**
 * Edit trip, desktop: "How travelers see it". A small card built only from
 * the trip the page already loaded, so it follows every save. Read-only — the
 * full page is the trip's Overview tab.
 */
export function EditPreview({ trip: t, showPrice }: { trip: EditableTrip; showPrice: boolean }) {
  const days = tripCalendarDays(t.startDate, t.endDate) || t.durationDays || 0;
  const when = t.startDate ? formatRange(t.startDate, t.endDate) : null;
  const levels = selectableLevels(t.levels).map(k => labelOf(LEVEL_OPTIONS, k));
  const level =
    levels.length === 0 ? null : levels.length === 1 ? levels[0] : `${levels[0]}–${levels[levels.length - 1]}`;
  const wave = labelOf(WAVE_SHAPE_OPTIONS, t.waveShape);
  const range = t.waveShape ? `${waveSizeLabel(t.waveSizeMin ?? 4)}–${waveSizeLabel(t.waveSizeMax ?? 8)}` : null;

  return (
    <aside className="et-preview" aria-label="How travelers see it">
      <div className="et-preview-kicker">How travelers see it</div>
      <div className="card et-preview-card">
        <div className="et-preview-cover">{t.heroImageUrl && <img src={t.heroImageUrl} alt="" />}</div>
        <div className="et-preview-body">
          <div className="et-preview-when">
            {when ?? 'Dates not set'}
            {when && days > 0 ? ` · ${plural(days, 'day')}` : ''}
          </div>
          <div className="et-preview-title">{t.title || 'Untitled trip'}</div>
          <dl className="et-preview-facts">
            <div>
              <dt>Level</dt>
              <dd>{level ?? '—'}</dd>
            </div>
            <div>
              <dt>Wave</dt>
              <dd>{wave ?? '—'}</dd>
            </div>
            <div>
              <dt>Range</dt>
              <dd>{range ?? '—'}</dd>
            </div>
          </dl>
          {t.description && <p className="et-preview-desc">{t.description}</p>}
        </div>
        <div className="et-preview-foot">
          {showPrice && t.costPerPerson != null ? (
            <span className="et-preview-price">
              {formatUsd(t.costPerPerson)} <span>/ person</span>
            </span>
          ) : (
            <span />
          )}
          <Link to={`/trips/${t.id}?tab=overview`} className="et-preview-link">
            Full overview →
          </Link>
        </div>
      </div>
    </aside>
  );
}

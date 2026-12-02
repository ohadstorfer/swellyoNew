import { useEffect, useState, type CSSProperties } from 'react';
import { signedUrl, downloadOne, safeFileName } from '../../services/files';
import { fileNameFor } from '../../lib/format';
import { friendlyError } from '../../lib/errors';
import { Spinner } from '../StateBits';
import type { ReviewItem } from '../../services/review';

type Props = {
  item: ReviewItem;
  travelerName: string;
};

const ZOOMS = [1, 1.5, 2, 3] as const;

/**
 * The middle pane: one document, as large as the pane allows.
 *
 * Same rules as `DocumentViewer` — a fresh short-lived signed link every time a
 * document is shown, nothing for a purged file, an iframe for a PDF and an
 * <img> for everything else. It is not that component because that one is a
 * modal: it owns a scrim, a window-wide Escape handler and its own decision
 * buttons, none of which belong in a pane that sits beside the queue.
 *
 * Zoom and rotate are images only. A PDF brings its own viewer and toolbar, and
 * rotating an iframe would rotate that toolbar with it. Rotation is visual —
 * nothing is written back to the file.
 *
 * The parent keys this component by document, so zoom and rotation start fresh
 * on every document instead of carrying a 3× zoom onto the next passport.
 */
export function DocumentStage({ item, travelerName }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoomIdx, setZoomIdx] = useState(0);
  const [turns, setTurns] = useState(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setUrl(null);
    setError(null);
    if (!item.storagePath || item.fileDeleted) return;

    // Two minutes, like DocumentViewer: long enough for a PDF viewer's lazy
    // page requests, short enough to be useless if copied.
    signedUrl(item.storagePath, 120)
      .then(u => alive && setUrl(u))
      .catch(e => alive && setError(friendlyError(e)));

    return () => {
      alive = false;
    };
  }, [item.storagePath, item.fileDeleted]);

  const isPdf = (item.storagePath ?? '').toLowerCase().endsWith('.pdf');
  const fileName = fileNameFor(item.storagePath, safeFileName(`${travelerName} - ${item.title}`));
  const canDownload = !!item.storagePath && !item.fileDeleted;
  const imageTools = !!url && !isPdf;
  const zoom = ZOOMS[zoomIdx];
  const quarter = turns % 2 === 1;

  async function download() {
    setDownloadError(null);
    try {
      await downloadOne(item.storagePath!, fileName);
    } catch (e) {
      setDownloadError(friendlyError(e));
    }
  }

  return (
    <section aria-label="Document" className="card rv-pane rv-doc">
      <div className="rv-doc-bar">
        <div className="rv-doc-name" title={fileName}>
          {item.title}
          {canDownload && <span className="muted"> · {isPdf ? 'PDF' : 'Image'}</span>}
        </div>
        <div className="rv-tools">
          {imageTools && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom out"
                disabled={zoomIdx === 0}
                onClick={() => setZoomIdx(i => Math.max(0, i - 1))}
              >
                −
              </button>
              <button
                type="button"
                className="btn btn-sm rv-zoom"
                aria-label="Fit to pane"
                title="Fit to pane"
                disabled={zoomIdx === 0}
                onClick={() => setZoomIdx(0)}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Zoom in"
                disabled={zoomIdx === ZOOMS.length - 1}
                onClick={() => setZoomIdx(i => Math.min(ZOOMS.length - 1, i + 1))}
              >
                +
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setTurns(t => (t + 1) % 4)}>
                Rotate
              </button>
            </>
          )}
          {canDownload && (
            <button type="button" className="btn btn-sm" onClick={() => void download()}>
              Download
            </button>
          )}
        </div>
      </div>

      {downloadError && (
        <p className="small rv-doc-error" role="alert">
          {downloadError}
        </p>
      )}

      <div className={`rv-stage${zoom > 1 ? ' is-zoomed' : ''}`}>
        {item.fileDeleted && (
          <p className="muted small rv-stage-note">
            File deleted after 30 days.
            <br />
            The record stays, the file does not.
          </p>
        )}
        {!item.fileDeleted && !item.storagePath && <p className="muted small rv-stage-note">Nothing uploaded yet.</p>}
        {!item.fileDeleted && item.storagePath && !url && !error && (
          <div className="rv-stage-note">
            <Spinner />
          </div>
        )}
        {error && (
          <p className="small rv-stage-note" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
        {url && isPdf && <iframe className="rv-pdf" src={url} title={`${travelerName} — ${item.title}`} />}
        {url && !isPdf && (
          <img
            className="rv-img"
            src={url}
            alt={`${travelerName} — ${item.title}`}
            style={
              {
                '--rv-zoom': zoom,
                transform: turns ? `rotate(${turns * 90}deg)` : undefined,
              } as CSSProperties
            }
            data-quarter={quarter || undefined}
          />
        )}
      </div>
    </section>
  );
}

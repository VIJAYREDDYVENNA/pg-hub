import { useEffect, useMemo, useRef, useState } from 'react';
import AuthImage from '../common/AuthImage';
import Icon from '../common/Icon';

export const MAX_HOSTEL_IMAGES = 3;

/**
 * The photo strip of the hostel form: up to three pictures, the first of which is the one shown on hostel
 * cards and lists.
 *
 * Nothing is uploaded here. Already-saved photos and newly chosen files are only staged, and the parent
 * form sends both in one go when the hostel is saved, so a half-filled form never leaves stray uploads
 * behind and a brand-new hostel (which has no id yet) works the same way as an existing one.
 */
export default function HostelImagesField({
  saved = [], removedIds = [], pending = [], onAdd, onRemoveSaved, onRemovePending, disabled = false,
}) {
  const inputRef = useRef(null);
  const [previews, setPreviews] = useState([]);

  const keptSaved = useMemo(() => saved.filter((img) => !removedIds.includes(img.id)), [saved, removedIds]);
  const total = keptSaved.length + pending.length;
  const remaining = MAX_HOSTEL_IMAGES - total;

  useEffect(() => {
    const urls = pending.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach(URL.revokeObjectURL);
  }, [pending]);

  const choose = (event) => {
    const files = Array.from(event.target.files || []);
    // Taking only what fits means picking five files adds three rather than failing outright.
    if (files.length) onAdd?.(files.slice(0, Math.max(remaining, 0)));
    // Reset so re-picking the same file still fires a change event.
    if (inputRef.current) inputRef.current.value = '';
  };

  const tile = (key, body, onRemove, badge) => (
    <div className="col-4" key={key}>
      <div className="position-relative border rounded overflow-hidden bg-light" style={{ aspectRatio: '4 / 3' }}>
        {body}
        {badge && <span className="badge bg-primary position-absolute top-0 start-0 m-1">{badge}</span>}
        {!disabled && (
          <button type="button" className="btn btn-sm btn-light border position-absolute top-0 end-0 m-1"
            aria-label="Remove photo" onClick={onRemove}>
            <Icon className="bi bi-x-lg" />
          </button>
        )}
      </div>
    </div>
  );

  const cover = { width: '100%', height: '100%', objectFit: 'cover' };

  return (
    <div className="mb-3">
      <span className="form-label d-block">Photos (up to {MAX_HOSTEL_IMAGES})</span>
      {total > 0 && (
        <div className="row g-2 mb-2">
          {keptSaved.map((img, i) => tile(
            `saved-${img.id}`,
            <AuthImage src={img.url} alt={`Hostel photo ${i + 1}`} className="w-100 h-100"
              fallback={<div className="d-flex h-100 align-items-center justify-content-center text-muted small">Loading…</div>} />,
            () => onRemoveSaved?.(img.id),
            i === 0 ? 'Cover' : null
          ))}
          {pending.map((file, i) => tile(
            `pending-${file.name}-${i}`,
            previews[i]
              ? <img src={previews[i]} alt={file.name} style={cover} />
              : <div className="d-flex h-100 align-items-center justify-content-center text-muted small">…</div>,
            () => onRemovePending?.(i),
            keptSaved.length === 0 && i === 0 ? 'Cover' : null
          ))}
        </div>
      )}
      <input ref={inputRef} id="hostel-images" type="file" accept="image/jpeg,image/png,image/webp" multiple
        className="form-control" onChange={choose} disabled={disabled || remaining <= 0} />
      <div className="form-text">
        {remaining > 0
          ? `JPG, PNG or WEBP, up to 5 MB each. ${remaining} ${remaining === 1 ? 'slot' : 'slots'} left. The first photo is used on hostel cards.`
          : `All ${MAX_HOSTEL_IMAGES} photo slots are used. Remove one to add another.`}
      </div>
    </div>
  );
}

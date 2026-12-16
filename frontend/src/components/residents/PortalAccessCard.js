import { useState } from 'react';
import useApi from '../../hooks/useApi';
import { residentApi } from '../../services/endpoints';
import { errorMessage } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Icon from '../common/Icon';
import { dateTime } from '../../utils/format';

/**
 * Whether this resident can sign in to the resident app, and the switch to change it.
 *
 * Managers see and use this for their own hostels — they are the supervisors who hand out access —
 * and owners everywhere. Anyone without RESIDENT_PORTAL_MANAGE sees the state but no button.
 */
export default function PortalAccessCard({ residentId, residentName }) {
  const { can } = useAuth();
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const { data, loading, reload } = useApi(() => residentApi.portalAccess(residentId), [residentId]);
  const mayManage = can('RESIDENT_PORTAL_MANAGE');

  const toggle = async () => {
    setBusy(true);
    try {
      await residentApi.setPortalAccess(residentId, !data.enabled);
      notify(data.enabled
        ? `${residentName} can no longer sign in to the app.`
        : `${residentName} can now sign in with ${data.mobile}.`, 'success');
      reload();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !data) return null;

  return (
    <section className="hh-card mb-3">
      <div className="hh-card-header">
        <h2 className="hh-card-title">
          <Icon className="bi bi-phone me-2 text-primary-hh" />Resident app
        </h2>
        {mayManage && (
          <button type="button" disabled={busy}
            className={`btn btn-sm ${data.enabled ? 'btn-light' : 'btn-outline-primary'}`}
            onClick={toggle}>
            {data.enabled ? 'Turn off access' : 'Give app access'}
          </button>
        )}
      </div>
      <dl className="hh-kv">
        <dt>Access</dt>
        <dd>
          {data.enabled
            ? <span className="badge hh-badge hh-badge-success">On</span>
            : <span className="badge hh-badge hh-badge-secondary">Off</span>}
          {data.lockedOut && (
            <span className="badge hh-badge hh-badge-danger ms-1">
              <Icon className="bi bi-lock me-1" />Locked after failed codes
            </span>
          )}
        </dd>
        <dt>Signs in with</dt>
        <dd>{data.mobile || '—'}</dd>
        <dt>Last signed in</dt>
        <dd>{data.lastLoginAt ? dateTime(data.lastLoginAt) : 'Never'}</dd>
        {data.accessExpiresOn && (
          <>
            <dt>Access ends</dt>
            <dd>{data.accessExpiresOn} <span className="small text-muted-hh">(read-only after checkout)</span></dd>
          </>
        )}
      </dl>
      {!data.enabled && (
        <p className="small text-muted-hh px-3 pb-3 mb-0">
          They sign in with their mobile number and a code sent on WhatsApp — there is no password to share.
        </p>
      )}
    </section>
  );
}

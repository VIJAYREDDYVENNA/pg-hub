import { useState } from 'react';
import { useForm } from 'react-hook-form';
import useApi from '../../hooks/useApi';
import { residentPortalApi } from '../../services/endpoints';
import { AsyncContent, EmptyState } from '../../components/common/States';
import ResidentPageHeader from '../../components/resident/ResidentPageHeader';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Icon from '../../components/common/Icon';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../services/apiClient';
import { dateTime } from '../../utils/format';

const CATEGORIES = ['Electrical', 'Plumbing', 'Furniture', 'Cleaning', 'Internet', 'Appliance', 'Other'];

export default function ResidentComplaintsPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const { data, loading, error, reload } = useApi(() => residentPortalApi.complaints(), []);

  const stillOpen = (data || []).filter((c) => !DONE.includes(c.status)).length;

  return (
    <>
      <ResidentPageHeader
        title="Issues"
        subtitle={stillOpen > 0
          ? `${stillOpen} still being looked at.`
          : 'Anything that needs fixing in your room.'}
        actions={!user?.readOnly && (
          <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>
            <Icon className="bi bi-plus-lg me-1" />Report an issue
          </button>
        )}
      />

      <AsyncContent loading={loading} error={error} onRetry={reload}>
        {data?.length ? (
          /* Two columns once there is room, so a long history is not one endless scroll. */
          <div className="row g-3">
            {data.map((c) => (
              <div className="col-12 col-xl-6" key={c.id}>
                <section className="hh-res-card h-100">
                  <div className="hh-res-issue" data-state={stateOf(c.status)}>
                    <div className="d-flex justify-content-between align-items-start gap-2">
                      <div className="min-w-0">
                        <strong className="d-block">{c.title}</strong>
                        <div className="small text-muted-hh">
                          {c.category ? `${c.category} · ` : ''}{dateTime(c.createdAt)}
                        </div>
                      </div>
                      <StatusBadge value={c.status} />
                    </div>
                    {c.description && <p className="small mt-2 mb-0">{c.description}</p>}
                    {c.resolutionNotes && (
                      <div className="alert alert-success py-2 small mt-2 mb-0">
                        <strong>Update from the hostel:</strong> {c.resolutionNotes}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon="bi-tools" title="Nothing reported"
            message="If something in your room needs fixing, let the hostel know here." />
        )}
      </AsyncContent>

      {open && (
        <ComplaintModal
          onClose={() => setOpen(false)}
          onDone={() => { setOpen(false); notify('Reported. The hostel has been told.', 'success'); reload(); }}
          notify={notify}
        />
      )}
    </>
  );
}

/** Backend statuses are OPEN, ASSIGNED, IN_PROGRESS, ON_HOLD, RESOLVED and CLOSED. */
const DONE = ['RESOLVED', 'CLOSED'];

/** Maps a maintenance status onto the colour of the stripe beside the card. */
function stateOf(status) {
  if (DONE.includes(status)) return 'done';
  if (['ASSIGNED', 'IN_PROGRESS'].includes(status)) return 'progress';
  return 'open';
}

function ComplaintModal({ onClose, onDone, notify }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { priority: 'MEDIUM' },
  });

  const submit = async (values) => {
    try {
      await residentPortalApi.raiseComplaint(values);
      onDone();
    } catch (e) {
      notify(errorMessage(e), 'danger');
    }
  };

  return (
    <Modal show title="Report an issue" onClose={onClose}>
      <form onSubmit={handleSubmit(submit)} noValidate>
        <div className="mb-3">
          <label className="form-label" htmlFor="title">What is wrong?</label>
          <input id="title" className="form-control" maxLength={150}
            {...register('title', { required: 'Please describe the problem briefly' })} />
          {errors.title && <div className="text-danger small">{errors.title.message}</div>}
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="category">Category</label>
          <select id="category" className="form-select" {...register('category')}>
            <option value="">Choose…</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="priority">How urgent is it?</label>
          <select id="priority" className="form-select" {...register('priority')}>
            <option value="LOW">Can wait</option>
            <option value="MEDIUM">Normal</option>
            <option value="HIGH">Urgent</option>
          </select>
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="description">More detail (optional)</label>
          <textarea id="description" className="form-control" rows={3} maxLength={2000}
            {...register('description')} />
        </div>
        {/* The room and bed are taken from your stay, so there is nothing to pick here. */}
        <button className="btn btn-primary w-100" disabled={isSubmitting}>
          {isSubmitting ? 'Sending…' : 'Report it'}
        </button>
      </form>
    </Modal>
  );
}

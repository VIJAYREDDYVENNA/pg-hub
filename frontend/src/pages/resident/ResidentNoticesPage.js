import useApi from '../../hooks/useApi';
import { residentPortalApi } from '../../services/endpoints';
import { AsyncContent, EmptyState } from '../../components/common/States';
import ResidentPageHeader from '../../components/resident/ResidentPageHeader';
import { dateTime } from '../../utils/format';

/** Notices the owner has posted, either for this hostel or for all of them. */
export default function ResidentNoticesPage() {
  const { data, loading, error, reload } = useApi(() => residentPortalApi.announcements(50), []);

  return (
    <>
      <ResidentPageHeader title="Notices" subtitle="Announcements from your hostel." />
      <AsyncContent loading={loading} error={error} onRetry={reload}>
        {data?.length ? (
          /* Capped width: a notice is prose, and prose set across a whole laptop screen is hard
             to read. The column stays left-aligned under the heading. */
          <section className="hh-res-card" style={{ maxWidth: '72ch' }}>
            {data.map((a) => (
              <article key={a.id} className="hh-res-notice">
                <strong>{a.title}</strong>
                <time>{dateTime(a.createdAt)}</time>
                <p>{a.body}</p>
              </article>
            ))}
          </section>
        ) : (
          <EmptyState icon="bi-megaphone" title="No notices"
            message="Announcements from your hostel will show up here." />
        )}
      </AsyncContent>
    </>
  );
}

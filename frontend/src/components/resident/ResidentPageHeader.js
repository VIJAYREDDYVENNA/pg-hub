/**
 * The heading of a resident page: a real title with room to breathe, and an optional action on the
 * right. The staff PageHeader is not reused here — it carries breadcrumbs and a page icon that the
 * resident app, which is five flat sections, has no use for.
 */
export default function ResidentPageHeader({ title, subtitle, actions }) {
  return (
    <div className="hh-res-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="d-flex gap-2">{actions}</div>}
    </div>
  );
}

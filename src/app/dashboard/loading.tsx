export default function DashboardLoading() {
  return (
    <section className="panel" role="status" aria-live="polite">
      <p>Loading your workspace…</p>
      <div aria-hidden="true">
        <div className="loading-line short" />
        <div className="loading-line" />
        <div className="loading-line" />
      </div>
    </section>
  );
}

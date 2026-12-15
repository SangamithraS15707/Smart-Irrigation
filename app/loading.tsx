export default function Loading() {
  return (
    <main className="loading-screen" aria-busy="true" aria-label="Loading SmartFarm">
      <div className="loading-brand"><span className="app-brand__mark"><span /></span><span className="app-brand__text">Smart<span>Farm</span></span></div>
      <div className="loading-layout">
        <div className="loading-sidebar surface">
          {[0, 1, 2, 3, 4].map((item) => <span className="skeleton" key={item} />)}
        </div>
        <section className="loading-content">
          <div className="skeleton loading-title" />
          <div className="loading-metrics">
            {[0, 1, 2, 3].map((item) => <div className="surface skeleton loading-metric" key={item} />)}
          </div>
          <div className="surface skeleton loading-panel" />
        </section>
      </div>
    </main>
  );
}

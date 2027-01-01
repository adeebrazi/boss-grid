// Grey placeholders in the shape of what is loading. Screen readers hear "Loading" once.

function Card() {
  return (
    <div className="skeleton-card" aria-hidden="true">
      <span className="sk sk-img" />
      <span className="sk sk-title" />
      <span className="sk sk-line" />
      <span className="sk sk-short" />
      <span className="sk-row"><span className="sk" /><span className="sk" /><span className="sk" /></span>
      <span className="sk sk-btn" />
    </div>
  );
}

// A grid of listing (or seller) cards; className picks the same grid the real cards use.
export function SkeletonCards({ count = 8, className = 'hall-grid acc-grid' }: { count?: number; className?: string }) {
  return (
    <div className={className} role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => <Card key={i} />)}
    </div>
  );
}

// The account and clan lists: a filter panel and the cards.
export function SkeletonBrowse() {
  return (
    <div className="browse">
      <div className="skeleton-card sk-side" aria-hidden="true">
        <span className="sk sk-title" /><span className="sk sk-btn" /><span className="sk sk-short" /><span className="sk sk-line" /><span className="sk sk-btn" />
      </div>
      <SkeletonCards />
    </div>
  );
}

// One account, clan or seller page: a title, a picture and the facts beside it.
export function SkeletonPage() {
  return (
    <section className="section" role="status" aria-label="Loading">
      <div className="container" aria-hidden="true">
        <span className="sk sk-short" />
        <span className="sk sk-h1" style={{ marginTop: '1rem' }} />
        <div className="skeleton-page">
          <span className="sk sk-img" />
          <div className="skeleton-card">
            <span className="sk sk-title" /><span className="sk sk-line" /><span className="sk sk-line" /><span className="sk sk-short" />
            <span className="sk-row"><span className="sk" /><span className="sk" /><span className="sk" /></span>
            <span className="sk sk-btn" /><span className="sk sk-btn" />
          </div>
        </div>
      </div>
    </section>
  );
}

// Rows such as orders or cart lines.
export function SkeletonRows({ count = 3 }: { count?: number }) {
  return (
    <div className="grid" role="status" aria-label="Loading" style={{ gridTemplateColumns: 'minmax(0, 1fr)', gap: '.75rem' }}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton-card" aria-hidden="true"><span className="sk sk-title" /><span className="sk sk-line" /><span className="sk sk-short" /></div>
      ))}
    </div>
  );
}

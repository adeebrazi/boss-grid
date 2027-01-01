import { Star } from 'lucide-react';

// An average such as 4.3 shown as five stars, filled up to the nearest whole star.
export default function Stars({ rating, count }: { rating: number | null; count: number }) {
  if (!count || rating === null) return <span className="stars muted">No ratings yet</span>;
  return (
    <span className="stars" aria-label={`Rated ${rating} out of 5 by ${count} buyer${count === 1 ? '' : 's'}`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden="true" className={n <= Math.round(rating) ? 'on' : undefined} />)}
      <b>{rating}</b> <small>({count})</small>
    </span>
  );
}

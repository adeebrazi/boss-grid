import { Clock } from 'lucide-react';

// A small detail the buyer opens when they want it.
export default function DeliveryTime() {
  return (
    <details className="delivery">
      <summary className="btn btn-ghost btn-sm"><Clock size={14} aria-hidden="true" /> Delivery time</summary>
      <p>12 to 24 hrs after we receive the payment.</p>
    </details>
  );
}

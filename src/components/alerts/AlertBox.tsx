import AlertForm from './AlertForm';

// The alert form as a card, for the places where people may not find what they want.
export default function AlertBox(choice: { hall?: number; price?: number | null }) {
  return (
    <div className="card alert-box">
      <h2>Tell me when it's listed</h2>
      <p className="muted">Pick a Town Hall and your budget. The moment a Clash of Clans account that fits is listed, we email you.</p>
      <AlertForm {...choice} />
    </div>
  );
}

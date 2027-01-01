import { Check, ExternalLink, EyeOff, X } from 'lucide-react';
import { Link } from 'react-router';
import { priceText, websitePrice } from '../../lib/catalogue';
import { label, reference } from '../../lib/listing';
import { MASKING, publicPhoto } from '../../lib/photos';
import Gallery from '../catalogue/Gallery';
import { Collection } from '../items/Items';

type Row = Record<string, string | number | boolean | null>;
export type Photo = { id: number; category: string; status: string; original_path: string; public_path: string | null };
export type Listing = Row & { id: number; status: string; items: string[]; photos: Photo[] };

const rupees = (n: unknown) => (n ? `₹${Number(n).toLocaleString('en-IN')}` : '—');
const live = (s: string) => s === 'listing_approved' || s === 'availability_confirmed';

type Props = {
  l: Listing; seller: string; moves: string[];
  onStatus: (status: string) => void; onCheck: (check: 'evidence' | 'ownership', done: boolean) => void;
  onHide: (photo: Photo) => void; onReject: (photo: Photo) => void; onTag?: () => void; // admins only
  privateNote?: string; // the seller's own contact details, read by super admins only
};

// One listing as staff check it: the pictures first, then the two marks, then what to do with it.
export default function ListingReview({ l, seller, moves, onStatus, onCheck, onHide, onReject, onTag, privateNote }: Props) {
  const clan = l.kind === 'clan';
  const shown = l.photos.filter((p) => p.status === 'approved' && p.public_path);
  const other = l.photos.filter((p) => !shown.includes(p));
  const title = `${reference(l.id)} · ${l.name || 'No name given'}`;
  const facts: [string, string][] = [
    ...(clan
      ? [['Clan level', `${l.clan_level}`], ['Members', `${l.clan_members}/50`], ['War league', `${l.clan_league || 'Unranked'}`]] as [string, string][]
      : [['Town Hall', `${l.town_hall}`], ['XP level', `${l.xp}`], ['War stars', `${l.war_stars ?? '—'}`]] as [string, string][]),
    ['Seller expects', rupees(l.expected_price)],
    ['Shown on site', priceText(websitePrice(String(l.expected_price ?? '')))],
  ];
  const closed = ['rejected', 'withheld', 'withdrawn'].includes(l.status);
  const actions = (p: Photo) => (
    <>
      {MASKING && <button className="btn btn-ghost btn-sm" type="button" onClick={() => onHide(p)}><EyeOff size={14} aria-hidden="true" /> Hide text</button>}
      {p.status !== 'rejected' && <button className="btn btn-ghost btn-sm danger" type="button" onClick={() => onReject(p)}><X size={14} aria-hidden="true" /> Reject photo</button>}
    </>
  );

  return (
    <article className="card review" aria-label={title}>
      <header>
        <div>
          <h3>{title}</h3>
          <p className="muted">{seller} · token <code>{l.token}</code></p>
        </div>
        <div className="actions flex-wrap">
          {l.duplicate && <span className="status-chip warn">Also listed by another seller</span>}
          <span className={`status-chip ${live(l.status) ? 'open' : ''}`}>{label(l.status)}</span>
          {live(l.status) && shown.length > 0 && (
            <Link className="btn btn-ghost btn-sm" to={clan ? `/clans/${encodeURIComponent(String(l.token))}` : `/accounts/${encodeURIComponent(String(l.token))}`}><ExternalLink size={14} aria-hidden="true" /> Public page</Link>
          )}
        </div>
      </header>
      {l.reviewer_note && <p className="notice">Note: {l.reviewer_note}</p>}

      <div className="review-body">
        <section aria-label="Screenshots">
          {shown.length > 0 ? (
            <Gallery shots={shown.map((p) => publicPhoto(p.public_path!))} name={reference(l.id)}
              below={(i) => <div className="actions flex-wrap review-photo"><span className="muted">{shown[i].category}</span>{actions(shown[i])}</div>} />
          ) : <p className="muted">No public screenshots.</p>}
          {other.map((p) => <div key={p.id} className="actions flex-wrap review-photo"><span className="muted">{p.category}: {p.status}</span>{actions(p)}</div>)}
        </section>

        <section aria-label="Details">
          <dl className="review-facts">
            {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
          </dl>
          {l.notes && <p><strong>Public note:</strong> {l.notes}</p>}
          {privateNote && <p className="notice"><strong>Seller's private details (super admins only):</strong> {privateNote}</p>}
          <details>
            <summary>Claimed items ({l.items?.length ?? 0})</summary>
            <Collection ids={l.items ?? []} levels={(l.hero_levels ?? {}) as unknown as Record<string, number>} />
          </details>
          {onTag && <button className="btn btn-ghost btn-sm" type="button" onClick={onTag}>Show {clan ? 'clan' : 'player'} tag</button>}
        </section>
      </div>

      {l.status !== 'withdrawn' && (
        <footer>
          {!['rejected', 'withheld'].includes(l.status) && (
            <div className="actions flex-wrap" role="group" aria-label="Checks">
              {([['evidence', 'Evidence reviewed', l.evidence_ok], ['ownership', 'Ownership verified', l.ownership_ok]] as const).map(([check, name, done]) => (
                <button key={check} className={`btn btn-sm ${done ? 'btn-primary' : 'btn-ghost'}`} type="button" aria-pressed={!!done}
                  disabled={check === 'ownership' && !l.evidence_ok} title={check === 'ownership' && !l.evidence_ok ? 'Mark the evidence first' : undefined}
                  onClick={() => onCheck(check, !done)}>
                  <Check size={14} aria-hidden="true" /> {name}
                </button>
              ))}
            </div>
          )}
          <div className="actions flex-wrap" role="group" aria-label="Change status">
            {moves.map((s) => (
              <button key={s} className={`btn btn-ghost btn-sm${closed || s === 'availability_confirmed' || s === 'listing_approved' ? '' : ' danger'}`} type="button" onClick={() => onStatus(s)}>
                {s === 'submitted' ? 'Publish again' : s === 'availability_confirmed' ? 'Confirm available' : s === 'listing_approved' ? 'Remove “available”' : s === 'changes_requested' ? 'Ask for changes' : s === 'rejected' ? 'Reject listing' : 'Put on hold'}
              </button>
            ))}
          </div>
        </footer>
      )}
    </article>
  );
}

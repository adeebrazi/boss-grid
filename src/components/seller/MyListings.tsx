import { ArrowLeft, BadgeCheck, Camera, Check, Copy, ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { priceText, websitePrice } from '../../lib/catalogue';
import { contactLink } from '../../lib/contact';
import type { Draft } from '../../lib/draft';
import { publicPhoto } from '../../lib/photos';
import type { Sale } from '../../lib/saleState';
import { tier, townHallArt } from '../../lib/townhall';
import Gallery from '../catalogue/Gallery';
import ShareButton from '../catalogue/ShareButton';
import { Collection } from '../items/Items';

export type Photo = { id: number; category: string; status: string; original_path: string; public_path: string | null };
export type Listing = {
  id: number; token: string; status: string; reviewer_note: string | null; kind: Draft['kind']; name: string;
  town_hall: number | null; xp: number | null; war_stars: number | null; clan_level: number | null; clan_league: string; clan_members: number | null;
  notes: string; expected_price: number | null; items: string[]; photos: Photo[]; tag_enc: string | null; cover_photo: number | null;
  hero_levels: Record<string, number>; gems: number | null; capital_hall: number | null; war_wins: number | null;
};
const title = (l: Listing) => l.token;
const level = (l: Listing) => (l.kind === 'clan' ? `Level ${l.clan_level}` : `TH${l.town_hall}`);
// The seller's chosen picture, otherwise the first one: the same order the public lists use.
const banner = (l: Listing) => {
  const shown = l.photos.filter((p) => p.status === 'approved' && p.public_path).sort((a, b) => a.id - b.id);
  return shown.find((p) => p.id === l.cover_photo) ?? shown[0];
};
// Only a listing the public can open has a link worth sharing.
const sharePath = (l: Listing, sale: Sale) =>
  sale === 'open' && (l.status === 'listing_approved' || l.status === 'availability_confirmed') && banner(l)
    ? l.kind === 'clan' ? `/clans/${encodeURIComponent(l.token)}` : `/accounts/${encodeURIComponent(l.token)}`
    : null;

type Actions = { onEdit: () => void; onSold: () => void; onDelete: () => void };

export function ListingCard({ l, text, sale, onOpen, onEdit, onSold, onDelete }: { l: Listing; text: string; sale: Sale; onOpen: () => void } & Actions) {
  const shot = banner(l);
  const image = shot ? publicPhoto(shot.public_path!) : townHallArt(l.town_hall ?? 0);
  const share = sharePath(l, sale);
  return (
    <article className={`card hall-card tier-${tier(l.town_hall ?? 0)}`}>
      <button className="hall-stage my-open" type="button" aria-label={`Details of ${title(l)}`} onClick={onOpen}>
        {image && <img className={shot ? 'banner' : undefined} src={image} alt="" loading="lazy" />}
        <span className="th-badge">{level(l)}</span>
        <span className="shot-count"><Camera size={14} aria-hidden="true" /> {l.photos.length}</span>
      </button>
      <div className="hall-body">
        <h3><button className="my-open" type="button" onClick={onOpen}>{title(l)}</button></h3>
        <p><span className={`status-chip ${sale}`}>{text}</span></p>
        <p className="price">{priceText(websitePrice(String(l.expected_price ?? '')))}</p>
        <div className="hall-actions mt-auto">
          {sale === 'open' ? (
            <>
              <button className="btn btn-ghost btn-sm" type="button" onClick={onEdit}><Pencil size={14} aria-hidden="true" /> Edit</button>
              <button className="btn btn-primary btn-sm" type="button" onClick={onSold}><BadgeCheck size={14} aria-hidden="true" /> Mark as sold</button>
            </>
          ) : (
            <button className="btn btn-ghost btn-sm" type="button" onClick={onOpen}>View details</button>
          )}
          {share && <ShareButton path={share} name={title(l)} />}
          {sale !== 'reserved' && (
            <button className="btn btn-ghost btn-sm" type="button" aria-label={`Delete ${title(l)}`} title="Delete" onClick={onDelete}><Trash2 size={14} aria-hidden="true" /></button>
          )}
        </div>
      </div>
    </article>
  );
}

// Only the seller and super admins can read these (listing_notes row-level security).
// The pencil turns the text into a box in the same place; its Save button turns back into the pencil.
function ContactDetails({ note, onSave }: { note: string; onSave: (event: FormEvent<HTMLFormElement>) => void }) {
  const [editing, setEditing] = useState(!note);
  const link = contactLink(note);
  const copy = () => navigator.clipboard.writeText(note).then(
    () => toast.success('Contact details copied.'),
    () => toast.error('Could not copy. Select the text and copy it.'),
  );
  function save(event: FormEvent<HTMLFormElement>) {
    onSave(event);
    setEditing(false);
  }
  return (
    <form className="form contact-box" onSubmit={save}>
      <div className="contact-head">
        <h3>Contact details</h3>
        {editing
          ? <button key="save" className="btn btn-primary btn-sm" type="submit"><Check size={14} aria-hidden="true" /> Save</button>
          : <button key="edit" className="icon-btn" type="button" aria-label="Edit contact details" title="Edit" onClick={(e) => { e.preventDefault(); setEditing(true); }}><Pencil size={15} aria-hidden="true" /></button>}
      </div>
      {editing ? (
        <textarea className="input" name="note" rows={3} maxLength={600} defaultValue={note} placeholder="Add contact details" aria-label="Contact details" autoFocus={!!note} />
      ) : (
        <>
          <p className="contact-text">{note}</p>
          <div className="actions flex-wrap">
            {link && <a className="btn btn-primary btn-sm" href={link} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden="true" /> Open</a>}
            <button className="btn btn-ghost btn-sm" type="button" onClick={copy}><Copy size={14} aria-hidden="true" /> Copy</button>
          </div>
        </>
      )}
    </form>
  );
}

type DetailProps = Actions & {
  l: Listing; text: string; sale: Sale; note: string;
  onBack: () => void; onWithdraw: () => void; onDeletePhoto: (photo: Photo) => void; onBanner: (photo: Photo) => void;
  onAddTag: (event: FormEvent<HTMLFormElement>) => void; onSaveNote: (event: FormEvent<HTMLFormElement>) => void;
};

export function ListingDetail({ l, text, sale, note, onBack, onEdit, onSold, onDelete, onWithdraw, onDeletePhoto, onBanner, onAddTag, onSaveNote }: DetailProps) {
  const clan = l.kind === 'clan';
  const share = sharePath(l, sale);
  const chosen = banner(l)?.id;
  const shots = l.photos.filter((p) => p.status === 'approved' && p.public_path)
    .sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen) || a.id - b.id).map((p) => publicPhoto(p.public_path!));
  const facts: [string, string | number][] = [
    ...(clan
      ? [['Clan level', l.clan_level ?? '—'], ['Members', `${l.clan_members ?? '—'}/50`], ['CWL league', l.clan_league || 'Unranked'], ['Capital hall', l.capital_hall ?? '—'], ['War wins', l.war_wins ?? '—']]
      : [['Town Hall', l.town_hall ?? '—'], ['XP level', l.xp ?? '—'], ['War stars', l.war_stars ?? '—'], ['Gems', l.gems ?? '—']]) as [string, string | number][],
    ['Your price', l.expected_price ? `₹${l.expected_price.toLocaleString('en-IN')}` : '—'],
    ['Buyers see', priceText(websitePrice(String(l.expected_price ?? '')))],
  ];
  const levels = l.hero_levels ?? {};
  const noLevels = !clan && Object.keys(levels).length === 0 && l.items.length > 0;
  return (
    <>
      <div className="my-top">
        <button className="btn btn-ghost btn-sm" type="button" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" /> All listings</button>
        <div className="actions flex-wrap">
          {share && <Link className="btn btn-ghost btn-sm" to={share}><ExternalLink size={14} aria-hidden="true" /> Public page</Link>}
          {share && <ShareButton path={share} name={title(l)} />}
          {sale === 'open' && <button className="btn btn-primary btn-sm" type="button" onClick={onEdit}><Pencil size={14} aria-hidden="true" /> Edit</button>}
          {sale === 'open' && <button className="btn btn-ghost btn-sm" type="button" onClick={onSold}><BadgeCheck size={14} aria-hidden="true" /> Mark as sold</button>}
        </div>
      </div>

      <div className="my-detail">
      <aside className="card form my-private">
        <h2>Private <small className="muted">only you and the super admins see this</small></h2>
        <p className="muted">Never write passwords, OTPs or recovery codes.</p>
        <p><strong>{clan ? 'Clan' : 'In-game'} name:</strong> {l.name || 'Not given'}</p>
        <ContactDetails key={l.id} note={note} onSave={onSaveNote} />
        {!clan && !l.tag_enc && (
          <form className="form" onSubmit={onAddTag}>
            <label className="field">Player tag (optional)<input className="input" name="tag" placeholder="#2PYLQ…" required maxLength={16} /></label>
            <p className="muted">Used only to stop the same account being listed twice. It cannot be changed once added.</p>
            <button className="btn btn-ghost btn-sm" type="submit">Add player tag</button>
          </form>
        )}
      </aside>
      <div className="my-main">
      <div className="card form">
        <div className="my-title"><h2>{title(l)}</h2><span className={`status-chip ${sale}`}>{text}</span></div>
        {sale === 'reserved' && <p className="notice">An order is in progress, so this listing cannot be changed until the team completes or cancels it.</p>}
        {l.reviewer_note && <p className="notice">Note from the team: {l.reviewer_note}</p>}
        <dl className="stat-tiles">
          {facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl>
        {l.notes && <p><strong>Note for buyers:</strong> {l.notes}</p>}
      </div>

      <div className="card form">
        <h2>Screenshots <small className="muted">{l.photos.length}</small></h2>
        {l.photos.length === 0 ? <p className="muted">No screenshots, so buyers cannot see this listing. Use Edit to add some.</p> : <Gallery shots={shots} name={title(l)} />}
        {l.photos.length > 0 && (
          <details>
            <summary>Manage screenshots and banner</summary>
            <p className="muted">The banner is the picture buyers see first.</p>
            <ul className="thumbs">
              {l.photos.map((p) => (
                <li key={p.id}>
                  {p.status === 'approved' && p.public_path && <img src={publicPhoto(p.public_path)} alt={`${p.category} screenshot`} loading="lazy" />}
                  <small>{p.category}{p.status !== 'approved' && `: ${p.status}`}</small>{' '}
                  {sale === 'open' && p.status === 'approved' && (
                    <button className={`btn btn-sm ${p.id === chosen ? 'btn-primary' : 'btn-ghost'}`} type="button" aria-pressed={p.id === chosen} onClick={() => onBanner(p)}>
                      {p.id === chosen ? 'Banner ✓' : 'Set as banner'}
                    </button>
                  )}{' '}
                  {sale === 'open' && <button className="btn btn-ghost btn-sm" type="button" onClick={() => onDeletePhoto(p)}>Delete</button>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {l.items.length > 0 && (
        <div className="card form">
          <h2>Collection</h2>
          {noLevels && <p className="notice">Hero levels are not saved for this listing yet. Press Edit, check the sliders, and save to show them to buyers.</p>}
          <Collection ids={l.items} levels={levels} />
        </div>
      )}

      <div className="actions flex-wrap">
        {sale === 'open' && <button className="btn btn-ghost btn-sm" type="button" onClick={onWithdraw}>Withdraw listing (not sold)</button>}
        {sale !== 'reserved' && <button className="btn btn-ghost btn-sm" type="button" onClick={onDelete}><Trash2 size={14} aria-hidden="true" /> Delete listing</button>}
      </div>
      </div>
      </div>
    </>
  );
}

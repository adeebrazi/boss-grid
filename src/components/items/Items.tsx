import { Check } from 'lucide-react';
import { useState } from 'react';
import { useAutoScroll } from '../../lib/autoScroll';
import type { ReactNode } from 'react';
import { grouped, heroArt, HEROES, itemImage } from '../../lib/coc';
import type { Item } from '../../lib/coc';

// Heroes have no picture of their own, so their classic look stands in.
const picture = (id: string) => (id.includes('-') ? itemImage(id) : heroArt(id));

type PickerProps = { label: string; items: Item[]; picked: string[]; onChange: (picked: string[]) => void; wide?: boolean; required?: boolean; below?: (id: string) => ReactNode };

export function Picker({ label, items, picked, onChange, wide, required, below }: PickerProps) {
  const [query, setQuery] = useState('');
  const ids = items.map((i) => i.id);
  const count = ids.filter((id) => picked.includes(id)).length;
  const shown = items.filter((i) => i.name.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id: string) => onChange(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]);
  return (
    <fieldset className="picker">
      <legend className={required ? 'req' : undefined}>
        {label} <b>{count}/{items.length}</b>
      </legend>
      <div className="picker-tools">
        {items.length > 20 && <input className="input" type="search" aria-label={`Search ${label}`} placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} />}
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => onChange([...new Set([...picked, ...shown.map((i) => i.id)])])}>Select all</button>
        {count > 0 && <button className="btn btn-ghost btn-sm" type="button" onClick={() => onChange(picked.filter((id) => !ids.includes(id)))}>Clear</button>}
      </div>
      <div className={`tiles${wide ? ' wide' : ''}`}>
        {shown.map((item) => {
          const on = picked.includes(item.id);
          const src = picture(item.id);
          const tile = (
            <button key={item.id} type="button" className={`tile${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(item.id)}>
              {src && <img src={src} alt="" loading="lazy" />}
              <span>{item.name}</span>
              {on && <Check className="tick" aria-hidden="true" />}
            </button>
          );
          return below ? <div key={item.id} className="tile-cell">{tile}{below(item.id)}</div> : tile;
        })}
      </div>
    </fieldset>
  );
}

// One section. Five or more items slide (on phones; hero skins everywhere) and can be scrolled by hand.
function Row({ items, g, className = '' }: { items: Item[]; g: number; className?: string }) {
  const slides = items.length >= 5;
  const ref = useAutoScroll<HTMLDivElement>(items.length * 2.5, g % 2 === 1);
  return (
    <div ref={slides ? ref : undefined} className={slides ? `collection-row ${className}` : className || undefined}>
      <ul className="tiles shown">
        {(slides ? [...items, ...items] : items).map((item, i) => {
          const src = picture(item.id);
          const copy = i >= items.length;
          return (
            <li key={i} className={copy ? 'tile copy' : 'tile'} aria-hidden={copy || undefined}>
              {src && <img src={src} alt="" loading="lazy" draggable={false} />}
              <span>{item.name}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// A grid on wide screens. On a phone each section is one row that slides by itself (like "More games"),
// which needs a second, hidden copy of the row so it can loop; the copy is only drawn for sections of 5 or more.
// Hero skins are not a section of their own: tapping a hero opens a sliding row of its skins under the heroes.
export function Collection({ ids, levels }: { ids: string[]; levels?: Record<string, number> }) {
  const [open, setOpen] = useState<string | null>(null);
  const all = grouped(ids);
  const skinsOf = Object.fromEntries(HEROES.map((h) => [h.id, all.find((g) => g.label === `${h.name} skins`)?.items ?? []]));
  const has = new Set(ids);
  const heroes = HEROES.filter((h) => has.has(h.id) || skinsOf[h.id].length > 0);
  const groups = all.filter((g) => g.label !== 'Heroes' && !g.label.endsWith(' skins'));
  if (heroes.length === 0 && groups.length === 0) return <p className="muted">Nothing listed.</p>;

  const shownHero = heroes.find((h) => h.id === open);
  const anySkins = heroes.some((h) => skinsOf[h.id].length > 0);

  return (
    <>
      {heroes.length > 0 && (
        <div className="hero-pick">
          <h3 className="collection-head">Heroes <small>{heroes.filter((h) => has.has(h.id)).length}</small>{anySkins && <span className="muted"> · tap a hero to see its skins</span>}</h3>
          <ul className="tiles shown">
            {heroes.map((h) => {
              const count = skinsOf[h.id].length;
              const src = picture(h.id);
              const body = (
                <>
                  {src && <img src={src} alt="" loading="lazy" />}
                  <span>{h.name}</span>
                  {!!levels?.[h.id] && <b className="tile-level" aria-label={`Level ${levels[h.id]}`}>Lv {levels[h.id]}</b>}
                  {count > 0 && <small className="tile-skins">{count} skin{count === 1 ? '' : 's'}</small>}
                </>
              );
              return count > 0 ? (
                <li key={h.id} className="tile-li">
                  <button type="button" className={`tile${open === h.id ? ' on' : ''}`} aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)}>{body}</button>
                </li>
              ) : <li key={h.id} className="tile">{body}</li>;
            })}
          </ul>
          {shownHero && (
            <>
              <h3 className="collection-head">{shownHero.name} skins <small>{skinsOf[shownHero.id].length}</small></h3>
              <Row items={skinsOf[shownHero.id]} g={0} className="skins-row" key={shownHero.id} />
            </>
          )}
        </div>
      )}
      {groups.map((group, g) => (
        <div key={group.label}>
          <h3 className="collection-head">{group.label} <small>{group.items.length}</small></h3>
          <Row items={group.items} g={g} />
        </div>
      ))}
    </>
  );
}

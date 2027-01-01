import { SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { ACCOUNT_SORTS, CLAN_SORTS, LEAGUES, PRICE_BANDS, PRICE_STOPS, PRICE_TOP, priceRange, priceStop, townHalls } from '../../lib/filters';
import { townHallArt } from '../../lib/townhall';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

// Reads and writes one filter in the address. An empty value removes it.
function useParam() {
  const [params, setParams] = useSearchParams();
  const put = (changes: Record<string, string | number | null>) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '' || value === 0) next.delete(key);
        else next.set(key, String(value));
      }
      return next;
    }, { replace: true });
  return { params, put, clear: () => setParams({}, { replace: true }) };
}

function NumberFilter({ name, label, hint }: { name: string; label: string; hint?: string }) {
  const { params, put } = useParam();
  return (
    <label className="field">
      {label}
      <input className="input" type="number" min={0} inputMode="numeric" placeholder={hint ?? 'Any'} value={params.get(name) ?? ''} onChange={(e) => put({ [name]: e.target.value })} />
    </label>
  );
}

function PriceFilter({ signedIn }: { signedIn: boolean }) {
  const { params, put } = useParam();
  const { min, max } = priceRange(params);
  // While a handle is held the slider keeps its own value; the address (and the list) changes once, on release.
  const [held, setHeld] = useState<[number, number] | null>(null);
  const [lo, hi] = held ?? [priceStop(min), priceStop(max)];
  const last = PRICE_STOPS.length - 1;
  const release = () => {
    if (!held) return;
    put({ min: PRICE_STOPS[held[0]] || null, max: held[1] === last ? null : PRICE_STOPS[held[1]] });
    setHeld(null);
  };
  const ends = { onPointerUp: release, onPointerCancel: release, onTouchEnd: release, onKeyUp: release, onBlur: release };
  return (
    <fieldset className="filter-group" disabled={!signedIn}>
      <legend>Price</legend>
      {!signedIn && <p className="muted"><small>Sign in to see prices and filter by them.</small></p>}
      <div className="price-slider" style={{ '--lo': lo / last, '--hi': hi / last } as React.CSSProperties}>
        <input type="range" min={0} max={last} value={lo} aria-label="Lowest price" aria-valuetext={rupees(PRICE_STOPS[lo])}
          onChange={(e) => setHeld([Math.min(Number(e.target.value), hi - 1), hi])} {...ends} />
        <input type="range" min={0} max={last} value={hi} aria-label="Highest price" aria-valuetext={hi === last ? 'No limit' : rupees(PRICE_STOPS[hi])}
          onChange={(e) => setHeld([lo, Math.max(Number(e.target.value), lo + 1)])} {...ends} />
      </div>
      <p className="filter-range"><span>{rupees(PRICE_STOPS[lo])}</span><span>{hi === last ? `${rupees(PRICE_TOP)}+` : rupees(PRICE_STOPS[hi])}</span></p>
      <div className="chips-row">
        {PRICE_BANDS.map((b) => {
          const on = min === b.min && max === b.max;
          return <button key={b.label} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => put(on ? { min: null, max: null } : { min: b.min, max: b.max === PRICE_TOP ? null : b.max })}>{b.label}</button>;
        })}
      </div>
    </fieldset>
  );
}

// On a phone the panel stays folded behind a Filters button at the top and opens as a popup.
function Panel({ children, count, sorts }: { children: ReactNode; count: number; sorts: Record<string, { label: string }> }) {
  const { params, clear, put } = useParam();
  const [open, setOpen] = useState(false);
  const active = [...params.keys()].filter((k) => k !== 'sort').length;
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);
  return (
    <>
      <button className="btn btn-ghost filters-toggle" type="button" aria-expanded={open} aria-controls="filters-panel" onClick={() => setOpen(true)}>
        <SlidersHorizontal size={16} aria-hidden="true" /> Filters{active > 0 && ` (${active})`}
        <small className="muted">{count} shown</small>
      </button>
      {open && <div className="filters-scrim" aria-hidden="true" onClick={() => setOpen(false)} />}
      <aside id="filters-panel" className={`filters card${open ? ' open' : ''}`} aria-label="Filters">
        <div className="filters-head">
          <h3><SlidersHorizontal aria-hidden="true" /> Filters</h3>
          <button className="filters-clear" type="button" disabled={params.size === 0} onClick={clear}>Clear filters</button>
          <button className="icon-btn filters-close" type="button" aria-label="Close filters" onClick={() => setOpen(false)}><X size={18} aria-hidden="true" /></button>
        </div>
        <p className="muted"><small>{count} shown</small></p>
        <label className="field">
          Sort by
          <select className="input" value={params.get('sort') ?? 'newest'} onChange={(e) => put({ sort: e.target.value === 'newest' ? null : e.target.value })}>
            {Object.entries(sorts).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
          </select>
        </label>
        {children}
        <button className="btn btn-primary filters-done" type="button" onClick={() => setOpen(false)}>Show {count} {count === 1 ? 'result' : 'results'}</button>
      </aside>
    </>
  );
}

// halls: every Town Hall worth offering, with how many are listed and how many wait for screenshots
export function AccountFilters({ halls, signedIn, count }: { halls: { th: number; listed: number; waiting: number }[]; signedIn: boolean; count: number }) {
  const { params, put } = useParam();
  const picked = townHalls(params);
  const pick = useRef<HTMLDetailsElement>(null);
  useEffect(() => { // the side list closes on a click elsewhere
    const close = (e: MouseEvent) => { if (pick.current && !pick.current.contains(e.target as Node)) pick.current.open = false; };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);
  const toggle = (th: number) => put({ th: (picked.includes(th) ? picked.filter((t) => t !== th) : [...picked, th]).sort((a, b) => b - a).join(',') });
  return (
    <Panel count={count} sorts={ACCOUNT_SORTS}>
      <PriceFilter signedIn={signedIn} />
      <details ref={pick} className="filter-group hall-pick">
        <summary>Town Hall {picked.length ? `(${picked.map((t) => `TH${t}`).join(', ')})` : '(all)'}</summary>
        <div className="hall-pick-list">
          {halls.map(({ th, listed, waiting }) => {
            const art = townHallArt(th);
            return (
              <label key={th} className={picked.includes(th) ? 'on' : undefined}>
                <input type="checkbox" checked={picked.includes(th)} onChange={() => toggle(th)} />
                {art && <img src={art} alt="" loading="lazy" />}
                <b>TH{th}</b>
                <small>{listed}{waiting > 0 && ` · +${waiting} awaiting screenshots`}</small>
              </label>
            );
          })}
        </div>
      </details>
      <NumberFilter name="xp" label="XP level more than" />
      <NumberFilter name="gems" label="Minimum gems" />
    </Panel>
  );
}

export function ClanFilters({ signedIn, count }: { signedIn: boolean; count: number }) {
  const { params, put } = useParam();
  return (
    <Panel count={count} sorts={CLAN_SORTS}>
      <PriceFilter signedIn={signedIn} />
      <NumberFilter name="level" label="Clan level at least" />
      <NumberFilter name="capital" label="Clan Capital hall at least" />
      <label className="field">
        CWL league at least
        <select className="input" value={params.get('league') ?? ''} onChange={(e) => put({ league: e.target.value })}>
          <option value="">Any league</option>
          {LEAGUES.map((l) => <option key={l}>{l}</option>)}
        </select>
      </label>
      <NumberFilter name="wins" label="War wins at least" />
      <NumberFilter name="members" label="Members at least" />
    </Panel>
  );
}

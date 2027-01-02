import { motion, MotionConfig } from 'framer-motion';
import { Castle, Check, ImagePlus, Lock, Shield, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { heroMax } from '../../lib/unlocks';
import { LEAGUES } from '../../lib/filters';
import { ARMY, BUILDER_HALLS, CAPITAL, HEROES, SCENERIES, gearFor, grouped, prune, skinsOf, unlocked, unlockedOnly } from '../../lib/coc';
import { DRAFT_KEY, EMPTY_DRAFT } from '../../lib/draft';
import type { Draft } from '../../lib/draft';
import { MASKING, deleteOriginal, toJpeg, uploadOriginal, uploadPublic } from '../../lib/photos';
import { priceText, websitePrice } from '../../lib/catalogue';
import { report, supabase } from '../../lib/supabase';
import { tagProblem } from '../../lib/tag';
import { tier, townHallArt } from '../../lib/townhall';
import Redact from '../admin/Redact';
import { Collection, Picker } from '../items/Items';
import { ask } from '../../lib/ask';

type Shot = { key: string; blob: Blob; url: string; category: string };

const MAX_PHOTO = 4 * 1024 * 1024;
const MIN_SHOTS = 1;
const MAX_SHOTS = 8;
const CATEGORIES = ['Home Village', 'Profile', 'Heroes', 'Troops', 'Spells', 'Pets', 'Equipment', 'Sceneries', 'Skins', 'Builder Base', 'Other'];
const STEPS = {
  account: ['Basics', 'Heroes', 'Equipment', 'Skins', 'Army', 'Sceneries', 'Photos', 'Price & send'],
  clan: ['Basics', 'Clan Capital', 'Photos', 'Price & send'],
};

type Props = {
  userId: string;
  start: Draft;
  editing: { id: number; photos: { id: number; category: string; url: string | null }[] } | null;
  onClose: (changed: boolean) => void;
  practice?: boolean; // nothing is sent or saved
};

export default function ListingWizard({ userId, start: first, editing, onClose, practice }: Props) {
  const [start] = useState(first); // as it was when the form opened: what "changed" is measured against
  const [draft, setDraft] = useState(start);
  const [tag, setTag] = useState(''); // private: never written to this device's storage
  const [step, setStep] = useState(0);
  const [shots, setShots] = useState<Shot[]>([]);
  const [queue, setQueue] = useState<{ key: string; file: File }[]>([]);
  const [category, setCategory] = useState('Home Village');
  const [sending, setSending] = useState(false);

  const clan = draft.kind === 'clan';
  const kept = editing?.photos.length ?? 0; // already on the listing: editing never removes them
  const steps = STEPS[draft.kind];
  const at = steps[step];
  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));
  const th = clan ? 0 : draft.town_hall;
  const pick = (items: string[]) => set({ items: prune(items, th) });
  function pickHall(level: number) {
    const items = prune(draft.items, level);
    if (items.length < draft.items.length) toast.info(`Removed ${draft.items.length - items.length} pick(s) that Town Hall ${level} cannot have.`);
    set({ town_hall: level, items });
  }
  const heroes = HEROES.filter((h) => draft.items.includes(h.id));
  // A picked hero's level: what the seller set, or the most the Town Hall allows, never above that.
  const levelOf = (id: string) => Math.min(draft.hero_levels[id] ?? heroMax(id, th), heroMax(id, th));
  const setLevel = (id: string, n: number) => set({ hero_levels: { ...draft.hero_levels, [id]: Math.max(1, Math.min(heroMax(id, th), Math.round(n) || 1)) } });
  function levelControl(id: string) {
    const max = heroMax(id, th);
    if (!max || !draft.items.includes(id)) return null;
    const name = HEROES.find((h) => h.id === id)?.name;
    return (
      <div className="hero-level">
        <input type="range" min={1} max={max} value={levelOf(id)} aria-label={`${name} level`} onChange={(e) => setLevel(id, Number(e.target.value))} />
        <input className="input" type="number" min={1} max={max} value={levelOf(id)} aria-label={`${name} level, typed`} onFocus={(e) => e.target.select()} onChange={(e) => setLevel(id, Number(e.target.value))} />
        <small>/ {max}</small>
      </div>
    );
  }

  useEffect(() => {
    if (practice || editing || draft === EMPTY_DRAFT) return; // opening a blank form keeps the saved draft
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // storage blocked: the draft lives only while the page is open
    }
  }, [draft, editing, practice]);

  // What is still missing on a step, in the seller's words.
  function missing(name: string): string | null {
    if (name === 'Basics') {
      const wrong = !editing && tag.trim() ? tagProblem(tag, draft.kind) : null;
      if (wrong) return wrong;
      if (clan) return draft.clan_level && draft.clan_members ? null : 'Enter the clan level and member count.';
      if (!draft.town_hall) return 'Pick a Town Hall.';
      return draft.xp ? null : 'Enter the XP level.';
    }
    if (name === 'Heroes' && heroes.length === 0 && unlocked('barbarian_king', th)) return 'Pick at least one unlocked hero.';
    if (name === 'Photos') {
      if (queue.length > 0) return 'Finish checking the photos first.';
      const total = shots.length + kept;
      if (total < MIN_SHOTS) return MIN_SHOTS === 1 ? 'Add at least 1 screenshot.' : `Add at least ${MIN_SHOTS} screenshots (${total}/${MIN_SHOTS} added).`;
      if (total > MAX_SHOTS) return `A listing can have at most ${MAX_SHOTS} screenshots.`;
      return null;
    }
    return null;
  }

  function go(to: number) {
    // an existing listing can be edited in any order; everything is checked when saving
    const problem = !editing && to > step ? missing(at) : null;
    if (problem) return void toast.error(problem);
    setStep(to);
  }

  function addFiles(files: FileList | null) {
    const images = [...(files ?? [])].filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type));
    if (files && images.length < files.length) toast.error('Only PNG, JPEG or WebP pictures.');
    const room = Math.max(0, MAX_SHOTS - kept - shots.length - queue.length);
    if (images.length > room) toast.error(`A listing can have at most ${MAX_SHOTS} screenshots.`);
    const chosen = images.slice(0, room);
    if (MASKING) return setQueue((q) => [...q, ...chosen.map((file) => ({ key: crypto.randomUUID(), file }))]);
    chosen.forEach((file) => toJpeg(file).then(keepAsIs, () => toast.error(`Could not read ${file.name}.`)));
  }

  // With masking on, only the copy with names and tags hidden is kept and uploaded.
  function keep(blob: Blob) {
    keepAsIs(blob);
    setQueue((q) => q.slice(1));
  }

  function keepAsIs(blob: Blob) {
    if (blob.size > MAX_PHOTO) toast.error('Photos can be at most 4 MB.');
    else setShots((s) => [...s, { key: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), category: clan ? 'Clan' : category }]);
  }

  async function close() {
    const changed = editing && (draft !== start || shots.length > 0 || queue.length > 0);
    if (!changed || (await ask({ title: 'Leave without saving?', message: 'Your changes to this listing will be lost.', confirm: 'Leave', cancel: 'Keep editing', danger: true }))) onClose(false);
  }

  async function submit() {
    const bad = steps.findIndex((s) => missing(s));
    if (bad >= 0) {
      setStep(bad);
      return void toast.error(missing(steps[bad]));
    }
    if (practice) return void toast.success('Practice finished. Nothing was sent.');
    if (!supabase) return;
    setSending(true);
    const { xp, war_stars, town_hall, clan_level, clan_members, expected_price, private_note, gems, capital_hall, war_wins, ...rest } = draft;
    const levels = Object.fromEntries(heroes.filter((h) => heroMax(h.id, th)).map((h) => [h.id, levelOf(h.id)]));
    const numbers = clan ? { clan_level, clan_members, capital_hall: capital_hall || null, war_wins: war_wins || null } : { town_hall, xp, war_stars: war_stars || null, gems: gems || null };
    const saved = await supabase.rpc('save_listing', {
      p_id: editing?.id ?? null,
      p_tag: editing ? null : tag,
      // hero levels only for picked heroes, filled in where the seller left the slider alone
      p: { ...rest, ...numbers, hero_levels: clan ? {} : levels, expected_price: expected_price || null },
    });
    if (!report(saved)) return setSending(false);
    // kept apart from the listing, so only the seller and super admins can read it; untouched notes are left alone
    if (editing ? private_note !== start.private_note : private_note) report(await supabase.rpc('set_note', { p_id: saved.data, p_note: private_note }));
    let failed = 0;
    for (const shot of shots) {
      const path = `${userId}/${shot.key}.jpg`;
      const published = `${crypto.randomUUID()}.jpg`;
      if (!report(await uploadOriginal(path, shot.blob))) failed++;
      else if (!report(await uploadPublic(published, shot.blob)) || !report(await supabase.rpc('add_photo', { p_listing: saved.data, p_category: shot.category, p_path: path, p_public: published }))) {
        failed++;
        await deleteOriginal(path);
      }
    }
    if (!editing) {
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // nothing to remove
      }
    }
    if (failed) toast.error(`Listing saved, but ${failed} photo(s) did not upload. Open it with Edit and add them again.`);
    else toast.success(editing ? 'Listing updated.' : 'Your listing is live.');
    onClose(true);
  }

  return (
    <MotionConfig reducedMotion="user"><div className="wizard card">
      <div className="wizard-top">
        <h2>{editing ? 'Edit listing' : 'New listing'}</h2>
        <button className="btn btn-ghost btn-sm" type="button" onClick={close}>Close</button>
      </div>
      <div className="wizard-bar" role="progressbar" aria-label="Listing progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
        <motion.span animate={{ width: `${((step + 1) / steps.length) * 100}%` }} />
      </div>
      <ol className="wizard-steps">
        {steps.map((s, i) => (
          <li key={s}>
            <button type="button" className={i === step ? 'now' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined} disabled={!editing && i > step} onClick={() => go(i)}>
              <b>{i < step ? <Check size={14} aria-hidden="true" /> : i + 1}</b> {s}
            </button>
          </li>
        ))}
      </ol>

      {th > 0 && ['Heroes', 'Equipment', 'Army'].includes(at) && <p className="muted">Showing what Town Hall {th} can have. Go back to Basics to change it.</p>}

      <motion.div key={`${draft.kind}-${at}`} className="wizard-body" initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }}>
        {at === 'Basics' && (
          <>
            {!editing && (
              <div className="kinds">
                {([['account', 'Player account', 'Heroes, skins, army and sceneries', Castle], ['clan', 'Clan', 'Level, league and Clan Capital', Shield]] as const).map(([kind, title, text, Icon]) => (
                  <button key={kind} type="button" className={`kind${draft.kind === kind ? ' on' : ''}`} aria-pressed={draft.kind === kind} onClick={() => draft.kind !== kind && set({ kind, items: [] })}>
                    <Icon aria-hidden="true" />
                    <b>{title}</b>
                    <small>{text}</small>
                  </button>
                ))}
              </div>
            )}
            <div className="field-row">
              <label className="field">{clan ? 'Clan name' : 'In-game name'} (private, optional)<input className="input" value={draft.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} /></label>
              {!editing && <label className="field"><span>{clan ? 'Clan tag (private, optional)' : 'Player tag (private, optional)'}</span><input className="input" value={tag} placeholder="#2PYLQ…" maxLength={16} onChange={(e) => setTag(e.target.value)} /></label>}
            </div>
            <p className="notice"><Lock className="inline" size={14} aria-hidden="true" /> <strong>Your {clan ? 'clan' : 'in-game'} name and tag are never shown on the site.</strong> They stay hidden: only the BOSS GRID team can see them, and the tag is used to stop the same {clan ? 'clan' : 'account'} being listed twice.{MASKING && ' Typing the name also helps hide it in your screenshots.'}{!clan && !editing && ' You can also add the player tag later.'}</p>
            {clan ? (
              <>
              <div className="field-row">
                <label className="field"><span className="req">Clan level</span><input className="input" aria-required="true" type="number" min={1} max={50} value={draft.clan_level} onChange={(e) => set({ clan_level: e.target.value })} /></label>
                <label className="field"><span className="req">Members</span><input className="input" aria-required="true" type="number" min={0} max={50} value={draft.clan_members} onChange={(e) => set({ clan_members: e.target.value })} /></label>
                <label className="field">War league<select className="input" value={draft.clan_league} onChange={(e) => set({ clan_league: e.target.value })}>{LEAGUES.map((l) => <option key={l}>{l}</option>)}</select></label>
              </div>
              <div className="field-row">
                <label className="field">Clan Capital hall (optional)<input className="input" type="number" min={1} max={10} value={draft.capital_hall} onChange={(e) => set({ capital_hall: e.target.value })} /></label>
                <label className="field">War wins (optional)<input className="input" type="number" min={0} max={100000} value={draft.war_wins} onChange={(e) => set({ war_wins: e.target.value })} /></label>
              </div>
              </>
            ) : (
              <>
                <fieldset className="picker">
                  <legend className="req">Town Hall</legend>
                  <div className="halls">
                    {Array.from({ length: 19 }, (_, i) => 19 - i).map((level) => {
                      const art = townHallArt(level);
                      return (
                        <button key={level} type="button" className={`tile tier-${tier(level)}${draft.town_hall === level ? ' on' : ''}`} aria-pressed={draft.town_hall === level} onClick={() => pickHall(level)}>
                          {art && <img src={art} alt="" loading="lazy" />}
                          <span>TH{level}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
                <div className="field-row">
                  <label className="field"><span className="req">XP level</span><input className="input" aria-required="true" type="number" min={0} max={1000} value={draft.xp} onChange={(e) => set({ xp: e.target.value })} /></label>
                  <label className="field">War stars (optional)<input className="input" type="number" min={0} max={100000} value={draft.war_stars} onChange={(e) => set({ war_stars: e.target.value })} /></label>
                  <label className="field">Gems (optional)<input className="input" type="number" min={0} max={100000000} value={draft.gems} onChange={(e) => set({ gems: e.target.value })} /></label>
                </div>
              </>
            )}
          </>
        )}

        {at === 'Heroes' && <Picker label="Unlocked heroes" items={HEROES.filter((h) => unlocked(h.id, th))} picked={draft.items} onChange={pick} wide required below={levelControl} />}

        {at === 'Equipment' && (gearFor(draft.items, th).length === 0 ? <p className="muted">No equipment to add: it needs a Home Village hero and a Blacksmith (Town Hall 8).</p> :
          gearFor(draft.items, th).map((g) => <Picker key={g.label} label={g.label} items={g.items} picked={draft.items} onChange={pick} />))}

        {at === 'Skins' && heroes.map((h) => <Picker key={h.id} label={`${h.name} skins`} items={skinsOf(h.id)} picked={draft.items} onChange={pick} />)}

        {at === 'Army' && (
          <>
            {unlockedOnly(ARMY, th).map((g) => <Picker key={g.label} label={g.label} items={g.items} picked={draft.items} onChange={pick} />)}
            <label className="field">Builder Hall
              <select className="input" value={draft.items.find((i) => i.startsWith('bh-')) ?? ''} onChange={(e) => pick([...draft.items.filter((i) => !i.startsWith('bh-')), ...(e.target.value ? [e.target.value] : [])])}>
                <option value="">Not listed</option>
                {BUILDER_HALLS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          </>
        )}

        {at === 'Clan Capital' && CAPITAL.map((g) => <Picker key={g.label} label={g.label} items={g.items} picked={draft.items} onChange={pick} />)}

        {at === 'Sceneries' && <Picker label="Sceneries you own" items={SCENERIES} picked={draft.items} onChange={pick} wide />}

        {at === 'Photos' && (
          <>
            {editing && kept > 0 && (
              <>
                <p className="muted">These {kept} photo(s) stay on your listing. Add more here, or delete one from the listing details.</p>
                <ul className="thumbs">
                  {editing.photos.map((p) => (
                    <li key={p.id}>
                      {p.url && <img src={p.url} alt={`${p.category} screenshot`} loading="lazy" />}
                      <small>{p.category}</small>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {!clan && <label className="field">What do the next pictures show?<select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>}
            <label className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
              <ImagePlus aria-hidden="true" />
              <b className={kept ? undefined : 'req'}>Drop screenshots here, or tap to choose</b>
              <small>{MIN_SHOTS} to {MAX_SHOTS} screenshots, max 4 MB each ({kept + shots.length}/{MAX_SHOTS} added). {MASKING ? 'Check each one' : 'Pictures are shown exactly as you upload them, so check each one'}: it is shown with your listing without a separate photo approval.</small>
              <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
            </label>
            {MASKING && queue[0] && (
              <>
                <h3>Check this picture ({queue.length} left)</h3>
                <Redact key={queue[0].key} source={queue[0].file} name={draft.name} saveLabel="Looks safe, keep it" onSave={keep} onCancel={() => setQueue((q) => q.slice(1))} />
              </>
            )}
            <ul className="thumbs">
              {shots.map((s) => (
                <li key={s.key}>
                  <img src={s.url} alt={`${s.category} screenshot`} />
                  <small>{s.category}</small>
                  <button className="icon-btn" type="button" aria-label={`Remove ${s.category} screenshot`} onClick={() => { URL.revokeObjectURL(s.url); setShots((all) => all.filter((x) => x.key !== s.key)); }}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {at === 'Price & send' && (
          <>
            <div className="review-head">
              {!clan && townHallArt(draft.town_hall) && <img src={townHallArt(draft.town_hall)!} alt="" />}
              <div>
                <h3>{clan ? 'Your clan' : 'Your account'}</h3>
                <p className="muted">
                  {clan ? `Clan level ${draft.clan_level} · ${draft.clan_members}/50 members · ${draft.clan_league}` : `Town Hall ${draft.town_hall} · XP ${draft.xp}${draft.war_stars && ` · ${draft.war_stars} war stars`}`}
                </p>
                <p className="chips">
                  {grouped(draft.items).map((g) => <span key={g.label}>{g.label}: {g.items.length}</span>)}
                  <span>New photos: {shots.length}</span>
                </p>
              </div>
            </div>
            {draft.items.length > 0 && (
              <details>
                <summary>See everything you picked</summary>
                <Collection ids={draft.items} />
              </details>
            )}
            <label className="field">Your expected price in ₹ (private, optional)<input className="input" type="number" min={1} value={draft.expected_price} onChange={(e) => set({ expected_price: e.target.value })} /></label>
            <p className="muted">Your figure stays private. The site shows it plus 30% (25% commission + 5% service): <strong>{priceText(websitePrice(draft.expected_price))}</strong></p>
            <label className="field">Anything else? (can be shown publicly)<textarea className="input" rows={3} maxLength={600} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
            <label className="field">Contact details (optional)<textarea className="input" rows={3} maxLength={600} value={draft.private_note} onChange={(e) => set({ private_note: e.target.value })} /></label>
            <p className="muted"><Lock className="inline" size={14} aria-hidden="true" /> Only you and the BOSS GRID <a href="/privacy#super-admins" target="_blank" rel="noopener">super admins</a> can see these details, not buyers. Never write passwords, OTPs or recovery codes.</p>
            {editing && <p className="notice">Saving updates your listing straight away. The Evidence and Owner marks are cleared until the team checks again.</p>}
          </>
        )}
      </motion.div>

      <div className="wizard-foot">
        <button className="btn btn-ghost" type="button" disabled={step === 0} onClick={() => go(step - 1)}>Back</button>
        <span className="muted">{draft.items.length} picked{!editing && !practice && ' · draft saved on this device'}</span>
        <div className="actions">
          {step < steps.length - 1 && <button className={`btn ${editing ? 'btn-ghost' : 'btn-primary'}`} type="button" onClick={() => go(step + 1)}>Next</button>}
          {(editing || step === steps.length - 1) && <button className="btn btn-primary" type="button" disabled={sending} onClick={submit}>{sending ? 'Sending…' : editing ? 'Save changes' : 'Publish listing'}</button>}
        </div>
      </div>
    </div></MotionConfig>
  );
}
